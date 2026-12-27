# Tomato Live - Intelligent Food Delivery and Live Tracking

Tomato Live is a full-stack food delivery assessment project featuring asynchronous order dispatch, location-aware rider assignment, real-time delivery tracking, role-based dashboards and AI-powered customer support.

## Live Demo

- Application: https://tomato-live-ruby.vercel.app
- Backend: https://tomato-live-production-d7e75ca5.up.railway.app
- Health Check: https://tomato-live-production-d7e75ca5.up.railway.app/api/health
- Repository: https://github.com/gouthamee-reddy/tomato-live

## Features

### Customer
- Registration and authentication
- Multiple restaurant listings
- Mobile-friendly cart and checkout
- Simulated payment
- Order history
- Real-time delivery tracking
- Dynamic ETA
- AI-powered customer support

### Restaurant Partner
- Partner registration
- Restaurant-specific dashboard
- Incoming order management
- Order acceptance and preparation status
- Ready-for-pickup workflow

### Delivery Partner
- Rider registration
- Availability management
- GPS location updates
- Location-aware delivery offers
- Order acceptance and delivery workflow
- Road-based rider simulation

### Backend
- JWT authentication and role-based access control
- PostgreSQL persistence using Prisma
- Idempotent order creation
- Order lifecycle validation
- Redis GEO rider location management
- BullMQ asynchronous dispatch
- Atomic rider offer acceptance
- Rider capacity management
- Dispatch retries and recovery
- Server-Sent Events for live tracking
- Payment event deduplication
- AI support with fallback responses
- Request validation and rate limiting

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, Vite, Tailwind CSS |
| Backend | Node.js, Express |
| Database | PostgreSQL, Neon, Prisma |
| Cache and location | Redis GEO |
| Background processing | BullMQ |
| Real-time communication | SSE, Redis Pub/Sub |
| Authentication | JWT, bcrypt |
| Validation | Zod |
| Maps | Leaflet, OpenStreetMap |
| Routing | OSRM |
| AI | Groq |
| Deployment | Vercel, Railway |

## Local Setup

Prerequisites:

- Node.js 20.19+ or 22.12+ (Node.js 24 recommended)
- npm
- PostgreSQL database
- Redis instance
- Git

Clone the repository:

```bash
git clone https://github.com/gouthamee-reddy/tomato-live.git
cd tomato-live
npm ci
```

Create the backend environment file:

```powershell
Copy-Item .env.example .env
```

Configure DATABASE_URL, REDIS_URL, JWT_SECRET and PAYMENT_WEBHOOK_SECRET.

Configure GROQ_API_KEY and GROQ_MODEL to enable AI support.

Prepare the database:

```bash
npm run prisma:generate
npm run migrate:deploy
```

For local demo payments, set DEMO_PAYMENT_ENABLED=true.

Start the backend:

```bash
npm start
```

The API runs at http://localhost:3000/api.

The dispatch worker is embedded when RUN_WORKER=true. For a separate worker deployment, set RUN_WORKER=false on the API service and run npm run worker in the worker service.

In a separate terminal:

```bash
cd frontend
npm ci
```

Create frontend/.env with:

```env
VITE_API_URL=http://localhost:3000/api
```

Start the frontend:

```bash
npm run dev
```

Open http://localhost:5173.

## Demo Accounts

The application supports customer, restaurant and rider registration directly from the signup page.

Seeded demo account emails:

| Role | Email |
|---|---|
| Customer | customer@tomatolive.demo |
| Restaurant | restaurant@tomatolive.demo |
| Rider | rider@tomatolive.demo |

For local demo account creation, configure DEMO_PASSWORD and temporarily enable DEMO_SEED_ENABLED=true.

```bash
node scripts/seed-demo.js
node scripts/seed-restaurants.js
```

Use the configured demo password to log in. Disable DEMO_SEED_ENABLED after seeding.

Never run demo seeding against a real production database.

## Core API Endpoints

All paths below are relative to /api.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /health | Service health |
| POST | /auth/login | Authentication |
| GET | /auth/profile | User profile |
| GET | /restaurants | Restaurant listings |
| POST | /orders | Create order |
| GET | /orders | Role-specific order list |
| GET | /orders/:id | Order details |
| POST | /orders/:id/status | Order state transition |
| POST | /payments/demo/:orderId | Simulated payment |
| POST | /riders/:id/location | Rider location update |
| POST | /riders/:id/offers/:offerId/accept | Accept delivery offer |
| GET | /orders/:id/track | Live SSE tracking |

Protected endpoints require an Authorization: Bearer token header.

Order creation requires an Idempotency-Key header.

Example order payload:

```json
{
  "restaurant_id": "restaurant-uuid",
  "total": 350,
  "delivery_lat": 15.375,
  "delivery_lng": 75.135
}
```

## Order Lifecycle

PLACED -> ACCEPTED -> READY -> PICKED_UP -> DELIVERED

Cancellation is supported subject to lifecycle rules.

Payment is tracked independently using PENDING and PAID states.

## Testing

Run the registration test suite:

```bash
npm test
```

Additional integration and concurrency test scripts are available under scripts/.

Examples:

```bash
node scripts/test-concurrent-idempotency.js
node scripts/test-concurrent-accept.js
node scripts/test-delivery-flow.js
node scripts/test-live-tracking.js
node scripts/test-recovery.js
node scripts/test-rider-capacity.js
node scripts/test-support.js
```

Run integration and load tests only against a dedicated test environment with the required services and test accounts configured.

Frontend production build:

```bash
cd frontend
npm run build
```

## Scalability

The architecture targets a workload of 50,000 orders per day through asynchronous dispatch, indexed database queries, Redis-based location search, background workers and event-driven tracking.

This is a design target, not a certified production throughput benchmark.

See ARCHITECTURE.md for the system design and trade-offs.

## Feature Status

- [x] Authentication and role-based access
- [x] Order lifecycle and idempotency
- [x] Rider location management
- [x] Asynchronous dispatch
- [x] Rider offer acceptance
- [x] Live tracking and ETA
- [x] Payment webhook implementation
- [x] Demo payment
- [x] AI customer support
- [x] Customer, restaurant and rider dashboards
- [x] Partner registration
- [x] Mobile cart and checkout
- [x] Cloud deployment
- [ ] Real payment provider integration
- [ ] Production-scale performance certification

Checked items indicate implementation, not independent certification that every scenario passes.

## Known Limitations

- Payments are simulated for assessment purposes.
- Partner onboarding does not verify real businesses or drivers.
- The cart represents a restaurant-level demo order rather than a full food-item catalogue.
- The cart is not persisted across page refreshes.
- Public OSRM and Nominatim services have usage limits and no production availability guarantees.
- Production deployment requires suitable routing infrastructure, monitoring, stronger operational controls and load testing.
- AI support can be affected by external model availability.

## Documentation

- ARCHITECTURE.md - System architecture, data model and design decisions.
- AI_USAGE.md - AI-assisted development and verification log.

## Author

D. Gouthamee Reddy
IIT Dharwad

Developed for the AccioJob Software Engineer Backend assessment.
