require("dotenv").config();

const express = require("express");
const prisma = require("./src/config/db");
const authRoutes = require("./src/routes/auth.routes");
const evalRoutes = require("./src/routes/eval.routes");
const orderRoutes = require("./src/routes/order.routes");
const paymentRoutes = require("./src/routes/payment.routes");
const riderRoutes = require("./src/routes/rider.routes");
const supportRoutes = require("./src/routes/support.routes");
const app = express();

app.use(express.json({
    verify: (req, res, buffer) => {
        if (req.originalUrl.split("?")[0] === "/api/payments/webhook") {
            req.rawBody = Buffer.from(buffer);
        }
    }
}));
app.use("/api/auth", authRoutes);
app.use("/api/eval", evalRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/riders", riderRoutes);
app.use("/api/support", supportRoutes);
const PORT = process.env.PORT || 3000;

app.get("/", (req, res) => {
    res.json({
        message: "Tomato Live Backend is running!"
    });
});

app.get("/api/health", async (req, res) => {
    try {
        await prisma.$queryRaw`SELECT 1`;

        res.status(200).json({
            status: "healthy",
            database: "connected"
        });
    } catch (error) {
    console.error("Database error:", error);

    res.status(503).json({
        status: "unhealthy",
        database: "disconnected"
    });
}
});

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});