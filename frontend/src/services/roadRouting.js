const EARTH_RADIUS_METERS = 6371000;
const DEGREES_TO_RADIANS = Math.PI / 180;

function isValidPoint(point) {
    return point &&
        Number.isFinite(Number(point.lat)) &&
        Number.isFinite(Number(point.lng)) &&
        Math.abs(Number(point.lat)) <= 90 &&
        Math.abs(Number(point.lng)) <= 180;
}

export function getRoadCoordinates(route) {
    const coordinates = route?.geometry?.coordinates;

    if (!Array.isArray(coordinates) || coordinates.length < 2) {
        return [];
    }

    return coordinates
        .filter(coordinate =>
            Array.isArray(coordinate) &&
            coordinate.length >= 2 &&
            Number.isFinite(Number(coordinate[0])) &&
            Number.isFinite(Number(coordinate[1])) &&
            Math.abs(Number(coordinate[0])) <= 180 &&
            Math.abs(Number(coordinate[1])) <= 90
        )
        .map(([lng, lat]) => ({
            lat: Number(lat),
            lng: Number(lng)
        }));
}

function distanceBetween(first, second) {
    const latitudeDelta =
        (second.lat - first.lat) * DEGREES_TO_RADIANS;
    const longitudeDelta =
        (second.lng - first.lng) * DEGREES_TO_RADIANS;
    const firstLatitude = first.lat * DEGREES_TO_RADIANS;
    const secondLatitude = second.lat * DEGREES_TO_RADIANS;

    const a =
        Math.sin(latitudeDelta / 2) ** 2 +
        Math.cos(firstLatitude) *
        Math.cos(secondLatitude) *
        Math.sin(longitudeDelta / 2) ** 2;

    return 2 * EARTH_RADIUS_METERS * Math.asin(
        Math.sqrt(Math.min(1, a))
    );
}

function projectOnSegment(point, start, end) {
    const latitudeScale =
        DEGREES_TO_RADIANS * EARTH_RADIUS_METERS;
    const longitudeScale =
        latitudeScale * Math.cos(point.lat * DEGREES_TO_RADIANS);

    const startX = (start.lng - point.lng) * longitudeScale;
    const startY = (start.lat - point.lat) * latitudeScale;
    const endX = (end.lng - point.lng) * longitudeScale;
    const endY = (end.lat - point.lat) * latitudeScale;
    const segmentX = endX - startX;
    const segmentY = endY - startY;
    const segmentLengthSquared =
        segmentX * segmentX + segmentY * segmentY;

    const fraction = segmentLengthSquared === 0
        ? 0
        : Math.min(
            1,
            Math.max(
                0,
                -(startX * segmentX + startY * segmentY) /
                    segmentLengthSquared
            )
        );

    const projected = {
        lat: start.lat + (end.lat - start.lat) * fraction,
        lng: start.lng + (end.lng - start.lng) * fraction
    };

    return {
        fraction,
        position: projected,
        distance: distanceBetween(point, projected)
    };
}

export function getRouteProgress(route, point) {
    const coordinates = getRoadCoordinates(route);

    if (coordinates.length < 2 || !isValidPoint(point)) {
        return null;
    }

    let nearest = null;
    let distanceAlong = 0;
    let segmentStartDistance = 0;
    let geometryDistance = 0;

    for (let index = 0; index < coordinates.length - 1; index += 1) {
        const start = coordinates[index];
        const end = coordinates[index + 1];
        const segmentDistance = distanceBetween(start, end);
        const projection = projectOnSegment(point, start, end);

        if (!nearest || projection.distance < nearest.distance) {
            nearest = {
                ...projection,
                index,
                segmentDistance
            };
            segmentStartDistance = geometryDistance;
        }

        geometryDistance += segmentDistance;
    }

    if (!nearest || geometryDistance === 0) {
        return null;
    }

    distanceAlong =
        segmentStartDistance +
        nearest.segmentDistance * nearest.fraction;

    const remainingFraction = Math.max(
        0,
        Math.min(1, 1 - distanceAlong / geometryDistance)
    );

    const start = coordinates[nearest.index];
    const end = coordinates[nearest.index + 1];
    const heading = (
        Math.atan2(
            end.lng - start.lng,
            end.lat - start.lat
        ) / DEGREES_TO_RADIANS + 360
    ) % 360;

    return {
        distance_from_route_m: nearest.distance,
        distance_along_m: distanceAlong,
        geometry_distance_m: geometryDistance,
        remaining_distance_m: Math.max(
            0,
            Number(route.distance_m) * remainingFraction
        ),
        remaining_duration_seconds: Math.max(
            0,
            Number(route.duration_seconds) * remainingFraction
        ),
        projected_position: {
            ...nearest.position,
            heading
        },
        segment_index: nearest.index,
        heading
    };
}

