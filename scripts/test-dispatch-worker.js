require("dotenv").config();

const prisma = require("../src/config/db");
const redis = require("../src/config/redis");

const {
    updateRiderLocation
} = require("../src/services/location.service");

const {
    dispatchQueue,
    enqueueDispatch
} = require("../src/queues/dispatch.queue");

async function test() {
    try {
        const orderId = process.argv[2];

        if (!orderId) {
            throw new Error("Provide an order ID");
        }

        const order = await prisma.order.findUnique({
            where: { id: orderId },
            include: { restaurant: true }
        });

        if (
            !order ||
            order.status !== "READY" ||
            order.riderId !== null
        ) {
            throw new Error(
                "Order must be READY and unassigned"
            );
        }

        const riders = await prisma.rider.findMany({
            take: 2
        });

        if (riders.length < 2) {
            throw new Error("Two test riders required");
        }

        const { latitude, longitude } = order.restaurant;

        await updateRiderLocation(
            riders[0].id,
            latitude + 0.001,
            longitude
        );

        await updateRiderLocation(
            riders[1].id,
            latitude + 0.005,
            longitude
        );

        console.log("Rider A:", riders[0].id);
        console.log("Rider B:", riders[1].id);

        const job = await enqueueDispatch(order.id);

        console.log("Dispatch job added:", job.id);
        console.log("Order ID:", order.id);

    } catch (error) {
        console.error("Test failed:", error.message);
        process.exitCode = 1;

    } finally {
    await prisma.$disconnect();
    redis.disconnect();

    const connection = await dispatchQueue.client;
    await dispatchQueue.close();

    if (connection) {
        connection.disconnect();
    }
}
}

test();
