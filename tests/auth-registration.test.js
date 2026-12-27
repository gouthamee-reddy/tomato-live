const assert = require("node:assert/strict");
const { test } = require("node:test");

process.env.JWT_SECRET = "test-only-signing-key";

const users = new Map();
const restaurants = [];
const riders = [];
let nextUserId = 0;
let nextRiderId = 0;

function selectFields(record, select) {
    if (!select) {
        return record;
    }

    return Object.fromEntries(
        Object.keys(select)
            .filter(key => select[key])
            .map(key => [key, record[key]])
    );
}

async function createUser({ data, select }) {
    if (users.has(data.email)) {
        throw Object.assign(new Error("Unique constraint"), {
            code: "P2002"
        });
    }

    const user = {
        id: `test-user-${++nextUserId}`,
        ...data
    };
    users.set(data.email, user);
    return selectFields(user, select);
}

const prisma = {
    user: {
        findUnique: async ({ where }) => users.get(where.email) || null,
        create: createUser
    },
    rider: {
        findUnique: async ({ where }) =>
            riders.find(rider => rider.id === where.id) || null,
        update: async ({ where, data }) => {
            const rider = riders.find(item => item.id === where.id);
            Object.assign(rider, data);
            return rider;
        },
        findMany: async ({ where }) => riders.filter(
            rider => where.id.in.includes(rider.id)
        )
    },
    order: {
        findMany: async () => []
    },
    $transaction: async callback => {
        const oldUsers = new Map(users);
        const oldRestaurants = restaurants.slice();
        const oldRiders = riders.slice();
        const transaction = {
            user: { create: createUser },
            restaurant: {
                create: async ({ data }) => {
                    if (data.name === "ROLLBACK TEST") {
                        throw new Error("Forced profile creation failure");
                    }

                    restaurants.push(data);
                    return data;
                }
            },
            rider: {
                create: async ({ data }) => {
                    const rider = {
                        id: `test-rider-${++nextRiderId}`,
                        isOnline: true,
                        capacity: 2,
                        activeCount: 0,
                        ...data
                    };
                    riders.push(rider);
                    return rider;
                }
            }
        };

        try {
            return await callback(transaction);
        } catch (error) {
            users.clear();
            for (const [email, user] of oldUsers) {
                users.set(email, user);
            }
            restaurants.splice(0, restaurants.length, ...oldRestaurants);
            riders.splice(0, riders.length, ...oldRiders);
            throw error;
        }
    }
};

const databasePath = require.resolve("../src/config/db");
require.cache[databasePath] = {
    id: databasePath,
    filename: databasePath,
    loaded: true,
    exports: prisma
};

const passwordUtilPath = require.resolve("../src/utils/password");
require.cache[passwordUtilPath] = {
    id: passwordUtilPath,
    filename: passwordUtilPath,
    loaded: true,
    exports: {
        hashPassword: async password => `test-hash:${password}`,
        comparePassword: async () => false
    }
};

const express = require("express");
const authRoutes = require("../src/routes/auth.routes");
const app = express();
app.set("trust proxy", 1);
app.use(express.json());
app.use("/api/auth", authRoutes);

let requestNumber = 0;

async function post(baseUrl, path, body, ip) {
    requestNumber += 1;
    const response = await fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: {
            "content-type": "application/json",
            "x-forwarded-for": ip || `192.0.2.${requestNumber}`
        },
        body: JSON.stringify(body)
    });

    return {
        status: response.status,
        body: await response.json()
    };
}

function credentials(name, email, fields = {}) {
    return {
        name,
        email,
        password: "TestPass123!",
        ...fields
    };
}

