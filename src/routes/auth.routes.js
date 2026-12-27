const express = require("express");
const { z } = require("zod");
const { rateLimit } = require("express-rate-limit");

const prisma = require("../config/db");
const { hashPassword, comparePassword } = require("../utils/password");
const { generateToken } = require("../utils/jwt");
const { authenticate, authorize } = require("../middleware/auth.middleware");
const router = express.Router();

const registrationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (req, res) => {
        res.status(429).json({
            error: {
                code: "REGISTRATION_RATE_LIMIT_EXCEEDED",
                message: "Too many registration attempts. Try again later."
            }
        });
    }
});

const nameSchema = z.string().trim().min(2).max(100);
const emailSchema = z.string().trim().email().toLowerCase();
const passwordSchema = z.string().min(8).refine(
    value => Buffer.byteLength(value, "utf8") <= 72,
    "Password must not exceed 72 bytes"
);
const phoneSchema = z.string().trim().min(7).max(24)
    .regex(/^\+?[0-9][0-9\s().-]*$/)
    .refine(
        value => (value.match(/[0-9]/g) || []).length >= 7,
        "Enter a valid phone number"
    );

function formatValidationIssues(issues) {
    return issues.map(({ code, path, message }) => ({
        code,
        path,
        message
    }));
}

const registerSchema = z.object({
    name: nameSchema,
    email: emailSchema,
    phone: phoneSchema.optional(),
    password: passwordSchema
}).strict();

router.post("/register", registrationLimiter, async (req, res) => {
    try {
        const result = registerSchema.safeParse(req.body);

        if (!result.success) {
            return res.status(400).json({
                error: {
                    code: "VALIDATION_ERROR",
                    message: "Invalid registration data",
                    details: formatValidationIssues(result.error.issues)
                }
            });
        }

        const { name, email, phone, password } = result.data;

        const existingUser = await prisma.user.findUnique({
            where: { email }
        });

        if (existingUser) {
            return res.status(409).json({
                error: {
                    code: "EMAIL_EXISTS",
                    message: "Email already registered"
                }
            });
        }

        const passwordHash = await hashPassword(password);

        const user = await prisma.user.create({
            data: {
                name,
                email,
                phone,
                passwordHash,
                role: "CUSTOMER"
            },
            select: {
                id: true,
                name: true,
                email: true,
                role: true
            }
        });

        const token = generateToken(user);

        return res.status(201).json({
            message: "Registration successful",
            user,
            token
        });

    } catch (error) {
        if (error.code === "P2002") {
            return res.status(409).json({
                error: {
                    code: "EMAIL_EXISTS",
                    message: "Email already registered"
                }
            });
        }

        console.error("Registration error:", error.code || error.name);

        return res.status(500).json({
            error: {
                code: "INTERNAL_ERROR",
                message: "Registration failed"
            }
        });
    }
});

const restaurantRegisterSchema = z.object({
    name: nameSchema,
    restaurantName: z.string().trim().min(2).max(120),
    email: emailSchema,
    phone: phoneSchema,
    address: z.string().trim().min(5).max(500),
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
    cuisineType: z.string().trim().min(2).max(80),
    password: passwordSchema
}).strict();

router.post(
    "/register/restaurant",
    registrationLimiter,
    async (req, res) => {
        try {
            const result = restaurantRegisterSchema.safeParse(req.body);

            if (!result.success) {
                return res.status(400).json({
                    error: {
                        code: "VALIDATION_ERROR",
                        message: "Invalid restaurant registration data",
                        details: formatValidationIssues(result.error.issues)
                    }
                });
            }

            const {
                name,
                restaurantName,
                email,
                phone,
                address,
                latitude,
                longitude,
                cuisineType,
                password
            } = result.data;
            const passwordHash = await hashPassword(password);

            const user = await prisma.$transaction(async tx => {
                const createdUser = await tx.user.create({
                    data: {
                        name,
                        email,
                        phone,
                        passwordHash,
                        role: "RESTAURANT"
                    },
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        role: true
                    }
                });

                await tx.restaurant.create({
                    data: {
                        userId: createdUser.id,
                        name: restaurantName,
                        address,
                        latitude,
                        longitude,
                        cuisineType
                    }
                });

                return createdUser;
            });

            const token = generateToken(user);

            return res.status(201).json({
                message: "Restaurant partner registration successful",
                user,
                token
            });
        } catch (error) {
            if (error.code === "P2002") {
                return res.status(409).json({
                    error: {
                        code: "EMAIL_EXISTS",
                        message: "Email already registered"
                    }
                });
            }

            console.error(
                "Restaurant registration error:",
                error.code || error.name
            );

            return res.status(500).json({
                error: {
                    code: "INTERNAL_ERROR",
                    message: "Restaurant registration failed"
                }
            });
        }
    }
);

