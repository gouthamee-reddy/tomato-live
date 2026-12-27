const express = require("express");
const { z } = require("zod");
const { isValidTransition } = require("../services/order-state.service");
const prisma = require("../config/db");
const { authenticate, authorize } = require("../middleware/auth.middleware");
const { hashRequest } = require("../utils/hash");
const { enqueueDispatch } = require("../queues/dispatch.queue");
const router = express.Router();
const {
    calculateETA,
    calculatePickupETA
} = require("../services/eta.service");
const { publishOrderEvent } = require("../services/event.service");
const {
    addConnection,
    removeConnection,
    sendEvent
} = require("../services/sse.service");

const {
    getRiderLocation
} = require("../services/location.service");
const { getRoadRoute } = require("../services/routing.service");
const orderSchema = z.object({
    restaurant_id: z.string().uuid(),
    total: z.number().positive().max(9999999999.99)
        .refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 0.0001),
    delivery_lat: z.number().min(-90).max(90),
    delivery_lng: z.number().min(-180).max(180)
}).strict();

function formatOrder(order) {
    return {
        id: order.id,
        customer_id: order.customerId,
        restaurant_id: order.restaurantId,
        rider_id: order.riderId,
        status: order.status,
        payment_status: order.paymentStatus,
        total: Number(order.total),
        delivery_lat: order.deliveryLatitude,
        delivery_lng: order.deliveryLongitude,
        created_at: order.createdAt
    };
}

function formatRestaurantTrackingOrder(order) {
    return {
        id: order.id,
        customer_id: null,
        restaurant_id: order.restaurantId,
        rider_id: order.riderId,
        status: order.status,
        payment_status: order.paymentStatus,
        total: Number(order.total),
        delivery_lat: null,
        delivery_lng: null,
        created_at: order.createdAt
    };
}

function handleExistingOrder(existing, requestHash, res) {
    if (existing.requestHash !== requestHash) {
        return res.status(409).json({
            error: {
                code: "IDEMPOTENCY_CONFLICT",
                message: "Key already used with different order data"
            }
        });
    }

    return res.status(200).json(formatOrder(existing.order));
}

