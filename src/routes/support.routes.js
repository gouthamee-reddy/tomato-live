const express = require("express");

const {
    authenticate,
    authorize
} = require("../middleware/auth.middleware");

const { chat } = require("../services/support.service");
const supportRateLimit = require(
    "../middleware/supportRateLimit.middleware"
);
const router = express.Router();

router.post(
    "/chat",
    authenticate,
    authorize("CUSTOMER"),
    supportRateLimit,
    async (req, res) => {

        try {

            const { order_id, message } = req.body || {};

            if (
                typeof order_id !== "string" ||
                !order_id.trim()
            ) {
                return res.status(400).json({
                    error: "Valid order_id is required"
                });
            }

            if (
                typeof message !== "string" ||
                !message.trim()
            ) {
                return res.status(400).json({
                    error: "Message is required"
                });
            }

            if (message.length > 500) {
                return res.status(400).json({
                    error: "Message cannot exceed 500 characters"
                });
            }

            const result = await chat(
                order_id.trim(),
                req.user.id,
                message.trim()
            );

            if (!result) {
                return res.status(404).json({
                    error: "Order not found"
                });
            }

            return res.status(200).json({
                success: true,
                ...result
            });

        } catch (error) {

            console.error(
                "Support chat error:",
                error.message
            );

            return res.status(500).json({
                error: "Customer support is temporarily unavailable"
            });
        }
    }
);

module.exports = router;
