import { useEffect, useRef, useState } from "react";

import { getRouteProgress } from "../services/roadRouting";

export default function useRoadInterpolatedLocation(route, location) {
    const [position, setPosition] = useState(null);
    const positionRef = useRef(null);
    const progressRef = useRef(null);
    const routeKeyRef = useRef(null);
    const frameRef = useRef(null);

    function updatePosition(nextPosition) {
        positionRef.current = nextPosition;
        setPosition(nextPosition);
    }

    useEffect(() => {
        if (frameRef.current !== null) {
            cancelAnimationFrame(frameRef.current);
            frameRef.current = null;
        }

        if (!location) {
            progressRef.current = null;
            routeKeyRef.current = route?.route_key || null;
            frameRef.current = requestAnimationFrame(() => {
                updatePosition(null);
                frameRef.current = null;
            });
            return undefined;
        }

        const point = {
            lat: Number(location.lat),
            lng: Number(location.lng)
        };

        if (!route) {
            progressRef.current = null;
            routeKeyRef.current = null;
            frameRef.current = requestAnimationFrame(() => {
                updatePosition(point);
                frameRef.current = null;
            });
            return undefined;
        }

        const target = getRouteProgress(route, point);

        if (!target) {
            frameRef.current = requestAnimationFrame(() => {
                updatePosition(point);
                frameRef.current = null;
            });
            return undefined;
        }

        const routeChanged = routeKeyRef.current !== route.route_key;
        routeKeyRef.current = route.route_key;

        const currentProgress = routeChanged
            ? null
            : progressRef.current ??
                getRouteProgress(
                    route,
                    positionRef.current
                )?.distance_along_m;

        if (
            currentProgress === null ||
            currentProgress === undefined ||
            !Number.isFinite(currentProgress) ||
            currentProgress > target.distance_along_m + 20
        ) {
            progressRef.current = target.distance_along_m;
            frameRef.current = requestAnimationFrame(() => {
                updatePosition(target.projected_position);
                frameRef.current = null;
            });
            return () => {
                if (frameRef.current !== null) {
                    cancelAnimationFrame(frameRef.current);
                    frameRef.current = null;
                }
            };
        }

        const from = currentProgress;
        const to = target.distance_along_m;
        const startedAt = performance.now();
        const animationDuration = 4500;

        function animate(now) {
            const fraction = Math.min(
                1,
                (now - startedAt) / animationDuration
            );
            const distance =
                from + (to - from) * fraction;
            const coordinates = route.geometry.coordinates;

            if (fraction >= 1) {
                progressRef.current = to;
                updatePosition(target.projected_position);
                frameRef.current = null;
                return;
            }

            let travelled = 0;
            let positionAtDistance = target.projected_position;

            for (
                let index = 0;
                index < coordinates.length - 1;
                index += 1
            ) {
                const start = {
                    lat: Number(coordinates[index][1]),
                    lng: Number(coordinates[index][0])
                };
                const end = {
                    lat: Number(coordinates[index + 1][1]),
                    lng: Number(coordinates[index + 1][0])
                };
                const latDelta =
                    (end.lat - start.lat) * Math.PI / 180 * 6371000;
                const lngDelta =
                    (end.lng - start.lng) * Math.PI / 180 *
                    6371000 * Math.cos(start.lat * Math.PI / 180);
                const segmentLength = Math.hypot(latDelta, lngDelta);

                if (travelled + segmentLength >= distance) {
                    const segmentFraction = segmentLength === 0
                        ? 0
                        : (distance - travelled) / segmentLength;

                    positionAtDistance = {
                        lat: start.lat +
                            (end.lat - start.lat) * segmentFraction,
                        lng: start.lng +
                            (end.lng - start.lng) * segmentFraction,
                        heading: (
                            Math.atan2(
                                end.lng - start.lng,
                                end.lat - start.lat
                            ) * 180 / Math.PI + 360
                        ) % 360
                    };
                    break;
                }

                travelled += segmentLength;
            }

            updatePosition(positionAtDistance);

            frameRef.current = requestAnimationFrame(animate);
        }

        frameRef.current = requestAnimationFrame(animate);

        return () => {
            if (frameRef.current !== null) {
                cancelAnimationFrame(frameRef.current);
                frameRef.current = null;
            }
        };
    }, [
        location,
        route
    ]);

    useEffect(() => () => {
        if (frameRef.current !== null) {
            cancelAnimationFrame(frameRef.current);
        }
    }, []);

    return position;
}