router.post(
    "/",
    authenticate,
    authorize("CUSTOMER"),
    async (req, res) => {

        const key = req.get("Idempotency-Key");

        if (!key || !key.trim() || key.length > 255) {
            return res.status(400).json({
                error: {
                    code: "INVALID_IDEMPOTENCY_KEY",
                    message: "A valid Idempotency-Key is required"
                }
            });
        }

        const result = orderSchema.safeParse(req.body);

        if (!result.success) {
            return res.status(400).json({
                error: {
                    code: "VALIDATION_ERROR",
                    message: "Invalid order data",
                    details: result.error.issues
                }
            });
        }

        const data = result.data;
        const customerId = req.user.id;

        const requestHash = hashRequest({
            restaurant_id: data.restaurant_id,
            total: data.total,
            delivery_lat: data.delivery_lat,
            delivery_lng: data.delivery_lng
        });

        const keyFilter = {
            customerId_key: {
                customerId,
                key
            }
        };

        try {
            const existing = await prisma.idempotencyKey.findUnique({
                where: keyFilter,
                include: { order: true }
            });

            if (existing) {
                return handleExistingOrder(existing, requestHash, res);
            }

            const restaurant = await prisma.restaurant.findUnique({
                where: { id: data.restaurant_id }
            });

            if (!restaurant) {
                return res.status(404).json({
                    error: {
                        code: "RESTAURANT_NOT_FOUND",
                        message: "Restaurant does not exist"
                    }
                });
            }

            const order = await prisma.$transaction(async (tx) => {

                const newOrder = await tx.order.create({
                    data: {
                        customerId,
                        restaurantId: data.restaurant_id,
                        total: data.total,
                        deliveryLatitude: data.delivery_lat,
                        deliveryLongitude: data.delivery_lng,
                        status: "PLACED",
                        paymentStatus: "PENDING"
                    }
                });

                await tx.idempotencyKey.create({
                    data: {
                        key,
                        customerId,
                        requestHash,
                        orderId: newOrder.id
                    }
                });

                return newOrder;
            });

            return res.status(201).json(formatOrder(order));

        } catch (error) {

            if (error.code === "P2002") {
                try {
                    const existing = await prisma.idempotencyKey.findUnique({
                        where: keyFilter,
                        include: { order: true }
                    });

                    if (existing) {
                        return handleExistingOrder(existing, requestHash, res);
                    }
                } catch (lookupError) {
                    console.error("Idempotency lookup failed:", lookupError.code);
                }
            }

            console.error("Order creation error:", {
                code: error.code,
                name: error.name,
                ...(process.env.NODE_ENV !== "production"
                    ? { message: error.message }
                    : {})
            });

            return res.status(500).json({
                error: {
                    code: "INTERNAL_ERROR",
                    message: "Failed to create order"
                }
            });
        }
    }
);
router.get("/", authenticate, async (req, res) => {
    try {
        const { id, role } = req.user;

        let where;

        switch (role) {
            case "CUSTOMER":
                where = {
                    customerId: id
                };
                break;

            case "RESTAURANT":
                where = {
                    restaurant: {
                        userId: id
                    }
                };
                break;

            case "RIDER":
                where = {
                    rider: {
                        userId: id
                    }
                };
                break;

            default:
                return res.status(403).json({
                    error: {
                        code: "FORBIDDEN",
                        message: "Unsupported role"
                    }
                });
        }

        const orders = await prisma.order.findMany({
            where,
            include: {
                restaurant: {
                    select: {
                        id: true,
                        name: true,
                        latitude: true,
                        longitude: true
                    }
                },
                customer: {
                    select: {
                        name: true
                    }
                },
                rider: {
                    select: {
                        id: true,
                        user: {
                            select: {
                                name: true
                            }
                        }
                    }
                }
            },
            orderBy: {
                createdAt: "desc"
            },
            take: 100
        });

        return res.status(200).json({
            orders: orders.map(order => ({
                ...formatOrder(order),

                restaurant_name: order.restaurant.name,
                restaurant_lat: order.restaurant.latitude,
                restaurant_lng: order.restaurant.longitude,

                customer_name: order.customer.name,

                rider_name: order.rider?.user?.name || null,

                updated_at: order.updatedAt,
                accepted_at: order.acceptedAt,
                ready_at: order.readyAt,
                assigned_at: order.assignedAt,
                picked_up_at: order.pickedUpAt,
                delivered_at: order.deliveredAt,
                cancelled_at: order.cancelledAt
            }))
        });

    } catch (error) {
        console.error(
            "Order listing error:",
            error.code || error.name
        );

        return res.status(500).json({
            error: {
                code: "INTERNAL_ERROR",
                message: "Failed to retrieve orders"
            }
        });
    }
});
router.get("/:id", authenticate, async (req, res) => {
    try {
        const order = await prisma.order.findUnique({
            where: {
                id: req.params.id
            },
            include: {
                restaurant: true,
                rider: true
            }
        });

        if (!order) {
            return res.status(404).json({
                error: {
                    code: "ORDER_NOT_FOUND",
                    message: "Order does not exist"
                }
            });
        }

        const { id, role } = req.user;

        let allowed = false;

        switch (role) {
            case "CUSTOMER":
                allowed = order.customerId === id;
                break;

            case "RESTAURANT":
                allowed = order.restaurant.userId === id;
                break;

            case "RIDER":
                allowed = order.rider?.userId === id;
                break;

            case "ADMIN":
                allowed = true;
                break;
        }

        if (!allowed) {
            return res.status(403).json({
                error: {
                    code: "FORBIDDEN",
                    message: "You cannot access this order"
                }
            });
        }

        return res.status(200).json(formatOrder(order));

    } catch (error) {
        console.error("Order retrieval error:", error.code || error.name);

        return res.status(500).json({
            error: {
                code: "INTERNAL_ERROR",
                message: "Failed to retrieve order"
            }
        });
    }
});

