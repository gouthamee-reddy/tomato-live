require("dotenv").config();

const prisma = require("../src/config/db");
const redis = require("../src/config/redis");

const { generateToken } = require("../src/utils/jwt");
const { publishOrderEvent } = require("../src/services/event.service");

const BASE_URL = "http://localhost:3000/api";

async function test() {

    const controller = new AbortController();

    const timer = setTimeout(() => {
        controller.abort();
    }, 40000);

    try {

        const order = await prisma.order.findFirst({
            include: {
                customer: true
            },
            orderBy: {
                createdAt: "desc"
            }
        });

        if (!order) {
            throw new Error("No test order found");
        }

        const token = generateToken(order.customer);

        console.log("Tracking order:", order.id);

        console.log("\nTEST 1: Connect to SSE endpoint");

        const response = await fetch(
            `${BASE_URL}/orders/${order.id}/track`,
            {
                headers: {
                    Authorization: `Bearer ${token}`
                },
                signal: controller.signal
            }
        );

        console.log("HTTP status:", response.status);
        console.log(
            "Content-Type:",
            response.headers.get("content-type")
        );

        if (!response.ok) {
            throw new Error(await response.text());
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();

        let buffer = "";
        let snapshotReceived = false;
        let eventReceived = false;
        let heartbeatReceived = false;

        while (true) {

            const { done, value } = await reader.read();

            if (done) break;

            buffer += decoder.decode(value, {
                stream: true
            });

            let boundary;

            while ((boundary = buffer.indexOf("\n\n")) !== -1) {

                const message = buffer.slice(0, boundary);
                buffer = buffer.slice(boundary + 2);

                console.log("\nReceived:", message);

                if (message.startsWith(": heartbeat")) {
                    heartbeatReceived = true;
                }

                if (message.startsWith("data: ")) {

                    const event = JSON.parse(
                        message.slice(6)
                    );

                    if (
                        event.type === "ORDER_SNAPSHOT" &&
                        !snapshotReceived
                    ) {

                        snapshotReceived = true;

                        console.log("\nTEST 2: Snapshot received");
                        console.log("\nTEST 3: Publish live event");

                        await publishOrderEvent(
                            order.id,
                            "TEST_EVENT",
                            {
                                message: "SSE is working!"
                            }
                        );
                    }

                    if (event.type === "TEST_EVENT") {
                        eventReceived = true;
                        console.log("Live event received!");
                    }
                }
            }

            if (
                snapshotReceived &&
                eventReceived &&
                heartbeatReceived
            ) {
                console.log("\nALL SSE TESTS PASSED");
                break;
            }
        }

        if (
            !snapshotReceived ||
            !eventReceived ||
            !heartbeatReceived
        ) {
            throw new Error("Missing SSE events");
        }

    } catch (error) {

        console.error("TEST FAILED:", error.message);
        process.exitCode = 1;

    } finally {

        clearTimeout(timer);
        controller.abort();

        await prisma.$disconnect();
        redis.disconnect();
    }
}

test();
