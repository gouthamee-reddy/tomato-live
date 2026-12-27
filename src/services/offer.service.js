const prisma = require("../config/db");

const OFFER_TIMEOUT_MS = 30 * 1000;

async function createOffer(orderId, riderId) {

    return prisma.$transaction(async (tx) => {

        // Lock the order row
        await tx.$queryRaw`
            SELECT id FROM "Order"
            WHERE id = ${orderId}
            FOR UPDATE
        `;

        const order = await tx.order.findUnique({
            where: { id: orderId }
        });

        if (
            !order ||
            order.status !== "READY" ||
            order.riderId !== null
        ) {
            return null;
        }

        // Check whether an active offer already exists
        const existingOffer = await tx.offer.findFirst({
            where: {
                orderId,
                status: "PENDING"
            }
        });

        if (existingOffer) {
            return null;
        }

        // Lock the rider row
        await tx.$queryRaw`
            SELECT id FROM "Rider"
            WHERE id = ${riderId}
            FOR UPDATE
        `;

        const rider = await tx.rider.findUnique({
            where: { id: riderId }
        });

        if (!rider || !rider.isOnline) {
            return null;
        }

        const now = new Date();

        const pendingOffers = await tx.offer.count({
            where: {
                riderId,
                status: "PENDING",
                expiresAt: {
                    gt: now
                }
            }
        });

        if (
            rider.activeCount + pendingOffers >=
            rider.capacity
        ) {
            return null;
        }

        // Create a new delivery offer
        return tx.offer.create({
            data: {
                orderId,
                riderId,
                status: "PENDING",
                expiresAt: new Date(
                    now.getTime() + OFFER_TIMEOUT_MS
                )
            }
        });

    });
}
async function expireOffer(offerId) {

    return prisma.$transaction(async (tx) => {

        const offer = await tx.offer.findUnique({
            where: { id: offerId }
        });

        if (!offer) {
            return null;
        }

        // Lock the order before modifying the offer
        await tx.$queryRaw`
            SELECT id FROM "Order"
            WHERE id = ${offer.orderId}
            FOR UPDATE
        `;

        const result = await tx.offer.updateMany({
            where: {
                id: offerId,
                status: "PENDING",
                expiresAt: {
                    lte: new Date()
                }
            },
            data: {
                status: "EXPIRED"
            }
        });

        if (result.count === 0) {
            return null;
        }

        return {
            orderId: offer.orderId,
            riderId: offer.riderId
        };

    });
}
async function acceptOffer(offerId, riderId) {

    return prisma.$transaction(async (tx) => {

        const initialOffer = await tx.offer.findUnique({
            where: { id: offerId }
        });

        if (!initialOffer) {
            return { error: "OFFER_NOT_FOUND" };
        }

        if (initialOffer.riderId !== riderId) {
            return { error: "FORBIDDEN" };
        }

        // Lock the order first
        await tx.$queryRaw`
            SELECT id FROM "Order"
            WHERE id = ${initialOffer.orderId}
            FOR UPDATE
        `;

        // Lock the rider second
        await tx.$queryRaw`
            SELECT id FROM "Rider"
            WHERE id = ${riderId}
            FOR UPDATE
        `;

        // Read fresh data after acquiring locks
        const offer = await tx.offer.findUnique({
            where: { id: offerId }
        });

        const order = await tx.order.findUnique({
            where: { id: offer.orderId }
        });

        const rider = await tx.rider.findUnique({
            where: { id: riderId }
        });

        if (offer.status !== "PENDING") {
            return { error: "OFFER_NOT_PENDING" };
        }

        if (offer.expiresAt <= new Date()) {
            return { error: "OFFER_EXPIRED" };
        }

        if (
            order.status !== "READY" ||
            order.riderId !== null
        ) {
            return { error: "ORDER_UNAVAILABLE" };
        }

        if (rider.activeCount >= rider.capacity) {
            return { error: "RIDER_AT_CAPACITY" };
        }

        if (!rider.isOnline) {
            return { error: "RIDER_OFFLINE" };
        }

        const now = new Date();

        // Assign order to rider
        const updatedOrder = await tx.order.update({
            where: { id: order.id },
            data: {
                riderId,
                assignedAt: now
            }
        });

        // Increase rider's active delivery count
        await tx.rider.update({
            where: { id: riderId },
            data: {
                activeCount: {
                    increment: 1
                }
            }
        });

        // Mark offer as accepted
        await tx.offer.update({
            where: { id: offerId },
            data: {
                status: "ACCEPTED",
                acceptedAt: now
            }
        });

        // Invalidate any other pending offers
        await tx.offer.updateMany({
            where: {
                orderId: order.id,
                id: { not: offerId },
                status: "PENDING"
            },
            data: {
                status: "EXPIRED"
            }
        });

                return {
                    success: true,
                    order: updatedOrder
                };

            }, {
                maxWait: 15000,
                timeout: 20000
            });
        }

module.exports = {
    createOffer,
    expireOffer,
    acceptOffer,
    OFFER_TIMEOUT_MS
};
