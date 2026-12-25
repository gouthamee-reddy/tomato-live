const prisma = require("../config/db");

const {
    getRiderLocation
} = require("./location.service");

const {
    calculateETA
} = require("./eta.service");

const {
    detectIntent,
    INTENTS
} = require("./intent.service");
const {
    generateAIResponse
} = require("./llm.service");
async function getOrderContext(orderId, customerId) {

    const order = await prisma.order.findFirst({
        where: {
            id: orderId,
            customerId
        },
        include: {
            restaurant: true,
            rider: {
                include: {
                    user: {
                        select: {
                            name: true
                        }
                    }
                }
            }
        }
    });

    if (!order) {
        return null;
    }

    let riderLocation = null;

    if (
        order.riderId &&
        ["READY", "PICKED_UP"].includes(order.status)
    ) {
        try {
            riderLocation = await getRiderLocation(
                order.riderId
            );
        } catch (error) {
            console.error(
                "Rider location unavailable:",
                error.message
            );
        }
    }

    const eta = calculateETA(order, riderLocation);

    const elapsedMinutes = Math.max(
        0,
        Math.floor(
            (Date.now() - order.createdAt.getTime())
            / 60000
        )
    );

    return {
        order_id: order.id,
        status: order.status,
        payment_status: order.paymentStatus,
        restaurant_name: order.restaurant.name,
        total: Number(order.total),

        rider_assigned: Boolean(order.riderId),

        rider_name: order.rider?.user?.name || null,

        eta_minutes: Number.isFinite(eta) ? eta : null,

        elapsed_minutes: elapsedMinutes,

        created_at: order.createdAt,
        accepted_at: order.acceptedAt,
        ready_at: order.readyAt,
        assigned_at: order.assignedAt,
        picked_up_at: order.pickedUpAt,
        delivered_at: order.deliveredAt
    };
}

function getStatusMessage(context) {

    switch (context.status) {

        case "PLACED":
            return context.payment_status === "PAID"
                ? "Your order has been placed and is waiting for restaurant confirmation."
                : "Your order has been placed, but payment confirmation is pending.";

        case "ACCEPTED":
            return "The restaurant has accepted your order and is preparing your food.";

        case "READY":
            return context.rider_assigned
                ? "Your food is ready and a delivery partner has been assigned."
                : "Your food is ready. We are finding a delivery partner.";

        case "PICKED_UP":
            return "Your delivery partner has collected your food and is on the way.";

        case "DELIVERED":
            return "Your order has been successfully delivered.";

        case "CANCELLED":
            return "Your order has been cancelled.";

        default:
            return "Your current order status is unavailable.";
    }
}

function getETAMessage(context) {

    if (context.status === "DELIVERED") {
        return "Your order has already been delivered.";
    }

    if (context.status === "CANCELLED") {
        return "Your order has been cancelled.";
    }

    if (context.eta_minutes === null) {
        return "An estimated delivery time is not available yet.";
    }

    return `Your estimated delivery time is approximately ${context.eta_minutes} minutes.`;
}

function generateResponse(intent, context) {

    switch (intent) {

        case INTENTS.ORDER_STATUS:

            return `${getStatusMessage(context)} ${getETAMessage(context)}`;

        case INTENTS.ETA:

            return getETAMessage(context);

        case INTENTS.PAYMENT_STATUS:

            return context.payment_status === "PAID"
                ? `Your payment of Rs. ${context.total.toFixed(2)} has been successfully confirmed.`
                : "Your payment confirmation is currently pending.";

        case INTENTS.RIDER_STATUS:

            if (
                ["DELIVERED", "CANCELLED"].includes(
                    context.status
                )
            ) {
                return getStatusMessage(context);
            }

            if (!context.rider_assigned) {
                return "A delivery partner has not been assigned yet.";
            }

            return context.rider_name
                ? `Your delivery partner is ${context.rider_name}. ${getETAMessage(context)}`
                : `A delivery partner has been assigned. ${getETAMessage(context)}`;

        case INTENTS.DELAY:

            if (
                ["DELIVERED", "CANCELLED"].includes(
                    context.status
                )
            ) {
                return getStatusMessage(context);
            }

            return `Your order was placed ${context.elapsed_minutes} minutes ago. ${getStatusMessage(context)} ${getETAMessage(context)} We cannot confirm the exact reason for any delay at this time.`;

        case INTENTS.CANCELLATION:

            if (context.status === "CANCELLED") {
                return "Your order has already been cancelled.";
            }

            if (context.status === "DELIVERED") {
                return "Your order has already been delivered. Please contact customer support for further assistance.";
            }

            return "Please contact customer support to check cancellation or refund eligibility. This assistant cannot cancel orders or issue refunds.";

        default:

            return "I can help you with your order status, estimated delivery time, payment confirmation, delivery partner details and cancellation queries.";
    }
}

async function chat(orderId, customerId, message) {

    const context = await getOrderContext(
        orderId,
        customerId
    );

    if (!context) {
        return null;
    }

    const intent = detectIntent(message);

    const fallbackReply = generateResponse(
            intent,
            context
    );

    const aiReply = await generateAIResponse(
            intent,
            fallbackReply
    );

    const reply = aiReply || fallbackReply;

    return {
        order_id: orderId,
        intent,
        reply,
        source: aiReply ? "llm" : "rule_based",
        context: {
            status: context.status,
            payment_status: context.payment_status,
            rider_assigned: context.rider_assigned,
            eta_minutes: context.eta_minutes
        },
        timestamp: new Date().toISOString()
    };
}

module.exports = {
    getOrderContext,
    generateResponse,
    chat
};

