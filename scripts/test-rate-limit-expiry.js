require("dotenv").config();

const assert = require("node:assert/strict");
const crypto = require("crypto");

const BASE_URL = "http://localhost:3000";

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
        body: JSON.stringify(body)
    });

    return {
        status: response.status,
        data: await response.json(),
        headers: response.headers
    };
}

async function run() {

    console.log("\nTEST 1: Create actors");

    const actors = await request(
        "/api/eval/actors",
        {
            customers: 1,
            restaurants: 1,
            riders: 1,
            near: {
                lat: 15.40,
                lng: 75.20
            }
        }
    );

    assert.ok(actors.status < 300);

    const customer = actors.data.customers[0];
    const restaurant = actors.data.restaurants[0];

    console.log("PASS: Actors created");


    console.log("\nTEST 2: Create order");

    const created = await request(
        "/api/orders",
        {
            restaurant_id: restaurant.id,
            total: 350,
            delivery_lat: 15.405,
            delivery_lng: 75.205
        },
        customer.token,
        {
            "Idempotency-Key": crypto.randomUUID()
        }
    );

    assert.ok(created.status < 300);

    const orderId =
        created.data.order?.id || created.data.id;

    assert.ok(orderId);

    console.log("PASS: Order created");


    async function ask() {

        return request(
            "/api/support/chat",
            {
                order_id: orderId,
                message: "Where is my order?"
            },
            customer.token
        );
    }


    console.log("\nTEST 3: Send five allowed requests");

    for (let i = 1; i <= 5; i++) {

        const response = await ask();

        assert.equal(response.status, 200);

        console.log(
            `Request ${i}:`,
            response.status,
            "Remaining:",
            response.headers.get(
                "X-RateLimit-Remaining"
            )
        );
    }

    console.log("PASS: Five requests allowed");


    console.log("\nTEST 4: Verify sixth request blocked");

    const blocked = await ask();

    assert.equal(blocked.status, 429);

    const retryAfter = Number(
        blocked.headers.get("Retry-After")
    );

    assert.ok(retryAfter > 0);

    console.log("PASS: Sixth request blocked");
    console.log("Retry after:", retryAfter, "seconds");


    console.log("\nTEST 5: Wait for rate limit expiration");

    await new Promise(resolve =>
        setTimeout(
            resolve,
            (retryAfter + 2) * 1000
        )
    );


    console.log("\nTEST 6: Send request after expiration");

    const recovered = await ask();

    assert.equal(recovered.status, 200);

    assert.equal(
        recovered.headers.get(
            "X-RateLimit-Remaining"
        ),
        "4"
    );

    console.log("PASS: Access restored");
    console.log("PASS: Rate limit counter reset");
    console.log("Reply:", recovered.data.reply);

    console.log("\nALL RATE LIMIT EXPIRY TESTS PASSED!");
}

run().catch(error => {
    console.error("\nTEST FAILED:", error);
    process.exitCode = 1;
});
