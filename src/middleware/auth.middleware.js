const { verifyToken } = require("../utils/jwt");

function authenticate(req, res, next) {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({
            error: {
                code: "UNAUTHORIZED",
                message: "Authentication token required"
            }
        });
    }

    const token = authHeader.split(" ")[1];

    try {
        const decoded = verifyToken(token);

        req.user = {
            id: decoded.userId,
            role: decoded.role
        };

    } catch (error) {
        return res.status(401).json({
            error: {
                code: "INVALID_TOKEN",
                message: "Invalid or expired token"
            }
        });
    }

    next();
}

function authorize(...allowedRoles) {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({
                error: {
                    code: "UNAUTHORIZED",
                    message: "Authentication required"
                }
            });
        }

        if (!allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                error: {
                    code: "FORBIDDEN",
                    message: "Insufficient permissions"
                }
            });
        }

        next();
    };
}

module.exports = {
    authenticate,
    authorize
};