const riderRegisterSchema = z.object({
    name: nameSchema,
    email: emailSchema,
    phone: phoneSchema,
    vehicleType: z.enum(["BICYCLE", "SCOOTER", "MOTORCYCLE"]),
    vehicleRegistration: z.string().trim().max(32).optional(),
    operatingArea: z.string().trim().min(2).max(120),
    password: passwordSchema
}).strict().superRefine((value, context) => {
    if (
        value.vehicleType !== "BICYCLE" &&
        !value.vehicleRegistration
    ) {
        context.addIssue({
            code: "custom",
            path: ["vehicleRegistration"],
            message: "Vehicle registration is required for this vehicle type"
        });
    }
});

router.post(
    "/register/rider",
    registrationLimiter,
    async (req, res) => {
        try {
            const result = riderRegisterSchema.safeParse(req.body);

            if (!result.success) {
                return res.status(400).json({
                    error: {
                        code: "VALIDATION_ERROR",
                        message: "Invalid rider registration data",
                        details: formatValidationIssues(result.error.issues)
                    }
                });
            }

            const {
                name,
                email,
                phone,
                vehicleType,
                vehicleRegistration,
                operatingArea,
                password
            } = result.data;
            const passwordHash = await hashPassword(password);

            const user = await prisma.$transaction(async tx => {
                const createdUser = await tx.user.create({
                    data: {
                        name,
                        email,
                        phone,
                        passwordHash,
                        role: "RIDER"
                    },
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        role: true
                    }
                });

                await tx.rider.create({
                    data: {
                        userId: createdUser.id,
                        vehicleType,
                        vehicleRegistration:
                            vehicleRegistration || null,
                        operatingArea,
                        isOnline: false
                    }
                });

                return createdUser;
            });

            const token = generateToken(user);

            return res.status(201).json({
                message: "Delivery partner registration successful",
                user,
                token
            });
        } catch (error) {
            if (error.code === "P2002") {
                return res.status(409).json({
                    error: {
                        code: "EMAIL_EXISTS",
                        message: "Email already registered"
                    }
                });
            }

            console.error(
                "Rider registration error:",
                error.code || error.name
            );

            return res.status(500).json({
                error: {
                    code: "INTERNAL_ERROR",
                    message: "Rider registration failed"
                }
            });
        }
    }
);

const loginSchema = z.object({
    email: z.string().trim().email().toLowerCase(),
    password: z.string().min(1).refine(
        value => Buffer.byteLength(value, "utf8") <= 72,
        "Password must not exceed 72 bytes"
    )
}).strict();

router.post("/login", async (req, res) => {
    try {
        const result = loginSchema.safeParse(req.body);

        if (!result.success) {
            return res.status(400).json({
                error: {
                    code: "VALIDATION_ERROR",
                    message: "Invalid login data"
                }
            });
        }

        const { email, password } = result.data;

        const user = await prisma.user.findUnique({
            where: { email }
        });

        if (!user || !(await comparePassword(password, user.passwordHash))) {
            return res.status(401).json({
                error: {
                    code: "INVALID_CREDENTIALS",
                    message: "Invalid email or password"
                }
            });
        }

        const token = generateToken(user);

        return res.status(200).json({
            message: "Login successful",
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role
            },
            token
        });

    } catch (error) {
        console.error("Login error:", error.code || error.name);

        return res.status(500).json({
            error: {
                code: "INTERNAL_ERROR",
                message: "Login failed"
            }
        });
    }
});

router.get("/me", authenticate, async (req, res) => {
    try {
        const user = await prisma.user.findUnique({
            where: { id: req.user.id },
            select: {
                id: true,
                name: true,
                email: true,
                role: true
            }
        });

        if (!user) {
            return res.status(404).json({
                error: {
                    code: "USER_NOT_FOUND",
                    message: "User not found"
                }
            });
        }

        return res.status(200).json({ user });

    } catch (error) {
        return res.status(500).json({
            error: {
                code: "INTERNAL_ERROR",
                message: "Failed to retrieve user"
            }
        });
    }
});
router.get("/profile", authenticate, async (req, res) => {
    try {
        const user = await prisma.user.findUnique({
            where: {
                id: req.user.id
            },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,

                restaurant: {
                    select: {
                        id: true,
                        name: true,
                        latitude: true,
                        longitude: true
                    }
                },

                rider: {
                    select: {
                        id: true,
                        capacity: true,
                        activeCount: true
                    }
                }
            }
        });

        if (!user) {
            return res.status(404).json({
                error: {
                    code: "USER_NOT_FOUND",
                    message: "User not found"
                }
            });
        }

        return res.status(200).json({
            user
        });

    } catch (error) {
        console.error(
            "Profile retrieval error:",
            error.code || error.name
        );

        return res.status(500).json({
            error: {
                code: "INTERNAL_ERROR",
                message: "Failed to retrieve profile"
            }
        });
    }
});
module.exports = router;