export function getRemainingRoadCoordinates(route, point) {
    const coordinates = getRoadCoordinates(route);
    const progress = getRouteProgress(route, point);

    if (!progress) {
        return coordinates.map(({ lat, lng }) => [lat, lng]);
    }

    return [
        [
            progress.projected_position.lat,
            progress.projected_position.lng
        ],
        ...coordinates
            .slice(progress.segment_index + 1)
            .map(({ lat, lng }) => [lat, lng])
    ];
}

export function getRouteSegmentLengths(route) {
    const coordinates = route?.geometry?.coordinates;

    if (!Array.isArray(coordinates) || coordinates.length < 2) {
        return [];
    }

    return coordinates.slice(0, -1).map((coordinate, index) =>
        distanceBetween(
            {
                lat: Number(coordinate[1]),
                lng: Number(coordinate[0])
            },
            {
                lat: Number(coordinates[index + 1][1]),
                lng: Number(coordinates[index + 1][0])
            }
        )
    );
}

export function advanceAlongRoadRoute(simulation, distanceMeters) {
    const coordinates = simulation.route.geometry.coordinates;
    let remainingDistance = Math.max(0, distanceMeters);
    let segmentIndex = simulation.segmentIndex;
    let segmentProgress = simulation.segmentProgressMeters;
    let iterations = 0;

    while (
        segmentIndex < simulation.segmentLengths.length &&
        iterations < simulation.segmentLengths.length + 1
    ) {
        iterations += 1;
        const segmentLength = simulation.segmentLengths[segmentIndex];

        if (segmentLength <= 0.01) {
            segmentIndex += 1;
            segmentProgress = 0;
            continue;
        }

        const available = segmentLength - segmentProgress;
        const step = Math.min(remainingDistance, available);
        segmentProgress += step;
        remainingDistance -= step;

        if (
            segmentProgress >= segmentLength - 0.01 &&
            remainingDistance >= 0
        ) {
            segmentIndex += 1;
            segmentProgress = 0;
        } else {
            break;
        }
    }

    simulation.segmentIndex = segmentIndex;
    simulation.segmentProgressMeters = segmentProgress;

    if (segmentIndex >= simulation.segmentLengths.length) {
        const [lng, lat] = coordinates[coordinates.length - 1];
        return {
            lat,
            lng,
            complete: true,
            heading: simulation.heading || 0
        };
    }

    const start = coordinates[segmentIndex];
    const end = coordinates[segmentIndex + 1];
    const length = simulation.segmentLengths[segmentIndex];
    const fraction = length === 0
        ? 0
        : segmentProgress / length;

    const heading = (
        Math.atan2(
            end[0] - start[0],
            end[1] - start[1]
        ) / DEGREES_TO_RADIANS + 360
    ) % 360;
    simulation.heading = heading;

    return {
        lat: start[1] + (end[1] - start[1]) * fraction,
        lng: start[0] + (end[0] - start[0]) * fraction,
        complete: false,
        heading
    };
}

export async function fetchOrderRoadRoute(orderId, signal) {
    const { default: api } = await import("./api");
    const response = await api.get(
        `/orders/${orderId}/route`,
        { signal }
    );

    return response.data;
}
