require("dotenv").config();

const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const { rateLimit } = require("express-rate-limit");

const prisma = require("./src/config/db");

const authRoutes = require("./src/routes/auth.routes");
const evalRoutes = require("./src/routes/eval.routes");
const orderRoutes = require("./src/routes/order.routes");
const paymentRoutes = require("./src/routes/payment.routes");
const riderRoutes = require("./src/routes/rider.routes");
const supportRoutes = require("./src/routes/support.routes");
const restaurantRoutes = require("./src/routes/restaurant.routes");

const app = express();

const PORT = process.env.PORT || 3000;
const isProduction = process.env.NODE_ENV === "production";


// ==========================================
// 1. SECURITY HEADERS
// ==========================================

app.disable("x-powered-by");

app.use(helmet());

// ==========================================
// 2. PROXY CONFIGURATION
// ==========================================

if (process.env.TRUST_PROXY === "1") {
    app.set("trust proxy", 1);
}


// ==========================================
// 3. CORS CONFIGURATION
// ==========================================

const allowedOrigins = (
    process.env.CORS_ORIGINS ||
    "http://localhost:5173,http://localhost:3000"
)
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean);

app.use(cors({

    origin: (origin, callback) => {

        if (!origin || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }

        const error = new Error("Origin not allowed");
        error.status = 403;

        return callback(error);
    },

    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],

    allowedHeaders: [
        "Content-Type",
        "Authorization",
        "Idempotency-Key",
        "X-Signature"
    ],

    exposedHeaders: [
        "Retry-After",
        "RateLimit",
        "RateLimit-Policy",
        "X-RateLimit-Limit",
        "X-RateLimit-Remaining"
    ]
}));


// ==========================================
// 4. GLOBAL API RATE LIMITING
// ==========================================

const globalLimiter = rateLimit({

    windowMs: 60 * 1000,

    limit: 1200,

    standardHeaders: "draft-7",
    legacyHeaders: false,

    skip: (req) => {

        const path = req.path;

        return (
            /^\/riders(?:\/|$)/.test(path) ||
            /^\/orders(?:\/|$)/.test(path) ||
            path === "/payments/webhook" ||
            /^\/eval(?:\/|$)/.test(path)
        );
    },

    handler: (req, res) => {

        res.status(429).json({
            error: {
                code: "RATE_LIMIT_EXCEEDED",
                message: "Too many requests. Try again later."
            }
        });
    }
});

app.use("/api", globalLimiter);


// ==========================================
// 5. AUTHENTICATION RATE LIMITING
// ==========================================

const authLimiter = rateLimit({

    windowMs: 15 * 60 * 1000,

    limit: 30,

    standardHeaders: "draft-7",
    legacyHeaders: false,

    skipSuccessfulRequests: true,

    handler: (req, res) => {

        res.status(429).json({
            error: {
                code: "AUTH_RATE_LIMIT_EXCEEDED",
                message: "Too many login attempts. Try again later."
            }
        });
    }
});

app.use("/api/auth/login", authLimiter);


// ==========================================
// 6. REQUEST BODY PARSING
// ==========================================

app.use(express.json({

    limit: "100kb",

    verify: (req, res, buffer) => {

        if (
            req.originalUrl.split("?")[0] ===
            "/api/payments/webhook"
        ) {
            req.rawBody = Buffer.from(buffer);
        }
    }
}));


// ==========================================
// 7. APPLICATION ROUTES
// ==========================================

app.use("/api/auth", authRoutes);
app.use("/api/eval", evalRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/riders", riderRoutes);
app.use("/api/support", supportRoutes);
app.use("/api/restaurants", restaurantRoutes);


// ==========================================
// 8. ROOT AND HEALTH ENDPOINTS
// ==========================================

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

        console.error("Database health check failed");

        res.status(503).json({
            status: "unhealthy",
            database: "disconnected"
        });
    }
});


// ==========================================
// 9. UNKNOWN ROUTE HANDLER
// ==========================================

app.use((req, res) => {

    res.status(404).json({
        error: {
            code: "ROUTE_NOT_FOUND",
            message: "Requested endpoint does not exist"
        }
    });
});


// ==========================================
// 10. GLOBAL ERROR HANDLER
// ==========================================

app.use((error, req, res, next) => {

    if (res.headersSent) {
        return next(error);
    }

    if (error.type === "entity.too.large") {

        return res.status(413).json({
            error: {
                code: "PAYLOAD_TOO_LARGE",
                message: "Request body exceeds allowed size"
            }
        });
    }

    if (error.type === "entity.parse.failed") {

        return res.status(400).json({
            error: {
                code: "INVALID_JSON",
                message: "Invalid JSON request body"
            }
        });
    }

    if (error.status === 403) {

        return res.status(403).json({
            error: {
                code: "FORBIDDEN",
                message: "Request not allowed"
            }
        });
    }

    console.error(
        "Unhandled request error:",
        isProduction ? error.name : error
    );

    return res.status(500).json({
        error: {
            code: "INTERNAL_SERVER_ERROR",
            message: "An unexpected error occurred"
        }
    });
});



// ==========================================
// 11. START SERVER AND DISPATCH WORKER
// ==========================================

if (process.env.RUN_WORKER !== "false") {

    require("./src/workers/dispatch.worker");

    console.log("Dispatch worker enabled");

} else {

    console.log("Embedded dispatch worker disabled");
}

app.listen(PORT, () => {

    console.log(`Server running on port ${PORT}`);

    console.log(
        `Environment: ${process.env.NODE_ENV || "development"}`
    );
});
