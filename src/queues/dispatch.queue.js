const { Queue } = require("bullmq");
const Redis = require("ioredis");
const connection = new Redis(process.env.REDIS_URL, {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    connectTimeout: 10000
});

connection.on("error", (error) => {
    console.error("Queue Redis error:", error.message);
});

const dispatchQueue = new Queue("dispatch", {
    connection,

    defaultJobOptions: {
        attempts: 3,

        backoff: {
            type: "exponential",
            delay: 1000
        },

        removeOnComplete: {
            age: 3600,
            count: 1000
        },

        removeOnFail: {
            age: 86400,
            count: 1000
        }
    }
});

dispatchQueue.on("error", (error) => {
    console.error("Dispatch queue error:", error.message);
});

async function enqueueDispatch(orderId) {

    await dispatchQueue.waitUntilReady();

    return dispatchQueue.add(
        "assign-rider",
        { orderId },
        {
            jobId: `dispatch-${orderId}`
        }
    );
}
async function scheduleOfferExpiration(offer) {

    await dispatchQueue.waitUntilReady();

    const delay = Math.max(
        0,
        new Date(offer.expiresAt).getTime() - Date.now()
    );

    return dispatchQueue.add(
        "expire-offer",
        {
            offerId: offer.id,
            orderId: offer.orderId
        },
        {
            delay,
            jobId: `expire-${offer.id}`
        }
    );
}
async function scheduleDispatchRetry(
    orderId,
    delay = 10000
) {
    await dispatchQueue.waitUntilReady();

    return dispatchQueue.add(
        "assign-rider",
        { orderId },
        {
            delay,

            deduplication: {
                id: `retry-${orderId}`,
                ttl: Math.max(delay, 1000)
            }
        }
    );
}
module.exports = {
    dispatchQueue,
    enqueueDispatch,
    scheduleOfferExpiration,
    scheduleDispatchRetry
};