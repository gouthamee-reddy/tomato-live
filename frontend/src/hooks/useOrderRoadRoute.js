import { useEffect, useMemo, useRef, useState } from "react";

import {
    fetchOrderRoadRoute,
    getRouteProgress
} from "../services/roadRouting";

const RECALCULATE_DISTANCE_METERS = 120;

export default function useOrderRoadRoute({
    orderId,
    status,
    riderLocation,
    enabled = true
}) {
    const [route, setRoute] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [retryCount, setRetryCount] = useState(0);

    const routeRef = useRef(null);
    const requestRef = useRef(null);
    const failedDestinationRef = useRef(null);
    const mountedRef = useRef(false);

    const destinationType = status === "READY"
        ? "RESTAURANT"
        : status === "PICKED_UP"
            ? "CUSTOMER"
            : null;
    const latitude = Number(riderLocation?.lat);
    const longitude = Number(riderLocation?.lng);
    const hasLocation =
        Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        Math.abs(latitude) <= 90 &&
        Math.abs(longitude) <= 180;

    useEffect(() => {
        if (!enabled || !orderId || !destinationType) {
            requestRef.current?.controller.abort();
            requestRef.current = null;
            routeRef.current = null;
            return;
        }

        if (!hasLocation) {
            return;
        }

        const point = { lat: latitude, lng: longitude };
        const currentRoute = routeRef.current;
        const routeMatchesOrder =
            currentRoute?.order_id === orderId &&
            currentRoute?.destination_type === destinationType;

        if (routeMatchesOrder) {
            const progress = getRouteProgress(
                currentRoute.route,
                point
            );

            if (
                progress &&
                progress.distance_from_route_m <=
                    RECALCULATE_DISTANCE_METERS
            ) {
                return;
            }
        }

        if (
            failedDestinationRef.current ===
                `${orderId}:${destinationType}`
        ) {
            return;
        }

        if (
            requestRef.current?.orderId === orderId &&
            requestRef.current?.destinationType === destinationType
        ) {
            return;
        }

        requestRef.current?.controller.abort();

        const controller = new AbortController();
        const request = {
            orderId,
            destinationType,
            controller
        };
        requestRef.current = request;

        setLoading(true);
        setError("");

        fetchOrderRoadRoute(orderId, controller.signal)
            .then(data => {
                if (
                    controller.signal.aborted ||
                    requestRef.current !== request
                ) {
                    return;
                }

                if (data.destination_type !== destinationType) {
                    return;
                }

                const nextRoute = {
                    ...data,
                    order_id: orderId,
                    route_key: `${orderId}:${destinationType}:${Date.now()}`
                };

                routeRef.current = nextRoute;
                failedDestinationRef.current = null;
                setRoute(nextRoute);
            })
            .catch(routeError => {
                if (controller.signal.aborted) {
                    return;
                }

                failedDestinationRef.current =
                    `${orderId}:${destinationType}`;
                setError(
                    routeError.response?.data?.error?.message ||
                    "Road routing is unavailable. Retry the route request."
                );
            })
            .finally(() => {
                if (requestRef.current === request) {
                    requestRef.current = null;
                }

                if (!requestRef.current && mountedRef.current) {
                    setLoading(false);
                }
            });
    }, [
        destinationType,
        enabled,
        hasLocation,
        latitude,
        longitude,
        orderId,
        retryCount
    ]);

    useEffect(() => {
        mountedRef.current = true;

        return () => {
            mountedRef.current = false;
            requestRef.current?.controller.abort();
            requestRef.current = null;
        };
    }, []);

    const activeRoute =
        route?.order_id === orderId &&
        route?.destination_type === destinationType
            ? route
            : null;

    const routeForDisplay = useMemo(
        () => activeRoute
            ? {
                ...activeRoute.route,
                route_key: activeRoute.route_key,
                destination_type: activeRoute.destination_type
            }
            : null,
        [activeRoute]
    );

    const riderLatitude = riderLocation?.lat;
    const riderLongitude = riderLocation?.lng;
    const metrics = useMemo(
        () => getRouteProgress(routeForDisplay, {
            lat: riderLatitude,
            lng: riderLongitude
        }),
        [routeForDisplay, riderLatitude, riderLongitude]
    );

    function retry() {
        failedDestinationRef.current = null;
        setRetryCount(value => value + 1);
    }

    return {
        route: routeForDisplay,
        metrics,
        loading,
        error,
        retry
    };
}
