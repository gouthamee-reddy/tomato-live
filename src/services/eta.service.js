const EARTH_RADIUS_KM = 6371;
const AVERAGE_SPEED_KMH = 25;
const PICKUP_BUFFER_MINUTES = 3;
const ROAD_DISTANCE_FACTOR = 1.3;

function toRadians(degrees) {
    return degrees * Math.PI / 180;
}

function calculateDistance(lat1, lng1, lat2, lng2) {

    const dLat = toRadians(lat2 - lat1);
    const dLng = toRadians(lng2 - lng1);

    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRadians(lat1)) *
        Math.cos(toRadians(lat2)) *
        Math.sin(dLng / 2) ** 2;

    const c = 2 * Math.asin(
        Math.sqrt(Math.min(1, a))
    );

    return EARTH_RADIUS_KM * c;
}

function calculateETA(order, riderLocation) {

    if (order.status === "DELIVERED") {
        return 0;
    }

    if (
        order.status === "CANCELLED" ||
        !riderLocation ||
        !order.riderId
    ) {
        return null;
    }

    let distance;
    let pickupBuffer = 0;

    if (order.status === "READY") {

        const distanceToRestaurant = calculateDistance(
            riderLocation.lat,
            riderLocation.lng,
            order.restaurant.latitude,
            order.restaurant.longitude
        );

        const distanceToCustomer = calculateDistance(
            order.restaurant.latitude,
            order.restaurant.longitude,
            order.deliveryLatitude,
            order.deliveryLongitude
        );

        distance =
            distanceToRestaurant + distanceToCustomer;

        pickupBuffer = PICKUP_BUFFER_MINUTES;

    } else if (order.status === "PICKED_UP") {

        distance = calculateDistance(
            riderLocation.lat,
            riderLocation.lng,
            order.deliveryLatitude,
            order.deliveryLongitude
        );

    } else {

        return null;
    }

    const estimatedRoadDistance =
        distance * ROAD_DISTANCE_FACTOR;

    const travelMinutes =
        (estimatedRoadDistance / AVERAGE_SPEED_KMH) * 60;

    return Math.ceil(travelMinutes + pickupBuffer);
}

function calculatePickupETA(order, riderLocation) {

    if (
        order.status !== "READY" ||
        !riderLocation ||
        !order.riderId
    ) {
        return null;
    }

    const distanceToRestaurant = calculateDistance(
        riderLocation.lat,
        riderLocation.lng,
        order.restaurant.latitude,
        order.restaurant.longitude
    );

    const estimatedDistance =
        distanceToRestaurant * ROAD_DISTANCE_FACTOR;

    return Math.ceil(
        (estimatedDistance / AVERAGE_SPEED_KMH) * 60
    );
}

module.exports = {
    calculateDistance,
    calculateETA,
    calculatePickupETA
};
