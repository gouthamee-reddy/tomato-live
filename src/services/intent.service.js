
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
        .replace(/[’‘]/g, "'")
        .replace(/[?!.,]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    // 1. Cancellation and refund

    if (
        /\b(cancel|cancelled|canceled|cancellation|refund|refunds)\b/.test(text) ||
        /\b(don't want|do not want|no longer want|want my money back)\b/.test(text)
    ) {
        return INTENTS.CANCELLATION;
    }

    // 2. Delivery delays

    if (
        /\b(late|delay|delayed|overdue)\b/.test(text) ||
        /\b(taking too long|taking so long|not arrived|hasn't arrived|still waiting|not delivered|haven't received|not received)\b/.test(text)
    ) {
        return INTENTS.DELAY;
    }

    // 3. Payment status

    if (
        /\b(pay|paid|paying|payment|payments|money|charged|charge|transaction|debited|deducted|upi|unpaid)\b/.test(text)
    ) {
        return INTENTS.PAYMENT_STATUS;
    }

    // 4. Delivery partner

    if (
        /\b(rider|driver|delivery partner|delivery person|delivery boy|delivery agent|delivery executive)\b/.test(text) ||
        /\b(who is delivering|who will deliver|who is bringing|who will bring)\b/.test(text)
    ) {
        return INTENTS.RIDER_STATUS;
    }

    // 5. Estimated delivery time

    if (
        /\b(eta|when|how long|how much time|minutes|arrival|arrive|reach|delivery time|expected time)\b/.test(text)
    ) {
        return INTENTS.ETA;
    }

    // 6. Order status and tracking

    if (
        /\b(order|status|track|tracking|where|food|delivery|preparing|prepared|ready|dispatched|picked up|delivered|on the way)\b/.test(text)
    ) {
        return INTENTS.ORDER_STATUS;
    }

    // 7. General support

    return INTENTS.GENERAL_SUPPORT;
}

module.exports = {
    INTENTS,
    detectIntent
};
