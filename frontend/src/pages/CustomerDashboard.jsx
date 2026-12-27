import { useEffect, useState, useRef } from "react";
import {
    Utensils, ShoppingBag, MapPin, LogOut,
    CreditCard, RefreshCw, Clock, CheckCircle,
    AlertCircle, ChefHat, Loader2, ShoppingCart, X
} from "lucide-react";

import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import LiveTracking from "../components/LiveTracking";
import SupportChat from "../components/SupportChat";

const STATUS_STYLES = {
    PLACED: "bg-blue-100 text-blue-700",
    ACCEPTED: "bg-indigo-100 text-indigo-700",
    READY: "bg-orange-100 text-orange-700",
    PICKED_UP: "bg-purple-100 text-purple-700",
    DELIVERED: "bg-green-100 text-green-700",
    CANCELLED: "bg-gray-100 text-gray-600"
};

const money = (amount) =>
    Number(amount).toLocaleString("en-IN", {
        style: "currency",
        currency: "INR"
    });

const errorMessage = (error) =>
    error.response?.data?.error?.message ||
    error.message ||
    "Something went wrong";

export default function CustomerDashboard() {

    const { user, logout } = useAuth();

    const [restaurants, setRestaurants] = useState([]);
    const [orders, setOrders] = useState([]);
    const [selected, setSelected] = useState(null);
    const [cart, setCart] = useState(null);
    const [checkoutOrder, setCheckoutOrder] = useState(null);
    const [paymentComplete, setPaymentComplete] = useState(false);
    const [trackingOrder, setTrackingOrder] = useState(null);

    const [total, setTotal] = useState("350");
    const [lat, setLat] = useState("15.3750");
    const [lng, setLng] = useState("75.1350");

    const [loading, setLoading] = useState(true);
    const [placing, setPlacing] = useState(false);
    const [paying, setPaying] = useState(null);

    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const orderAttempt = useRef(null);
    const placingLock = useRef(false);
    const payingLock = useRef(false);

    async function loadOrders() {
        const response = await api.get("/orders");
        setOrders(response.data.orders);
    }

    async function loadDashboard() {
        try {
            setLoading(true);
            setError("");

            const [restaurantResponse, orderResponse] =
                await Promise.all([
                    api.get("/restaurants"),
                    api.get("/orders")
                ]);

            setRestaurants(
                restaurantResponse.data.restaurants
            );

            setOrders(orderResponse.data.orders);

        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        loadDashboard();
    }, []);

    async function placeOrder(event) {
        event.preventDefault();

        if (!selected || placingLock.current) return;

        const payload = {
            restaurant_id: selected.id,
            total: Number(total),
            delivery_lat: Number(lat),
            delivery_lng: Number(lng)
        };

        if (
            !Number.isFinite(payload.total) ||
            payload.total <= 0 ||
            !Number.isFinite(payload.delivery_lat) ||
            !Number.isFinite(payload.delivery_lng) ||
            Math.abs(payload.delivery_lat) > 90 ||
            Math.abs(payload.delivery_lng) > 180
        ) {
            setError("Enter a valid amount and location.");
            return;
        }

        const fingerprint = JSON.stringify(payload);

        if (
            !orderAttempt.current ||
            orderAttempt.current.fingerprint !== fingerprint
        ) {
            orderAttempt.current = {
                fingerprint,
                key: crypto.randomUUID()
            };
        }

        placingLock.current = true;

        try {
            setPlacing(true);
            setError("");
            setSuccess("");

            const response = await api.post("/orders", payload, {
                headers: {
                    "Idempotency-Key": orderAttempt.current.key
                }
            });

            orderAttempt.current = null;

            setCheckoutOrder({
                ...response.data,
                restaurant_name: selected.name,
                restaurant_id: selected.id,
                total: Number(total)
            });
            setPaymentComplete(false);
            setCart(null);
            setSelected(null);
            setSuccess(
                "Order created. Complete payment to confirm."
            );

            await loadOrders();

        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setPlacing(false);
            placingLock.current = false;
        }
    }

    async function payOrder(orderId) {

        if (payingLock.current) return;

        payingLock.current = true;

        try {
            setPaying(orderId);
            setError("");
            setSuccess("");

            await api.post(`/payments/demo/${orderId}`);

            setSuccess("Demo payment successful!");
            if (checkoutOrder?.id === orderId) {
                setPaymentComplete(true);
            }

            await loadOrders();

        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setPaying(null);
            payingLock.current = false;
        }
    }

    function useCurrentLocation() {

        if (!navigator.geolocation) {
            setError("Geolocation is not supported.");
            return;
        }

        navigator.geolocation.getCurrentPosition(
            position => {
                setLat(
                    position.coords.latitude.toFixed(6)
                );
                setLng(
                    position.coords.longitude.toFixed(6)
                );
            },
            () => {
                setError(
                    "Location unavailable. Enter coordinates manually."
                );
            }
        );
    }

    const activeOrders = orders.filter(order =>
        !["DELIVERED", "CANCELLED"].includes(order.status)
    );

    const deliveredOrders = orders.filter(order =>
        order.status === "DELIVERED"
    );

    return (
        <div className="min-h-screen bg-gray-50">

            {/* Navigation */}

            <header className="bg-white border-b sticky top-0 z-30">
                <div className="max-w-7xl mx-auto px-5 py-4 flex items-center justify-between">

                    <div className="flex items-center gap-3">
                        <div className="bg-red-600 text-white p-2.5 rounded-xl">
                            <Utensils size={23} />
                        </div>

                        <div>
                            <h1 className="text-xl font-bold text-red-600">
                                Tomato Live
                            </h1>
                            <p className="text-xs text-gray-500">
                                Customer Dashboard
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-3">
                        <button
                            onClick={() => {
                                setError("");
                                if (cart) setSelected(cart);
                            }}
                            className="relative p-2 text-red-600"
                            aria-label="View cart"
                        >
                            <ShoppingCart size={24} />
                            {cart && (
                                <span className="absolute -top-1 -right-1 bg-red-600 text-white text-xs rounded-full px-1.5">
                                    1
                                </span>
                            )}
                        </button>
                        <span className="hidden sm:block text-sm font-medium">
                            {user?.name}
                        </span>

                        <button
                            onClick={logout}
                            className="flex items-center gap-2 text-gray-600 hover:text-red-600"
                        >
                            <LogOut size={18} />
                            Logout
                        </button>
                    </div>
                </div>
            </header>

            <main className="max-w-7xl mx-auto p-5 space-y-8 pb-32">

                {/* Hero */}

                <section className="rounded-3xl bg-gradient-to-r from-red-700 to-red-500 p-8 md:p-12 text-white">

                    <span className="text-sm text-red-100">
                        FOOD DELIVERY, SIMPLIFIED
                    </span>

                    <h2 className="text-3xl md:text-4xl font-bold mt-3">
                        Hungry, {user?.name?.split(" ")[0]}?
                    </h2>

                    <p className="mt-3 text-red-100">
                        Order your favourites and follow every step
                        of your delivery.
                    </p>

                    <div className="flex items-center gap-2 mt-5 text-sm">
                        <MapPin size={17} />
                        Live delivery tracking
                    </div>

                </section>

                {/* Notifications */}

                {error && (
                    <div className="flex gap-3 items-center bg-red-50 text-red-700 border border-red-200 p-4 rounded-xl">
                        <AlertCircle size={20} />
                        {error}
                    </div>
                )}

                {success && (
                    <div className="flex gap-3 items-center bg-green-50 text-green-700 border border-green-200 p-4 rounded-xl">
                        <CheckCircle size={20} />
                        {success}
                    </div>
                )}

                {/* Statistics */}

                <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">

                    {[
                        {
                            label: "Total Orders",
                            value: orders.length,
                            Icon: ShoppingBag
                        },
                        {
                            label: "Active Orders",
                            value: activeOrders.length,
                            Icon: Clock
                        },
                        {
                            label: "Delivered",
                            value: deliveredOrders.length,
                            Icon: CheckCircle
                        }
                    ].map(({ label, value, Icon }) => (

                        <div
                            key={label}
                            className="bg-white rounded-2xl border p-5 flex items-center gap-4"
                        >
                            <div className="bg-red-50 text-red-600 p-3 rounded-xl">
                                <Icon size={24} />
                            </div>

                            <div>
                                <p className="text-gray-500 text-sm">
                                    {label}
                                </p>

                                <h3 className="text-2xl font-bold">
                                    {value}
                                </h3>
                            </div>
                        </div>
                    ))}

                </section>

                {/* Restaurants */}

                <section>

                    <div className="flex items-center justify-between mb-5">

                        <h2 className="text-2xl font-bold">
                            Explore Restaurants
                        </h2>

                        <button
                            onClick={loadDashboard}
                            disabled={loading}
                            className="flex items-center gap-2 text-gray-500 hover:text-red-600"
                        >
                            <RefreshCw
                                size={18}
                                className={loading ? "animate-spin" : ""}
                            />
                            Refresh
                        </button>

                    </div>

                    {loading ? (
                        <div className="flex justify-center p-10">
                            <Loader2 className="animate-spin text-red-600" />
                        </div>
                    ) : restaurants.length === 0 ? (
                        <p className="text-gray-500">
                            No restaurants available.
                        </p>
                    ) : (

                        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">

                            {restaurants.map(restaurant => (

                                <article
                                    key={restaurant.id}
                                    className="bg-white border rounded-2xl overflow-hidden hover:shadow-lg transition"
                                >

                                    <div className="h-36 bg-gradient-to-br from-orange-100 to-red-100 flex items-center justify-center">
                                        <ChefHat
                                            size={64}
                                            className="text-red-400"
                                        />
                                    </div>

                                    <div className="p-5">

                                        <h3 className="text-lg font-bold">
                                            {restaurant.name}
                                        </h3>

                                        <p className="text-sm text-gray-500 flex items-center gap-1 mt-2">
                                            <MapPin size={15} />
                                            Delivery available
                                        </p>

                                        <button
                                            onClick={() => {
                                                if (cart && cart.id !== restaurant.id &&
    !window.confirm("Replace your current cart?")) return;
                                                setCart(restaurant);
                                                setError("");
                                                setSuccess("");
                                            }}
                                            className="mt-5 w-full bg-red-600 hover:bg-red-700 text-white rounded-xl py-3 font-medium"
                                        >
                                            Add to Cart
                                        </button>

                                    </div>

                                </article>

                            ))}

                        </div>

                    )}

                </section>

                {/* Order History */}

                <section>

                    <h2 className="text-2xl font-bold mb-5">
                        My Orders
                    </h2>

                    {orders.length === 0 ? (

                        <div className="bg-white border rounded-2xl p-12 text-center">

                            <ShoppingBag
                                size={45}
                                className="mx-auto text-gray-300 mb-4"
                            />

                            <h3 className="font-semibold">
                                No orders yet
                            </h3>

                            <p className="text-gray-500 text-sm mt-2">
                                Choose a restaurant to get started.
                            </p>

                        </div>

                    ) : (

                        <div className="space-y-4">

                            {orders.map(order => (

                                <article
                                    key={order.id}
                                    className="bg-white border rounded-2xl p-5"
                                >

                                    <div className="flex flex-wrap justify-between gap-3">

                                        <div>
                                            <h3 className="font-bold text-lg">
                                                {order.restaurant_name}
                                            </h3>

                                            <p className="text-xs text-gray-400 mt-1">
                                                #{order.id.slice(0, 8)}
                                            </p>
                                        </div>

                                        <span className={`px-3 py-1 rounded-full text-xs font-semibold self-start ${
                                            STATUS_STYLES[order.status] ||
                                            "bg-gray-100"
                                        }`}>
                                            {order.status.replaceAll("_", " ")}
                                        </span>

                                    </div>

                                    <div className="mt-4 flex flex-wrap gap-6 text-sm">

                                        <div>
                                            <p className="text-gray-500">
                                                Amount
                                            </p>

                                            <p className="font-bold">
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

                                    </div>

                                    {order.payment_status === "PENDING" &&
                                     order.status === "PLACED" && (

                                        <button
                                            disabled={paying !== null}
                                            onClick={() => payOrder(order.id)}
                                            className="mt-5 flex items-center justify-center gap-2 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white px-5 py-3 rounded-xl"
                                        >

                                            {paying === order.id ? (
                                                <Loader2
                                                    size={18}
                                                    className="animate-spin"
                                                />
                                            ) : (
                                                <CreditCard size={18} />
                                            )}

                                            Demo Pay {money(order.total)}

                                        </button>

                                    )}

                                    {order.payment_status === "PAID" &&
                                     !["DELIVERED", "CANCELLED"].includes(order.status) && (

                                        <button
                                            onClick={() => setTrackingOrder(order)}
                                            className="mt-5 flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-3 rounded-xl font-medium"
                                        >
                                            <MapPin size={18} />
                                            Track Order
                                        </button>

                                    )}

                                    <p className="mt-4 text-xs text-gray-400">
                                        {new Date(order.created_at).toLocaleString()}
                                    </p>

                                </article>

                            ))}

                        </div>

                    )}

                </section>

            </main>

            <SupportChat orders={orders} />

            {trackingOrder && (
                <LiveTracking
                    key={trackingOrder.id}
                    order={trackingOrder}
                    restaurant={restaurants.find(
                        restaurant =>
                            restaurant.id === trackingOrder.restaurant_id
                    )}
                    onClose={() => {
                        setTrackingOrder(null);
                        loadOrders().catch(err =>
                            setError(errorMessage(err))
                        );
                    }}
                />
            )}

            {cart && !selected && !checkoutOrder && (
    <div className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t shadow-lg p-3">
        <div className="max-w-lg mx-auto flex items-center gap-3">
            <button
                onClick={() => {
                    setError("");
                    setSelected(cart);
                }}
                className="flex-1 bg-red-600 text-white rounded-xl p-4 font-semibold flex items-center justify-center gap-2"
            >
                <ShoppingCart size={20} />
                View Cart (1)
            </button>
            <button
                onClick={() => setCart(null)}
                className="border rounded-xl p-4"
                aria-label="Remove cart"
            >
                <X size={20} />
            </button>
        </div>
    </div>
)}

{checkoutOrder && (
    <div className="fixed inset-0 bg-black/60 z-[100] flex items-end sm:items-center justify-center sm:p-4">
        <div className="bg-white rounded-t-3xl sm:rounded-2xl w-full max-w-md p-6 max-h-[95dvh] overflow-y-auto">
            <div className="flex justify-between items-center mb-5">
                <h2 className="text-2xl font-bold">
                    {paymentComplete ? "Order Confirmed" : "Checkout"}
                </h2>
                <button
                    disabled={paying !== null}
                    onClick={() => setCheckoutOrder(null)}
                    aria-label="Close checkout"
                >
                    <X size={24} />
                </button>
            </div>

            {paymentComplete ? (
                <div className="text-center space-y-4">
                    <CheckCircle size={64} className="mx-auto text-green-600" />
                    <h3 className="text-xl font-bold text-green-600">
                        Payment Successful!
                    </h3>
                    <p>{checkoutOrder.restaurant_name}</p>
                    <p className="text-2xl font-bold">
                        {money(checkoutOrder.total)}
                    </p>
                    <p className="text-sm text-gray-500">
                        Order #{checkoutOrder.id.slice(0, 8)}
                    </p>
                    <button
                        onClick={() => {
                            const order = orders.find(
                                o => o.id === checkoutOrder.id
                            );
                            if (order) {
                                setTrackingOrder(order);
                                setCheckoutOrder(null);
                            } else {
                                loadOrders().catch(err =>
                                    setError(errorMessage(err))
                                );
                            }
                        }}
                        className="w-full bg-red-600 text-white rounded-xl p-4 font-semibold"
                    >
                        Track Order
                    </button>
                    <button
                        onClick={() => setCheckoutOrder(null)}
                        className="w-full border rounded-xl p-3"
                    >
                        Continue Browsing
                    </button>
                </div>
            ) : (
                <div className="space-y-5">
                    <div className="bg-gray-50 rounded-xl p-4">
                        <p className="font-semibold">
                            {checkoutOrder.restaurant_name}
                        </p>
                        <p className="text-sm text-gray-500 mt-1">
                            Total payable
                        </p>
                        <p className="text-3xl font-bold mt-2">
                            {money(checkoutOrder.total)}
                        </p>
                    </div>

                    <div className="border border-red-200 bg-red-50 rounded-xl p-4">
                        <div className="flex gap-2 items-center font-semibold">
                            <CreditCard size={22} />
                            Demo Payment
                        </div>
                        <p className="text-sm text-gray-500 mt-2">
                            No real money will be charged.
                        </p>
                    </div>

                    {error && (
                        <p className="text-red-600 text-sm">{error}</p>
                    )}

                    <button
                        disabled={paying !== null}
                        onClick={() => payOrder(checkoutOrder.id)}
                        className="w-full bg-red-600 text-white rounded-xl p-4 font-semibold disabled:opacity-50"
                    >
                        {paying ? "Processing..." : "Complete Payment"}
                    </button>
                </div>
            )}
        </div>
    </div>
)}

{/* Order Placement Modal */}

            {selected && (

                <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">

                    <div className="bg-white rounded-2xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto">

                        <h2 className="text-2xl font-bold">
                            My Cart
                        </h2>

                        <p className="text-gray-500 mt-1">
                            {selected.name}
                        </p>

                        <form
                            onSubmit={placeOrder}
                            className="space-y-4 mt-6"
                        >

                            <div>
                                <label className="text-sm font-medium">
                                    Order amount (â‚¹)
                                </label>

                                <input
                                    type="number"
                                    min="1"
                                    step="0.01"
                                    required
                                    value={total}
                                    disabled={placing}
                                    onChange={e => setTotal(e.target.value)}
                                    className="w-full border rounded-xl p-3 mt-1"
                                />
                            </div>

                            <div>
                                <label className="text-sm font-medium">
                                    Delivery latitude
                                </label>

                                <input
                                    type="number"
                                    step="any"
                                    min="-90"
                                    max="90"
                                    required
                                    disabled={placing}
                                    value={lat}
                                    onChange={e => setLat(e.target.value)}
                                    className="w-full border rounded-xl p-3 mt-1"
                                />
                            </div>

                            <div>
                                <label className="text-sm font-medium">
                                    Delivery longitude
                                </label>

                                <input
                                    type="number"
                                    step="any"
                                    min="-180"
                                    max="180"
                                    required
                                    disabled={placing}
                                    value={lng}
                                    onChange={e => setLng(e.target.value)}
                                    className="w-full border rounded-xl p-3 mt-1"
                                />
                            </div>

                            <button
                                type="button"
                                disabled={placing}
                                onClick={useCurrentLocation}
                                className="text-red-600 flex items-center gap-2 text-sm"
                            >
                                <MapPin size={17} />
                                Use my current location
                            </button>

                            <p className="text-xs text-gray-500">
                                Demo order only. No real payment will be collected.
                            </p>

                            {error && (
                                <p className="text-red-600 text-sm">
                                    {error}
                                </p>
                            )}

                            <div className="flex gap-3">

                                <button
                                    type="button"
                                    disabled={placing}
                                    onClick={() => setSelected(null)}
                                    className="flex-1 border rounded-xl py-3"
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    disabled={placing}
                                    className="flex-1 bg-red-600 text-white rounded-xl py-3 disabled:opacity-50"
                                >
                                    {placing
                                        ? "Placing..."
                                        : "Proceed to Pay"}
                                </button>

                            </div>

                        </form>

                    </div>

                </div>

            )}

        </div>
    );
}