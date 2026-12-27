
import { useState, useEffect, useRef } from "react";

import {
    Bot,
    MessageCircle,
    X,
    Send,
    Loader2,
    Sparkles,
    AlertCircle
} from "lucide-react";

import api from "../services/api";

const QUICK_QUESTIONS = [
    "Where is my order?",
    "What is my delivery ETA?",
    "Is my payment confirmed?",
    "Who is my delivery partner?",
    "Why is my order delayed?",
    "Can I cancel my order?"
];

const WELCOME_MESSAGE = {
    role: "assistant",
    text: "Hi! 👋 I'm your Tomato Live assistant. Select an order and ask me anything about its status, delivery time or payment."
};

export default function SupportChat({ orders = [] }) {

    const [open, setOpen] = useState(false);
    const [orderId, setOrderId] = useState("");
    const [message, setMessage] = useState("");
    const [messages, setMessages] = useState([
        WELCOME_MESSAGE
    ]);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const bottomRef = useRef(null);
    const sendingRef = useRef(false);

    useEffect(() => {

        if (!orders.some(order => order.id === orderId)) {

            const activeOrder = orders.find(
                order => !["DELIVERED", "CANCELLED"]
                    .includes(order.status)
            );

            setOrderId(
                activeOrder?.id || orders[0]?.id || ""
            );

            setMessages([WELCOME_MESSAGE]);
        }

    }, [orders, orderId]);

    useEffect(() => {

        if (open) {
            bottomRef.current?.scrollIntoView({
                behavior: "smooth"
            });
        }

    }, [messages, loading, open]);

    function changeOrder(id) {

        setOrderId(id);
        setMessages([WELCOME_MESSAGE]);
        setError("");
    }

    async function sendMessage(text = message) {

        const trimmed = text.trim();

        if (!trimmed || sendingRef.current) {
            return;
        }

        if (!orderId) {
            setError("Please select an order first.");
            return;
        }

        if (trimmed.length > 500) {
            setError("Message cannot exceed 500 characters.");
            return;
        }

        sendingRef.current = true;

        setError("");
        setMessage("");
        setLoading(true);

        setMessages(previous => [
            ...previous,
            {
                role: "user",
                text: trimmed
            }
        ]);

        try {

            const response = await api.post(
                "/support/chat",
                {
                    order_id: orderId,
                    message: trimmed
                }
            );

            setMessages(previous => [
                ...previous,
                {
                    role: "assistant",
                    text: response.data.reply,
                    source: response.data.source
                }
            ]);

        } catch (err) {

            setMessages(previous => previous.slice(0, -1));

            const status = err.response?.status;

            if (status === 429) {

                const retryAfter =
                    err.response?.data?.retry_after_seconds || 60;

                setError(
                    `Too many requests. Please try again in ${retryAfter} seconds.`
                );

            } else if (status === 404) {

                setError("The selected order was not found.");

            } else {

                setError(
                    err.response?.data?.error ||
                    "Support is temporarily unavailable. Please try again."
                );
            }

            setMessage(trimmed);

        } finally {

            sendingRef.current = false;
            setLoading(false);
        }
    }

    return (

        <>

            {!open && (

                <button
                    onClick={() => setOpen(true)}
                    aria-label="Open customer support"
                    className="fixed bottom-6 right-6 z-40
                    bg-red-600 hover:bg-red-700 text-white
                    rounded-full shadow-xl p-4 flex
                    items-center gap-2 transition"
                >
                    <MessageCircle size={24} />

                    <span className="hidden sm:inline font-semibold">
                        AI Support
                    </span>

                </button>

            )}

            {open && (

                <section
                    aria-label="Customer support chat"
                    className="fixed bottom-4 right-4 left-4
                    sm:left-auto sm:w-[400px] z-50
                    h-[600px] max-h-[85dvh]
                    bg-white rounded-2xl shadow-2xl
                    border border-gray-200
                    flex flex-col overflow-hidden"
                >

                    {/* Header */}

                    <header className="bg-red-600 text-white p-4
                    flex items-center gap-3">

                        <div className="bg-white/20 rounded-xl p-2">
                            <Bot size={26} />
                        </div>

                        <div className="flex-1">

                            <h2 className="font-bold">
                                Tomato AI Assistant
                            </h2>

                            <p className="text-xs text-red-100">
                                Your delivery support assistant
                            </p>

                        </div>

                        <button
                            onClick={() => setOpen(false)}
                            aria-label="Close support chat"
                            className="hover:bg-white/20 p-2 rounded-lg"
                        >
                            <X size={20} />
                        </button>

                    </header>

                    {/* Order selection */}

                    <div className="p-3 border-b bg-gray-50">

                        <label
                            htmlFor="support-order"
                            className="text-xs font-semibold text-gray-600"
                        >
                            SELECT YOUR ORDER
                        </label>

                        <select
                            id="support-order"
                            value={orderId}
                            disabled={loading || orders.length === 0}
                            onChange={e => changeOrder(e.target.value)}
                            className="w-full mt-1 border rounded-lg
                            p-2 text-sm bg-white"
                        >

                            {orders.length === 0 && (
                                <option value="">
                                    No orders available
                                </option>
                            )}

                            {orders.map(order => (

                                <option
                                    key={order.id}
                                    value={order.id}
                                >
                                    {order.restaurant_name || "Order"}
                                    {" - #"}
                                    {order.id.slice(0, 8)}
                                    {" - "}
                                    {order.status}
                                </option>

                            ))}

                        </select>

                    </div>

                    {/* Messages */}

                    <div
                        role="log"
                        aria-live="polite"
                        className="flex-1 overflow-y-auto p-4
                        space-y-4 bg-gray-50"
                    >

                        {messages.map((item, index) => (

                            <div
                                key={index}
                                className={`flex ${
                                    item.role === "user"
                                        ? "justify-end"
                                        : "justify-start"
                                }`}
                            >

                                <div className="max-w-[85%]">

                                    <div
                                        className={`rounded-2xl px-4 py-3
                                        text-sm leading-relaxed
                                        whitespace-pre-wrap break-words ${
                                            item.role === "user"
                                                ? "bg-red-600 text-white"
                                                : "bg-white border text-gray-800"
                                        }`}
                                    >
                                        {item.text}
                                    </div>

                                    {item.source && (

                                        <div className="flex items-center
                                        gap-1 mt-1 text-[10px] text-gray-500">

                                            <Sparkles size={11} />

                                            {item.source === "llm"
                                                ? "AI-generated response"
                                                : "Automated support response"}

                                        </div>

                                    )}

                                </div>

                            </div>

                        ))}

                        {loading && (

                            <div className="flex items-center gap-2
                            text-sm text-gray-500">

                                <Loader2
                                    size={17}
                                    className="animate-spin"
                                />

                                Assistant is thinking...

                            </div>

                        )}

                        <div ref={bottomRef} />

                    </div>

                    {/* Error message */}

                    {error && (

                        <div
                            role="alert"
                            className="mx-3 mt-2 p-2 rounded-lg
                            bg-red-50 text-red-700 text-xs
                            flex items-center gap-2"
                        >

                            <AlertCircle size={16} />

                            {error}

                        </div>

                    )}

                    {/* Quick questions */}

                    <div className="px-3 py-2 flex gap-2
                    overflow-x-auto border-t">

                        {QUICK_QUESTIONS.map(question => (

                            <button
                                key={question}
                                disabled={loading || !orderId}
                                onClick={() => sendMessage(question)}
                                className="shrink-0 text-xs
                                border border-red-200 text-red-600
                                rounded-full px-3 py-2
                                hover:bg-red-50
                                disabled:opacity-50"
                            >
                                {question}
                            </button>

                        ))}

                    </div>

                    {/* Message input */}

                    <form
                        onSubmit={e => {
                            e.preventDefault();
                            sendMessage();
                        }}
                        className="p-3 border-t"
                    >

                        <div className="flex items-center gap-2">

                            <input
                                value={message}
                                onChange={e => setMessage(e.target.value)}
                                placeholder="Ask about your order..."
                                maxLength={500}
                                disabled={loading || !orderId}
                                aria-label="Support message"
                                className="flex-1 min-w-0 border
                                rounded-xl px-3 py-3 text-sm
                                focus:outline-none focus:ring-2
                                focus:ring-red-400"
                            />

                            <button
                                type="submit"
                                aria-label="Send message"
                                disabled={
                                    loading ||
                                    !message.trim() ||
                                    !orderId
                                }
                                className="bg-red-600 hover:bg-red-700
                                text-white p-3 rounded-xl
                                disabled:opacity-50"
                            >

                                {loading
                                    ? <Loader2
                                        size={20}
                                        className="animate-spin"
                                      />
                                    : <Send size={20} />
                                }

                            </button>

                        </div>

                        <div className="flex justify-between mt-2
                        text-[10px] text-gray-400">

                            <span>AI-assisted order support</span>

                            <span>{message.length}/500</span>

                        </div>

                    </form>

                </section>

            )}

        </>

    );
}
