# Prowider lead distribution demo

Full-stack assignment implementation: Next.js (React) frontend, Express/Node.js API and MongoDB/Mongoose. Next.js is used to satisfy the assignment's frontend requirement while retaining the MERN stack.

## Run locally

Prerequisites: Node.js 20+, npm, and MongoDB Atlas or a MongoDB replica set (transactions are required). A standalone MongoDB server will not work.

1. In `server`, copy `.env.example` to `.env`. Set your MongoDB connection URI, a long random `ADMIN_KEY`, a separate long random `WEBHOOK_SECRET`, and `CLIENT_ORIGIN` (frontend origin). Do not commit secrets.
2. `cd server && npm install && npm start` (seeds 3 services and 8 providers; builds indexes before accepting traffic).
3. In a second terminal, `cd client`, copy `.env.example` to `.env.local`, then `npm install && npm run dev`.
4. Open http://localhost:3000. Use the ADMIN_KEY to unlock dashboard and test tools. Submit a customer enquiry in a second tab; dashboard polls every 3 seconds.

## Pages
- `/request-service`: public enquiry form; 10-digit mobile, service and description required.
- `/dashboard`: protected common provider dashboard, search, service/provider filters and pagination; select View leads on a provider card.
- `/test-tools`: protected lead generation, simultaneous requests, payment simulations, pending allocations, notification failure and retry. Results appear below the controls.

## Allocation and persistence
Service 1: mandatory 1, rotate 2/3/4 (two). Service 2: mandatory 5, rotate 6/7/8 (two). Service 3: mandatory 1 and 4, rotate 2/3/5/6/7/8 (one). Each provider has 10 monthly slots, UTC month. A lead is saved first, then allocated in a transaction. If mandatory providers are unavailable or there are insufficient eligible providers, it remains pending with a reason. Retry from test tools. A persistent rotation document serializes same-service allocation; writes to provider documents cause conflicting cross-service transactions to retry. Assignments, quota increments, rotation and notification outbox entries commit together. Unique indexes enforce mobile+service, lead+provider and event ID uniqueness. A crash between saving and allocating leaves a pending lead available for retry.

## Payments and notifications
`POST /api/subscribe` creates a pending payment (testing key required). `POST /api/webhook/payment-success` accepts `{eventId,paymentId,status}` with status `success` or `failed`; header `x-webhook-signature` is HMAC-SHA256 hex over JSON.stringify of those fields in that order using WEBHOOK_SECRET. A successful event activates subscription and resets monthly usage once; a failed event records failure. Event IDs are unique and finalized payments cannot be processed again. The testing panel signs simulated callbacks on the server. It also tests duplicate and invalid signatures. Notifications use a persistent outbox; the demo simulates delivery and failure, not real email. Retry marks existing notifications sent without creating assignments. No real payment gateway or email service is connected.

## API summary
- GET `/api/health`
- POST `/api/enquiries` `{name,mobile,city,service,description}`
- GET `/api/dashboard?search=&service=&provider=&page=` (header `x-admin-key`)
- POST `/api/subscribe` `{provider}` (key)
- POST `/api/webhook/payment-success` (signature)
- GET `/api/test/state` (key)
- POST `/api/test/leads` `{count:1|10|20,service}` (key)
- POST `/api/test/payment` `{paymentId,status,mode}` (key; mode normal, duplicate or invalid)
- POST `/api/test/retry` `{kind:'allocation'|'notification'}` (key)
- POST `/api/test/notification-failure` `{}` (key)

## Database collections
Services, providers, leads, assignments, rotations, payments, paymentevents and notifications. Provider monthly usage is separate from lifetime assignment count. Monthly usage rolls over on the next allocation; dashboard calculates current month usage. Subscription success resets usage, as requested by the assignment.

## Deployment
Deploy `server` to a Node hosting service with the server environment variables above and a MongoDB Atlas replica set. Set CLIENT_ORIGIN to the exact deployed frontend origin. Deploy `client` to Vercel or another Next.js host, with NEXT_PUBLIC_API_URL set to the public API origin (no trailing slash); rebuild after changing it. Use HTTPS, restrict database network access, and share the testing key privately with evaluators. The demo is not a production authentication system. No live deployment or GitHub repository is included; deploy and submit your own URLs. Test against your actual database before submission.
