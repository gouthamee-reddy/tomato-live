const prisma = require("../config/db");
const redis = require("../config/redis");

async function getRiderIdByUserId(userId) {

    const cacheKey = `tomato:user:${userId}:rider_id`;

    const cachedRiderId = await redis.get(cacheKey);

    if (cachedRiderId) {
        return cachedRiderId;
    }

    const rider = await prisma.rider.findUnique({
        where: {
            userId
        },
        select: {
            id: true
        }
    });

    if (!rider) {
        return null;
    }

    await redis.set(cacheKey, rider.id, "EX", 300);

    return rider.id;
}

module.exports = {
    getRiderIdByUserId
};