# Tomato Live - System Architecture

## 1. Overview

Tomato Live is designed as a modular backend for food delivery, targeting 50,000 orders per day.

The architecture separates synchronous order management from asynchronous rider dispatch and real-time location processing.

The assessment deployment uses a modular Express application with an embedded background worker. The worker can also run as a separate process.

## 2. Architecture Diagram

```mermaid
flowchart TD
    C[Customer Dashboard]
    R[Restaurant Dashboard]
    D[Rider Dashboard]

    C --> API
    R --> API
    D --> API

    subgraph Railway Backend
        API[Express REST API]
        AUTH[JWT and RBAC]
        ORD[Order and Payment Services]
        LOC[Rider Location Service]
        SSE[SSE Tracking Gateway]
        AI[AI Support Service]
        W[Dispatch Worker]

        API --> AUTH
        AUTH --> ORD
        AUTH --> LOC
        AUTH --> SSE
        AUTH --> AI
    end

    ORD --> PG[(PostgreSQL - Neon)]
    ORD --> Q[BullMQ Dispatch Queue]
    Q --> W
    W --> PG
    W --> GEO
    LOC --> GEO[(Redis GEO and Heartbeats)]
    LOC --> PUB[Redis Pub/Sub]
    ORD --> PUB
    PUB --> SSE
    SSE --> C
    SSE --> R
    AI --> LLM[Groq API]
    AI --> PG
    API --> ROUTE[OSRM Routing Service]
```

## 3. Components

### REST API

Express handles authentication, order creation, payment processing, rider location ingestion, restaurant operations and delivery status updates.

Zod validates request payloads. JWT and role-based authorization restrict access to protected operations.

### PostgreSQL

PostgreSQL is the authoritative store for users, restaurant profiles, rider profiles, orders, payments, offers and idempotency records.

Prisma provides database access and migration management.

### Redis

Redis supports frequently updated rider locations, geographic searches, heartbeat expiry, queue infrastructure, event distribution and rate limiting.

Keeping frequent location updates outside PostgreSQL reduces database write pressure.

### BullMQ Dispatch Worker

Dispatch work is processed asynchronously rather than blocking the order API.

The worker searches for suitable riders, creates delivery offers and supports retries and recovery when riders are unavailable.

### SSE Gateway

Server-Sent Events deliver order and rider-location updates to tracking clients.

Redis Pub/Sub provides event distribution between application components.

### AI Support

The support module uses order context and Groq-powered responses to assist customers.

Fallback responses reduce dependence on external AI availability. Rate limiting controls excessive requests.

## 4. Data Model

```mermaid
erDiagram
    USER ||--o| RESTAURANT : owns
    USER ||--o| RIDER : owns
    USER ||--o{ ORDER : places
    USER ||--o{ IDEMPOTENCY_KEY : submits
    RESTAURANT ||--o{ ORDER : prepares
    RIDER o|--o{ ORDER : delivers
    ORDER ||--o{ OFFER : generates
    RIDER ||--o{ OFFER : receives
    ORDER ||--o{ PAYMENT : records
    ORDER ||--o| IDEMPOTENCY_KEY : identifies
```

| Entity | Responsibility |
|---|---|
| User | Identity, credentials and role |
| Restaurant | Owner, pickup coordinates and profile |
| Rider | Availability, capacity and active deliveries |
| Order | Lifecycle, payment status, delivery coordinates and timestamps |
| Offer | Rider assignment opportunity and expiry |
| Payment | Payment event and amount |
| IdempotencyKey | Duplicate order prevention |

### Database Constraints

- Unique user email.
- Unique restaurant and rider owner IDs.
- Unique payment event ID.
- Unique customer ID and idempotency key combination.
- Unique order association for each idempotency record.

Indexes support order status, customer history, restaurant orders, rider orders and offer expiry queries.

## 5. Order Creation and Payment

```mermaid
sequenceDiagram
    participant C as Customer
    participant A as Order API
    participant P as PostgreSQL
    participant M as Payment API
    participant R as Restaurant

    C->>A: POST /orders + Idempotency-Key
    A->>P: Check existing idempotency record
    A->>P: Transaction: create order and key
    A-->>C: Order ID, PLACED, PENDING
    C->>M: Complete demo payment
    M->>P: Record payment and update status
    M-->>C: Payment confirmation
    R->>A: Accept paid order
    R->>A: Mark order READY
```

The order and idempotency record are created in a database transaction.

Repeated requests with the same customer-scoped idempotency key can retrieve the existing order instead of creating a duplicate. Request hashes distinguish conflicting payloads.

Payment state is maintained independently of order state.

