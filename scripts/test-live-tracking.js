require("dotenv").config();

const crypto = require("crypto");
const assert = require("node:assert/strict");
const prisma = require("../src/config/db");

const BASE_URL = "http://localhost:3000/api";

const sleep = ms =>
    new Promise(resolve => setTimeout(resolve, ms));

const events = [];
let heartbeatReceived = false;
let controller;
let streamError;

async function api(
    path, method, body, token, extraHeaders = {}
) {
    const response = await fetch(`${BASE_URL}${path}`, {
        method,
        headers: {
            "Content-Type": "application/json",
            ...(token ? {
                Authorization: `Bearer ${token}`
            } : {}),
            ...extraHeaders
        },
        body: body === undefined
            ? undefined
            : JSON.stringify(body)
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(JSON.stringify(data));
    }

    return data;
}

async function connectTracking(orderId, token) {

    controller = new AbortController();

    const response = await fetch(
        `${BASE_URL}/orders/${orderId}/track`,
        {
            headers: {
                Authorization: `Bearer ${token}`
            },
            signal: controller.signal
        }
    );

    assert.equal(response.status, 200);

    assert.ok(
        response.headers
            .get("content-type")
            .includes("text/event-stream")
    );

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    let buffer = "";

    async function readStream() {

        try {
            while (true) {

                const { done, value } = await reader.read();

                if (done) break;

                buffer += decoder.decode(value, {
                    stream: true
                });

                let boundary;

                while (
                    (boundary = buffer.indexOf("\n\n")) !== -1
                ) {
                    const message = buffer.slice(0, boundary);

                    buffer = buffer.slice(boundary + 2);

                    if (message.startsWith(":")) {
                        heartbeatReceived = true;
                        console.log("SSE: HEARTBEAT");
                    }

                    if (message.startsWith("data:")) {

                        const event = JSON.parse(
                            message.slice(5).trim()
                        );

                        events.push(event);

                        console.log(
                            "SSE:",
                            event.type,
                            JSON.stringify(event.data)
                        );
                    }
                }
            }
        } catch (error) {

            if (error.name !== "AbortError") {
                streamError = error;
            }

        } finally {
            reader.releaseLock();
        }
    }

    void readStream();
}

async function waitForEvent(
    type,
    predicate = () => true,
    timeout = 15000,
    startIndex = 0
) {
    const start = Date.now();

    while (Date.now() - start < timeout) {

        if (streamError) throw streamError;

        const event = events
            .slice(startIndex)
            .find(e =>
                e.type === type && predicate(e)
            );

        if (event) return event;

        await sleep(200);
    }

    throw new Error(`Missing SSE event: ${type}`);
}

async function test() {

    try {

        const near = {
            lat: 15.40,
            lng: 75.20
        };

        console.log("\nTEST 1: Create actors");

        const actors = await api(
            "/eval/actors",
            "POST",
            {
                riders: 1,
                restaurants: 1,
                customers: 2,
                near,
                rider_capacity: 2
            }
        );

        const customer = actors.customers[0];
        const stranger = actors.customers[1];
        const restaurant = actors.restaurants[0];
        const rider = actors.riders[0];

        console.log("\nTEST 2: Place order");

        const order = await api(
            "/orders",
            "POST",
            {
                restaurant_id: restaurant.id,
                total: 350,
                delivery_lat: near.lat + 0.005,
                delivery_lng: near.lng + 0.005
            },
            customer.token,
            {
                "Idempotency-Key": crypto.randomUUID()
            }
        );

        assert.equal(order.status, "PLACED");

        console.log("\nTEST 3: Unauthorized tracking");

        const forbidden = await fetch(
            `${BASE_URL}/orders/${order.id}/track`,
            {
                headers: {
                    Authorization: `Bearer ${stranger.token}`
                }
            }
        );

        assert.equal(forbidden.status, 403);

        console.log("PASS: Unauthorized customer blocked");

        console.log("\nTEST 4: Connect to SSE");

        await connectTracking(order.id, customer.token);

        const snapshot = await waitForEvent(
            "ORDER_SNAPSHOT"
        );

        assert.equal(snapshot.order_id, order.id);
        assert.equal(snapshot.data.order.status, "PLACED");

        console.log("PASS: Initial snapshot received");

        console.log("\nTEST 5: Complete payment");

        const payment = {
            id: crypto.randomUUID(),
            type: "payment.succeeded",
            data: {
                order_id: order.id,
                amount: 350
            }
        };

        const timestamp = Math.floor(Date.now() / 1000);

        const signature = crypto
            .createHmac(
                "sha256",
                process.env.PAYMENT_WEBHOOK_SECRET
            )
            .update(
                `${timestamp}.${JSON.stringify(payment)}`
            )
            .digest("hex");

        await api(
            "/payments/webhook",
            "POST",
            payment,
            null,
            {
                "X-Signature":
                    `t=${timestamp},v1=${signature}`
            }
        );

        console.log("\nTEST 6: Restaurant accepts order");

        await api(
            `/orders/${order.id}/status`,
            "POST",
            { status: "ACCEPTED" },
            restaurant.token
        );

        await waitForEvent(
            "ORDER_STATUS_UPDATED",
            e => e.data.status === "ACCEPTED"
        );

        console.log("PASS: ACCEPTED event");

        console.log("\nTEST 7: Rider goes online");

        await api(
            `/riders/${rider.id}/location`,
            "POST",
            near,
            rider.token
        );

        console.log("\nTEST 8: Order READY");

        await api(
            `/orders/${order.id}/status`,
            "POST",
            { status: "READY" },
            restaurant.token
        );

        await waitForEvent(
            "ORDER_STATUS_UPDATED",
            e => e.data.status === "READY"
        );

        console.log("PASS: READY event");

        console.log("\nTEST 9: Automatic dispatch");

        let offer;

        for (let i = 0; i < 30; i++) {

            const result = await api(
                `/riders/${rider.id}/offers`,
                "GET",
                undefined,
                rider.token
            );

            offer = result.offers.find(
                o => o.order_id === order.id
            );

            if (offer) break;

            console.log("Waiting for offer...");

            await api(
                `/riders/${rider.id}/location`,
                "POST",
                near,
                rider.token
            );

            await sleep(2000);
        }

        assert.ok(offer, "Automatic dispatch failed");

        console.log("\nTEST 10: Rider assignment");

        await api(
            `/riders/${rider.id}/offers/${offer.offer_id}/accept`,
            "POST",
            undefined,
            rider.token
        );

        const assigned = await waitForEvent(
            "RIDER_ASSIGNED"
        );

        assert.equal(assigned.data.rider_id, rider.id);

        console.log("PASS: Rider assignment event");

        console.log("\nTEST 11: GPS and initial ETA");

        let eventIndex = events.length;

        await api(
            `/riders/${rider.id}/location`,
            "POST",
            near,
            rider.token
        );

        const locationEvent = await waitForEvent(
            "RIDER_LOCATION",
            e => e.data.rider_id === rider.id,
            15000,
            eventIndex
        );

        assert.ok(
            Math.abs(locationEvent.data.lat - near.lat)
                < 0.0001
        );

        assert.ok(
            Math.abs(locationEvent.data.lng - near.lng)
                < 0.0001
        );

        assert.ok(
            Number.isFinite(locationEvent.data.eta_minutes)
        );

        assert.ok(locationEvent.data.eta_minutes >= 0);

        console.log(
            "PASS: Initial ETA:",
            locationEvent.data.eta_minutes,
            "minutes"
        );

        console.log("\nTEST 12: Rider picks up order");

        await api(
            `/orders/${order.id}/status`,
            "POST",
            { status: "PICKED_UP" },
            rider.token
        );

        await waitForEvent(
            "ORDER_STATUS_UPDATED",
            e => e.data.status === "PICKED_UP"
        );

        console.log("PASS: PICKED_UP event");

        eventIndex = events.length;

        await api(
            `/riders/${rider.id}/location`,
            "POST",
            near,
            rider.token
        );

        const beforeMove = await waitForEvent(
            "RIDER_LOCATION",
            () => true,
            15000,
            eventIndex
        );

        console.log("\nTEST 13: Rider moves toward customer");

        eventIndex = events.length;

        await api(
            `/riders/${rider.id}/location`,
            "POST",
            {
                lat: near.lat + 0.0049,
                lng: near.lng + 0.0049
            },
            rider.token
        );

        const afterMove = await waitForEvent(
            "RIDER_LOCATION",
            e =>
                Math.abs(
                    e.data.lat - (near.lat + 0.0049)
                ) < 0.0001 &&
                Math.abs(
                    e.data.lng - (near.lng + 0.0049)
                ) < 0.0001,
            15000,
            eventIndex
        );

        assert.ok(
            Number.isFinite(beforeMove.data.eta_minutes)
        );

        assert.ok(
            Number.isFinite(afterMove.data.eta_minutes)
        );

        assert.ok(
            afterMove.data.eta_minutes <
            beforeMove.data.eta_minutes,
            "ETA did not decrease"
        );

        console.log(
            "PASS: ETA decreased from",
            beforeMove.data.eta_minutes,
            "to",
            afterMove.data.eta_minutes,
            "minutes"
        );

        console.log("\nTEST 14: Heartbeat");

        for (let i = 0; i < 100; i++) {
            if (heartbeatReceived) break;
            await sleep(200);
        }

        assert.ok(
            heartbeatReceived,
            "Heartbeat not received"
        );

        console.log("PASS: SSE heartbeat");

        console.log("\nTEST 15: Deliver order");

        await api(
            `/orders/${order.id}/status`,
            "POST",
            { status: "DELIVERED" },
            rider.token
        );

        await waitForEvent(
            "ORDER_STATUS_UPDATED",
            e => e.data.status === "DELIVERED"
        );

        console.log("PASS: DELIVERED event");

        console.log("\nTEST 16: Verify final state");

        const finalOrder = await prisma.order.findUnique({
            where: { id: order.id }
        });

        const finalRider = await prisma.rider.findUnique({
            where: { id: rider.id }
        });

        assert.equal(finalOrder.status, "DELIVERED");
        assert.equal(finalRider.activeCount, 0);

        console.log("PASS: Final state correct");

        console.log("\nTEST 17: Reconnect after delivery");

        controller.abort();

        await sleep(500);

        eventIndex = events.length;

        await connectTracking(order.id, customer.token);

        const finalSnapshot = await waitForEvent(
            "ORDER_SNAPSHOT",
            e => e.data.order.status === "DELIVERED",
            15000,
            eventIndex
        );

        assert.equal(finalSnapshot.data.eta_minutes, 0);
        assert.equal(finalSnapshot.data.rider_location, null);

        console.log("PASS: Reconnection snapshot correct");

        console.log(
            "\nALL LIVE TRACKING TESTS PASSED"
        );

    } catch (error) {

        console.error("TEST FAILED:", error.message);
        process.exitCode = 1;

    } finally {

        if (controller) controller.abort();

        await prisma.$disconnect();
    }
}

test();
