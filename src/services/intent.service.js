const INTENTS = {
    ORDER_STATUS: "ORDER_STATUS",
    ETA: "ETA",
    PAYMENT_STATUS: "PAYMENT_STATUS",
    RIDER_STATUS: "RIDER_STATUS",
    DELAY: "DELAY",
    CANCELLATION: "CANCELLATION",
    GENERAL_SUPPORT: "GENERAL_SUPPORT"
};

function detectIntent(message) {

    const text = String(message || "")
        .toLowerCase()
        .trim();

    if (/\b(cancel|cancellation|refund)\b/.test(text)) {
        return INTENTS.CANCELLATION;
    }

    if (/\b(late|delay|delayed|taking too long|not arrived)\b/.test(text)) {
        return INTENTS.DELAY;
    }

    if (/\b(payment|paid|money|charged|transaction)\b/.test(text)) {
        return INTENTS.PAYMENT_STATUS;
    }

    if (/\b(eta|when|how long|minutes|arrival|arrive|reach)\b/.test(text)) {
        return INTENTS.ETA;
    }

    if (/\b(rider|driver|delivery partner|delivery person)\b/.test(text)) {
        return INTENTS.RIDER_STATUS;
    }

    if (/\b(order|status|track|tracking|where|food|delivery)\b/.test(text)) {
        return INTENTS.ORDER_STATUS;
    }

    return INTENTS.GENERAL_SUPPORT;
}

module.exports = {
    INTENTS,
    detectIntent
};
