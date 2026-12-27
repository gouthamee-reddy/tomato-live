const prisma = require("../config/db");

const {
    findNearbyRiders
} = require("./location.service");

const SEARCH_RADIUS_KM = 3;

async function findEligibleRiders(
    latitude,
    longitude,
    excludedRiderIds = []
) {
    const nearbyRiders = await findNearbyRiders(
        latitude,
        longitude,
        SEARCH_RADIUS_KM
    );

    const excluded = new Set(excludedRiderIds);

    const candidates = nearbyRiders.filter(
        rider => !excluded.has(rider.rider_id)
    );

    if (candidates.length === 0) {
        return [];
    }

    const riders = await prisma.rider.findMany({
        where: {
            id: {
                in: candidates.map(rider => rider.rider_id)
            }
        },
        select: {
            id: true,
            isOnline: true,
            capacity: true,
            activeCount: true
        }
    });

    const riderMap = new Map(
        riders.map(rider => [rider.id, rider])
    );

    return candidates
        .filter(candidate => {
            const rider = riderMap.get(candidate.rider_id);

            return rider &&
                rider.isOnline &&
                rider.activeCount < rider.capacity;
        })
        .map(candidate => {
            const rider = riderMap.get(candidate.rider_id);

            return {
                ...candidate,
                capacity: rider.capacity,
                active_count: rider.activeCount,
                available_capacity:
                    rider.capacity - rider.activeCount
            };
        });
}

module.exports = {
    findEligibleRiders
};
