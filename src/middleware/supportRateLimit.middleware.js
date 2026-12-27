const redis = require("../config/redis");

const WINDOW_SECONDS = 60;
const MAX_REQUESTS = 15;

const RATE_LIMIT_SCRIPT = `
    local count = redis.call("INCR", KEYS[1])

    if count == 1 then
        redis.call("EXPIRE", KEYS[1], ARGV[1])
    end

    local ttl = redis.call("TTL", KEYS[1])

    return {count, ttl}
`;

async function supportRateLimit(req, res, next) {

    const key = `tomato:support:ratelimit:${req.user.id}`;

    try {

        const [count, ttl] = await redis.eval(
            RATE_LIMIT_SCRIPT,
            1,
            key,
            WINDOW_SECONDS
        );

        res.setHeader(
            "X-RateLimit-Limit",
            MAX_REQUESTS
        );

        res.setHeader(
            "X-RateLimit-Remaining",
            Math.max(0, MAX_REQUESTS - count)
        );

        if (count > MAX_REQUESTS) {

            res.setHeader(
                "Retry-After",
                Math.max(1, ttl)
            );

            return res.status(429).json({
                error: "Too many support requests",
                message: "Please wait before sending another message.",
                retry_after_seconds: Math.max(1, ttl)
            });
        }

        next();

    } catch (error) {

        console.error(
            "Support rate limiter unavailable:",
            error.message
        );

        return res.status(503).json({
            error: "Support is temporarily unavailable"
        });
    }
}

module.exports = supportRateLimit;
