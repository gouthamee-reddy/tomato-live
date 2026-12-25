const redis = require("../config/redis");
const { getOrderChannel } = require("./event.service");

const subscriber = redis.duplicate();

const connections = new Map();

subscriber.on("message", (channel, message) => {

    const clients = connections.get(channel);

    if (!clients) return;

    for (const res of clients) {

        if (!res.destroyed && !res.writableEnded) {
            res.write(`data: ${message}\n\n`);
        }

    }
});

subscriber.on("error", error => {
    console.error("SSE subscriber error:", error.message);
});

async function addConnection(orderId, res) {

    const channel = getOrderChannel(orderId);

    if (!connections.has(channel)) {
        connections.set(channel, new Set());
    }

    connections.get(channel).add(res);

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
