
require("dotenv").config();

const prisma = require("../src/config/db");
const { hashPassword } = require("../src/utils/password");

const restaurants = [
    {
        name: "Tomato Live Restaurant",
        email: "restaurant@tomatolive.demo",
        cuisineType: "Multi-cuisine",
        latitude: 15.3647,
        longitude: 75.1240
    },
    {
        name: "Spice Junction",
        email: "spice@tomatolive.demo",
        cuisineType: "North Indian",
        latitude: 15.3662,
        longitude: 75.1260
    },
    {
        name: "The Pizza House",
        email: "pizza@tomatolive.demo",
        cuisineType: "Italian",
        latitude: 15.3628,
        longitude: 75.1225
    },
    {
        name: "Southern Flavours",
        email: "south@tomatolive.demo",
        cuisineType: "South Indian",
        latitude: 15.3675,
        longitude: 75.1235
    },
    {
        name: "Burger Street",
        email: "burger@tomatolive.demo",
        cuisineType: "Fast Food",
        latitude: 15.3635,
        longitude: 75.1270
    },
    {
        name: "Wok Express",
        email: "wok@tomatolive.demo",
        cuisineType: "Chinese",
        latitude: 15.3615,
        longitude: 75.1255
    }
];

async function main() {
    if (process.env.DEMO_SEED_ENABLED !== "true") {
        throw new Error("Demo seeding is disabled");
    }

    if (!process.env.DEMO_PASSWORD) {
        throw new Error("DEMO_PASSWORD is required");
    }

    const passwordHash = await hashPassword(
        process.env.DEMO_PASSWORD
    );

    for (const restaurant of restaurants) {
        const { email, ...profile } = restaurant;

        await prisma.$transaction(async (tx) => {
            const user = await tx.user.upsert({
                where: { email },
                update: { name: profile.name },
                create: {
                    email,
                    name: profile.name,
                    passwordHash,
                    role: "RESTAURANT"
                }
            });

            if (user.role !== "RESTAURANT") {
                throw new Error(`Invalid role for ${email}`);
            }

            await tx.restaurant.upsert({
                where: { userId: user.id },
                update: profile,
                create: {
                    userId: user.id,
                    ...profile
                }
            });
        });

        console.log(`Restaurant ready: ${profile.name}`);
    }

    console.log("All six demo restaurants are ready.");
}

main()
    .catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
