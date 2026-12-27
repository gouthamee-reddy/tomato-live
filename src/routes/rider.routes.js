const express = require("express");
const { z } = require("zod");
const prisma = require("../config/db");
const { acceptOffer } = require("../services/offer.service");
const {
    calculateETA,
    calculatePickupETA
} = require("../services/eta.service");
const { publishOrderEvent } = require("../services/event.service");
const {
    getRiderIdByUserId
} = require("../services/rider.service");
const {
    authenticate,
    authorize
} = require("../middleware/auth.middleware");

const {
    updateRiderLocation,
    removeRiderLocation
} = require("../services/location.service");

const router = express.Router();

const locationSchema = z.object({
    lat: z.number().min(-85.05112878).max(85.05112878),
    lng: z.number().min(-180).max(180)
}).strict();

const availabilitySchema = z.object({
    online: z.boolean()
}).strict();

router.patch(
    "/:id/availability",
    authenticate,
    authorize("RIDER"),
    async (req, res) => {
        const result = availabilitySchema.safeParse(req.body);

        if (!result.success) {
            return res.status(400).json({
                error: {
                    code: "VALIDATION_ERROR",
                    message: "Invalid availability data"
                }
            });
        }

        try {
            const riderId = await getRiderIdByUserId(req.user.id);

            if (!riderId || riderId !== req.params.id) {
                return res.status(403).json({
                    error: {
                        code: "FORBIDDEN",
                        message: "You can only change your own availability"
                    }
                });
            }

            await prisma.rider.update({
                where: { id: riderId },
                data: { isOnline: result.data.online }
            });

            if (!result.data.online) {
                await removeRiderLocation(riderId);
            }

            return res.status(200).json({
                rider_id: riderId,
                online: result.data.online
            });
        } catch (error) {
            console.error(
                "Rider availability update error:",
                error.code || error.name
            );

            return res.status(503).json({
                error: {
                    code: "AVAILABILITY_UPDATE_FAILED",
                    message: "Unable to update rider availability"
                }
            });
        }
    }
);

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

            const riderProfile = await prisma.rider.findUnique({
                where: { id: riderId },
                select: { isOnline: true }
            });

            if (!riderProfile?.isOnline) {
                return res.status(409).json({
                    error: {
                        code: "RIDER_OFFLINE",
                        message: "Go online before sharing your location"
                    }
                });
            }

            const { lat, lng } = result.data;

            const location = await updateRiderLocation(
                riderId,
                lat,
                lng
            );
            prisma.order.findMany({
                where: {
                    riderId,
                    status: {
                        in: ["READY", "PICKED_UP"]
                    }
                },
                include: {
                    restaurant: true
                }
            }).then(async orders => {

                await Promise.all(
                    orders.map(order =>
                        publishOrderEvent(
                            order.id,
                            "RIDER_LOCATION",
                            {
                                rider_id: riderId,
                                lat: location.lat,
                                lng: location.lng,
                                last_seen: location.last_seen,
                                eta_minutes: calculateETA(
                                    order,
                                    location
                                ),
                                eta_to_restaurant_minutes:
                                    order.status === "READY"
                                        ? calculatePickupETA(
                                            order,
                                            location
                                        )
                                        : null
                            }
                        )
                    )
                );

            }).catch(error => {
                console.error(
                    "Location event publish failed:",
                    error.message
                );
            });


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
router.get(
    "/:id/offers",
    authenticate,
    authorize("RIDER"),

    async (req, res) => {
        try {
            const riderId = await getRiderIdByUserId(
                req.user.id
            );

            if (!riderId || riderId !== req.params.id) {
                return res.status(403).json({
                    error: {
                        code: "FORBIDDEN",
                        message: "You cannot access these offers"
                    }
                });
            }

            const offers = await prisma.offer.findMany({
                where: {
                    riderId,
                    status: "PENDING",
                    expiresAt: {
                        gt: new Date()
                    }
                },

                orderBy: {
                    createdAt: "asc"
                }
            });

            return res.status(200).json({
                offers: offers.map(offer => ({
                    offer_id: offer.id,
                    order_id: offer.orderId,
                    status: offer.status,
                    expires_at: offer.expiresAt
                }))
            });

        } catch (error) {
            console.error(
                "Get offers error:",
                error.message
            );

            return res.status(500).json({
                error: {
                    code: "INTERNAL_ERROR",
                    message: "Failed to retrieve offers"
                }
            });
        }
    }
);
router.post(
    "/:id/offers/:offerId/accept",
    authenticate,
    authorize("RIDER"),

    async (req, res) => {
        try {
            const riderId = await getRiderIdByUserId(
                req.user.id
            );

            if (!riderId || riderId !== req.params.id) {
                return res.status(403).json({
                    error: {
                        code: "FORBIDDEN",
                        message: "You cannot accept this offer"
                    }
                });
            }

            const result = await acceptOffer(
                req.params.offerId,
                riderId
            );

            if (result.error) {

                const errors = {
                    OFFER_NOT_FOUND: {
                        status: 404,
                        message: "Offer does not exist"
                    },
                    FORBIDDEN: {
                        status: 403,
                        message: "Offer belongs to another rider"
                    },
                    OFFER_NOT_PENDING: {
                        status: 409,
                        message: "Offer is no longer pending"
                    },
                    OFFER_EXPIRED: {
                        status: 409,
                        message: "Offer has expired"
                    },
                    ORDER_UNAVAILABLE: {
                        status: 409,
                        message: "Order is no longer available"
                    },
                    RIDER_AT_CAPACITY: {
                        status: 409,
                        message: "Rider has reached maximum capacity"
                    },
                    RIDER_OFFLINE: {
                        status: 409,
                        message: "Go online before accepting an offer"
                    }
                };

                const error = errors[result.error];

                return res.status(error.status).json({
                    error: {
                        code: result.error,
                        message: error.message
                    }
                });
            }
            publishOrderEvent(
                result.order.id,
                "RIDER_ASSIGNED",
                {
                    rider_id: result.order.riderId,
                    status: result.order.status,
                    assigned_at: result.order.assignedAt
                }
            ).catch(error => {
                console.error(
                    "Assignment event publish failed:",
                    error.message
                );
            });
            return res.status(200).json({
                success: true,
                message: "Offer accepted successfully",
                order: {
                    id: result.order.id,
                    rider_id: result.order.riderId,
                    status: result.order.status,
                    assigned_at: result.order.assignedAt
                }
            });

        } catch (error) {
            console.error(
                "Accept offer error:",
                error.message
            );

            return res.status(500).json({
                error: {
                    code: "INTERNAL_ERROR",
                    message: "Failed to accept offer"
                }
            });
        }
    }
);

module.exports = router;
