
import { useEffect, useState } from "react";

import { fetchEventSource } from "@microsoft/fetch-event-source";

import {
    Clock, Bike, MapPin, Wifi,
    WifiOff, X, CheckCircle
} from "lucide-react";

import RoadMap from "./RoadMap";
import useOrderRoadRoute from "../hooks/useOrderRoadRoute";
import useRoadInterpolatedLocation from "../hooks/useRoadInterpolatedLocation";

const API_URL = (
    import.meta.env.VITE_API_URL ||
    "http://localhost:3000/api"
).replace(/\/$/, "");

const STATUS_LABELS = {
    PLACED: "Order placed",
    ACCEPTED: "Preparing your food",
    READY: "Ready for pickup",
    PICKED_UP: "On the way",
    DELIVERED: "Delivered",
    CANCELLED: "Cancelled"
};

const STEPS = [
    "PLACED",
    "ACCEPTED",
    "READY",
    "PICKED_UP",
    "DELIVERED"
];

export default function LiveTracking({
    order,
    restaurant,
    onClose,
    audience = "customer"
}) {
    const [status, setStatus] = useState(order.status);
    const [riderId, setRiderId] = useState(order.rider_id);
    const [riderLocation, setRiderLocation] = useState(null);
    const [eta, setEta] = useState(null);
    const [pickupEta, setPickupEta] = useState(null);
    const [connection, setConnection] = useState("Connecting");
    const [lastUpdate, setLastUpdate] = useState(null);
    const [clock, setClock] = useState(0);
    const [error, setError] = useState("");

    useEffect(() => {
        const controller = new AbortController();
        const token = localStorage.getItem("tomato_token");

        if (!token) {
            setError("Please log in again.");
            setConnection("Disconnected");
            return;
        }

        let stopped = false;

        async function connect() {
            try {
                await fetchEventSource(
                    `${API_URL}/orders/${order.id}/track`,
                    {
                        method: "GET",

                        headers: {
                            Authorization: `Bearer ${token}`,
                            Accept: "text/event-stream"
                        },

                        signal: controller.signal,
                        openWhenHidden: true,

                        async onopen(response) {
                            if (
                                response.ok &&
                                response.headers
                                    .get("content-type")
                                    ?.includes("text/event-stream")
                            ) {
                                setConnection("Connected");
                                setError("");
                                return;
                            }

                            if (
                                response.status >= 400 &&
                                response.status < 500 &&
                                response.status !== 429
                            ) {
                                stopped = true;
                            }

                            throw new Error(
                                `Tracking connection failed (${response.status})`
                            );
                        },

                        onmessage(message) {
                            if (!message.data) return;

                            let event;

                            try {
                                event = JSON.parse(message.data);
                            } catch {
                                return;
                            }

                            if (event.order_id !== order.id) return;

                            const data = event.data || {};

                            setLastUpdate(
                                new Date(event.timestamp || Date.now())
                            );

                            switch (event.type) {
                                case "ORDER_SNAPSHOT":
                                    setStatus(data.order.status);
                                    setRiderId(data.order.rider_id);
                                    setRiderLocation(
                                        data.rider_location || null
                                    );
                                    setEta(data.eta_minutes ?? null);
                                    setPickupEta(
                                        data.eta_to_restaurant_minutes ?? null
                                    );
                                    break;

                                case "RIDER_ASSIGNED":
                                    setRiderId(data.rider_id);
                                    setStatus(data.status);
                                    break;

                                case "RIDER_LOCATION":
                                    setRiderLocation({
                                        lat: data.lat,
                                        lng: data.lng,
                                        last_seen:
                                            data.last_seen ??
                                            Date.parse(event.timestamp)
                                    });
                                    setEta(data.eta_minutes ?? null);
                                    setPickupEta(
                                        data.eta_to_restaurant_minutes ?? null
                                    );
                                    break;

                                case "ORDER_STATUS_UPDATED":
                                    setStatus(data.status);

                                    if (data.status !== "READY") {
                                        setPickupEta(null);
                                    }

                                    if (
                                        ["DELIVERED", "CANCELLED"]
                                            .includes(data.status)
                                    ) {
                                        setEta(null);
                                        setPickupEta(null);
                                        setRiderLocation(null);
                                        setConnection("Completed");
                                        stopped = true;
                                        controller.abort();
                                    }

                                    break;

                                default:
                                    break;
                            }

                            if (
                                event.type === "ORDER_SNAPSHOT" &&
                                ["DELIVERED", "CANCELLED"]
                                    .includes(data.order.status)
                            ) {
                                setEta(null);
                                setPickupEta(null);
                                setRiderLocation(null);
                                setConnection("Completed");
                                stopped = true;
                                controller.abort();
                            }
                        },

                        onclose() {
                            if (!stopped) {
                                throw new Error(
                                    "Tracking stream closed"
                                );
                            }
                        },

                        onerror(err) {
                            if (stopped) throw err;

                            setConnection("Reconnecting");
                            setError(
                                "Connection interrupted. Retrying..."
                            );

                            return 3000;
                        }
                    }
                );
            } catch (err) {
                if (!controller.signal.aborted) {
                    setConnection("Disconnected");
                    setError(err.message);
                }
            }
        }

        connect();

        return () => {
            stopped = true;
            controller.abort();
        };
    }, [order.id]);

    const currentStep = STEPS.indexOf(status);

    const finished = ["DELIVERED", "CANCELLED"].includes(status);
    const {
        route: roadRoute,
        metrics: routeMetrics,
        loading: routeLoading,
        error: routeError,
        retry: retryRoute
    } = useOrderRoadRoute({
        orderId: order.id,
        status,
        riderLocation,
        enabled: Boolean(riderId) &&
            !finished &&
            !(audience === "restaurant" && status === "PICKED_UP")
    });
    const animatedLocation = useRoadInterpolatedLocation(
        roadRoute,
        riderLocation
    );

    const riderPosition = animatedLocation
        ? [animatedLocation.lat, animatedLocation.lng]
        : null;
    const estimatedRouteMinutes = routeMetrics
        ? Math.ceil(routeMetrics.remaining_duration_seconds / 60)
        : null;
    const estimatedRoadDistance = routeMetrics
        ? (routeMetrics.remaining_distance_m / 1000).toFixed(1)
        : null;

    const locationLastSeen = riderLocation?.last_seen == null
        ? null
        : Number(riderLocation.last_seen);
    const hasLocationTimestamp =
        locationLastSeen !== null &&
        Number.isFinite(locationLastSeen);
    const locationIsStale =
        audience === "restaurant" &&
        riderPosition !== null &&
        hasLocationTimestamp &&
        clock - locationLastSeen >= 60000;

    useEffect(() => {
        if (audience !== "restaurant" || finished) {
            return undefined;
        }

        const timer = setInterval(() => {
            setClock(Date.now());
        }, 15000);

        return () => clearInterval(timer);
    }, [audience, finished]);

    return (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">

            <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[95vh] overflow-y-auto">

                <div className="p-5 border-b flex justify-between items-center">
                    <div>
                        <h2 className="text-2xl font-bold">
                            {audience === "restaurant"
                                ? "Live Rider Tracking"
                                : "Live Order Tracking"}
                        </h2>

                        <p className="text-sm text-gray-500">
                            Order #{order.id.slice(0, 8)}
                        </p>
                    </div>

                    <button
                        onClick={onClose}
                        aria-label="Close tracking"
                        className="p-2 hover:bg-gray-100 rounded-full"
                    >
                        <X size={24} />
                    </button>
                </div>

                <div className="p-5 space-y-5">

                    <div className={`grid sm:grid-cols-2 ${
                        audience === "restaurant" ||
                        (audience === "customer" && status === "READY")
                            ? "lg:grid-cols-4"
                            : "lg:grid-cols-3"
                    } gap-3`}>

                        <div className="bg-orange-50 p-4 rounded-xl">
                            {audience === "restaurant" ? (
                                <MapPin className="text-orange-600 mb-2" />
                            ) : (
                                <Clock className="text-orange-600 mb-2" />
                            )}

                            <p className="text-sm text-gray-500">
                                {status === "READY"
                                    ? "Estimated arrival at restaurant"
                                    : "Estimated arrival"}
                            </p>

                            <h3 className="text-2xl font-bold">
                                {finished
                                    ? status === "DELIVERED"
                                        ? "Delivered"
                                        : "Stopped"
                                    : status === "READY"
                                        ? estimatedRouteMinutes !== null
                                            ? `${estimatedRouteMinutes} min`
                                            : pickupEta !== null
                                                ? `~${pickupEta} min`
                                                : "Unavailable"
                                        : status === "PICKED_UP"
                                            ? estimatedRouteMinutes !== null
                                                ? `${estimatedRouteMinutes} min`
                                                : eta !== null
                                                    ? `~${eta} min`
                                                    : "Unavailable"
                                            : "Pending"}
                            </h3>

                            {(estimatedRouteMinutes !== null ||
                             (status === "READY" && pickupEta !== null) ||
                             (status === "PICKED_UP" && eta !== null)) && (
                                <p className="text-xs text-gray-500 mt-1">
                                    {roadRoute
                                        ? "Road-route estimate; no live traffic data."
                                        : "Approximate distance-based fallback."}
                                </p>
                            )}
                        </div>

                        {audience === "customer" &&
                         status === "READY" && (
                            <div className="bg-indigo-50 p-4 rounded-xl">
                                <Clock className="text-indigo-600 mb-2" />
                                <p className="text-sm text-gray-500">
                                    Final delivery estimate
                                </p>
                                <h3 className="text-2xl font-bold">
                                    {eta !== null
                                        ? `~${eta} min`
                                        : "Unavailable"}
                                </h3>
                                <p className="text-xs text-gray-500 mt-1">
                                    Distance-based estimate; no live traffic data.
                                </p>
                            </div>
                        )}

                        <div className="bg-blue-50 p-4 rounded-xl">
                            <Bike className="text-blue-600 mb-2" />

                            <p className="text-sm text-gray-500">
                                Order status
                            </p>

                            <h3 className="font-bold">
                                {STATUS_LABELS[status] || status}
                            </h3>

                            <p className="text-xs text-gray-500 mt-1">
                                {riderId
                                    ? "Rider assigned"
                                    : "Awaiting rider"}
                            </p>
                        </div>

                        {audience === "restaurant" && (
                            <div className="bg-purple-50 p-4 rounded-xl">
                                <Bike className="text-purple-600 mb-2" />

                                <p className="text-sm text-gray-500">
                                    Assigned rider
                                </p>

                                <h3 className="font-bold">
                                    {order.rider_name ||
                                        (riderId
                                            ? "Rider assigned"
                                            : "Not assigned")}
                                </h3>

                                <p className="text-xs text-gray-600 mt-1">
                                    {status === "PICKED_UP"
                                        ? "Order picked up"
                                        : riderId
                                            ? "Assigned — awaiting pickup"
                                            : "Waiting for assignment"}
                                </p>
                            </div>
                        )}

                        <div className="bg-green-50 p-4 rounded-xl">

                            {connection === "Connected" ? (
                                <Wifi className="text-green-600 mb-2" />
                            ) : finished ? (
                                <CheckCircle className="text-green-600 mb-2" />
                            ) : (
                                <WifiOff className="text-gray-500 mb-2" />
                            )}

                            <p className="text-sm text-gray-500">
                                Tracking connection
                            </p>

                            <h3 className="font-bold">
                                {connection}
                            </h3>

                            {audience === "restaurant" ? (
                                <>
                                    <p className={`text-xs mt-1 ${
                                        locationIsStale
                                            ? "text-orange-700"
                                            : riderLocation
                                                ? "text-green-700"
                                                : "text-gray-500"
                                    }`}>
                                        {locationIsStale
                                            ? "Location is stale"
                                            : riderPosition
                                                ? "Location is live"
                                                : riderId
                                                    ? "Waiting for rider location"
                                                    : "Awaiting rider assignment"}
                                    </p>

                                    {hasLocationTimestamp && (
                                        <p className="text-xs text-gray-500 mt-1">
                                            Last location update{" "}
                                            {new Date(
                                                locationLastSeen
                                            ).toLocaleString()}
                                        </p>
                                    )}
                                </>
                            ) : lastUpdate && (
                                <p className="text-xs text-gray-500 mt-1">
                                    Updated {lastUpdate.toLocaleTimeString()}
                                </p>
                            )}
                        </div>
                    </div>

                    {error && (
                        <div className="bg-orange-50 text-orange-700 p-3 rounded-xl text-sm">
                            {error}
                        </div>
                    )}

                    {routeLoading && (
                        <p className="text-sm text-gray-500">
                            Loading the street route...
                        </p>
                    )}

                    {routeError && (
                        <div className="flex flex-wrap items-center justify-between gap-3 bg-orange-50 text-orange-800 p-3 rounded-xl text-sm">
                            <span>
                                {roadRoute
                                    ? "Route refresh unavailable. Showing the last road route."
                                    : routeError}
                            </span>
                            <button
                                type="button"
                                onClick={retryRoute}
                                className="rounded-lg border border-orange-300 px-3 py-1.5 font-semibold hover:bg-orange-100"
                            >
                                Retry route
                            </button>
                        </div>
                    )}

                    {roadRoute && routeMetrics && (
                        <p className="text-sm text-gray-600">
                            Road route: {estimatedRoadDistance} km remaining
                            {estimatedRouteMinutes !== null
                                ? ` · approximately ${estimatedRouteMinutes} min`
                                : ""}
                        </p>
                    )}

                    <RoadMap
                        restaurant={restaurant}
                        customer={{
                            lat: order.delivery_lat,
                            lng: order.delivery_lng
                        }}
                        rider={animatedLocation
                            ? {
                                ...animatedLocation,
                                name: order.rider_name
                            }
                            : null}
                        route={roadRoute}
                        showCustomer={audience === "customer"}
                    />

                    {audience === "restaurant" &&
                     (!riderPosition || locationIsStale) && (
                        <div className="bg-orange-50 text-orange-800 p-3 rounded-xl text-sm">
                            {!riderId
                                ? "This order is waiting for rider assignment."
                                : !riderPosition
                                    ? "Rider location is temporarily unavailable."
                                    : "Rider location has not updated recently."}
                        </div>
                    )}

                    <div className="flex flex-wrap gap-5 text-sm text-gray-600">
                        <span>🍽️ Restaurant</span>
                        <span>🛵 Rider</span>
                        {audience !== "restaurant" && (
                            <span>🏠 Delivery location</span>
                        )}
                    </div>

                    <p className="text-xs text-gray-400">
                        The solid line follows road geometry.
                        ETA is an estimate and is not traffic-aware.
                    </p>

                    <div className="border rounded-xl p-5">

                        <h3 className="font-bold mb-5">
                            Delivery Progress
                        </h3>

                        {status === "CANCELLED" ? (
                            <p className="text-red-600">
                                This order was cancelled.
                            </p>
                        ) : (
                            <div className="space-y-4">

                                {STEPS.map((step, index) => (
                                    <div
                                        key={step}
                                        className="flex items-center gap-3"
                                    >
                                        <div className={`rounded-full p-2 ${
                                            index <= currentStep
                                                ? "bg-green-100 text-green-600"
                                                : "bg-gray-100 text-gray-400"
                                        }`}>
                                            {index <= currentStep
                                                ? <CheckCircle size={18} />
                                                : <Clock size={18} />}
                                        </div>

                                        <span className={
                                            index <= currentStep
                                                ? "font-semibold"
                                                : "text-gray-400"
                                        }>
                                            {STATUS_LABELS[step]}
                                        </span>

                                        {index === currentStep && (
                                            <span className="text-xs text-green-600 ml-auto">
                                                Current
                                            </span>
                                        )}
                                    </div>
                                ))}

                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
