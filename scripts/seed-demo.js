require("dotenv").config();

const prisma = require("../src/config/db");
const redis = require("../src/config/redis");

const { hashPassword } = require("../src/utils/password");

const {
    updateRiderLocation
} = require("../src/services/location.service");

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "TomatoDemo@2026";

const LOCATION = {
    lat: 15.3647,
    lng: 75.1240
};

async function main() {

    if (process.env.DEMO_SEED_ENABLED !== "true") {
        throw new Error("Demo seeding is disabled");
    }

    const passwordHash = await hashPassword(DEMO_PASSWORD);

    console.log("\nCreating Tomato Live demo accounts...\n");

    const accounts = [
        {
            name: "Demo Customer",
            email: "customer@tomatolive.demo",
            role: "CUSTOMER"
        },
        {
            name: "Tomato Kitchen",
            email: "restaurant@tomatolive.demo",
            role: "RESTAURANT"
        },
        {
            name: "Demo Rider",
            email: "rider@tomatolive.demo",
            role: "RIDER"
        }
    ];

    const result = await prisma.$transaction(async (tx) => {

        const users = [];

        for (const account of accounts) {

            const user = await tx.user.upsert({
                where: {
                    email: account.email
                },
                update: {
                    name: account.name,
                    passwordHash,
                    role: account.role
                },
                create: {
                    ...account,
                    passwordHash
                }
            });

            users.push(user);
        }

        const customer = users.find(
            user => user.role === "CUSTOMER"
        );

        const restaurantUser = users.find(
            user => user.role === "RESTAURANT"
        );

        const riderUser = users.find(
            user => user.role === "RIDER"
        );

        let restaurant = await tx.restaurant.findFirst({
            where: {
                userId: restaurantUser.id
            }
        });

        if (!restaurant) {
            restaurant = await tx.restaurant.create({
                data: {
                    userId: restaurantUser.id,
                    name: "Tomato Kitchen",
                    latitude: LOCATION.lat,
                    longitude: LOCATION.lng
                }
            });
        }

        let rider = await tx.rider.findFirst({
            where: {
                userId: riderUser.id
            }
        });

        if (!rider) {
            rider = await tx.rider.create({
                data: {
                    userId: riderUser.id,
                    capacity: 2,
                    activeCount: 0
                }
            });
        }

        return {
            users,
            customer,
            restaurant,
            rider
        };
    });

    await updateRiderLocation(
        result.rider.id,
        LOCATION.lat,
        LOCATION.lng
    );

    console.log("Demo accounts created successfully!\n");

    console.table(
        result.users.map(user => ({
            role: user.role,
            name: user.name,
            email: user.email
        }))
    );

    console.log("\nDemo password:", DEMO_PASSWORD);

    console.log("\nCustomer ID:", result.customer.id);
    console.log("Restaurant ID:", result.restaurant.id);
    console.log("Rider ID:", result.rider.id);

    console.log("\nDemo seeding completed.");
}

main()
    .catch(error => {
        console.error("Demo seeding failed:", error.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
        redis.disconnect();
    });