# Tomato Live

A food delivery backend for order dispatch and real-time rider tracking.

## Tech Stack

- Node.js
- Express.js

## Local Setup

1. Install Node.js.
2. Run `npm install`.
3. Run `node index.js`.
4. Open http://localhost:3000.

## Road Routing and Rider Simulation

The application requests road geometry from the OSRM-compatible service
configured by `ROUTING_SERVICE_URL`. It defaults to the public OSRM demo
server (`https://router.project-osrm.org`), which is a community demonstration
service with no uptime or production guarantee. Follow its usage policy and
do not use it for high-volume production traffic; configure a self-hosted or
otherwise suitable OSRM-compatible service for production.

`ROUTING_TIMEOUT_MS` controls routing request timeouts. The rider demo
simulation uses `VITE_SIMULATION_SPEED_KMH` as its base vehicle speed, with
accelerated 1x, 2x and 5x demo controls.

## Role-Based Registration

The signup page supports customer, restaurant partner and delivery partner
accounts. Restaurant and rider profiles are created in the same database
transaction as their owner accounts. Partner signup is assessment-demo
onboarding only; it does not verify a real person, vehicle or business.

Apply the additive phone, partner-profile and rider-availability migrations
before using the new partner signup endpoints, then regenerate the Prisma
client:

```sh
npm run prisma:generate
npm run migrate:deploy
```

Restaurant pickup-address lookup uses OpenStreetMap Nominatim. It is an
explicit search-and-select flow, not continuous autocomplete. The public
service has usage limits and no production availability guarantee; follow its
usage policy or configure a suitable provider before production use.

## Feature Status

- [x] Basic Express server
- [ ] Authentication and roles
- [ ] Order state machine
- [ ] Rider location management
- [ ] Async dispatch
- [ ] Live tracking and ETA
- [ ] Payment webhook
- [ ] AI support

## AI Usage Log

### December 21, 2026

Used ChatGPT to understand backend fundamentals,
initialize the project, generate and explain the
initial Express server, and guide repository setup.
