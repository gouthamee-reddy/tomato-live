import { useEffect, useMemo, useRef } from "react";
import {
    MapContainer,
    Marker,
    Polyline,
    Popup,
    TileLayer,
    useMap
} from "react-leaflet";
import { createPortal } from "react-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import { LocateFixed } from "lucide-react";

import {
    getRoadCoordinates,
    getRemainingRoadCoordinates
} from "../services/roadRouting";

function createIcon(emoji, color, heading = 0) {
    return L.divIcon({
        className: "",
        html: `
            <div style="
                background:${color};
                width:42px;
                height:42px;
                border-radius:50%;
                border:3px solid white;
                box-shadow:0 3px 10px #0005;
                display:flex;
                align-items:center;
                justify-content:center;
                font-size:22px;
                transform:rotate(${heading}deg);
            ">${emoji}</div>
        `,
        iconSize: [42, 42],
        iconAnchor: [21, 21],
        popupAnchor: [0, -22]
    });
}

function getPoint(latitude, longitude) {
    const lat = Number(latitude);
    const lng = Number(longitude);

    return Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        Math.abs(lat) <= 90 &&
        Math.abs(lng) <= 180
        ? [lat, lng]
        : null;
}

function FitMap({ points, fitKey }) {
    const map = useMap();
    const pointsRef = useRef(points);

    useEffect(() => {
        pointsRef.current = points;
    }, [points]);

    useEffect(() => {
        const currentPoints = pointsRef.current;
        map.invalidateSize();

        if (currentPoints.length > 1) {
            map.fitBounds(currentPoints, {
                padding: [45, 45],
                maxZoom: 16
            });
        } else if (currentPoints.length === 1) {
            map.setView(currentPoints[0], 15);
        }
    }, [map, fitKey]);

    return null;
}

function RecenterControl({ position }) {
    const map = useMap();

    const control = (
        <button
            type="button"
            title="Recenter map"
            aria-label="Recenter map"
            onClick={() => {
                if (position) {
                    map.setView(
                        position,
                        Math.max(map.getZoom(), 14)
                    );
                }
            }}
            className="absolute right-3 top-3 z-[1000] rounded-lg border bg-white p-2 text-gray-700 shadow hover:bg-gray-50"
        >
            <LocateFixed size={19} />
        </button>
    );

    return createPortal(control, map.getContainer());
}

export default function RoadMap({
    restaurant,
    customer,
    rider,
    route,
    showCustomer = false,
    height = 380
}) {
    const restaurantPosition = getPoint(
        restaurant?.latitude,
        restaurant?.longitude
    );
    const customerPosition = showCustomer
        ? getPoint(customer?.lat, customer?.lng)
        : null;
    const riderPosition = getPoint(rider?.lat, rider?.lng);
    const restaurantIcon = useMemo(
        () => createIcon("🍽️", "#dc2626"),
        []
    );
    const customerIcon = useMemo(
        () => createIcon("🏠", "#2563eb"),
        []
    );
    const riderIcon = useMemo(
        () => createIcon(
            "🛵",
            "#16a34a",
            Number(rider?.heading) || 0
        ),
        [rider?.heading]
    );
    const remainingRoute = route
        ? getRemainingRoadCoordinates(route, rider)
        : [];
    const routePoints = route
        ? getRoadCoordinates(route).map(({ lat, lng }) => [lat, lng])
        : [];

    const points = [
        restaurantPosition,
        customerPosition,
        riderPosition,
        ...routePoints
    ].filter(Boolean);

    const center =
        riderPosition ||
        restaurantPosition ||
        customerPosition ||
        [15.375, 75.135];
    const recenterPosition =
        riderPosition ||
        restaurantPosition ||
        customerPosition ||
        center;
    const fitKey = [
        route?.route_key || "initial",
        route?.destination_type || "",
        riderPosition ? "has-rider" : "no-rider"
    ].join(":");

    return (
        <div className="relative z-0 overflow-hidden rounded-xl border">
            <MapContainer
                center={center}
                zoom={14}
                zoomControl
                scrollWheelZoom
                style={{ height: `${height}px`, width: "100%" }}
            >
                <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                />

                <FitMap points={points} fitKey={fitKey} />
                <RecenterControl position={recenterPosition} />

                {route && remainingRoute.length > 1 && (
                    <Polyline
                        positions={remainingRoute}
                        pathOptions={{
                            color: "#dc2626",
                            weight: 6,
                            opacity: 0.9
                        }}
                    />
                )}

                {restaurantPosition && (
                    <Marker
                        position={restaurantPosition}
                        icon={restaurantIcon}
                    >
                        <Popup>{restaurant?.name || "Restaurant"}</Popup>
                    </Marker>
                )}

                {customerPosition && (
                    <Marker
                        position={customerPosition}
                        icon={customerIcon}
                    >
                        <Popup>Delivery destination</Popup>
                    </Marker>
                )}

                {riderPosition && (
                    <Marker
                        position={riderPosition}
                        icon={riderIcon}
                    >
                        <Popup>{rider?.name || "Delivery rider"}</Popup>
                    </Marker>
                )}
            </MapContainer>
        </div>
    );
}
