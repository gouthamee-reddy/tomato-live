const redis = require("../config/redis");

const GEO_KEY = "tomato:riders:geo";
const OFFLINE_TIMEOUT = 60;

function lastSeenKey(riderId) {
    return `tomato:rider:${riderId}:last_seen`;
}

async function updateRiderLocation(riderId, latitude, longitude) {

    const timestamp = Date.now();

    const results = await redis.multi()
        .geoadd(GEO_KEY, longitude, latitude, riderId)
        .set(
            lastSeenKey(riderId),
            timestamp.toString(),
            "EX",
            OFFLINE_TIMEOUT
        )
        .exec();

    for (const [error] of results) {
        if (error) {
            throw error;
        }
    }

    return {
        rider_id: riderId,
        lat: latitude,
        lng: longitude,
        last_seen: timestamp
    };
}

async function removeRiderLocation(riderId) {
    const results = await redis.multi()
        .zrem(GEO_KEY, riderId)
        .del(lastSeenKey(riderId))
        .exec();

    for (const [error] of results) {
        if (error) {
            throw error;
        }
    }
}

async function getRiderLocation(riderId) {

    const [position, lastSeen] = await Promise.all([
        redis.geopos(GEO_KEY, riderId),
        redis.get(lastSeenKey(riderId))
    ]);

    if (!position[0] || !lastSeen) {
        return null;
    }

    return {
        rider_id: riderId,
        lng: Number(position[0][0]),
        lat: Number(position[0][1]),
        last_seen: Number(lastSeen)
    };
}

async function findNearbyRiders(latitude, longitude, radiusKm = 3) {

    const candidates = await redis.geosearch(
        GEO_KEY,
        "FROMLONLAT",
        longitude,
        latitude,
        "BYRADIUS",
        radiusKm,
        "km",
        "ASC",
        "WITHDIST"
    );

    if (candidates.length === 0) {
        return [];
    }

    const keys = candidates.map(
        candidate => lastSeenKey(candidate[0])
    );

    const lastSeenValues = await redis.mget(...keys);

    return candidates
        .map(([riderId, distance], index) => ({
            rider_id: riderId,
            distance_km: Number(distance),
            last_seen: lastSeenValues[index]
        }))
        .filter(rider => rider.last_seen !== null)
        .map(rider => ({
            ...rider,
            last_seen: Number(rider.last_seen)
        }));
}

module.exports = {
    updateRiderLocation,
    removeRiderLocation,
    getRiderLocation,
    findNearbyRiders
};
