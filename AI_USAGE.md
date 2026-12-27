# AI-Assisted Development Log

## Overview

Tomato Live was developed using AI-assisted engineering workflows.

ChatGPT and GitHub Copilot were used for technical guidance, code generation, debugging, implementation suggestions and documentation.

AI-generated suggestions were incorporated into the project through iterative development, command execution, debugging and testing.

## Development Timeline

| Date | AI-Assisted Activities |
|---|---|
| December 21, 2026 | Understanding requirements, backend architecture, Express initialization and repository setup |
| December 22, 2026 | PostgreSQL schema design, Prisma configuration, JWT authentication and role-based access |
| December 23, 2026 | Order lifecycle, idempotency, payment processing, Redis GEO and location management |
| December 24, 2026 | BullMQ dispatch, rider offers, concurrent acceptance, delivery workflow and recovery |
| December 25, 2026 | SSE tracking, ETA, Groq support, rate limiting, concurrency tests and security improvements |
| December 26, 2026 | Debugging dispatch retries, queue behavior and rider assignment issues |
| December 27, 2026 | Dashboard improvements, partner registration, deployment, payment fixes, cart and documentation |

## Representative AI Prompts

The following are summaries of representative development requests, rather than verbatim transcripts.

1. Explain how to design a food delivery backend targeting 50,000 orders per day.
2. Implement idempotent order creation using PostgreSQL and Prisma.
3. Design asynchronous rider dispatch using Redis GEO and BullMQ.
4. Prevent concurrent riders from accepting the same order.
5. Implement real-time order tracking using Server-Sent Events.
6. Integrate AI support using order context and fallback responses.
7. Debug queue retry accumulation and dispatch behavior.
8. Improve mobile checkout without changing existing backend APIs.
9. Prepare deployment and architecture documentation.

## Human Verification

Development involved:

- Executing installation and database migration commands.
- Testing API endpoints through PowerShell and Node.js scripts.
- Inspecting database records and queue behavior.
- Debugging authentication and payment errors.
- Reviewing environment configuration.
- Running frontend production builds.
- Maintaining Git commit history.
- Configuring cloud deployments.

## Representative Debugging Cases

### Database Connectivity

AI assistance helped diagnose database configuration problems and verify the connection through the health endpoint.

### Dispatch and Retry Behavior

AI assistance was used to inspect queue behavior, retry scheduling and deduplication mechanisms.

### Demo Payment

A payment restriction tied to a specific demo customer account was identified and modified to support authenticated customers paying for their own orders.

### Mobile Checkout

AI assistance was used to introduce a cart and immediate checkout interface while retaining existing order and payment APIs.

### Deployment

AI guidance supported Railway and Vercel configuration, CORS setup and database migration troubleshooting.

## Responsible AI Usage

- AI-generated code should be reviewed before deployment.
- Real credentials must not be committed to source control.
- Demo payment must not be represented as real financial settlement.
- Performance estimates must not be represented as measured benchmarks.
- Known limitations should be disclosed.
- Test scripts and successful builds do not establish complete production readiness.

## Verification Limitations

The repository includes integration, concurrency, recovery and load-test scripts.

Not every test has been independently rerun against the final deployed revision. Production-scale throughput has not been certified.

The final frontend build completed successfully, with non-blocking bundle-size and dynamic-import warnings.

## Conclusion

AI was used extensively as a development and learning assistant throughout this assessment, including implementation and documentation. The project was developed iteratively through source changes, command execution, debugging, testing and deployment.
