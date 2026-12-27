
const express = require("express");
const prisma = require("../config/db");

const {
    authenticate
} = require("../middleware/auth.middleware");

const router = express.Router();

router.get("/", authenticate, async (req, res) => {
    try {
        const featured = await prisma.restaurant.findFirst({
            where: {
                user: {
                    email: "restaurant@tomatolive.demo"
                }
            },
            select: {
                id: true,
                name: true,
                latitude: true,
                longitude: true,
                cuisineType: true,
                address: true
            }
        });

        const restaurants = await prisma.restaurant.findMany({
            where: featured
                ? { id: { not: featured.id } }
                : {},
            select: {
                id: true,
                name: true,
                latitude: true,
                longitude: true,
                cuisineType: true,
                address: true
            },
            orderBy: {
                name: "asc"
            },
            take: featured ? 99 : 100
        });

        return res.status(200).json({
            restaurants: featured
                ? [featured, ...restaurants]
                : restaurants
        });

    } catch (error) {
        console.error(
            "Restaurant listing error:",
            error.code || error.name
        );

        return res.status(500).json({
            error: {
                code: "INTERNAL_ERROR",
                message: "Failed to retrieve restaurants"
            }
        });
    }
});

module.exports = router;