router.get("/:id/route", authenticate, async (req, res) => {
    try {
        const order = await prisma.order.findUnique({
            where: { id: req.params.id },
            include: {
                restaurant: true,
                rider: true
            }
        });

        if (!order) {
            return res.status(404).json({
                error: {
                    code: "ORDER_NOT_FOUND",
                    message: "Order does not exist"
                }
            });
        }

        const { id, role } = req.user;
        const allowed =
            (role === "CUSTOMER" && order.customerId === id) ||
            (role === "RESTAURANT" &&
                order.restaurant.userId === id) ||
            (role === "RIDER" && order.rider?.userId === id) ||
            role === "ADMIN";

        if (!allowed) {
            return res.status(403).json({
                error: {
                    code: "FORBIDDEN",
                    message: "You cannot access this order route"
                }
            });
        }

        if (
            !order.riderId ||
            !["READY", "PICKED_UP"].includes(order.status)
        ) {
            return res.status(409).json({
                error: {
                    code: "ROUTE_NOT_AVAILABLE",
                    message: "A rider route is not available for this order yet."
                }
            });
        }

        if (role === "RESTAURANT" && order.status === "PICKED_UP") {
            return res.status(409).json({
                error: {
                    code: "ROUTE_NOT_AVAILABLE",
                    message: "Road routing is unavailable after pickup."
                }
            });
        }

        const riderLocation = await getRiderLocation(order.riderId);

        if (!riderLocation) {
            return res.status(409).json({
                error: {
                    code: "RIDER_LOCATION_UNAVAILABLE",
                    message: "Waiting for the rider's latest location."
                }
            });
        }

        const destination = order.status === "READY"
            ? {
                lat: order.restaurant.latitude,
                lng: order.restaurant.longitude
            }
            : {
                lat: order.deliveryLatitude,
                lng: order.deliveryLongitude
            };

        const route = await getRoadRoute(
            {
                lat: riderLocation.lat,
                lng: riderLocation.lng
            },
            destination
        );

        return res.status(200).json({
            route,
            destination_type: order.status === "READY"
                ? "RESTAURANT"
                : "CUSTOMER",
            status: order.status,
            fetched_at: new Date().toISOString()
        });
    } catch (error) {
        if (error.code === "INVALID_COORDINATES") {
            return res.status(400).json({
                error: {
                    code: error.code,
                    message: error.message
                }
            });
        }

        if (error.code === "ROUTE_NOT_FOUND") {
            return res.status(404).json({
                error: {
                    code: error.code,
                    message: error.message
                }
            });
        }

        if (error.code && error.code.startsWith("ROUTING_")) {
            console.error("Road routing error:", error.code);
            return res.status(503).json({
                error: {
                    code: "ROUTING_UNAVAILABLE",
                    message: error.message
                }
            });
        }

        console.error(
            "Order route retrieval error:",
            error.code || error.name
        );

        return res.status(500).json({
            error: {
                code: "INTERNAL_ERROR",
                message: "Failed to retrieve road route"
            }
        });
    }
});

const statusSchema = z.object({
    status: z.enum([
        "ACCEPTED",
        "READY",
        "PICKED_UP",
        "DELIVERED",
        "CANCELLED"
    ])
}).strict();

const timestampFields = {
    ACCEPTED: "acceptedAt",
    READY: "readyAt",
    PICKED_UP: "pickedUpAt",
    DELIVERED: "deliveredAt",
    CANCELLED: "cancelledAt"
};

