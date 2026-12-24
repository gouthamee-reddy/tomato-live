require("dotenv").config();

const { Queue, Worker, QueueEvents } = require("bullmq");
const Redis = require("ioredis");
const { randomUUID } = require("crypto");

const queueName = `test-dispatch-${randomUUID()}`;

const connection = new Redis(process.env.REDIS_URL, {
    maxRetriesPerRequest: null
});

const queue = new Queue(queueName, { connection });

const queueEvents = new QueueEvents(queueName, {
    connection
});

const worker = new Worker(
    queueName,
    async (job) => {
        console.log("Worker received job:", job.name);
        console.log("Order ID:", job.data.orderId);

        return {
            message: "Dispatch simulation completed"
        };
    },
    { connection }
);

async function test() {
    try {
        await queueEvents.waitUntilReady();
        await worker.waitUntilReady();

        const job = await queue.add("assign-rider", {
            orderId: "test-order-001"
        });

        console.log("Job added:", job.id);

        const result = await job.waitUntilFinished(
            queueEvents,
            30000
        );

        console.log("Job completed:", result);

    } catch (error) {
        console.error("Test failed:", error.message);
        process.exitCode = 1;

    } finally {
        await worker.close();
        await queueEvents.close();
        await queue.obliterate({ force: true });
        await queue.close();
        connection.disconnect();
    }
}

test();