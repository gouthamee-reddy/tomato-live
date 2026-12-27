import { useEffect, useState, useRef } from "react";
import {
    ChefHat, LogOut, Clock, CheckCircle,
    Package, Bike, RefreshCw, AlertCircle,
    Loader2, IndianRupee, MapPin
} from "lucide-react";

import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import LiveTracking from "../components/LiveTracking";

const money = amount =>
    Number(amount).toLocaleString("en-IN", {
        style: "currency",
        currency: "INR"
    });

const errorMessage = error =>
    error.response?.data?.error?.message ||
    error.message ||
    "Something went wrong";

const STATUS_STYLES = {
    PLACED: "bg-blue-100 text-blue-700",
    ACCEPTED: "bg-orange-100 text-orange-700",
    READY: "bg-green-100 text-green-700",
    PICKED_UP: "bg-purple-100 text-purple-700",
    DELIVERED: "bg-green-100 text-green-700",
    CANCELLED: "bg-gray-100 text-gray-600"
};

export default function RestaurantDashboard() {

    const { user, logout } = useAuth();

    const [profile, setProfile] = useState(null);
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(null);
    const [trackingOrder, setTrackingOrder] = useState(null);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const [filter, setFilter] = useState("ALL");

    const requestLock = useRef(false);
    const actionLock = useRef(false);

    async function loadOrders() {

        if (requestLock.current) return;

        requestLock.current = true;

        try {
            const response = await api.get("/orders");
            setOrders(response.data.orders);
        } finally {
            requestLock.current = false;
        }
    }

    async function loadDashboard() {

        try {
            setLoading(true);
            setError("");

            const response = await api.get("/auth/profile");

            setProfile(response.data.user.restaurant);

            await loadOrders();

        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {

        loadDashboard();

        const interval = setInterval(() => {
            loadOrders().catch(err => {
                setError(errorMessage(err));
            });
        }, 5000);

        return () => clearInterval(interval);

    }, []);

    async function updateStatus(orderId, status) {

        if (actionLock.current) return;

        actionLock.current = true;

        try {
            setBusy(orderId);
            setError("");
            setSuccess("");

            const response = await api.post(
                `/orders/${orderId}/status`,
                { status }
            );

            setOrders(previous =>
                previous.map(order =>
                    order.id === orderId
                        ? { ...order, ...response.data }
                        : order
                )
            );

            setSuccess(
                status === "ACCEPTED"
                    ? "Order accepted successfully."
                    : status === "READY"
                    ? "Order marked ready. Rider dispatch initiated."
                    : "Order cancelled."
            );

            await loadOrders();

        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setBusy(null);
            actionLock.current = false;
        }
    }

    const incoming = orders.filter(
        order => order.status === "PLACED"
    );

    const preparing = orders.filter(
        order => order.status === "ACCEPTED"
    );

    const ready = orders.filter(
        order => order.status === "READY"
    );

    const delivered = orders.filter(
        order => order.status === "DELIVERED"
    );

    const revenue = delivered
        .filter(order => order.payment_status === "PAID")
        .reduce(
            (sum, order) => sum + Number(order.total),
            0
        );

    const visibleOrders =
        filter === "ALL"
            ? orders
            : orders.filter(
                order => order.status === filter
            );

    return (

        <div className="min-h-screen bg-gray-50">

            {/* Header */}

            <header className="bg-white border-b sticky top-0 z-30">

                <div className="max-w-7xl mx-auto px-5 py-4 flex items-center justify-between">

                    <div className="flex items-center gap-3">

                        <div className="bg-red-600 text-white p-3 rounded-xl">
                            <ChefHat size={24} />
                        </div>

                        <div>
                            <h1 className="text-xl font-bold text-red-600">
                                Tomato Live
                            </h1>

                            <p className="text-xs text-gray-500">
                                Restaurant Dashboard
                            </p>
                        </div>

                    </div>

                    <button
                        onClick={logout}
                        className="flex items-center gap-2 text-gray-600 hover:text-red-600"
                    >
                        <LogOut size={18} />
                        Logout
                    </button>

                </div>

            </header>

            <main className="max-w-7xl mx-auto p-5 space-y-7">

                {/* Hero */}

                <section className="bg-gradient-to-r from-red-800 to-red-500 text-white rounded-3xl p-8 md:p-10">

                    <p className="text-red-200 text-sm">
                        RESTAURANT PARTNER
                    </p>

                    <h2 className="text-3xl md:text-4xl font-bold mt-2">
                        {profile?.name || user?.name}
                    </h2>

                    <p className="text-red-100 mt-3">
                        Manage incoming orders, prepare food and
                        hand deliveries over to riders.
                    </p>

                    <p className="text-sm mt-5 flex items-center gap-2">
                        <RefreshCw size={16} />
                        Orders refresh every 5 seconds
                    </p>

                </section>

                {/* Notifications */}

                {error && (
                    <div className="bg-red-50 text-red-700 border border-red-200 p-4 rounded-xl flex gap-2">
                        <AlertCircle size={20} />
                        {error}
                    </div>
                )}

                {success && (
                    <div className="bg-green-50 text-green-700 border border-green-200 p-4 rounded-xl flex gap-2">
                        <CheckCircle size={20} />
                        {success}
                    </div>
                )}

                {/* Statistics */}

                <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">

                    {[
                        {
                            label: "New Orders",
                            value: incoming.length,
                            Icon: Package
                        },
                        {
                            label: "Preparing",
                            value: preparing.length,
                            Icon: Clock
                        },
                        {
                            label: "Ready",
                            value: ready.length,
                            Icon: Bike
                        },
                        {
                            label: "Delivered",
                            value: delivered.length,
                            Icon: CheckCircle
                        },
                        {
                            label: "Delivered Order Value",
                            value: money(revenue),
                            Icon: IndianRupee
                        }
                    ].map(({ label, value, Icon }) => (

                        <div
                            key={label}
                            className="bg-white border rounded-2xl p-5"
                        >

                            <div className="bg-red-50 text-red-600 p-2.5 rounded-xl w-fit mb-3">
                                <Icon size={22} />
                            </div>

                            <p className="text-sm text-gray-500">
                                {label}
                            </p>

                            <h3 className="text-xl font-bold mt-1">
                                {value}
                            </h3>

                        </div>

                    ))}

                </section>

                {/* Order management */}

                <section>

                    <div className="flex flex-wrap items-center justify-between gap-3 mb-5">

                        <h2 className="text-2xl font-bold">
                            Manage Orders
                        </h2>

                        <button
                            onClick={loadDashboard}
                            disabled={loading}
                            className="flex items-center gap-2 text-gray-600 hover:text-red-600"
                        >
                            <RefreshCw
                                size={18}
                                className={loading ? "animate-spin" : ""}
                            />
                            Refresh
                        </button>

                    </div>

                    {/* Filters */}

                    <div className="flex flex-wrap gap-2 mb-6">

                        {[
                            ["ALL", "All Orders"],
                            ["PLACED", "New"],
                            ["ACCEPTED", "Preparing"],
                            ["READY", "Ready"],
                            ["PICKED_UP", "Picked Up"],
                            ["DELIVERED", "Delivered"],
                            ["CANCELLED", "Cancelled"]
                        ].map(([value, label]) => (

                            <button
                                key={value}
                                onClick={() => setFilter(value)}
                                className={`px-4 py-2 rounded-xl text-sm font-medium ${
                                    filter === value
                                        ? "bg-red-600 text-white"
                                        : "bg-white border text-gray-600 hover:bg-red-50"
                                }`}
                            >
                                {label}
                            </button>

                        ))}

                    </div>

                    {loading ? (

                        <div className="flex justify-center p-12">
                            <Loader2 className="animate-spin text-red-600" />
                        </div>

                    ) : visibleOrders.length === 0 ? (

                        <div className="bg-white border rounded-2xl p-12 text-center">

                            <Package
                                size={45}
                                className="mx-auto text-gray-300 mb-3"
                            />

                            <h3 className="font-semibold">
                                No orders in this category
                            </h3>

                            <p className="text-gray-500 text-sm mt-2">
                                New orders will appear automatically.
                            </p>

                        </div>

                    ) : (

                        <div className="grid md:grid-cols-2 gap-5">

                            {visibleOrders.map(order => (

                                <article
                                    key={order.id}
                                    className="bg-white border rounded-2xl p-5"
                                >

                                    <div className="flex justify-between gap-3">

                                        <div>
                                            <h3 className="font-bold text-lg">
                                                #{order.id.slice(0, 8)}
                                            </h3>

                                            <p className="text-gray-500 text-sm mt-1">
                                                {order.customer_name}
                                            </p>
                                        </div>

                                        <span className={`px-3 py-1 rounded-full text-xs font-semibold self-start ${
                                            STATUS_STYLES[order.status] ||
                                            "bg-gray-100"
                                        }`}>
                                            {order.status.replaceAll("_", " ")}
                                        </span>

                                    </div>

                                    <div className="grid grid-cols-2 gap-4 mt-5 text-sm">

                                        <div>
                                            <p className="text-gray-500">
                                                Order Total
                                            </p>
                                            <p className="font-bold text-lg">
                                                {money(order.total)}
                                            </p>
                                        </div>

                                        <div>
                                            <p className="text-gray-500">
                                                Payment
                                            </p>
                                            <p className={`font-semibold ${
                                                order.payment_status === "PAID"
                                                    ? "text-green-600"
                                                    : "text-orange-600"
                                            }`}>
                                                {order.payment_status}
                                            </p>
                                        </div>

                                        <div>
                                            <p className="text-gray-500">
                                                Rider
                                            </p>
                                            <p className="font-medium">
                                                {order.rider_name || "Not assigned"}
                                            </p>
                                        </div>

                                        <div>
                                            <p className="text-gray-500">
                                                Received
                                            </p>
                                            <p className="font-medium">
                                                {new Date(
                                                    order.created_at
                                                ).toLocaleTimeString()}
                                            </p>
                                        </div>

                                    </div>

                                    {/* Accept order */}

                                    {order.status === "PLACED" && (

                                        <div className="mt-5">

                                            <button
                                                disabled={
                                                    busy !== null ||
                                                    order.payment_status !== "PAID"
                                                }
                                                onClick={() =>
                                                    updateStatus(
                                                        order.id,
                                                        "ACCEPTED"
                                                    )
                                                }
                                                className="w-full bg-red-600 hover:bg-red-700 text-white py-3 rounded-xl font-medium disabled:opacity-50"
                                            >
                                                {busy === order.id
                                                    ? "Processing..."
                                                    : order.payment_status === "PAID"
                                                    ? "Accept Order"
                                                    : "Waiting for Payment"}
                                            </button>

                                        </div>

                                    )}

                                    {/* Mark ready */}

                                    {order.status === "ACCEPTED" && (

                                        <button
                                            disabled={busy !== null}
                                            onClick={() =>
                                                updateStatus(
                                                    order.id,
                                                    "READY"
                                                )
                                            }
                                            className="mt-5 w-full bg-green-600 hover:bg-green-700 text-white py-3 rounded-xl font-medium disabled:opacity-50"
                                        >
                                            {busy === order.id
                                                ? "Processing..."
                                                : "Mark Ready for Pickup"}
                                        </button>

                                    )}

                                    {/* Dispatch status */}

                                    {order.status === "READY" && (

                                        <div className="mt-5 bg-green-50 text-green-700 rounded-xl p-3 flex items-center gap-2 text-sm">

                                            <Bike size={20} />

                                            {order.rider_id
                                                ? "Rider assigned — awaiting pickup"
                                                : "Searching for an available rider"}

                                        </div>

                                    )}

                                    {order.status === "PICKED_UP" && (

                                        <div className="mt-5 bg-purple-50 text-purple-700 rounded-xl p-3 text-sm flex gap-2">

                                            <Bike size={20} />
                                            Order is out for delivery

                                        </div>

                                    )}

                                    {order.status === "DELIVERED" && (

                                        <div className="mt-5 bg-green-50 text-green-700 rounded-xl p-3 text-sm flex gap-2">

                                            <CheckCircle size={20} />
                                            Successfully delivered

                                        </div>

                                    )}

                                    {order.rider_id &&
                                     ["READY", "PICKED_UP"].includes(order.status) && (
                                        <button
                                            onClick={() =>
                                                setTrackingOrder(order)
                                            }
                                            className="mt-3 w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white py-3 font-medium"
                                        >
                                            <MapPin size={18} />
                                            Track Rider
                                        </button>
                                    )}

                                    {/* Cancel unpaid orders */}

                                    {order.status === "PLACED" &&
                                     order.payment_status === "PENDING" && (

                                        <button
                                            disabled={busy !== null}
                                            onClick={() => {
                                                if (window.confirm(
                                                    "Cancel this unpaid order?"
                                                )) {
                                                    updateStatus(
                                                        order.id,
                                                        "CANCELLED"
                                                    );
                                                }
                                            }}
                                            className="mt-3 w-full border border-red-200 text-red-600 py-2 rounded-xl text-sm disabled:opacity-50"
                                        >
                                            Cancel Order
                                        </button>

                                    )}

                                </article>

                            ))}

                        </div>

                    )}

                </section>

            </main>

            {trackingOrder && (
                <LiveTracking
                    key={trackingOrder.id}
                    order={trackingOrder}
                    restaurant={{
                        id: profile?.id || trackingOrder.restaurant_id,
                        name: profile?.name || trackingOrder.restaurant_name,
                        latitude:
                            profile?.latitude ??
                            trackingOrder.restaurant_lat,
                        longitude:
                            profile?.longitude ??
                            trackingOrder.restaurant_lng
                    }}
                    audience="restaurant"
                    onClose={() => setTrackingOrder(null)}
                />
            )}

        </div>

    );
}