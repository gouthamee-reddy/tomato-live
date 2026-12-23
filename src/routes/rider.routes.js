const express = require("express");
const { z } = require("zod");

const prisma = require("../config/db");
const {
    getRiderIdByUserId
} = require("../services/rider.service");
const {
    authenticate,
    authorize
} = require("../middleware/auth.middleware");

const {
    updateRiderLocation
} = require("../services/location.service");

const router = express.Router();

const locationSchema = z.object({
    lat: z.number().min(-85.05112878).max(85.05112878),
    lng: z.number().min(-180).max(180)
}).strict();

router.post(
    "/:id/location",
    authenticate,
    authorize("RIDER"),
    async (req, res) => {

        const result = locationSchema.safeParse(req.body);

        if (!result.success) {
            return res.status(400).json({
                error: {
                    code: "VALIDATION_ERROR",
                    message: "Invalid latitude or longitude"
                }
            });
        }

        try {
            const riderId = await getRiderIdByUserId(req.user.id);

            if (!riderId || riderId !== req.params.id) {
                return res.status(403).json({
                    error: {
                        code: "FORBIDDEN",
                        message: "You can only update your own location"
                    }
                });
            }

            const { lat, lng } = result.data;

            const location = await updateRiderLocation(
                riderId,
                lat,
                lng
            );

            return res.status(200).json(location);

        } catch (error) {
            console.error(
                "Location update error:",
                error.code || error.name
            );

            return res.status(500).json({
                error: {
                    code: "INTERNAL_ERROR",
                    message: "Failed to update rider location"
                }
            });
        }
    }
);

module.exports = router;
