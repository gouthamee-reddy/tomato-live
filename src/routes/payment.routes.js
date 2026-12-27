const express = require("express");
const { z } = require("zod");
const { Prisma } = require("@prisma/client");
const { authenticate, authorize } = require("../middleware/auth.middleware");
const prisma = require("../config/db");
const {
    verifyWebhookSignature
} = require("../utils/webhook-signature");

const router = express.Router();

const paymentSchema = z.object({
    id: z.string().min(1).max(255),
    type: z.literal("payment.succeeded"),
    data: z.object({
        order_id: z.string().uuid(),
        amount: z.number().positive().max(9999999999.99)
            .refine(value =>
                Math.abs(value * 100 - Math.round(value * 100)) < 0.0001
            )
    })
});

function handleDuplicate(existing, event, res) {
    const sameEvent =
        existing.orderId === event.data.order_id &&
        existing.eventType === event.type &&
        existing.amount.equals(event.data.amount);

    if (!sameEvent) {
        return res.status(409).json({
            error: {
                code: "EVENT_CONFLICT",
                message: "Event ID already used with different data"
            }
        });
    }

    return res.status(200).json({
        received: true,
        duplicate: true
    });
}

router.post("/webhook", async (req, res) => {

    const signature = req.get("X-Signature");

    const valid = verifyWebhookSignature(
        req.rawBody,
        signature,
        process.env.PAYMENT_WEBHOOK_SECRET
    );

    if (!valid) {
        return res.status(401).json({
            error: {
                code: "INVALID_SIGNATURE",
                message: "Webhook signature verification failed"
            }
        });
    }

    const result = paymentSchema.safeParse(req.body);

    if (!result.success) {
        return res.status(400).json({
            error: {
                code: "VALIDATION_ERROR",
                message: "Invalid payment event"
            }
        });
    }

    return processPayment(result.data, res);
});

async function processPayment(event, res) {

    try {
        const existing = await prisma.payment.findUnique({
            where: { eventId: event.id }
        });

        if (existing) {
            return handleDuplicate(existing, event, res);
        }

        const order = await prisma.order.findUnique({
            where: { id: event.data.order_id }
        });

        if (!order) {
            return res.status(404).json({
                error: {
                    code: "ORDER_NOT_FOUND",
                    message: "Order does not exist"
                }
            });
        }

        const amount = new Prisma.Decimal(event.data.amount);

        if (!order.total.equals(amount)) {
            return res.status(400).json({
                error: {
                    code: "AMOUNT_MISMATCH",
                    message: "Payment amount does not match order total"
                }
            });
        }

        const processed = await prisma.$transaction(async (tx) => {

            const updated = await tx.order.updateMany({
                where: {
                    id: order.id,
                    status: "PLACED",
                    paymentStatus: "PENDING",
                    total: amount
                },
                data: {
                    paymentStatus: "PAID"
                }
            });

            if (updated.count === 0) {
                return false;
            }

            await tx.payment.create({
                data: {
                    eventId: event.id,
                    orderId: order.id,
                    amount,
                    eventType: event.type
                }
            });

            return true;
        });

        if (!processed) {
            const duplicate = await prisma.payment.findUnique({
                where: { eventId: event.id }
            });

            if (duplicate) {
                return handleDuplicate(duplicate, event, res);
            }

            return res.status(409).json({
                error: {
                    code: "PAYMENT_NOT_ALLOWED",
                    message: "Order is already paid or cannot accept payment"
                }
            });
        }

        return res.status(200).json({
            received: true,
            duplicate: false
        });

    } catch (error) {

        if (error.code === "P2002") {
            try {
                const existing = await prisma.payment.findUnique({
                    where: { eventId: event.id }
                });

                if (existing) {
                    return handleDuplicate(existing, event, res);
                }
            } catch (lookupError) {
                console.error("Payment lookup failed:", lookupError.code);
            }
        }

        console.error("Payment error:", error.code || error.name);

        return res.status(500).json({
            error: {
                code: "INTERNAL_ERROR",
                message: "Payment processing failed"
            }
        });
    }
}
router.post(
    "/demo/:orderId",
    authenticate,
    authorize("CUSTOMER"),

    async (req, res) => {

        if (process.env.DEMO_PAYMENT_ENABLED !== "true") {
            return res.status(404).json({
                error: {
                    code: "NOT_FOUND",
                    message: "Demo payments are disabled"
                }
            });
        }

        try {
            const order = await prisma.order.findFirst({
                where: {
                    id: req.params.orderId,
                    customerId: req.user.id,
                    customer: {
                        email: "customer@tomatolive.demo"
                    }
                }
            });

            if (!order) {
                return res.status(404).json({
                    error: {
                        code: "ORDER_NOT_FOUND",
                        message: "Demo order not found"
                    }
                });
            }

            const event = {
                id: `demo-payment-${order.id}`,
                type: "payment.succeeded",
                data: {
                    order_id: order.id,
                    amount: Number(order.total)
                }
            };

            return await processPayment(event, res);

        } catch (error) {
            console.error(
                "Demo payment error:",
                error.code || error.name
            );

            return res.status(500).json({
                error: {
                    code: "INTERNAL_ERROR",
                    message: "Demo payment failed"
                }
            });
        }
    }
);
module.exports = router;