router.post("/:id/status", authenticate, async (req, res) => {

    const result = statusSchema.safeParse(req.body);

    if (!result.success) {
        return res.status(400).json({
            error: {
                code: "VALIDATION_ERROR",
                message: "Invalid order status"
            }
        });
    }

    const nextStatus = result.data.status;

    try {
        const order = await prisma.order.findUnique({
            where: { id: req.params.id },
            include: {
                restaurant: true,
                rider: true
            }
        });

        if (!order) {
            return res.status(404).json({
                error: {
                    code: "ORDER_NOT_FOUND",
                    message: "Order does not exist"
                }
            });
        }

        const { id, role } = req.user;

        const isCustomer =
            role === "CUSTOMER" && order.customerId === id;

        const isRestaurant =
            role === "RESTAURANT" && order.restaurant.userId === id;

        const isRider =
            role === "RIDER" && order.rider?.userId === id;

        let allowed = false;

        if (["ACCEPTED", "READY"].includes(nextStatus)) {
            allowed = isRestaurant;
        } else if (["PICKED_UP", "DELIVERED"].includes(nextStatus)) {
            allowed = isRider;
        } else if (nextStatus === "CANCELLED") {
            allowed = isCustomer || isRestaurant;
        }

        if (!allowed) {
            return res.status(403).json({
                error: {
                    code: "FORBIDDEN",
                    message: "You cannot perform this status update"
                }
            });
        }

        if (!isValidTransition(order.status, nextStatus)) {
            return res.status(409).json({
                error: {
                    code: "INVALID_TRANSITION",
                    message: `Cannot move from ${order.status} to ${nextStatus}`
                }
            });
        }

        if (
            nextStatus === "ACCEPTED" &&
            order.paymentStatus !== "PAID"
        ) {
            return res.status(409).json({
                error: {
                    code: "PAYMENT_REQUIRED",
                    message: "Payment must be completed first"
                }
            });
        }

        const updatedOrder = await prisma.$transaction(async (tx) => {

            const updated = await tx.order.updateMany({
                where: {
                    id: order.id,
                    status: order.status,
                    riderId: order.riderId,
                    ...(nextStatus === "ACCEPTED"
                        ? { paymentStatus: "PAID" }
                        : {})
                },
                data: {
                    status: nextStatus,
                    [timestampFields[nextStatus]]: new Date()
                }
            });

            if (updated.count === 0) {
                return null;
            }

            if (
                order.riderId &&
                ["DELIVERED", "CANCELLED"].includes(nextStatus)
            ) {
                await tx.rider.updateMany({
                    where: {
                        id: order.riderId,
                        activeCount: { gt: 0 }
                    },
                    data: {
                        activeCount: { decrement: 1 }
                    }
                });
            }

            if (nextStatus === "CANCELLED") {
                await tx.offer.updateMany({
                    where: {
                        orderId: order.id,
                        status: "PENDING"
                    },
                    data: {
                        status: "EXPIRED"
                    }
                });
            }

            return tx.order.findUnique({
                where: { id: order.id }
            });
        });

        if (!updatedOrder) {
            return res.status(409).json({
                error: {
                    code: "CONCURRENT_UPDATE",
                    message: "Order changed. Please retry."
                }
            });
        }
        if (
            updatedOrder.status === "READY" &&
            updatedOrder.riderId === null
        ) {
            try {
                await enqueueDispatch(updatedOrder.id);

                console.log(
                    `Dispatch queued for order ${updatedOrder.id}`
                );

            } catch (queueError) {
                console.error(
                    "Failed to enqueue dispatch:",
                    queueError.message
                );
            }
        }
        publishOrderEvent(
            updatedOrder.id,
            "ORDER_STATUS_UPDATED",
            {
                previous_status: order.status,
                status: updatedOrder.status,
                order: formatOrder(updatedOrder)
            }
        ).catch(error => {
            console.error(
                "Status event publish failed:",
                error.message
            );
        });
        return res.status(200).json(formatOrder(updatedOrder));

    } catch (error) {
        console.error("Status update error:", error.code || error.name);

        return res.status(500).json({
            error: {
                code: "INTERNAL_ERROR",
                message: "Failed to update order status"
            }
        });
    }
});
router.get(
    "/:id/track",
    authenticate,

    async (req, res) => {

        const orderId = req.params.id;
        let heartbeat;
        let closed = false;

        async function cleanup() {

            closed = true;

            clearInterval(heartbeat);

            await removeConnection(orderId, res);
        }

        try {

            const order = await prisma.order.findUnique({
                where: { id: orderId },
                include: {
                    restaurant: true,
                    rider: true
                }
            });

            if (!order) {
                return res.status(404).json({
                    error: {
                        code: "ORDER_NOT_FOUND",
                        message: "Order does not exist"
                    }
                });
            }

            const { id, role } = req.user;

            const allowed =
                (role === "CUSTOMER" &&
                    order.customerId === id) ||

                (role === "RESTAURANT" &&
                    order.restaurant.userId === id) ||

                (role === "RIDER" &&
                    order.rider?.userId === id) ||

                role === "ADMIN";

            if (!allowed) {
                return res.status(403).json({
                    error: {
                        code: "FORBIDDEN",
                        message: "You cannot track this order"
                    }
                });
            }

            res.setHeader(
                "Content-Type",
                "text/event-stream"
            );

            res.setHeader(
                "Cache-Control",
                "no-cache, no-transform"
            );

            res.setHeader(
                "Connection",
                "keep-alive"
            );

            res.setHeader(
                "X-Accel-Buffering",
                "no"
            );

            res.on("close", () => {
                cleanup().catch(console.error);
            });

            res.flushHeaders();

            await addConnection(
                orderId,
                res,
                { audience: role }
            );

            if (closed || res.destroyed) {
                await cleanup();
                return;
            }

            const latestOrder = await prisma.order.findUnique({
                where: { id: orderId },
                include: {
                    restaurant: true
                }
            });

            const riderLocation =
                latestOrder.riderId &&
                ["READY", "PICKED_UP"].includes(latestOrder.status)
                    ? await getRiderLocation(latestOrder.riderId)
                    : null;

            if (closed || res.destroyed) {
                await cleanup();
                return;
            }

            const snapshotOrder = role === "RESTAURANT"
                ? formatRestaurantTrackingOrder(latestOrder)
                : formatOrder(latestOrder);

            sendEvent(res, {
                type: "ORDER_SNAPSHOT",
                order_id: orderId,
                timestamp: new Date().toISOString(),
                data: {
                    order: snapshotOrder,
                    rider_location: riderLocation,
                    eta_minutes: role === "RESTAURANT"
                        ? null
                        : calculateETA(
                            latestOrder,
                            riderLocation
                        ),
                    eta_to_restaurant_minutes:
                        calculatePickupETA(
                            latestOrder,
                            riderLocation
                        )
                }
            });

            heartbeat = setInterval(() => {

                if (!res.destroyed && !res.writableEnded) {

                    res.write(": heartbeat\n\n");

                }

            }, 15000);

        } catch (error) {

            console.error(
                "Tracking error:",
                error.message
            );

            await cleanup().catch(console.error);

            if (!res.headersSent) {
                return res.status(500).json({
                    error: {
                        code: "INTERNAL_ERROR",
                        message: "Unable to track order"
                    }
                });
            }

            res.end();
        }
    }
);

module.exports = router;