test("role registration is strict, transactional and rate limited", async t => {
    const server = app.listen(0);
    await new Promise(resolve => server.once("listening", resolve));
    const baseUrl =
        `http://127.0.0.1:${server.address().port}/api/auth`;

    try {
        await t.test("customer contract creates customer and rejects role injection", async () => {
            const result = await post(
                baseUrl,
                "/register",
                credentials("Customer Test", "customer@test.local", {
                    phone: "+1 555 123 4567"
                })
            );

            assert.equal(result.status, 201);
            assert.equal(result.body.user.role, "CUSTOMER");
            assert.equal(result.body.user.passwordHash, undefined);
            assert.equal(JSON.stringify(result.body).includes("TestPass123!"), false);

            const injected = await post(
                baseUrl,
                "/register",
                credentials("Injected Customer", "inject-customer@test.local", {
                    role: "ADMIN"
                })
            );

            assert.equal(injected.status, 400);
            assert.equal(users.has("inject-customer@test.local"), false);
        });

        const restaurantFields = {
            restaurantName: "Demo Kitchen",
            phone: "+1 555 123 4567",
            address: "1 Demo Street, Test City",
            latitude: 0,
            longitude: 0,
            cuisineType: "South Indian"
        };

        await t.test("restaurant owner and profile are created together", async () => {
            const injected = await post(
                baseUrl,
                "/register/restaurant",
                credentials("Injected Owner", "inject-restaurant@test.local", {
                    ...restaurantFields,
                    role: "ADMIN"
                })
            );
            assert.equal(injected.status, 400);

            const result = await post(
                baseUrl,
                "/register/restaurant",
                credentials("Owner Test", "owner@test.local", restaurantFields)
            );

            assert.equal(result.status, 201);
            assert.equal(result.body.user.role, "RESTAURANT");
            assert.equal(restaurants.at(-1).userId, result.body.user.id);
            assert.equal(restaurants.at(-1).latitude, 0);
            assert.equal(restaurants.at(-1).longitude, 0);
        });

        await t.test("rider profile starts offline and role injection is rejected", async () => {
            const riderFields = {
                phone: "+1 555 123 4567",
                vehicleType: "MOTORCYCLE",
                vehicleRegistration: "DEMO-123",
                operatingArea: "Test City"
            };
            const injected = await post(
                baseUrl,
                "/register/rider",
                credentials("Injected Rider", "inject-rider@test.local", {
                    ...riderFields,
                    role: "ADMIN"
                })
            );
            assert.equal(injected.status, 400);

            const result = await post(
                baseUrl,
                "/register/rider",
                credentials("Rider Test", "rider@test.local", riderFields)
            );

            assert.equal(result.status, 201);
            assert.equal(result.body.user.role, "RIDER");
            assert.equal(riders.at(-1).userId, result.body.user.id);
            assert.equal(riders.at(-1).isOnline, false);
            assert.notEqual(
                users.get("rider@test.local").passwordHash,
                "TestPass123!"
            );
        });

        await t.test("duplicate email and failed profile transaction are rejected", async context => {
            const duplicate = await post(
                baseUrl,
                "/register/restaurant",
                credentials("Other Owner", "customer@test.local", restaurantFields)
            );
            assert.equal(duplicate.status, 409);

            context.mock.method(console, "error", () => {});
            const before = users.size;
            const failed = await post(
                baseUrl,
                "/register/restaurant",
                credentials("Rollback Owner", "rollback@test.local", {
                    ...restaurantFields,
                    restaurantName: "ROLLBACK TEST"
                })
            );
            assert.equal(failed.status, 500);
            assert.equal(users.has("rollback@test.local"), false);
            assert.equal(users.size, before);
        });

        await t.test("registration attempts are rate limited", async () => {
            const ip = "198.51.100.77";
            let last;

            for (let index = 0; index < 6; index += 1) {
                last = await post(
                    baseUrl,
                    "/register",
                    { name: "x", email: "invalid" },
                    ip
                );
            }

            assert.equal(last.status, 429);
            assert.equal(
                last.body.error.code,
                "REGISTRATION_RATE_LIMIT_EXCEEDED"
            );
        });
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
});

test("offline riders are excluded from dispatch", async () => {
    const offlineRider = riders.find(rider => !rider.isOnline);
    assert.ok(offlineRider);

    const onlineRider = {
        id: "online-test-rider",
        isOnline: true,
        capacity: 2,
        activeCount: 0
    };
    riders.push(onlineRider);

    const locationService = {
        updateRiderLocation: async (riderId, lat, lng) => {
            locationUpdateCount += 1;
            return {
                rider_id: riderId,
                lat,
                lng,
                last_seen: Date.now()
            };
        },
        removeRiderLocation: async () => {
            locationRemovalCount += 1;
        },
        findNearbyRiders: async () => [
            {
                rider_id: offlineRider.id,
                distance_km: 0.1,
                last_seen: Date.now()
            },
            {
                rider_id: onlineRider.id,
                distance_km: 0.2,
                last_seen: Date.now()
            }
        ]
    };
    const locationPath = require.resolve("../src/services/location.service");
    require.cache[locationPath] = {
        id: locationPath,
        filename: locationPath,
        loaded: true,
        exports: locationService
    };

    const { findEligibleRiders } = require("../src/services/dispatch.service");
    const eligible = await findEligibleRiders(15, 75);

    assert.deepEqual(
        eligible.map(rider => rider.rider_id),
        [onlineRider.id]
    );
});

let locationUpdateCount = 0;
let locationRemovalCount = 0;

test("rider location requires explicit online availability", async () => {
    const offlineRider = riders.find(rider => !rider.isOnline);
    assert.ok(offlineRider);

    const riderServicePath = require.resolve("../src/services/rider.service");
    require.cache[riderServicePath] = {
        id: riderServicePath,
        filename: riderServicePath,
        loaded: true,
        exports: {
            getRiderIdByUserId: async userId =>
                riders.find(rider => rider.userId === userId)?.id || null
        }
    };

    const offerServicePath = require.resolve("../src/services/offer.service");
    require.cache[offerServicePath] = {
        id: offerServicePath,
        filename: offerServicePath,
        loaded: true,
        exports: { acceptOffer: async () => ({}) }
    };

    const eventServicePath = require.resolve("../src/services/event.service");
    require.cache[eventServicePath] = {
        id: eventServicePath,
        filename: eventServicePath,
        loaded: true,
        exports: { publishOrderEvent: async () => {} }
    };

    const express = require("express");
    const riderRoutes = require("../src/routes/rider.routes");
    const riderApp = express();
    riderApp.use(express.json());
    riderApp.use("/api/riders", riderRoutes);
    const server = riderApp.listen(0);
    await new Promise(resolve => server.once("listening", resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/riders`;
    const token = require("../src/utils/jwt").generateToken({
        id: offlineRider.userId,
        role: "RIDER"
    });

    async function request(method, path, body) {
        return fetch(`${baseUrl}${path}`, {
            method,
            headers: {
                authorization: `Bearer ${token}`,
                "content-type": "application/json"
            },
            body: JSON.stringify(body)
        });
    }

    try {
        let response = await request(
            "POST",
            `/${offlineRider.id}/location`,
            { lat: 15, lng: 75 }
        );
        assert.equal(response.status, 409);
        assert.equal(locationUpdateCount, 0);

        response = await request(
            "PATCH",
            `/${offlineRider.id}/availability`,
            { online: true }
        );
        assert.equal(response.status, 200);
        assert.equal(offlineRider.isOnline, true);

        response = await request(
            "POST",
            `/${offlineRider.id}/location`,
            { lat: 15, lng: 75 }
        );
        assert.equal(response.status, 200);
        assert.equal(locationUpdateCount, 1);

        response = await request(
            "PATCH",
            `/${offlineRider.id}/availability`,
            { online: false }
        );
        assert.equal(response.status, 200);
        assert.equal(offlineRider.isOnline, false);
        assert.equal(locationRemovalCount, 1);

        response = await request(
            "POST",
            `/${offlineRider.id}/location`,
            { lat: 15, lng: 75 }
        );
        assert.equal(response.status, 409);
        assert.equal(locationUpdateCount, 1);

        response = await request(
            "PATCH",
            `/${offlineRider.id}/availability`,
            { online: true, role: "ADMIN" }
        );
        assert.equal(response.status, 400);
        assert.equal(offlineRider.isOnline, false);
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
});
