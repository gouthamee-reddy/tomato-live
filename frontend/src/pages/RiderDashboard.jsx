import { useEffect, useState, useRef } from "react";

import {
    Bike,
    LogOut,
    MapPin,
    Navigation,
    Package,
    Clock,
    CheckCircle,
    AlertCircle,
    RefreshCw,
    Loader2,
    Power,
    Play,
    Pause,
    RotateCcw,
    Gauge
} from "lucide-react";

import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import RoadMap from "../components/RoadMap";
import useOrderRoadRoute from "../hooks/useOrderRoadRoute";
import {
    advanceAlongRoadRoute,
    fetchOrderRoadRoute,
    getRouteProgress,
    getRouteSegmentLengths,
    getRoadCoordinates
} from "../services/roadRouting";

function RiderSimulationPanel({
    order,
    simulation,
    online,
    locationMode,
    loading,
    error,
    speed,
    latitude,
    longitude,
    onStart,
    onPause,
    onResume,
    onReset,
    onSpeedChange
}) {
    const {
        route: liveRoute,
        metrics: liveMetrics,
        loading: liveRouteLoading,
        error: liveRouteError,
        retry: retryLiveRoute
    } = useOrderRoadRoute({
        orderId: order.id,
        status: order.status,
        riderLocation: {
            lat: Number(latitude),
            lng: Number(longitude)
        },
        enabled: online
    });

    const activeSimulation =
        simulation?.orderId === order.id ? simulation : null;
    const otherSimulationActive =
        simulation && simulation.orderId !== order.id;
    const displayRoute =
        activeSimulation?.route || liveRoute;
    const currentPoint = {
        lat: Number(latitude),
        lng: Number(longitude)
    };
    const progress = displayRoute
        ? getRouteProgress(displayRoute, currentPoint)
        : null;
    const routeError = error || liveRouteError;
    const isRouteLoading = loading || liveRouteLoading;

    return (
        <div className="mt-5 rounded-2xl border border-red-100 bg-red-50/60 p-4 space-y-4">
            <div>
                <h4 className="font-semibold text-gray-900">
                    Road movement demo
                </h4>
                <p className="text-xs text-gray-600 mt-1">
                    Demo simulation follows OSRM road geometry at a base
                    speed of {activeSimulation?.baseSpeedKmh || 28} km/h.
                    Accelerated speeds are not real travel times.
                </p>
            </div>

            {isRouteLoading && (
                <p className="text-sm text-gray-600">
                    Loading road route...
                </p>
            )}

            {routeError && !otherSimulationActive && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-orange-50 p-3 text-sm text-orange-800">
                    <span>{routeError}</span>
                    <button
                        type="button"
                        disabled={isRouteLoading}
                        onClick={error
                            ? () => onStart(order, false)
                            : retryLiveRoute}
                        className="rounded-lg border border-orange-300 px-3 py-1.5 font-semibold disabled:opacity-50"
                    >
                        Retry route
                    </button>
                </div>
            )}

            <RoadMap
                restaurant={{
                    name: order.restaurant_name,
                    latitude: order.restaurant_lat,
                    longitude: order.restaurant_lng
                }}
                customer={{
                    lat: order.delivery_lat,
                    lng: order.delivery_lng
                }}
                rider={{
                    lat: currentPoint.lat,
                    lng: currentPoint.lng,
                    heading:
                        activeSimulation?.heading ??
                        liveMetrics?.heading,
                    name: "You"
                }}
                route={displayRoute}
                showCustomer
                height={300}
            />

            {displayRoute && progress && (
                <p className="text-sm text-gray-700">
                    {Math.ceil(
                        progress.remaining_distance_m / 1000 * 10
                    ) / 10}{" "}
                    km remaining · approximately{" "}
                    {Math.ceil(
                        progress.remaining_duration_seconds / 60
                    )}{" "}
                    min at normal route speed
                </p>
            )}

            {otherSimulationActive && (
                <p className="text-sm text-gray-600">
                    Another delivery is using the single rider simulation
                    session. Reset it before starting this order.
                </p>
            )}

            <div className="flex flex-wrap items-end gap-3">
                <label className="text-sm font-medium text-gray-700">
                    Simulation speed
                    <select
                        value={speed}
                        onChange={event =>
                            onSpeedChange(event.target.value)
                        }
                        className="mt-1 block rounded-lg border bg-white px-3 py-2"
                    >
                        <option value="1">1x</option>
                        <option value="2">2x</option>
                        <option value="5">5x</option>
                    </select>
                </label>

                {!activeSimulation && (
                    <button
                        type="button"
                        disabled={
                            !online ||
                            locationMode === "GPS" ||
                            isRouteLoading ||
                            Boolean(otherSimulationActive)
                        }
                        onClick={() => onStart(order, true)}
                        className="flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 font-medium text-white hover:bg-red-700 disabled:opacity-50"
                    >
                        <Play size={17} />
                        Start simulation
                    </button>
                )}

                {activeSimulation?.status === "RUNNING" && (
                    <button
                        type="button"
                        onClick={onPause}
                        className="flex items-center gap-2 rounded-xl border border-red-300 bg-white px-4 py-2.5 font-medium text-red-700"
                    >
                        <Pause size={17} />
                        Pause
                    </button>
                )}

                {activeSimulation?.status === "PAUSED" && (
                    <button
                        type="button"
                        disabled={
                            !online ||
                            locationMode === "GPS" ||
                            !activeSimulation.route
                        }
                        onClick={onResume}
                        className="flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 font-medium text-white disabled:opacity-50"
                    >
                        <Play size={17} />
                        Resume
                    </button>
                )}

                {activeSimulation?.status === "COMPLETED" && (
                    <p className="text-sm font-semibold text-green-700">
                        Destination reached. Movement stopped.
                    </p>
                )}

                {activeSimulation && (
                    <button
                        type="button"
                        onClick={onReset}
                        className="flex items-center gap-2 rounded-xl border bg-white px-4 py-2.5 text-gray-700"
                    >
                        <RotateCcw size={17} />
                        Reset simulation
                    </button>
                )}
            </div>

            {locationMode === "GPS" && (
                <p className="text-xs text-gray-600">
                    Simulation is disabled in device GPS mode.
                </p>
            )}
            {!online && (
                <p className="text-xs text-gray-600">
                    Go online to start or resume the simulation.
                </p>
            )}
            <p className="flex items-center gap-1 text-xs text-gray-500">
                <Gauge size={14} />
                Reset stops and clears only this demo route; it does not
                change order or database state.
            </p>
        </div>
    );
}

