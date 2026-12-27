const redis = require("../config/redis");
const { getOrderChannel } = require("./event.service");

const subscriber = redis.duplicate();

const connections = new Map();

function sanitizeRestaurantOrder(order) {
    return {
        id: order.id,
        customer_id: null,
        restaurant_id: order.restaurant_id,
        rider_id: order.rider_id,
        status: order.status,
        payment_status: order.payment_status,
        total: order.total,
        delivery_lat: null,
        delivery_lng: null,
        created_at: order.created_at
    };
}

function formatMessageForAudience(message, audience) {

    if (audience !== "RESTAURANT") {
        return message;
    }

    let event;

    try {
        event = JSON.parse(message);
    } catch {
        console.error("Invalid order event received by SSE subscriber");
        return null;
    }

    switch (event.type) {
        case "ORDER_STATUS_UPDATED":
            return JSON.stringify({
                ...event,
                data: {
                    previous_status: event.data?.previous_status,
                    status: event.data?.status,
                    ...(event.data?.order
                        ? {
                            order: sanitizeRestaurantOrder(
                                event.data.order
                            )
                        }
                        : {})
                }
            });

        case "RIDER_ASSIGNED":
            return JSON.stringify({
                ...event,
                data: {
                    rider_id: event.data?.rider_id,
                    status: event.data?.status,
                    assigned_at: event.data?.assigned_at
                }
            });

        case "RIDER_LOCATION":
            return JSON.stringify({
                ...event,
                data: {
                    rider_id: event.data?.rider_id,
                    lat: event.data?.lat,
                    lng: event.data?.lng,
                    last_seen: event.data?.last_seen,
                    eta_minutes: null,
                    eta_to_restaurant_minutes:
                        event.data?.eta_to_restaurant_minutes
                }
            });

        default:
            return null;
    }
}

subscriber.on("message", (channel, message) => {

    const clients = connections.get(channel);

    if (!clients) return;

    for (const [res, audience] of clients) {

        if (!res.destroyed && !res.writableEnded) {
            const clientMessage = formatMessageForAudience(
                message,
                audience
            );

            if (clientMessage) {
                res.write(`data: ${clientMessage}\n\n`);
            }
        }

    }
});

subscriber.on("error", error => {
    console.error("SSE subscriber error:", error.message);
});

async function addConnection(orderId, res, { audience = "CUSTOMER" } = {}) {

    const channel = getOrderChannel(orderId);

    if (!connections.has(channel)) {
        connections.set(channel, new Map());
    }

    connections.get(channel).set(res, audience);

    try {
        await subscriber.subscribe(channel);
    } catch (error) {
        await removeConnection(orderId, res);
        throw error;
    }
}

async function removeConnection(orderId, res) {

    const channel = getOrderChannel(orderId);

    const clients = connections.get(channel);

    if (!clients) return;

    clients.delete(res);

    if (clients.size === 0) {

        connections.delete(channel);

        await subscriber.unsubscribe(channel);

    }
}

function sendEvent(res, event) {

    if (!res.destroyed && !res.writableEnded) {

        res.write(
            `data: ${JSON.stringify(event)}\n\n`
        );

    }
}

module.exports = {
    addConnection,
    removeConnection,
    sendEvent
};
