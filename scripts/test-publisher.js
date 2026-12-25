require("dotenv").config();

const redis = require("../src/config/redis");
const { publishOrderEvent } = require("../src/services/event.service");

async function test() {

    try {

        const event = await publishOrderEvent(
            "test-order-123",
            "RIDER_LOCATION",
            {
                rider_id: "test-rider",
                lat: 15.3647,
                lng: 75.1240
            }
        );

        console.log("Event published:", event);

    } finally {

        await redis.quit();

    }
}

test().catch(console.error);