const errorMessage = error =>
    error.response?.data?.error?.message ||
    error.message ||
    "Something went wrong";

export default function RiderDashboard() {

    const { user, logout } = useAuth();

    const [rider, setRider] = useState(null);
    const [offers, setOffers] = useState([]);
    const [orders, setOrders] = useState([]);

    const [lat, setLat] = useState("15.3650");
    const [lng, setLng] = useState("75.1250");

    const [online, setOnline] = useState(false);
    const [locationMode, setLocationMode] = useState("MANUAL");
    const [lastUpdate, setLastUpdate] = useState(null);
    const [simulation, setSimulation] = useState(null);
    const [simulationSpeed, setSimulationSpeed] = useState(1);
    const [simulationLoading, setSimulationLoading] = useState(false);
    const [simulationError, setSimulationError] = useState("");

    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(null);
    const [availabilityLoading, setAvailabilityLoading] = useState(false);

    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const [now, setNow] = useState(() => Date.now());

    const actionLock = useRef(false);
    const refreshLock = useRef(false);
    const locationLock = useRef(false);
    const simulationRef = useRef(null);
    const positionRef = useRef({ lat, lng });
    const sendLocationRef = useRef(null);

    useEffect(() => {
        positionRef.current = { lat, lng };
    }, [lat, lng]);

    const configuredSimulationSpeed =
        Number(import.meta.env.VITE_SIMULATION_SPEED_KMH);
    const baseSimulationSpeed =
        Number.isFinite(configuredSimulationSpeed) &&
        configuredSimulationSpeed >= 20 &&
        configuredSimulationSpeed <= 35
            ? configuredSimulationSpeed
            : 28;

    // ==========================================
    // LOAD RIDER PROFILE
    // ==========================================

    async function loadProfile() {

        const response = await api.get("/auth/profile");

        const riderProfile = response.data.user.rider;

        if (!riderProfile) {
            throw new Error("Rider profile not found");
        }

        setRider(riderProfile);

        return riderProfile;
    }

    // ==========================================
    // LOAD OFFERS AND ORDERS
    // ==========================================

    async function refreshDashboard(riderId) {

        if (!riderId || refreshLock.current) return;

        refreshLock.current = true;

        try {

            const [offerResponse, orderResponse, profileResponse] =
                await Promise.all([

                    api.get(`/riders/${riderId}/offers`),

                    api.get("/orders"),

                    api.get("/auth/profile")

                ]);

            setOffers(offerResponse.data.offers || []);
            setOrders(orderResponse.data.orders || []);

            setRider(profileResponse.data.user.rider);

        } finally {

            refreshLock.current = false;

        }
    }

    // ==========================================
    // INITIAL LOAD
    // ==========================================

    useEffect(() => {

        async function initialize() {

            try {

                const profile = await loadProfile();

                await refreshDashboard(profile.id);

            } catch (err) {

                setError(errorMessage(err));

            } finally {

                setLoading(false);

            }
        }

        initialize();

    }, []);

    // ==========================================
    // POLL FOR NEW DELIVERY OFFERS
    // ==========================================

    useEffect(() => {

        if (!rider?.id) return;

        const interval = setInterval(() => {

            refreshDashboard(rider.id).catch(err => {
                setError(errorMessage(err));
            });

        }, 3000);

        return () => clearInterval(interval);

    }, [rider?.id]);

    // ==========================================
    // OFFER COUNTDOWN
    // ==========================================

    useEffect(() => {

        const interval = setInterval(() => {
            setNow(Date.now());
        }, 1000);

        return () => clearInterval(interval);

    }, []);

    // ==========================================
    // SEND GPS LOCATION
    // ==========================================

    async function sendLocation(
        latitude = lat,
        longitude = lng
    ) {

        if (!rider?.id || locationLock.current) return false;

        const latitudeNumber = Number(latitude);
        const longitudeNumber = Number(longitude);

        if (
            String(latitude).trim() === "" ||
            String(longitude).trim() === "" ||
            !Number.isFinite(latitudeNumber) ||
            !Number.isFinite(longitudeNumber) ||
            latitudeNumber < -90 ||
            latitudeNumber > 90 ||
            longitudeNumber < -180 ||
            longitudeNumber > 180
        ) {

            setError("Enter valid GPS coordinates");

            return false;
        }

        locationLock.current = true;

        try {

            await api.post(
                `/riders/${rider.id}/location`,
                {
                    lat: latitudeNumber,
                    lng: longitudeNumber
                }
            );

            setLastUpdate(new Date());

            return true;

        } catch (err) {

            setError(errorMessage(err));

            return false;

        } finally {

            locationLock.current = false;

        }
    }

    useEffect(() => {
        sendLocationRef.current = sendLocation;
    });

    // ==========================================
    // AUTOMATIC LOCATION HEARTBEAT
    // ==========================================

    useEffect(() => {

        if (!online || !rider?.id) return;

        const interval = setInterval(() => {
            const position = positionRef.current;
            sendLocationRef.current?.(
                position.lat,
                position.lng
            );

        }, 5000);

        return () => clearInterval(interval);

    }, [online, rider?.id]);

    useEffect(() => {
        if (
            !online ||
            locationMode !== "GPS" ||
            !rider?.id ||
            !navigator.geolocation
        ) {
            return undefined;
        }

        const watchId = navigator.geolocation.watchPosition(
            position => {
                setLat(position.coords.latitude.toFixed(6));
                setLng(position.coords.longitude.toFixed(6));
            },
            () => {
                setError("Unable to read current device location.");
            },
            {
                enableHighAccuracy: true,
                maximumAge: 5000,
                timeout: 10000
            }
        );

        return () => navigator.geolocation.clearWatch(watchId);
    }, [online, locationMode, rider?.id]);

    useEffect(() => {
        if (
            !online ||
            locationMode !== "SIMULATION" ||
            simulation?.status !== "RUNNING"
        ) {
            return undefined;
        }

        const interval = setInterval(() => {
            const current = simulationRef.current;

            if (!current || current.status !== "RUNNING") {
                return;
            }

            const now = performance.now();
            const elapsedSeconds = Math.min(
                1,
                Math.max(0, (now - current.lastTick) / 1000)
            );
            current.lastTick = now;

            const movementMeters =
                current.baseSpeedKmh *
                current.speedMultiplier /
                3.6 *
                elapsedSeconds;
            const nextPosition = advanceAlongRoadRoute(
                current,
                movementMeters
            );

            setLat(nextPosition.lat.toFixed(6));
            setLng(nextPosition.lng.toFixed(6));

            if (nextPosition.complete) {
                current.status = "COMPLETED";
                setSimulation({ ...current });
                setSuccess(
                    "Demo simulation reached its destination. " +
                    "Complete the order using the existing status action."
                );
            }
        }, 200);

        return () => clearInterval(interval);
    }, [online, locationMode, simulation?.status]);

    // ==========================================
    // GO ONLINE / OFFLINE
    // ==========================================

    async function toggleOnline() {

        if (availabilityLoading) return;

        setError("");
        setSuccess("");
        setAvailabilityLoading(true);

        try {
            if (online) {
                await api.patch(
                    `/riders/${rider.id}/availability`,
                    { online: false }
                );

                pauseSimulation();
                setOnline(false);

                setSuccess("You are offline and will not receive new offers.");
                return;
            }

            await api.patch(
                `/riders/${rider.id}/availability`,
                { online: true }
            );

            const sent = await sendLocation();

            if (!sent) {
                await api.patch(
                    `/riders/${rider.id}/availability`,
                    { online: false }
                );
                return;
            }

            setOnline(true);
            setSuccess("You are online and can receive delivery offers.");
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setAvailabilityLoading(false);
        }
    }

    async function signOutRider() {
        if (availabilityLoading) return;

        setAvailabilityLoading(true);

        try {
            if (rider?.id) {
                await api.patch(
                    `/riders/${rider.id}/availability`,
                    { online: false }
                );
            }

            pauseSimulation();
            resetSimulation();
            setOnline(false);
            logout();
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setAvailabilityLoading(false);
        }
    }

    // ==========================================
    // CURRENT DEVICE LOCATION
    // ==========================================

    function useCurrentLocation() {

        if (!navigator.geolocation) {

            setError("Geolocation is not supported");

            return;
        }

        navigator.geolocation.getCurrentPosition(

            async position => {

                resetSimulation();
                setLocationMode("GPS");

                const latitude =
                    position.coords.latitude.toFixed(6);

                const longitude =
                    position.coords.longitude.toFixed(6);

                setLat(latitude);
                setLng(longitude);

                if (!online) {
                    setSuccess(
                        "GPS location selected. Go online to share it."
                    );
                    return;
                }

                const sent = await sendLocation(
                    latitude,
                    longitude
                );

                if (sent) {
                    setSuccess("GPS location updated.");
                }

            },

            () => {

                setError(
                    "Unable to access device location"
                );

            }

        );
    }

    // ==========================================
    // ACCEPT DELIVERY OFFER
    // ==========================================

    async function acceptOffer(offerId) {

        if (actionLock.current) return;

        actionLock.current = true;

        try {

            setBusy(offerId);
            setError("");
            setSuccess("");

            await api.post(
                `/riders/${rider.id}/offers/${offerId}/accept`
            );

            setOffers(previous =>
                previous.filter(
                    offer => offer.offer_id !== offerId
                )
            );

            setSuccess(
                "Delivery accepted successfully!"
            );

            await refreshDashboard(rider.id);

        } catch (err) {

            setError(errorMessage(err));

            await refreshDashboard(rider.id).catch(() => {});

        } finally {

            setBusy(null);

            actionLock.current = false;

        }
    }

    // ==========================================
    // UPDATE ORDER STATUS
    // ==========================================

    async function updateStatus(orderId, status) {

        if (actionLock.current) return;

        actionLock.current = true;
        let resumeAfterPickup = false;

        try {

            setBusy(orderId);
            setError("");
            setSuccess("");

            const currentSimulation = simulationRef.current;
            const shouldReroute =
                status === "PICKED_UP" &&
                currentSimulation?.orderId === orderId;
            resumeAfterPickup =
                shouldReroute &&
                currentSimulation.status === "RUNNING";
            const shouldStopSimulation =
                status === "DELIVERED" &&
                currentSimulation?.orderId === orderId;

            if (shouldReroute) {
                pauseSimulation();
            }

            await api.post(
                `/orders/${orderId}/status`,
                { status }
            );

            setSuccess(
                status === "PICKED_UP"
                    ? "Order picked up successfully."
                    : "Delivery completed successfully!"
            );

            await refreshDashboard(rider.id);

            if (shouldReroute) {
                const activeOrder = orders.find(
                    order => order.id === orderId
                );

                if (activeOrder) {
                    await loadSimulationRoute(
                        {
                            ...activeOrder,
                            status: "PICKED_UP"
                        },
                        resumeAfterPickup
                    );
                }
            } else if (shouldStopSimulation) {
                resetSimulation();
            }

        } catch (err) {

            setError(errorMessage(err));
            if (
                status === "PICKED_UP" &&
                resumeAfterPickup
            ) {
                resumeSimulation();
            }

        } finally {

            setBusy(null);

            actionLock.current = false;

        }
    }

    // ==========================================
    // ROAD-BASED DEMO SIMULATION
    // ==========================================

    function pauseSimulation() {
        const current = simulationRef.current;

        if (current?.status === "RUNNING") {
            current.status = "PAUSED";
            current.lastTick = performance.now();
            setSimulation({ ...current });
        }
    }

    function resumeSimulation() {
        const current = simulationRef.current;

        if (!online || locationMode === "GPS") {
            setSimulationError(
                "Go online in manual or simulation mode to resume."
            );
            return;
        }

        if (!current?.route) {
            setSimulationError(
                "Load a road route before resuming the simulation."
            );
            return;
        }

        if (current?.status === "PAUSED") {
            current.status = "RUNNING";
            current.lastTick = performance.now();
            setSimulation({ ...current });
            setSimulationError("");
        }
    }

    function resetSimulation() {
        simulationRef.current = null;
        setSimulation(null);
        setSimulationError("");

        if (locationMode === "SIMULATION") {
            setLocationMode("MANUAL");
        }
    }

    function changeSimulationSpeed(value) {
        const multiplier = Number(value);
        setSimulationSpeed(multiplier);

        if (simulationRef.current) {
            simulationRef.current.speedMultiplier = multiplier;
        }
    }

    async function loadSimulationRoute(order, shouldRun = true) {
        if (!online) {
            setSimulationError("Go online before starting the simulation.");
            return false;
        }

        if (locationMode === "GPS") {
            setSimulationError(
                "Demo simulation is disabled while using device GPS."
            );
            return false;
        }

        if (
            !order ||
            !["READY", "PICKED_UP"].includes(order.status)
        ) {
            setSimulationError(
                "A road simulation is available only for an active rider order."
            );
            return false;
        }

        setSimulationError("");
        setSimulationLoading(true);

        const existingSimulation = simulationRef.current;
        const expectedDestination = order.status === "READY"
            ? "RESTAURANT"
            : "CUSTOMER";

        if (
            existingSimulation?.orderId === order.id &&
            existingSimulation.destinationType !== expectedDestination
        ) {
            const pausedSimulation = {
                ...existingSimulation,
                status: "PAUSED",
                route: null,
                segmentLengths: [],
                segmentIndex: 0,
                segmentProgressMeters: 0
            };
            simulationRef.current = pausedSimulation;
            setSimulation(pausedSimulation);
        }

        try {
            const position = positionRef.current;
            const sent = await sendLocation(position.lat, position.lng);

            if (!sent) {
                return false;
            }

            const data = await fetchOrderRoadRoute(order.id);
            const coordinates = getRoadCoordinates(data.route);
            const segmentLengths = getRouteSegmentLengths(data.route);

            if (
                coordinates.length < 2 ||
                segmentLengths.length < 1
            ) {
                throw new Error(
                    "The routing service returned no usable road geometry."
                );
            }

            const start = coordinates[0];
            const startLat = start.lat.toFixed(6);
            const startLng = start.lng.toFixed(6);
            const locationSent = await sendLocation(startLat, startLng);

            if (!locationSent) {
                return false;
            }

            const nextSimulation = {
                orderId: order.id,
                destinationType: data.destination_type,
                route: {
                    ...data.route,
                    route_key: `${order.id}:${data.destination_type}:${Date.now()}`,
                    destination_type: data.destination_type
                },
                segmentLengths,
                segmentIndex: 0,
                segmentProgressMeters: 0,
                baseSpeedKmh: baseSimulationSpeed,
                speedMultiplier: simulationSpeed,
                status: shouldRun ? "RUNNING" : "PAUSED",
                lastTick: performance.now(),
                heading: 0
            };

            simulationRef.current = nextSimulation;
            setSimulation(nextSimulation);
            setLocationMode("SIMULATION");
            setLat(startLat);
            setLng(startLng);
            positionRef.current = {
                lat: startLat,
                lng: startLng
            };
            setSuccess(
                shouldRun
                    ? "Road-based demo simulation started."
                    : "Road route updated. Resume the demo simulation when ready."
            );
            return true;
        } catch (err) {
            setSimulationError(errorMessage(err));
            const current = simulationRef.current;

            if (current?.orderId === order.id && current.route) {
                current.status = "PAUSED";
                setSimulation({ ...current });
            }

            return false;
        } finally {
            setSimulationLoading(false);
        }
    }

    // ==========================================
    // DERIVED DATA
    // ==========================================

    const activeOrders = orders.filter(
        order =>
            order.status === "READY" ||
            order.status === "PICKED_UP"
    );

    const completedOrders = orders.filter(
        order => order.status === "DELIVERED"
    );

    const availableCapacity = Math.max(
        0,
        (rider?.capacity || 0) -
        (rider?.activeCount || 0)
    );

    const getRemainingSeconds = offer => {

        if (!offer.expires_at) return null;

        const expiry = new Date(
            offer.expires_at
        ).getTime();

        if (!Number.isFinite(expiry)) return null;

        return Math.max(
            0,
            Math.ceil((expiry - now) / 1000)
        );
    };

    const activeOffers = offers.filter(
        offer => getRemainingSeconds(offer) !== 0
    );

    // ==========================================
    // UI
    // ==========================================

    return (

        <div className="min-h-screen bg-gray-50">

            {/* HEADER */}

            <header className="bg-white border-b sticky top-0 z-30">

                <div className="max-w-7xl mx-auto px-5 py-4 flex items-center justify-between">

                    <div className="flex items-center gap-3">

                        <div className="bg-red-600 text-white p-3 rounded-xl">
                            <Bike size={24} />
                        </div>

                        <div>

                            <h1 className="text-xl font-bold text-red-600">
                                Tomato Live
                            </h1>

                            <p className="text-xs text-gray-500">
                                Rider Dashboard
                            </p>

                        </div>

                    </div>

                    <button
                        onClick={signOutRider}
                        disabled={availabilityLoading}
                        className="flex items-center gap-2 text-gray-600 hover:text-red-600"
                    >
                        <LogOut size={18} />
                        {availabilityLoading ? "Updating..." : "Logout"}
                    </button>

                </div>

            </header>

            <main className="max-w-7xl mx-auto p-5 space-y-7">

                {/* HERO */}

                <section className="bg-gradient-to-r from-red-800 to-red-500 text-white rounded-3xl p-8">

                    <p className="text-red-200 text-sm">
                        DELIVERY PARTNER
                    </p>

                    <h2 className="text-3xl font-bold mt-2">
                        Welcome, {user?.name}
                    </h2>

                    <p className="text-red-100 mt-3">
                        Accept deliveries and keep customers
                        updated with live tracking.
                    </p>

                    <button
                        onClick={toggleOnline}
                        disabled={!rider || availabilityLoading}
                        className={`mt-5 px-5 py-3 rounded-xl font-medium flex items-center gap-2 ${
                            online
                                ? "bg-green-600"
                                : "bg-white text-red-600"
                        }`}
                    >

                        <Power size={18} />

                        {availabilityLoading
                            ? "Updating..."
                            : online
                                ? "Go Offline"
                                : "Go Online"}

                    </button>

                    <p className="mt-3 text-sm text-red-100">

                        {online
                            ? "Location updates enabled"
                            : "Automatic location updates stopped"}

                    </p>

                </section>

                {/* NOTIFICATIONS */}

                {error && (

                    <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 flex gap-2">

                        <AlertCircle size={20} />

                        {error}

                    </div>

                )}

                {success && (

                    <div className="bg-green-50 border border-green-200 text-green-700 rounded-xl p-4 flex gap-2">

                        <CheckCircle size={20} />

                        {success}

                    </div>

                )}

                {/* STATISTICS */}

                <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">

                    {[
                        ["Capacity", rider?.capacity || 0],
                        ["Active Deliveries", rider?.activeCount || 0],
                        ["Available Slots", availableCapacity],
                        ["Completed", completedOrders.length]
                    ].map(([label, value]) => (

                        <div
                            key={label}
                            className="bg-white border rounded-2xl p-5"
                        >

                            <p className="text-gray-500 text-sm">
                                {label}
                            </p>

                            <h3 className="text-3xl font-bold mt-2">
                                {value}
                            </h3>

                        </div>

                    ))}

                </section>

                {/* GPS LOCATION */}

                <section className="bg-white border rounded-2xl p-6">

                    <h2 className="text-xl font-bold flex items-center gap-2">

                        <MapPin className="text-red-600" />

                        GPS Location

                    </h2>

                    <p className="text-sm text-gray-500 mt-2">
                        While online, coordinates are sent to
                        the backend every five seconds.
                    </p>

                    <div className="grid md:grid-cols-2 gap-4 mt-5">

                        <div>

                            <label className="text-sm font-medium">
                                Latitude
                            </label>

                            <input
                                type="number"
                                step="any"
                                value={lat}
                                onChange={e => {
                                    resetSimulation();
                                    setLocationMode("MANUAL");
                                    setLat(e.target.value);
                                }}
                                className="w-full border rounded-xl p-3 mt-2"
                            />

                        </div>

                        <div>

                            <label className="text-sm font-medium">
                                Longitude
                            </label>

                            <input
                                type="number"
                                step="any"
                                value={lng}
                                onChange={e => {
                                    resetSimulation();
                                    setLocationMode("MANUAL");
                                    setLng(e.target.value);
                                }}
                                className="w-full border rounded-xl p-3 mt-2"
                            />

                        </div>

                    </div>

                    <div className="flex flex-wrap gap-3 mt-5">

                        <button
                            onClick={async () => {

                                setError("");
                                resetSimulation();
                                setLocationMode("MANUAL");

                                if (await sendLocation()) {
                                    setSuccess("Location updated.");
                                }

                            }}
                            disabled={!rider || !online}
                            className="bg-red-600 text-white px-5 py-3 rounded-xl"
                        >
                            Update Location
                        </button>

                        <button
                            onClick={useCurrentLocation}
                            disabled={!rider}
                            className="border px-5 py-3 rounded-xl flex items-center gap-2"
                        >

                            <Navigation size={18} />

                            Use Device Location

                        </button>

                    </div>

                    <p className="text-sm text-gray-500 mt-4">

                        Last successful GPS update:{" "}

                        {lastUpdate
                            ? lastUpdate.toLocaleTimeString()
                            : "Not updated yet"}

                    </p>

                </section>

                {/* INCOMING OFFERS */}

                <section>

                    <div className="flex justify-between items-center mb-5">

                        <h2 className="text-2xl font-bold">
                            Incoming Offers ({activeOffers.length})
                        </h2>

                        <button
                            onClick={() =>
                                refreshDashboard(rider?.id)
                                    .catch(err =>
                                        setError(errorMessage(err))
                                    )
                            }
                            className="flex gap-2 items-center text-gray-600"
                        >

                            <RefreshCw size={18} />

                            Refresh

                        </button>

                    </div>

                    {loading ? (

                        <div className="flex justify-center p-10">

                            <Loader2 className="animate-spin text-red-600" />

                        </div>

                    ) : activeOffers.length === 0 ? (

                        <div className="bg-white border rounded-2xl p-10 text-center">

                            <Bike
                                size={48}
                                className="mx-auto text-gray-300 mb-4"
                            />

                            <h3 className="font-semibold">
                                Waiting for delivery offers
                            </h3>

                            <p className="text-gray-500 text-sm mt-2">

                                Keep GPS updates enabled to
                                receive nearby delivery offers.

                            </p>

                        </div>

                    ) : (

                        <div className="grid md:grid-cols-2 gap-4">

                            {activeOffers.map(offer => (

                                <article
                                    key={offer.offer_id}
                                    className="bg-white border border-orange-200 rounded-2xl p-5"
                                >

                                    <div className="flex justify-between items-center gap-2">

                                        <h3 className="font-bold text-lg">
                                            New Delivery Offer
                                        </h3>

                                        <span className="bg-orange-100 text-orange-700 px-3 py-1 rounded-full text-sm flex items-center gap-1">

                                            <Clock size={15} />

                                            {getRemainingSeconds(offer) === null
                                                ? "Pending"
                                                : `${getRemainingSeconds(offer)}s`}

                                        </span>

                                    </div>

                                    <p className="text-sm text-gray-500 mt-3">

                                        Order #{offer.order_id?.slice(0, 8)}

                                    </p>

                                    <button
                                        disabled={
                                            busy !== null ||
                                            availableCapacity === 0
                                        }
                                        onClick={() =>
                                            acceptOffer(offer.offer_id)
                                        }
                                        className="mt-5 w-full bg-green-600 hover:bg-green-700 text-white py-3 rounded-xl font-medium disabled:opacity-50"
                                    >

                                        {busy === offer.offer_id
                                            ? "Accepting..."
                                            : "Accept Delivery"}

                                    </button>

                                </article>

                            ))}

                        </div>

                    )}

                </section>

                {/* ACTIVE DELIVERIES */}

                <section>

                    <h2 className="text-2xl font-bold mb-5">

                        Active Deliveries ({activeOrders.length})

                    </h2>

                    {activeOrders.length === 0 ? (

                        <div className="bg-white border rounded-2xl p-8 text-center text-gray-500">

                            No active deliveries

                        </div>

                    ) : (

                        <div className="grid md:grid-cols-2 gap-5">

                            {activeOrders.map(order => (

                                <article
                                    key={order.id}
                                    className="bg-white border rounded-2xl p-6"
                                >

                                    <div className="flex justify-between gap-2">

                                        <h3 className="font-bold text-lg">

                                            #{order.id.slice(0, 8)}

                                        </h3>

                                        <span className="bg-blue-100 text-blue-700 text-xs px-3 py-1 rounded-full">

                                            {order.status.replaceAll("_", " ")}

                                        </span>

                                    </div>

                                    <div className="space-y-4 mt-5">

                                        <div className="flex gap-3">

                                            <Package className="text-red-600" />

                                            <div>

                                                <p className="text-sm text-gray-500">
                                                    Pickup
                                                </p>

                                                <p className="font-semibold">
                                                    {order.restaurant_name}
                                                </p>

                                            </div>

                                        </div>

                                        <div className="flex gap-3">

                                            <MapPin className="text-green-600" />

                                            <div>

                                                <p className="text-sm text-gray-500">
                                                    Deliver to
                                                </p>

                                                <p className="font-semibold">
                                                    {order.customer_name}
                                                </p>

                                                <p className="text-xs text-gray-500">

                                                    {order.delivery_lat},{" "}
                                                    {order.delivery_lng}

                                                </p>

                                            </div>

                                        </div>

                                    </div>

                                    <RiderSimulationPanel
                                        order={order}
                                        simulation={simulation}
                                        online={online}
                                        locationMode={locationMode}
                                        loading={simulationLoading}
                                        error={simulationError}
                                        speed={simulationSpeed}
                                        latitude={lat}
                                        longitude={lng}
                                        onStart={loadSimulationRoute}
                                        onPause={pauseSimulation}
                                        onResume={resumeSimulation}
                                        onReset={resetSimulation}
                                        onSpeedChange={changeSimulationSpeed}
                                    />

                                    {order.status === "READY" && (

                                        <div className="space-y-3 mt-5">

                                            <button
                                                disabled={busy !== null}
                                                onClick={() =>
                                                    updateStatus(
                                                        order.id,
                                                        "PICKED_UP"
                                                    )
                                                }
                                                className="w-full bg-red-600 text-white py-3 rounded-xl disabled:opacity-50"
                                            >

                                                {busy === order.id
                                                    ? "Updating..."
                                                    : "Mark Picked Up"}

                                            </button>

                                        </div>

                                    )}

                                    {order.status === "PICKED_UP" && (

                                        <div className="space-y-3 mt-5">

                                            <button
                                                disabled={busy !== null}
                                                onClick={() => {

                                                    if (window.confirm(
                                                        "Confirm order delivered?"
                                                    )) {

                                                        updateStatus(
                                                            order.id,
                                                            "DELIVERED"
                                                        );

                                                    }

                                                }}
                                                className="w-full bg-green-600 text-white py-3 rounded-xl disabled:opacity-50"
                                            >

                                                {busy === order.id
                                                    ? "Updating..."
                                                    : "Mark Delivered"}

                                            </button>

                                        </div>

                                    )}

                                </article>

                            ))}

                        </div>

                    )}

                </section>

                {/* DELIVERY HISTORY */}

                <section>

                    <h2 className="text-2xl font-bold mb-5">
                        Completed Deliveries
                    </h2>

                    {completedOrders.length === 0 ? (

                        <div className="bg-white border rounded-2xl p-6 text-center text-gray-500">

                            No completed deliveries yet

                        </div>

                    ) : (

                        <div className="space-y-3">

                            {completedOrders.map(order => (

                                <div
                                    key={order.id}
                                    className="bg-white border rounded-xl p-4 flex items-center justify-between"
                                >

                                    <div className="flex items-center gap-3">

                                        <CheckCircle className="text-green-600" />

                                        <div>

                                            <p className="font-semibold">

                                                #{order.id.slice(0, 8)}

                                            </p>

                                            <p className="text-sm text-gray-500">

                                                {order.restaurant_name}

                                            </p>

                                        </div>

                                    </div>

                                    <span className="text-green-600 text-sm font-medium">
                                        Delivered
                                    </span>

                                </div>

                            ))}

                        </div>

                    )}

                </section>

            </main>

        </div>

    );
}