require("dotenv").config();

const prisma = require("../src/config/db");
const redis = require("../src/config/redis");

const {
    updateRiderLocation
} = require("../src/services/location.service");

const {
    findEligibleRiders
} = require("../src/services/dispatch.service");

async function test() {
    try {
        const riders = await prisma.rider.findMany({
            take: 3
        });

        if (riders.length < 3) {
            console.log("At least 3 riders are required.");
            return;
        }

        const [riderA, riderB, riderC] = riders;

        console.log("Rider A:", riderA.id);
        console.log("Rider B:", riderB.id);
        console.log("Rider C:", riderC.id);

        // Nearby rider
        await updateRiderLocation(
            riderA.id, 15.3650, 75.1250
        );

        // Slightly farther rider
        await updateRiderLocation(
            riderB.id, 15.3750, 75.1350
        );

        // Outside the 3 km radius
        await updateRiderLocation(
            riderC.id, 15.4500, 75.2000
        );

        console.log("\nTEST 1: Eligible nearby riders");

        const eligible = await findEligibleRiders(
            15.3647, 75.1240
        );

        console.table(eligible);

        console.log("\nTEST 2: Exclude Rider A");

        const remaining = await findEligibleRiders(
            15.3647,
            75.1240,
            [riderA.id]
        );

        console.table(remaining);

    } catch (error) {
        console.error("Test failed:", error.message);
        process.exitCode = 1;

    } finally {
        await prisma.$disconnect();
        redis.disconnect();
    }
}

test();
