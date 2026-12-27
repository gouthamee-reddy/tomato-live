
import { useEffect, useState } from "react";
import {
    MapContainer,
    TileLayer,
    Marker,
    Popup,
    Polyline,
    useMap
} from "react-leaflet";

import L from "leaflet";
import "leaflet/dist/leaflet.css";

import { fetchEventSource } from "@microsoft/fetch-event-source";

import {
    Clock, Bike, MapPin, Wifi,
    WifiOff, X, CheckCircle
} from "lucide-react";

const API_URL = (
    import.meta.env.VITE_API_URL ||
    "http://localhost:3000/api"
).replace(/\/$/, "");

function createIcon(emoji, color) {
    return L.divIcon({
        className: "",
        html: `
            <div style="
                background: ${color};
                width: 42px;
                height: 42px;
                border-radius: 50%;
                border: 3px solid white;
                box-shadow: 0 3px 10px #0004;
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 22px;
            ">
                ${emoji}
            </div>
        `,
        iconSize: [42, 42],
        iconAnchor: [21, 21],
        popupAnchor: [0, -22]
    });
}

const restaurantIcon = createIcon("🍽️", "#dc2626");
const customerIcon = createIcon("🏠", "#2563eb");
const riderIcon = createIcon("🛵", "#16a34a");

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

function getPosition(lat, lng) {
    if (lat == null || lng == null) return null;

    const a = Number(lat);
    const b = Number(lng);

    return Number.isFinite(a) &&
        Number.isFinite(b) &&
        Math.abs(a) <= 90 &&
        Math.abs(b) <= 180
        ? [a, b]
        : null;
}

function FitMap({ positions }) {
    const map = useMap();
    const key = JSON.stringify(positions);

    useEffect(() => {
        const points = JSON.parse(key);

        map.invalidateSize();

        if (points.length > 1) {
            map.fitBounds(points, {
                padding: [45, 45],
                maxZoom: 16
            });
        } else if (points.length === 1) {
            map.setView(points[0], 15);
        }
    }, [map, key]);

    return null;
}

export default function LiveTracking({
    order,
    restaurant,
    onClose
}) {
    const [status, setStatus] = useState(order.status);
    const [riderId, setRiderId] = useState(order.rider_id);
    const [riderLocation, setRiderLocation] = useState(null);
    const [eta, setEta] = useState(null);
    const [connection, setConnection] = useState("Connecting");
    const [lastUpdate, setLastUpdate] = useState(null);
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

                            setLastUpdate(new Date());

                            switch (event.type) {
                                case "ORDER_SNAPSHOT":
                                    setStatus(data.order.status);
                                    setRiderId(data.order.rider_id);
                                    setRiderLocation(
                                        data.rider_location || null
                                    );
                                    setEta(data.eta_minutes ?? null);
                                    break;

                                case "RIDER_ASSIGNED":
                                    setRiderId(data.rider_id);
                                    setStatus(data.status);
                                    break;

                                case "RIDER_LOCATION":
                                    setRiderLocation({
                                        lat: data.lat,
                                        lng: data.lng
                                    });
                                    setEta(data.eta_minutes ?? null);
                                    break;

                                case "ORDER_STATUS_UPDATED":
                                    setStatus(data.status);

                                    if (
                                        ["DELIVERED", "CANCELLED"]
                                            .includes(data.status)
                                    ) {
                                        setEta(null);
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

    const restaurantPosition = getPosition(
        restaurant?.latitude,
        restaurant?.longitude
    );

    const customerPosition = getPosition(
        order.delivery_lat,
        order.delivery_lng
    );

    const riderPosition = getPosition(
        riderLocation?.lat,
        riderLocation?.lng
    );

    const positions = [
        restaurantPosition,
        customerPosition,
        riderPosition
    ].filter(Boolean);

    const targetPosition =
        status === "PICKED_UP"
            ? customerPosition
            : restaurantPosition;

    const currentStep = STEPS.indexOf(status);

    const finished = ["DELIVERED", "CANCELLED"].includes(status);

    return (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">

            <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[95vh] overflow-y-auto">

                <div className="p-5 border-b flex justify-between items-center">
                    <div>
                        <h2 className="text-2xl font-bold">
                            Live Order Tracking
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

                    <div className="grid sm:grid-cols-3 gap-3">

                        <div className="bg-orange-50 p-4 rounded-xl">
                            <Clock className="text-orange-600 mb-2" />

                            <p className="text-sm text-gray-500">
                                Estimated arrival
                            </p>

                            <h3 className="text-2xl font-bold">
                                {status === "DELIVERED"
                                    ? "Delivered"
                                    : eta !== null
                                        ? `${eta} min`
                                        : "Pending"}
                            </h3>
                        </div>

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

                            {lastUpdate && (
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

                    {positions.length > 0 ? (
                        <div className="rounded-xl overflow-hidden border relative z-0">

                            <MapContainer
                                center={positions[0]}
                                zoom={14}
                                style={{
                                    height: "380px",
                                    width: "100%"
                                }}
                            >
                                <TileLayer
                                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                                    url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                                />

                                <FitMap positions={positions} />

                                {restaurantPosition && (
                                    <Marker
                                        position={restaurantPosition}
                                        icon={restaurantIcon}
                                    >
                                        <Popup>
                                            {restaurant?.name || "Restaurant"}
                                        </Popup>
                                    </Marker>
                                )}

                                {customerPosition && (
                                    <Marker
                                        position={customerPosition}
                                        icon={customerIcon}
                                    >
                                        <Popup>
                                            Delivery location
                                        </Popup>
                                    </Marker>
                                )}

                                {riderPosition && !finished && (
                                    <Marker
                                        position={riderPosition}
                                        icon={riderIcon}
                                    >
                                        <Popup>
                                            Delivery rider
                                        </Popup>
                                    </Marker>
                                )}

                                {riderPosition &&
                                 targetPosition &&
                                 !finished && (
                                    <Polyline
                                        positions={[
                                            riderPosition,
                                            targetPosition
                                        ]}
                                        pathOptions={{
                                            color: "#2563eb",
                                            weight: 4,
                                            dashArray: "8 8"
                                        }}
                                    />
                                )}

                            </MapContainer>

                        </div>
                    ) : (
                        <p className="text-gray-500">
                            Location coordinates unavailable.
                        </p>
                    )}

                    <div className="flex flex-wrap gap-5 text-sm text-gray-600">
                        <span>🍽️ Restaurant</span>
                        <span>🛵 Rider</span>
                        <span>🏠 Delivery location</span>
                    </div>

                    <p className="text-xs text-gray-400">
                        Dashed line shows direction only,
                        not an actual road route.
                        ETA is an estimate.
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
