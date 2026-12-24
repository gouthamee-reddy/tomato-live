require("dotenv").config();

const { Worker } = require("bullmq");
const Redis = require("ioredis");

const prisma = require("../config/db");

const {
    findEligibleRiders
} = require("../services/dispatch.service");

const {
    createOffer,
    expireOffer
} = require("../services/offer.service");

const {
    dispatchQueue,
    scheduleOfferExpiration,
    scheduleDispatchRetry
} = require("../queues/dispatch.queue");

const connection = new Redis(process.env.REDIS_URL, {
    maxRetriesPerRequest: null
});

async function processDispatch(orderId) {

    const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: {
            restaurant: true
        }
    });

    if (
        !order ||
        order.status !== "READY" ||
        order.riderId !== null
    ) {
        return;
    }

    const pendingOffer = await prisma.offer.findFirst({
        where: {
            orderId,
            status: "PENDING"
        }
    });

    if (pendingOffer) {

    if (pendingOffer.expiresAt <= new Date()) {

        const expired = await expireOffer(
            pendingOffer.id
        );

        if (expired) {
            await scheduleDispatchRetry(orderId, 0);
        }

    } else {
        await scheduleOfferExpiration(pendingOffer);
    }

    return;
}

    const previousOffers = await prisma.offer.findMany({
        where: {
            orderId,
            status: {
                in: ["EXPIRED", "REJECTED"]
            },
            createdAt: {
                gte: new Date(Date.now() - 120000)
            }
        },
        select: {
            riderId: true
        }
    });

    const excludedRiderIds = previousOffers.map(
        offer => offer.riderId
    );

    const candidates = await findEligibleRiders(
        order.restaurant.latitude,
        order.restaurant.longitude,
        excludedRiderIds
    );

    for (const rider of candidates) {

        const offer = await createOffer(
            orderId,
            rider.rider_id
        );

        if (offer) {

            console.log(
                `Offer ${offer.id} created for rider ${rider.rider_id}`
            );

            await scheduleOfferExpiration(offer);

            return;
        }
    }

    console.log(
        `No eligible rider for order ${orderId}. Retrying.`
    );

    await scheduleDispatchRetry(orderId);
}

async function processExpiration(offerId) {

    const expired = await expireOffer(offerId);

    if (expired) {

        console.log(`Offer ${offerId} expired`);

        await scheduleDispatchRetry(
            expired.orderId,
            0
        );
    }
}

const worker = new Worker(
    "dispatch",

    async (job) => {

        console.log(
            `Processing job: ${job.name}`
        );

        if (job.name === "assign-rider") {
            await processDispatch(job.data.orderId);
        }

        else if (job.name === "expire-offer") {
            await processExpiration(job.data.offerId);
        }
    },

    {
        connection,
        concurrency: 5
    }
);

worker.on("ready", () => {
    console.log("Dispatch worker is ready");
});

worker.on("completed", (job) => {
    console.log(`Job ${job.id} completed`);
});

worker.on("failed", (job, error) => {
    console.error(
        `Job ${job?.id} failed:`,
        error.message
    );
});

worker.on("error", (error) => {
    console.error("Worker error:", error.message);
});
let recoveryRunning = false;

async function recoverDispatchOrders() {

    if (recoveryRunning) return;

    recoveryRunning = true;

    try {
        const orders = await prisma.order.findMany({
            where: {
                status: "READY",
                riderId: null
            },
            select: {
                id: true
            },
            orderBy: {
                updatedAt: "asc"
            },
            take: 100
        });

        const timeBucket = Math.floor(Date.now() / 30000);

        for (const order of orders) {

            await dispatchQueue.add(
                "assign-rider",
                { orderId: order.id },
                {
                    jobId: `recovery-${order.id}-${timeBucket}`
                }
            );
        }

        if (orders.length > 0) {
            console.log(
                `Recovery checked ${orders.length} orders`
            );
        }

    } catch (error) {
        console.error(
            "Dispatch recovery error:",
            error.message
        );

    } finally {
        recoveryRunning = false;
    }
}

setInterval(recoverDispatchOrders, 30000);
