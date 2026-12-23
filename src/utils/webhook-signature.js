const crypto = require("crypto");

function verifyWebhookSignature(rawBody, signatureHeader, secret) {

    if (!Buffer.isBuffer(rawBody) || !signatureHeader || !secret) {
        return false;
    }

    const parts = signatureHeader.split(",");

    const timestamp = parts
        .find(part => part.startsWith("t="))
        ?.slice(2);

    const signature = parts
        .find(part => part.startsWith("v1="))
        ?.slice(3);

    if (!timestamp || !signature) {
        return false;
    }

    if (!/^\d+$/.test(timestamp)) {
        return false;
    }

    if (!/^[a-fA-F0-9]{64}$/.test(signature)) {
        return false;
    }

    const currentTime = Math.floor(Date.now() / 1000);

    const timeDifference = Math.abs(
        currentTime - Number(timestamp)
    );

    if (timeDifference > 300) {
        return false;
    }

    const expectedSignature = crypto
        .createHmac("sha256", secret)
        .update(`${timestamp}.`)
        .update(rawBody)
        .digest();

    const receivedSignature = Buffer.from(signature, "hex");

    return crypto.timingSafeEqual(
        expectedSignature,
        receivedSignature
    );
}

module.exports = {
    verifyWebhookSignature
};
