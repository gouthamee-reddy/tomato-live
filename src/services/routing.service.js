const ROUTING_BASE_URL = (
    process.env.ROUTING_SERVICE_URL ||
    "https://router.project-osrm.org"
).replace(/\/+$/, "");

const configuredTimeout = Number(process.env.ROUTING_TIMEOUT_MS);
const REQUEST_TIMEOUT_MS = Number.isFinite(configuredTimeout) &&
    configuredTimeout > 0
    ? Math.min(configuredTimeout, 60000)
    : 8000;

const CACHE_TTL_MS = 30000;
const MAX_CACHE_ENTRIES = 300;
const routeCache = new Map();

function routingError(code, message) {
    const error = new Error(message);
    error.code = code;
    return error;
}

function validCoordinate(point) {
    return point &&
        Number.isFinite(point.lat) &&
        Number.isFinite(point.lng) &&
        Math.abs(point.lat) <= 90 &&
        Math.abs(point.lng) <= 180;
}

function cacheCoordinate(value) {
    return Number(value).toFixed(4);
}

function routeCacheKey(start, destination) {
    return [
        cacheCoordinate(start.lat),
        cacheCoordinate(start.lng),
        cacheCoordinate(destination.lat),
        cacheCoordinate(destination.lng)
    ].join(":");
}

function validGeometry(geometry) {
    return geometry?.type === "LineString" &&
        Array.isArray(geometry.coordinates) &&
        geometry.coordinates.length >= 2 &&
        geometry.coordinates.every(coordinate =>
            Array.isArray(coordinate) &&
            coordinate.length >= 2 &&
            Number.isFinite(coordinate[0]) &&
            Number.isFinite(coordinate[1]) &&
            Math.abs(coordinate[0]) <= 180 &&
            Math.abs(coordinate[1]) <= 90
        );
}

async function requestRoadRoute(start, destination) {
    if (typeof fetch !== "function") {
        throw routingError(
            "ROUTING_UNAVAILABLE",
            "Road routing requires a Node.js runtime with fetch support."
        );
    }

    const coordinates = [
        `${start.lng},${start.lat}`,
        `${destination.lng},${destination.lat}`
    ].join(";");

    const query = new URLSearchParams({
        overview: "full",
        geometries: "geojson",
        steps: "false"
    });

    const url =
        `${ROUTING_BASE_URL}/route/v1/driving/${coordinates}?${query}`;

    const controller = new AbortController();
    const timeout = setTimeout(
        () => controller.abort(),
        REQUEST_TIMEOUT_MS
    );

    try {
        const response = await fetch(url, {
            signal: controller.signal,
            headers: {
                Accept: "application/json"
            }
        });

        if (!response.ok) {
            throw routingError(
                "ROUTING_UNAVAILABLE",
                "The road routing service returned an error."
            );
        }

        const payload = await response.json();
        const route = payload.routes?.[0];

        if (payload.code !== "Ok" || !route) {
            throw routingError(
                "ROUTE_NOT_FOUND",
                "No road route is available for this order."
            );
        }

        if (
            !validGeometry(route.geometry) ||
            !Number.isFinite(route.distance) ||
            !Number.isFinite(route.duration) ||
            route.distance < 0 ||
            route.duration < 0
        ) {
            throw routingError(
                "ROUTING_INVALID_RESPONSE",
                "The road routing service returned invalid route data."
            );
        }

        return {
            geometry: route.geometry,
            distance_m: route.distance,
            duration_seconds: route.duration,
            provider: "OSRM"
        };
    } catch (error) {
        if (error.code) {
            throw error;
        }

        if (controller.signal.aborted) {
            throw routingError(
                "ROUTING_TIMEOUT",
                "The road routing request timed out."
            );
        }

        throw routingError(
            "ROUTING_UNAVAILABLE",
            "The road routing service is temporarily unavailable."
        );
    } finally {
        clearTimeout(timeout);
    }
}

async function getRoadRoute(start, destination) {
    if (!validCoordinate(start) || !validCoordinate(destination)) {
        throw routingError(
            "INVALID_COORDINATES",
            "Valid route coordinates are required."
        );
    }

    const key = routeCacheKey(start, destination);
    const now = Date.now();
    const cached = routeCache.get(key);

    if (cached && cached.expiresAt > now) {
        routeCache.delete(key);
        routeCache.set(key, cached);
        return cached.promise;
    }

    if (cached) {
        routeCache.delete(key);
    }

    const promise = requestRoadRoute(start, destination);
    routeCache.set(key, {
        expiresAt: now + CACHE_TTL_MS,
        promise
    });

    while (routeCache.size > MAX_CACHE_ENTRIES) {
        routeCache.delete(routeCache.keys().next().value);
    }

    try {
        return await promise;
    } catch (error) {
        if (routeCache.get(key)?.promise === promise) {
            routeCache.delete(key);
        }

        throw error;
    }
}

module.exports = {
    getRoadRoute
};
