require("dotenv").config();

const prisma = require("../src/config/db");
const { generateToken } = require("../src/utils/jwt");

const BASE_URL = "http://localhost:3000/api";

const ORDER_ID = "6ef53ef6-c475-4256-8b0f-0bd2f781906e";

const RIDER_ID = "7d33ef22-d5bb-466f-83c2-59bdbea2135c";

const sleep = ms =>
    new Promise(resolve => setTimeout(resolve, ms));

async function test() {
    try {
        const rider = await prisma.rider.findUnique({
            where: { id: RIDER_ID },
            include: { user: true }
        });

        const order = await prisma.order.findUnique({
            where: { id: ORDER_ID },
            include: { restaurant: true }
        });

        if (!rider || !order) {
            throw new Error("Rider or order not found");
        }

        if (order.status !== "READY" || order.riderId) {
            throw new Error("Order is not available for dispatch");
        }

        const token = generateToken(rider.user);

        const headers = {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
        };

        console.log("\nTEST 1: Update rider location");

        const locationResponse = await fetch(
            `${BASE_URL}/riders/${RIDER_ID}/location`,
            {
                method: "POST",
                headers,
                body: JSON.stringify({
                    lat: order.restaurant.latitude,
                    lng: order.restaurant.longitude
                })
            }
        );

        if (!locationResponse.ok) {
            throw new Error(await locationResponse.text());
        }

        console.log(await locationResponse.json());

        console.log("\nTEST 2: Wait for delivery offer");

        let offer;

        for (let i = 0; i < 36; i++) {

            const response = await fetch(
                `${BASE_URL}/riders/${RIDER_ID}/offers`,
                { headers }
            );

            if (!response.ok) {
                throw new Error(await response.text());
            }

            const data = await response.json();

            offer = data.offers.find(
                o => o.order_id === ORDER_ID
            );

            if (offer) {
                break;
            }

            console.log("Waiting for offer...");

            // Keep rider online
            await fetch(
                `${BASE_URL}/riders/${RIDER_ID}/location`,
                {
                    method: "POST",
                    headers,
                    body: JSON.stringify({
                        lat: order.restaurant.latitude,
                        lng: order.restaurant.longitude
                    })
                }
            );

            await sleep(5000);
        }

        if (!offer) {
            throw new Error("No offer received");
        }

        console.log("Offer received:", offer);

        const acceptUrl =
            `${BASE_URL}/riders/${RIDER_ID}` +
            `/offers/${offer.offer_id}/accept`;

        console.log("\nTEST 3: Accept offer");

        const accepted = await fetch(acceptUrl, {
            method: "POST",
            headers
        });

        console.log("HTTP status:", accepted.status);
        console.log(await accepted.json());

        if (!accepted.ok) {
            throw new Error("Offer acceptance failed");
        }

        console.log("\nTEST 4: Accept same offer again");

        const duplicate = await fetch(acceptUrl, {
            method: "POST",
            headers
        });

        console.log("HTTP status:", duplicate.status);
        console.log(await duplicate.json());

        console.log("\nTEST 5: Verify database");

        const updatedOrder = await prisma.order.findUnique({
            where: { id: ORDER_ID },
            select: {
                id: true,
                status: true,
                riderId: true,
                assignedAt: true
            }
        });

        const updatedRider = await prisma.rider.findUnique({
            where: { id: RIDER_ID },
            select: {
                id: true,
                capacity: true,
                activeCount: true
            }
        });

        console.log("Order:", updatedOrder);
        console.log("Rider:", updatedRider);

    } catch (error) {
        console.error("Test failed:", error.message);
        process.exitCode = 1;

    } finally {
        await prisma.$disconnect();
    }
}

test();
