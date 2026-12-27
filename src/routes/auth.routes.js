const express = require("express");
const { z } = require("zod");

const prisma = require("../config/db");
const { hashPassword, comparePassword } = require("../utils/password");
const { generateToken } = require("../utils/jwt");
const { authenticate, authorize } = require("../middleware/auth.middleware");
const router = express.Router();

const registerSchema = z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().toLowerCase(),
    password: z.string().min(8).refine(
        value => Buffer.byteLength(value, "utf8") <= 72,
        "Password must not exceed 72 bytes"
    )
}).strict();

router.post("/register", async (req, res) => {
    try {
        const result = registerSchema.safeParse(req.body);

        if (!result.success) {
            return res.status(400).json({
                error: {
                    code: "VALIDATION_ERROR",
                    message: "Invalid registration data",
                    details: result.error.issues
                }
            });
        }

        const { name, email, password } = result.data;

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
