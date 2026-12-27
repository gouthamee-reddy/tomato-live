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
    Power
} from "lucide-react";

import { useAuth } from "../context/AuthContext";
import api from "../services/api";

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
    const [lastUpdate, setLastUpdate] = useState(null);

    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(null);

    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const [now, setNow] = useState(Date.now());

    const actionLock = useRef(false);
    const refreshLock = useRef(false);
    const locationLock = useRef(false);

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

    // ==========================================
    // AUTOMATIC LOCATION HEARTBEAT
    // ==========================================

    useEffect(() => {

        if (!online || !rider?.id) return;

        const interval = setInterval(() => {

            sendLocation(lat, lng);

        }, 5000);

        return () => clearInterval(interval);

    }, [online, rider?.id, lat, lng]);

    // ==========================================
    // GO ONLINE / OFFLINE
    // ==========================================

    async function toggleOnline() {

        setError("");
        setSuccess("");

        if (online) {

            setOnline(false);

            setSuccess(
                "Location updates stopped. Availability expires automatically."
            );

            return;
        }

        const sent = await sendLocation();

        if (sent) {

            setOnline(true);

            setSuccess("GPS updates enabled.");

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

                const latitude =
                    position.coords.latitude.toFixed(6);

                const longitude =
                    position.coords.longitude.toFixed(6);

                setLat(latitude);
                setLng(longitude);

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

        try {

            setBusy(orderId);
            setError("");
            setSuccess("");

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

        } catch (err) {

            setError(errorMessage(err));

        } finally {

            setBusy(null);

            actionLock.current = false;

        }
    }

    // ==========================================
    // SIMULATE GPS MOVEMENT
    // ==========================================

    async function simulateMovement(
        targetLat,
        targetLng
    ) {

        const currentLat = Number(lat);
        const currentLng = Number(lng);

        const destinationLat = Number(targetLat);
        const destinationLng = Number(targetLng);

        if (
            targetLat == null ||
            targetLng == null ||
            !Number.isFinite(currentLat) ||
            !Number.isFinite(currentLng) ||
            !Number.isFinite(destinationLat) ||
            !Number.isFinite(destinationLng)
        ) {
            setError("Invalid destination coordinates");
            return;
        }

        const newLat = (
            currentLat +
            (destinationLat - currentLat) * 0.35
        ).toFixed(6);

        const newLng = (
            currentLng +
            (destinationLng - currentLng) * 0.35
        ).toFixed(6);

        setLat(newLat);
        setLng(newLng);

        const sent = await sendLocation(newLat, newLng);

        if (sent) {
            setSuccess("Simulated rider movement updated.");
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
                        onClick={() => {
                            setOnline(false);
                            logout();
                        }}
                        className="flex items-center gap-2 text-gray-600 hover:text-red-600"
                    >
                        <LogOut size={18} />
                        Logout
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
                        disabled={!rider}
                        onClick={toggleOnline}
                        className={`mt-5 px-5 py-3 rounded-xl font-medium flex items-center gap-2 ${
                            online
                                ? "bg-green-600"
                                : "bg-white text-red-600"
                        }`}
                    >

                        <Power size={18} />

                        {online ? "Go Offline" : "Go Online"}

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
                                onChange={e => setLat(e.target.value)}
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
                                onChange={e => setLng(e.target.value)}
                                className="w-full border rounded-xl p-3 mt-2"
                            />

                        </div>

                    </div>

                    <div className="flex flex-wrap gap-3 mt-5">

                        <button
                            onClick={async () => {

                                setError("");

                                if (await sendLocation()) {
                                    setSuccess("Location updated.");
                                }

                            }}
                            disabled={!rider}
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

                                    {order.status === "READY" && (

                                        <div className="space-y-3 mt-5">

                                            <button
                                                onClick={() =>
                                                    simulateMovement(
                                                        order.restaurant_lat,
                                                        order.restaurant_lng
                                                    )
                                                }
                                                className="w-full border border-red-200 text-red-600 py-3 rounded-xl"
                                            >
                                                Simulate Movement to Restaurant
                                            </button>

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
                                                onClick={() =>
                                                    simulateMovement(
                                                        order.delivery_lat,
                                                        order.delivery_lng
                                                    )
                                                }
                                                className="w-full border border-blue-200 text-blue-600 py-3 rounded-xl"
                                            >
                                                Simulate Movement to Customer
                                            </button>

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