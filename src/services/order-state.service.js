const transitions = {
    PLACED: ["ACCEPTED", "CANCELLED"],
    ACCEPTED: ["READY", "CANCELLED"],
    READY: ["PICKED_UP"],
    PICKED_UP: ["DELIVERED"],
    DELIVERED: [],
    CANCELLED: []
};

function isValidTransition(currentStatus, nextStatus) {
    const allowedStatuses = transitions[currentStatus];

    if (!allowedStatuses) {
        return false;
    }

    return allowedStatuses.includes(nextStatus);
}

module.exports = {
    isValidTransition
};