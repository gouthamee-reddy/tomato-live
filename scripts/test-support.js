require("dotenv").config();

const crypto = require("crypto");
const assert = require("node:assert/strict");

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
            customers: 2,
            restaurants: 1,
            riders: 1,
            near: {
                lat: 15.40,
                lng: 75.20
            },
            rider_capacity: 2
        }
    );

    assert.ok(actors.status < 300, JSON.stringify(actors));

    const customer = actors.data.customers[0];
    const otherCustomer = actors.data.customers[1];
    const restaurant = actors.data.restaurants[0];
    const rider = actors.data.riders[0];

    console.log("PASS: Actors created");


    console.log("\nTEST 2: Create order");

    const created = await request(
        "/api/orders",
        "POST",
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

    assert.ok(created.status < 300, JSON.stringify(created));

    const orderId =
        created.data.order?.id || created.data.id;

    assert.ok(orderId);

    console.log("PASS: Order created", orderId);


    async function ask(message, token = customer.token) {

        return request(
            "/api/support/chat",
            "POST",
            {
                order_id: orderId,
                message
            },
            token
        );
    }


    console.log("\nTEST 3: Unauthenticated access");

    const unauthorized = await ask(
        "Where is my order?",
        null
    );

    assert.equal(unauthorized.status, 401);

    console.log("PASS: Unauthenticated access blocked");


    console.log("\nTEST 4: Rider access");

    const forbidden = await ask(
        "Where is my order?",
        rider.token
    );

    assert.equal(forbidden.status, 403);

    console.log("PASS: Rider access blocked");


    console.log("\nTEST 5: Another customer's order");

    const wrongCustomer = await ask(
        "Where is my order?",
        otherCustomer.token
    );

    assert.equal(wrongCustomer.status, 404);

    console.log("PASS: Other customer's order protected");


    console.log("\nTEST 6: Order status");

    const status = await ask("Where is my order?");

    assert.equal(status.status, 200);
    assert.equal(status.data.intent, "ORDER_STATUS");
    assert.equal(status.data.context.status, "PLACED");
    assert.ok(status.data.reply);

    console.log("Reply:", status.data.reply);
    console.log("Source:", status.data.source);
    console.log("PASS: Order status");


    console.log("\nTEST 7: Payment status");

    const payment = await ask("Has my payment gone through?");

    assert.equal(payment.status, 200);
    assert.equal(payment.data.intent, "PAYMENT_STATUS");
    assert.equal(
        payment.data.context.payment_status,
        "PENDING"
    );

    console.log("Reply:", payment.data.reply);
    console.log("Source:", payment.data.source);
    console.log("PASS: Payment status");


    console.log("\nTEST 8: ETA");

    const eta = await ask("When will my food arrive?");

    assert.equal(eta.status, 200);
    assert.equal(eta.data.intent, "ETA");
    assert.equal(eta.data.context.eta_minutes, null);

    console.log("Reply:", eta.data.reply);
    console.log("PASS: ETA");


    console.log("\nTEST 9: Cancellation");

    const cancellation = await ask("Can I cancel my order?");

    assert.equal(cancellation.status, 200);
    assert.equal(cancellation.data.intent, "CANCELLATION");

    console.log("Reply:", cancellation.data.reply);
    console.log("PASS: Cancellation query");


    console.log("\nTEST 10: Rider status");

    const riderStatus = await ask("Who is my rider?");

    assert.equal(riderStatus.status, 200);
    assert.equal(riderStatus.data.intent, "RIDER_STATUS");
    assert.equal(
        riderStatus.data.context.rider_assigned,
        false
    );

    console.log("Reply:", riderStatus.data.reply);
    console.log("PASS: Rider status");


    console.log("\nTEST 11: Rate limiting");

    const limited = await ask("Where is my order?");

    assert.equal(limited.status, 429);

    console.log("PASS: Rate limit enforced");
    console.log(limited.data);


    console.log("\nALL SUPPORT API TESTS PASSED!");
}

run().catch(error => {
    console.error("\nTEST FAILED:", error);
    process.exitCode = 1;
});
