# HealthLink — Backend API

The RESTful backend API for **HealthLink**, built with **Express 5**, **TypeScript**, and **Mongoose (MongoDB)**. It powers authentication, specialist discovery, slot collision prevention, appointment lifecycles, SSLCommerz payments, MongoDB aggregation analytics, and Gemini AI symptom triage.

* **Live API:** [https://healthlinkbackend.vercel.app](https://healthlinkbackend.vercel.app)

---

## Tech Stack

* **Runtime & Framework:** Node.js, Express 5, TypeScript (`tsx` for dev, `tsc` for build)
* **Database:** MongoDB & Mongoose 9
* **Authentication & Security:** JWT (`jsonwebtoken`), `bcryptjs`, role-based middleware (`USER`, `OPERATOR`, `ADMIN`), BetterAuth session exchange
* **Payments:** SSLCommerz (Sandbox / Live)
* **AI Integration:** Google Gemini API
* **File Uploads:** Multer (memory storage for ImgBB image uploads; local/serverless `/tmp` storage for PDF license certificates)

---

## Modular Architecture

```text
backend/src/
├── app.ts                  # Express app, CORS, static uploads, serverless DB middleware, routes
├── server.ts               # Local server entry point & expired-booking sweep interval
├── config/
│   ├── db.ts               # Cached Mongoose connection helper (local & serverless)
│   └── env.ts              # Typed environment configuration
├── errors/
│   └── AppError.ts         # Custom operational error class
├── middleware/
│   ├── auth.ts             # JWT verification & role-based access control
│   └── globalErrorHandler.ts
├── routes/
│   └── index.ts            # Mounts all /api/v1 module routers
├── utils/
│   └── jwt.ts              # Access token signing & verification
└── modules/
    ├── admin/              # Doctor verification, user management, global analytics
    ├── ai/                 # Gemini AI health triage & specialist recommendations
    ├── appointments/       # Booking, slot locking, status transitions, prescriptions, reviews
    ├── auth/               # Register, login, BetterAuth Google session exchange
    ├── departments/        # Medical specialties catalog
    ├── doctors/            # Specialist profiles, compound filtering, sorting & pagination
    ├── payments/           # SSLCommerz session initiation, IPN & success/fail/cancel callbacks
    ├── slots/              # Schedule creation, overlap detection, expired-hold cleanup
    ├── uploads/            # Image (ImgBB) & PDF certificate uploads
    └── users/              # User profile & saved specialists wishlist
```

---

## API Base & Main Endpoints (`/api/v1`)

| Module | Base Path | Highlights |
| :--- | :--- | :--- |
| **Auth** | `/api/v1/auth` | `POST /register`, `POST /login`, `POST /session-exchange` |
| **Doctors** | `/api/v1/doctors` | `GET /` (compound filter, sort, pagination), `GET /:id`, `POST /`, `PATCH /me` |
| **Departments** | `/api/v1/departments` | `GET /`, `POST /`, `PATCH /:id` |
| **Slots** | `/api/v1/slots` | `GET /`, `GET /me`, `POST /`, `PATCH /:id`, `DELETE /:id` |
| **Appointments** | `/api/v1/appointments` | `POST /` (atomic slot claim), `GET /`, `PATCH /:id`, `PATCH /:id/status`, `POST /:id/prescription`, `POST /:id/review` |
| **Payments** | `/api/v1/payments` | `POST /initiate`, `GET /`, `POST/GET /success`, `/fail`, `/cancel`, `/ipn` |
| **AI Assistant** | `/api/v1/ai` | `POST /chat` (symptom triage + matched specialists) |
| **Admin** | `/api/v1/admin` | Verification approvals, user roles, platform analytics & transaction audit |
| **Uploads** | `/api/v1/uploads` | `POST /image`, `POST /document` |
| **Users** | `/api/v1/users` | Profile updates & saved specialists wishlist |

---

## Environment Variables (`backend/.env`)

```env
PORT=5000
NODE_ENV=development
DATABASE_URL=mongodb+srv://<username>:<password>@<cluster>/<db-name>
CLIENT_URL=http://localhost:3000
SERVER_URL=http://localhost:5000
PLATFORM_FEE_PERCENT=10
APPOINTMENT_HOLD_MINUTES=30
JWT_SECRET=your_jwt_secret
JWT_EXPIRES_IN=7d
SSLCOMMERZ_STORE_ID=your_store_id
SSLCOMMERZ_STORE_PASSWORD=your_store_password
SSLCOMMERZ_IS_LIVE=false
IMGBB_API_KEY=your_imgbb_api_key
Gemini_API_KEY=your_gemini_api_key
Model_NAME=gemini-2.5-flash
```

---

## Scripts & Local Development

```bash
# Install dependencies
npm install

# Start development server with hot reload
npm run dev

# Type-check TypeScript
npm run type-check

# Build for production
npm run build

# Start compiled production server
npm start
```

---

## Deployment Notes (Vercel)
* `app.ts` connects to MongoDB via a cached connection middleware before `/api/v1` routes so serverless invocations reuse connections cleanly.
* In serverless environments (`VERCEL`), temporary PDF uploads use `os.tmpdir()` (`/tmp/uploads/documents`) instead of the read-only `/var/task` bundle directory.
* Ensure all environment variables above are configured in Vercel and `0.0.0.0/0` is allowed in MongoDB Atlas Network Access.
