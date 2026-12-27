const express = require("express");
const prisma = require("../config/db");
const {
    authenticate
} = require("../middleware/auth.middleware");

const router = express.Router();

router.get("/", authenticate, async (req, res) => {
    try {
        const restaurants = await prisma.restaurant.findMany({
            select: {
                id: true,
                name: true,
                latitude: true,
                longitude: true
            },
            orderBy: {
                name: "asc"
            },
            take: 100
        });

        return res.status(200).json({
            restaurants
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