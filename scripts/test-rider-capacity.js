require("dotenv").config();

const crypto = require("crypto");
const assert = require("node:assert/strict");
const prisma = require("../src/config/db");

const BASE_URL = "http://localhost:3000";

async function request(path, method, body, token, headers = {}) {

    const response = await fetch(`${BASE_URL}${path}`, {
        method,
        headers: {
            "Content-Type": "application/json",
            ...(token
                ? { Authorization: `Bearer ${token}` }
                : {}),
            ...headers
        },
        ...(body ? { body: JSON.stringify(body) } : {})
    });

    return {
        status: response.status,
        data: await response.json()
    };
}

async function run() {

    console.log("\nTEST 1: Create actors");

    const actors = await request(
        "/api/eval/actors",
        "POST",
        {
            customers: 1,
            restaurants: 1,
            riders: 1,
            near: {
                lat: 17.50,
                lng: 78.50
            },
            rider_capacity: 2
        }
    );

    assert.ok(actors.status < 300);

    const customer = actors.data.customers[0];
    const restaurant = actors.data.restaurants[0];
    const rider = actors.data.riders[0];

    const orders = [];

    console.log("PASS: Actors created");


    console.log("\nTEST 2: Create three orders");

    for (let i = 0; i < 3; i++) {

        const created = await request(
            "/api/orders",
            "POST",
            {
                restaurant_id: restaurant.id,
                total: 350,
                delivery_lat: 17.505 + i * 0.001,
                delivery_lng: 78.505
            },
            customer.token,
            {
                "Idempotency-Key": crypto.randomUUID()
            }
        );

        assert.ok(
            created.status < 300,
            JSON.stringify(created)
        );

        const orderId =
            created.data.order?.id || created.data.id;

        assert.ok(orderId);

        orders.push(orderId);
    }

    console.log("PASS: Three orders created");


    console.log("\nTEST 3: Prepare paid orders");

    for (const orderId of orders) {

        const payment = {
            id: crypto.randomUUID(),
            type: "payment.succeeded",
            data: {
                order_id: orderId,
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

        const paid = await request(
            "/api/payments/webhook",
            "POST",
            payment,
            null,
            {
                "X-Signature":
                    `t=${timestamp},v1=${signature}`
            }
        );

        assert.ok(paid.status < 300, JSON.stringify(paid));

        const accepted = await request(
            `/api/orders/${orderId}/status`,
            "POST",
            { status: "ACCEPTED" },
            restaurant.token
        );

        assert.ok(
            accepted.status < 300,
            JSON.stringify(accepted)
        );
    }

    console.log("PASS: Payments and restaurant acceptance");


    console.log("\nTEST 4: Prepare simultaneous offers");

    // Direct database fixtures isolate the acceptance
    // transaction from asynchronous dispatch scheduling.

    const offers = await prisma.$transaction(async tx => {

        await tx.order.updateMany({
            where: {
                id: { in: orders }
            },
            data: {
                status: "READY",
                readyAt: new Date()
            }
        });

        const result = [];

        for (const orderId of orders) {

            const offer = await tx.offer.create({
                data: {
                    orderId,
                    riderId: rider.id,
                    status: "PENDING",
                    expiresAt: new Date(
                        Date.now() + 120000
                    )
                }
            });

            result.push(offer);
        }

        return result;
    });

    console.log("PASS: Three offers prepared");


    console.log("\nTEST 5: Accept three offers concurrently");

    const results = await Promise.all(
        offers.map(async offer => {

            const response = await request(
                `/api/riders/${rider.id}/offers/${offer.id}/accept`,
                "POST",
                {},
                rider.token
            );

            return {
                offer_id: offer.id,
                status: response.status,
                response: JSON.stringify(response.data)
            };
        })
    );

    console.table(results);

    const successful = results.filter(
        r => r.status >= 200 && r.status < 300
    );

    const serverErrors = results.filter(
        r => r.status >= 500
    );


    console.log("\nTEST 6: Verify database capacity");

    const riderRecord = await prisma.rider.findUnique({
        where: {
            id: rider.id
        }
    });

    const assignedOrders = await prisma.order.count({
        where: {
            riderId: rider.id,
            id: {
                in: orders
            }
        }
    });

    console.log("Successful acceptances:", successful.length);
    console.log("Rider capacity:", riderRecord.capacity);
    console.log("Rider active count:", riderRecord.activeCount);
    console.log("Assigned orders:", assignedOrders);
    console.log("Server errors:", serverErrors.length);

    assert.equal(serverErrors.length, 0);
    assert.equal(successful.length, 2);
    assert.equal(assignedOrders, 2);
    assert.equal(riderRecord.activeCount, 2);

    console.log("\nALL RIDER CAPACITY TESTS PASSED!");
}

run()
    .catch(error => {
        console.error("\nTEST FAILED:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
