require("dotenv").config();

const redis = require("../src/config/redis");
const { getOrderChannel } = require("../src/services/event.service");

const subscriber = redis.duplicate();

const channel = getOrderChannel("test-order-123");

subscriber.on("message", (receivedChannel, message) => {

    console.log("\nEvent received!");
    console.log("Channel:", receivedChannel);
    console.log("Event:", JSON.parse(message));

});

async function start() {

    await subscriber.subscribe(channel);

    console.log("Subscribed to:", channel);
    console.log("Waiting for events...");

}

start().catch(console.error);
