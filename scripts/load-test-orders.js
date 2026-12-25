require("dotenv").config();

const crypto = require("crypto");
const assert = require("node:assert/strict");
const prisma = require("../src/config/db");

const BASE_URL = "http://localhost:3000";

const TOTAL_ORDERS = Number(process.argv[2] || 100);
const CONCURRENCY = Number(process.argv[3] || 10);

async function request(path, body, token, headers = {}) {

    const response = await fetch(`${BASE_URL}${path}`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            ...(token
                ? { Authorization: `Bearer ${token}` }
                : {}),
            ...headers
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30000)
    });

    return {
        status: response.status,
        data: await response.json()
    };
}

function percentile(values, p) {

    if (!values.length) return 0;

    const sorted = [...values].sort((a, b) => a - b);

    const index = Math.max(
        0,
        Math.ceil((p / 100) * sorted.length) - 1
    );

    return sorted[index];
}

async function run() {

    assert.ok(
        Number.isInteger(TOTAL_ORDERS) &&
        TOTAL_ORDERS > 0 &&
        TOTAL_ORDERS <= 1000
    );

    assert.ok(
        Number.isInteger(CONCURRENCY) &&
        CONCURRENCY > 0 &&
        CONCURRENCY <= 50
    );

    console.log("\nTOMATO LIVE LOAD TEST");
    console.log("Total orders:", TOTAL_ORDERS);
    console.log("Concurrency:", CONCURRENCY);

    console.log("\nCreating test actors...");

    const actors = await request(
        "/api/eval/actors",
        {
            customers: 1,
            restaurants: 1,
            riders: 1,
            near: {
                lat: 15.40,
                lng: 75.20
            },
            rider_capacity: 2
        }
    );

    assert.ok(actors.status < 300);

    const customer = actors.data.customers[0];
    const restaurant = actors.data.restaurants[0];

    console.log("Test actors created");

    const results = [];

    let nextOrder = 0;
    let completed = 0;

    async function worker() {

        while (nextOrder < TOTAL_ORDERS) {

            const index = nextOrder++;

            const started = performance.now();

            try {

                const response = await request(
                    "/api/orders",
                    {
                        restaurant_id: restaurant.id,
                        total: 350 + index,
                        delivery_lat: 15.405,
                        delivery_lng: 75.205
                    },
                    customer.token,
                    {
                        "Idempotency-Key": crypto.randomUUID()
                    }
                );

                results.push({
                    status: response.status,
                    latency: performance.now() - started,
                    orderId:
                        response.data.order?.id ||
                        response.data.id ||
                        null,
                    error: response.status >= 400
                        ? response.data.error
                        : null
                });

            } catch (error) {

                results.push({
                    status: 0,
                    latency: performance.now() - started,
                    orderId: null,
                    error: error.message
                });
            }

            completed++;

            if (
                completed % 10 === 0 ||
                completed === TOTAL_ORDERS
            ) {
                console.log(
                    `Progress: ${completed}/${TOTAL_ORDERS}`
                );
            }
        }
    }

    console.log("\nStarting load test...\n");

    const start = performance.now();

    await Promise.all(
        Array.from(
            { length: CONCURRENCY },
            () => worker()
        )
    );

    const durationSeconds =
        (performance.now() - start) / 1000;

    const successful = results.filter(
        r => r.status >= 200 && r.status < 300
    );

    const failed = results.filter(
        r => r.status < 200 || r.status >= 300
    );

    const latencies = successful.map(r => r.latency);

    const average = latencies.length
        ? latencies.reduce((a, b) => a + b, 0)
            / latencies.length
        : 0;

    const uniqueOrders = new Set(
        successful
            .map(r => r.orderId)
            .filter(Boolean)
    );

    const firstOrderId = successful[0]?.orderId;

    let databaseCount = 0;

    if (firstOrderId) {

        const firstOrder = await prisma.order.findUnique({
            where: { id: firstOrderId }
        });

        if (firstOrder) {

            databaseCount = await prisma.order.count({
                where: {
                    customerId: firstOrder.customerId
                }
            });
        }
    }

    console.log("\n========== LOAD TEST RESULTS ==========");

    console.table({
        total_requests: TOTAL_ORDERS,
        concurrency: CONCURRENCY,
        successful: successful.length,
        failed: failed.length,
        unique_order_ids: uniqueOrders.size,
        database_orders: databaseCount,

        error_rate_percent:
            (failed.length / TOTAL_ORDERS * 100)
                .toFixed(2),

        duration_seconds:
            durationSeconds.toFixed(2),

        requests_per_second:
            (TOTAL_ORDERS / durationSeconds)
                .toFixed(2),

        successful_orders_per_second:
            (successful.length / durationSeconds)
                .toFixed(2),

        average_latency_ms:
            average.toFixed(2),

        p50_latency_ms:
            percentile(latencies, 50).toFixed(2),

        p95_latency_ms:
            percentile(latencies, 95).toFixed(2),

        p99_latency_ms:
            percentile(latencies, 99).toFixed(2),

        max_latency_ms:
            (latencies.length
                ? Math.max(...latencies)
                : 0).toFixed(2)
    });

    if (failed.length) {

        console.log("\nSample failed requests:");

        console.table(failed.slice(0, 5));
    }

    assert.equal(failed.length, 0);
    assert.equal(successful.length, TOTAL_ORDERS);
    assert.equal(uniqueOrders.size, TOTAL_ORDERS);
    assert.equal(databaseCount, TOTAL_ORDERS);

    console.log("\nLOAD TEST PASSED!");
}

run()
    .catch(error => {
        console.error("\nLOAD TEST FAILED:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
