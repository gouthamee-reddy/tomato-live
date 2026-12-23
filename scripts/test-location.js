require("dotenv").config();

const redis = require("../src/config/redis");

const {
    updateRiderLocation,
    getRiderLocation,
    findNearbyRiders
} = require("../src/services/location.service");

const { randomUUID } = require("crypto");

const riderA = `test-a-${randomUUID()}`;
const riderB = `test-b-${randomUUID()}`;
const riderC = `test-c-${randomUUID()}`;

async function test() {
    try {
        // Store three rider locations
        await updateRiderLocation(riderA, 15.3650, 75.1250);
        await updateRiderLocation(riderB, 15.3750, 75.1350);
        await updateRiderLocation(riderC, 15.4500, 75.2000);

        console.log("\nTEST 1: Get Rider A location");

        console.log(await getRiderLocation(riderA));

        console.log("\nTEST 2: Find riders within 3 km");

        const nearby = await findNearbyRiders(
            15.3647,
            75.1240,
            3
        );

        console.table(nearby.filter(rider =>
            [riderA, riderB, riderC].includes(rider.rider_id)
        ));

        console.log("\nTEST 3: Check heartbeat expiry");

        const ttl = await redis.ttl(
            `tomato:rider:${riderA}:last_seen`
        );

        console.log("Seconds remaining:", ttl);

        console.log("\nTEST 4: Simulate Rider A going offline");

        await redis.del(`tomato:rider:${riderA}:last_seen`);

        console.log(await getRiderLocation(riderA));

        console.log("\nTEST 5: Search after Rider A goes offline");

        const remaining = await findNearbyRiders(
            15.3647,
            75.1240,
            3
        );

        console.table(remaining.filter(rider =>
            [riderA, riderB, riderC].includes(rider.rider_id)
        ));

    } catch (error) {
        console.error("Test failed:", error.message);
        process.exitCode = 1;

    } finally {
        try {
            await redis.zrem(
                "tomato:riders:geo",
                riderA, riderB, riderC
            );

            await redis.del(
                `tomato:rider:${riderA}:last_seen`,
                `tomato:rider:${riderB}:last_seen`,
                `tomato:rider:${riderC}:last_seen`
            );
        } finally {
            redis.disconnect();
        }
    }
}

test();
