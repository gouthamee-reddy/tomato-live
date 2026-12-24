require("dotenv").config();

const crypto = require("crypto");
const prisma = require("../src/config/db");

const BASE_URL = "http://localhost:3000/api";

const sleep = ms =>
    new Promise(resolve => setTimeout(resolve, ms));

async function api(path, method, body, token, extraHeaders = {}) {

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

async function test() {
    try {
        console.log("\nTEST 1: Create evaluation actors");

        const near = {
            lat: 15.40,
            lng: 75.20
        };

        const actors = await api("/eval/actors", "POST", {
            riders: 1,
            restaurants: 1,
            customers: 1,
            near,
            rider_capacity: 2
        });

        const customer = actors.customers[0];
        const restaurant = actors.restaurants[0];
        const rider = actors.riders[0];

        console.log("Actors created successfully");

        console.log("\nTEST 2: Place order");

        const order = await api("/orders", "POST", {
            restaurant_id: restaurant.id,
            total: 350,
            delivery_lat: near.lat + 0.005,
            delivery_lng: near.lng + 0.005
        }, customer.token, {
            "Idempotency-Key": crypto.randomUUID()
        });

        console.log("Order:", order.id);
        console.log("Status:", order.status);

        console.log("\nTEST 3: Complete payment");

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
            .update(`${timestamp}.${JSON.stringify(payment)}`)
            .digest("hex");

        console.log(await api(
            "/payments/webhook",
            "POST",
            payment,
            null,
            {
                "X-Signature":
                    `t=${timestamp},v1=${signature}`
            }
        ));

        console.log("\nTEST 4: Restaurant accepts order");

        const accepted = await api(
            `/orders/${order.id}/status`,
            "POST",
            { status: "ACCEPTED" },
            restaurant.token
        );

        console.log("Status:", accepted.status);

        console.log("\nTEST 5: Rider goes online");

        await api(
            `/riders/${rider.id}/location`,
            "POST",
            near,
            rider.token
        );

        console.log("\nTEST 6: Restaurant marks order READY");

        const ready = await api(
            `/orders/${order.id}/status`,
            "POST",
            { status: "READY" },
            restaurant.token
        );

        console.log("Status:", ready.status);

        console.log("\nTEST 7: Wait for automatic dispatch");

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

        if (!offer) {
            throw new Error("Automatic dispatch failed");
        }

        console.log("Offer received:", offer.offer_id);

        console.log("\nTEST 8: Concurrent offer acceptance");

        const acceptUrl =
            `${BASE_URL}/riders/${rider.id}` +
            `/offers/${offer.offer_id}/accept`;

        const requests = Array.from(
            { length: 10 },
            async (_, index) => {

                const response = await fetch(acceptUrl, {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${rider.token}`,
                        "Content-Type": "application/json"
                    }
                });

                const data = await response.json();

                return {
                    request: index + 1,
                    status: response.status,
                    result: data.success
                        ? "ACCEPTED"
                        : data.error?.code
                };
            }
        );

        const results = await Promise.all(requests);

        console.table(results);

        const successful = results.filter(
            r => r.status === 200
        );

        const rejected = results.filter(
            r => r.status === 409
        );

        console.log("Successful requests:", successful.length);
        console.log("Rejected requests:", rejected.length);

        if (
            successful.length !== 1 ||
            rejected.length !== 9
        ) {
            throw new Error("Concurrency test failed");
        }

        const assignedRider = await prisma.rider.findUnique({
            where: { id: rider.id }
        });

        console.log("Active count:", assignedRider.activeCount);

        if (assignedRider.activeCount !== 1) {
            throw new Error("Rider capacity inconsistency");
        }

        console.log("CONCURRENCY TEST PASSED");


        console.log("\nTEST 9: Rider picks up order");

        const pickedUp = await api(
            `/orders/${order.id}/status`,
            "POST",
            { status: "PICKED_UP" },
            rider.token
        );

        console.log("Status:", pickedUp.status);

        console.log("\nTEST 10: Rider delivers order");

        const delivered = await api(
            `/orders/${order.id}/status`,
            "POST",
            { status: "DELIVERED" },
            rider.token
        );

        console.log("Status:", delivered.status);

        console.log("\nTEST 11: Verify rider capacity");

        const finalRider = await prisma.rider.findUnique({
            where: { id: rider.id }
        });

        console.log("Capacity:", finalRider.capacity);
        console.log("Active count:", finalRider.activeCount);

        if (
            delivered.status !== "DELIVERED" ||
            finalRider.activeCount !== 0
        ) {
            throw new Error("Final state verification failed");
        }

        console.log("\nALL DELIVERY FLOW TESTS PASSED");

    } catch (error) {
        console.error("TEST FAILED:", error.message);
        process.exitCode = 1;
    } finally {
        await prisma.$disconnect();
    }
}

test();
