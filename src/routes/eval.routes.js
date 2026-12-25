const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { z } = require("zod");
const { randomUUID, randomBytes } = require("crypto");

const prisma = require("../config/db");
const { generateToken } = require("../utils/jwt");
const { hashPassword } = require("../utils/password");
const {
    updateRiderLocation
} = require("../services/location.service");
const router = express.Router();
const evalLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: Number(process.env.EVAL_RATE_LIMIT || 10),

    standardHeaders: "draft-7",
    legacyHeaders: false,

    handler: (req, res) => {
        return res.status(429).json({
            error: {
                code: "EVAL_RATE_LIMIT_EXCEEDED",
                message: "Too many actor creation requests. Try again later."
            }
        });
    }
});
const actorSchema = z.object({
    riders: z.number().int().min(0).max(1000),
    restaurants: z.number().int().min(0).max(1000),
    customers: z.number().int().min(0).max(1000),

    near: z.object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180)
    }),

    rider_capacity: z.number().int().min(1).max(10).default(2)
}).strict();

router.post("/actors", evalLimiter, async (req, res) =>  {
    if (process.env.EVAL_ENABLED !== "true") {
        return res.status(404).json({
            error: {
                code: "NOT_FOUND",
                message: "Endpoint not available"
            }
        });
    }

    const result = actorSchema.safeParse(req.body);

    if (!result.success) {
        return res.status(400).json({
            error: {
                code: "VALIDATION_ERROR",
                message: "Invalid actor data",
                details: result.error.issues
            }
        });
    }

    const {
        riders,
        restaurants,
        customers,
        near,
        rider_capacity
    } = result.data;

    try {
        const passwordHash = await hashPassword(
            randomBytes(32).toString("hex")
        );

        const users = [];
        const riderRecords = [];
        const restaurantRecords = [];

        const response = {
            riders: [],
            restaurants: [],
            customers: []
        };

        function createUser(role, name) {
            const user = {
                id: randomUUID(),
                name,
                email: `${randomUUID()}@eval.test`,
                passwordHash,
                role
            };

            users.push(user);

            return user;
        }

        for (let i = 0; i < riders; i++) {
            const user = createUser("RIDER", `Rider ${i + 1}`);

            const rider = {
                id: randomUUID(),
                userId: user.id,
                capacity: rider_capacity,
                activeCount: 0
            };

            riderRecords.push(rider);

            response.riders.push({
                id: rider.id,
                token: generateToken(user),
                capacity: rider.capacity
            });
        }

        for (let i = 0; i < restaurants; i++) {
            const user = createUser(
                "RESTAURANT",
                `Restaurant ${i + 1}`
            );

            const restaurant = {
                id: randomUUID(),
                userId: user.id,
                name: user.name,
                latitude: near.lat,
                longitude: near.lng
            };

            restaurantRecords.push(restaurant);

            response.restaurants.push({
                id: restaurant.id,
                token: generateToken(user)
            });
        }

        for (let i = 0; i < customers; i++) {
            const user = createUser(
                "CUSTOMER",
                `Customer ${i + 1}`
            );

            response.customers.push({
                id: user.id,
                token: generateToken(user)
            });
        }

        await prisma.$transaction([
            prisma.user.createMany({
                data: users
            }),

            prisma.rider.createMany({
                data: riderRecords
            }),

            prisma.restaurant.createMany({
                data: restaurantRecords
            })
        ]);
        await Promise.all(
            riderRecords.map(rider =>
                updateRiderLocation(
                    rider.id,
                    near.lat,
                    near.lng
                )
            )
        );

        return res.status(201).json(response);

    } catch (error) {
        console.error("Actor creation error:", error.code || error.name);

        return res.status(500).json({
            error: {
                code: "INTERNAL_ERROR",
                message: "Failed to create actors"
            }
        });
    }
});

module.exports = router;