## 6. Rider Dispatch

```mermaid
sequenceDiagram
    participant R as Restaurant
    participant A as API
    participant Q as BullMQ
    participant W as Dispatch Worker
    participant G as Redis GEO
    participant P as PostgreSQL
    participant D as Rider

    R->>A: Mark order READY
    A->>Q: Schedule dispatch
    Q->>W: Process dispatch job
    W->>G: Search nearby active riders
    W->>P: Check eligibility and create offers
    D->>A: Accept delivery offer
    A->>P: Atomic assignment and capacity update
    A-->>D: Assignment result
```

Dispatch considers geographic proximity, rider availability and capacity.

Offer acceptance is designed to prevent multiple riders from successfully claiming the same order.

Offer expiry, retries and recovery handle temporary rider unavailability and background processing failures.

## 7. Live Tracking

```mermaid
sequenceDiagram
    participant D as Rider
    participant A as Location API
    participant R as Redis
    participant S as SSE Gateway
    participant C as Customer

    C->>S: Open authenticated tracking stream
    S-->>C: Initial order snapshot
    D->>A: GPS location update
    A->>R: Update location and publish event
    R-->>S: Location event
    S-->>C: Rider position and tracking update
```

Rider coordinates are updated frequently. Heartbeat expiry helps exclude stale rider locations.

The frontend uses Leaflet for map visualization and OSRM-compatible road geometry for routing and simulation.

ETA estimates depend on available location and routing information and are not guaranteed arrival times.

## 8. Scalability Analysis

Target: 50,000 orders per day.

Average order arrival rate:

50,000 / 86,400 = approximately 0.58 orders per second.

For an illustrative 10x peak factor, the order arrival rate becomes approximately 5.8 orders per second.

Location ingestion can generate substantially more traffic than order creation.

For example, 1,000 active riders sending updates every five seconds generate approximately 200 location updates per second.

These figures are workload estimates, not measured benchmark results.

### Scaling Strategy

- Scale API instances horizontally.
- Separate dispatch workers from API processes.
- Increase worker concurrency after measuring database and Redis capacity.
- Use Redis GEO for nearby rider searches.
- Use database indexes for order and offer queries.
- Apply queue backpressure and retry limits.
- Use shared event distribution for multiple SSE instances.
- Monitor database connections, queue lag, API latency and SSE connections.

## 9. Failure Handling

| Failure | Design response |
|---|---|
| Duplicate order request | Idempotency record and request hash |
| Concurrent rider acceptance | Atomic assignment logic |
| Rider unavailable | Offer expiry and dispatch retry |
| Stale rider location | Heartbeat expiry |
| Worker interruption | Queue retries and recovery mechanisms |
| AI service unavailable | Fallback response |
| Routing provider unavailable | Timeout handling |
| Payment event repeated | Unique payment event identifier |

The system does not claim exactly-once delivery across all external services.

## 10. Security

- JWT authentication.
- bcrypt password hashing.
- Role-based access control.
- Resource ownership checks.
- Input validation.
- CORS configuration.
- Helmet security middleware.
- Request rate limiting.
- Payment webhook signature verification utilities.
- Environment-based secret configuration.

Demo payment, demo seeding and evaluation endpoints are controlled through environment settings.

Demo features should be disabled in a real commercial deployment.

## 11. Design Trade-offs

| Decision | Benefit | Limitation |
|---|---|---|
| Modular monolith | Simple deployment and debugging | Less independent service scaling |
| BullMQ | Asynchronous processing and retries | Redis dependency |
| Redis GEO | Efficient nearby rider lookup | Not a complete routing engine |
| SSE | Simple server-to-client streaming | One-way communication |
| PostgreSQL | Transactions and relational integrity | Requires connection management |
| Public OSRM | Accessible road routing for demo | No production SLA |
| Simulated payments | Safe assessment demonstration | No real payment settlement |
| Groq integration | Conversational customer assistance | External service dependency |

## 12. Deployment

Frontend: Vercel.

Backend and embedded dispatch worker: Railway.

Persistent database: Neon PostgreSQL.

Redis: External Redis instance.

The deployed assessment architecture prioritizes simplicity and demonstrability. A larger production deployment would separate workers, introduce monitoring, use managed routing infrastructure and validate capacity through controlled load testing.

## 13. Future Improvements

- Transactional outbox for stronger event delivery guarantees.
- Distributed tracing and operational dashboards.
- Production payment provider integration.
- Verified restaurant and rider onboarding.
- Full menu and item-level pricing.
- Durable cart persistence.
- Dedicated load and failure testing.
- Automated CI/CD quality gates.
