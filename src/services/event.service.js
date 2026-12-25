const redis = require("../config/redis");

function getOrderChannel(orderId) {
    return `tomato:order:${orderId}:events`;
}

async function publishOrderEvent(orderId, type, data) {

    const event = {
        type,
        order_id: orderId,
        timestamp: new Date().toISOString(),
        data
    };

    const channel = getOrderChannel(orderId);

    await redis.publish(
        channel,
        JSON.stringify(event)
    );

    return event;
}

module.exports = {
    getOrderChannel,
    publishOrderEvent
};
