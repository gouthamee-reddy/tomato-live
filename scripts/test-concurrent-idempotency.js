require("dotenv").config();

const crypto = require("crypto");
const assert = require("node:assert/strict");

const BASE_URL = "http://localhost:3000";
const CONCURRENT_REQUESTS = 20;

async function run() {

    console.log("\nTEST 1: Create actors");

    const actorResponse = await fetch(
        `${BASE_URL}/api/eval/actors`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                customers: 1,
                restaurants: 1,
                riders: 1,
                near: {
                    lat: 15.40,
                    lng: 75.20
                },
                rider_capacity: 2
            })
        }
    );

    assert.ok(actorResponse.ok);

    const actors = await actorResponse.json();

    const customer = actors.customers[0];
    const restaurant = actors.restaurants[0];

    console.log("PASS: Actors created");

    const idempotencyKey = crypto.randomUUID();

    const payload = {
        restaurant_id: restaurant.id,
        total: 350,
        delivery_lat: 15.405,
        delivery_lng: 75.205
    };

    console.log(
        "\nTEST 2: Send 20 concurrent requests"
    );

    const start = performance.now();

    const requests = Array.from(
        { length: CONCURRENT_REQUESTS },
        async (_, index) => {

            const requestStart = performance.now();

            const response = await fetch(
                `${BASE_URL}/api/orders`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${customer.token}`,
                        "Idempotency-Key": idempotencyKey
                    },
                    body: JSON.stringify(payload)
                }
            );

            const data = await response.json();

            return {
                request: index + 1,
                status: response.status,
                order_id: data.order?.id || data.id || null,
                latency_ms: Math.round(
                    performance.now() - requestStart
                ),
                error: data.error || null
            };
        }
    );

    const results = await Promise.all(requests);

    const duration = performance.now() - start;

    console.table(results);

    const successful = results.filter(
        r => r.status >= 200 && r.status < 300
    );

    const serverErrors = results.filter(
        r => r.status >= 500
    );

    const uniqueOrderIds = new Set(
        successful
            .map(r => r.order_id)
            .filter(Boolean)
    );

    console.log("\nTEST SUMMARY");

    console.log("Total requests:", results.length);
    console.log("Successful requests:", successful.length);
    console.log("Server errors:", serverErrors.length);
    console.log("Unique order IDs:", uniqueOrderIds.size);
    console.log("Total duration:", Math.round(duration), "ms");

    assert.equal(serverErrors.length, 0);
    assert.ok(successful.length >= 1);
    assert.ok(successful.every(r => r.order_id));
    assert.equal(uniqueOrderIds.size, 1);

    console.log(
        "\nPASS: Concurrent requests returned one unique order ID"
    );

    console.log("\nTEST 3: Same key with modified payload");

    const conflict = await fetch(
        `${BASE_URL}/api/orders`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${customer.token}`,
                "Idempotency-Key": idempotencyKey
            },
            body: JSON.stringify({
                ...payload,
                total: 999
            })
        }
    );

    console.log("Conflict status:", conflict.status);
    console.log(await conflict.json());

    assert.equal(conflict.status, 409);

    console.log("PASS: Modified payload rejected");

    console.log("\nALL CONCURRENT IDEMPOTENCY TESTS PASSED!");
}

run().catch(error => {
    console.error("\nTEST FAILED:", error);
    process.exitCode = 1;
});
