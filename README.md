# LeadGen Pro — Backend API

REST API powering **LeadGen Pro**, a B2B local lead generation and outreach CRM SaaS built with **Node.js**, **Express 5**, **MongoDB (Mongoose 9)**, **Redis (`ioredis`)**, and **DataForSEO**.

---

## Core Engineering Highlights

- **DataForSEO Business Listings Search & Server-Side Filtering**
  - Queries `v3/business_data/business_listings/search/live` with dynamic geocoding (`location` → coordinates) and `offset_token` cursor pagination.
  - Translates UI filters (`minRating`, `isClaimed`, `hasWebsite`, `noWebsite`, `hasPhone`) into server-side DataForSEO filter expressions on `domain`, `phone`, `rating.value`, and `is_claimed`.
- **Fail-Open Redis Search Caching**
  - Normalizes search + filter parameters into a deterministic `SHA-256` cache key (`config/redis.js`) with configurable TTL (`SEARCH_CACHE_TTL_SECONDS`, default 24h).
  - Returns cached results in milliseconds with **0 credits deducted** and automatically falls back to live API queries when Redis is unavailable.
- **Idempotent Lead Saving & Custom CRM Lists**
  - Deduplicates incoming payloads in memory, upserts shared `Business` documents (`$setOnInsert`), and enforces a unique `{ business, user }` compound index on `SavedLead` so re-saving never creates duplicates.
  - Full CRUD for color-coded `List` folders plus bulk add/remove endpoints (`POST` / `DELETE /api/lists/:id/leads`).
- **Credit Metering & Usage Telemetry**
  - Tiered credit deduction (`deductCredits`) scaled by requested lead limit (`5–100`) and per-request `ApiUsage` cost logging for monthly analytics (`/api/user/usage`).
- **Auth, Email OTP & Tiered Rate Limiting**
  - JWT + cookie authentication, `bcrypt` password hashing, 6-digit email OTP verification, and token-based password reset via **Nodemailer**.
  - Three-tier IP rate limiting via `express-rate-limit` (`200/15m` global `/api`, `20/15m` auth routes, `20/1m` `/api/lead/search`) and structured **Winston** logging.

---

## Architecture

```mermaid
flowchart LR
  Client["Frontend Client"] -->|"Bearer JWT / Cookie"| Express["Express 5 + Rate Limiters"]
  Express -->|"SHA-256 Cache Lookup"| Redis["Redis (ioredis)"]
  Express -->|"Search & Locations"| DataForSEO["DataForSEO API v3"]
  Express -->|"Users, Businesses, SavedLeads, Lists, ApiUsage"| MongoDB["MongoDB (Mongoose 9)"]
  Express -->|"OTP & Reset Emails"| SMTP["Nodemailer SMTP"]
```

---

## Tech Stack

- **Runtime & Framework**: Node.js, Express 5 (`express`)
- **Database & Cache**: MongoDB (`mongoose`), Redis (`ioredis`)
- **External Data**: DataForSEO Business Listings & Locations API (`axios`)
- **Security & Auth**: `jsonwebtoken`, `bcrypt`, `cookie-parser`, `cors`, `express-rate-limit`
- **Email & Logging**: `nodemailer`, `winston`, `dotenv`

---

## Project Structure

```text
backend/
├── config/
│   ├── emailConfig.js     # Nodemailer SMTP transporter
│   └── redis.js           # Fail-open ioredis client + getCache/setCache helpers
├── controllers/           # Request handlers (user, lead, list)
├── middlewares/           # JWT & verification guards (verifyUser, authMiddleware)
├── models/                # User, Business, SavedLead, List, ApiUsage schemas
├── routes/                # /api/user, /api/lead, /api/lists
├── services/              # Auth, LeadSearch, SavedLead, List, Usage services
├── utils/                 # dataForSeoAPI, countryAPI, formatters, logger, expressError
└── app.js                 # App entry point, rate limiters, DB connection, error handler
```

---

## Getting Started

### Prerequisites
- **Node.js** 18+
- **MongoDB** (local or MongoDB Atlas)
- **Redis** *(optional — search caching fails open if offline)*
- **DataForSEO** credentials

### Installation & Setup

```bash
npm install
```

Create `.env` in the `backend/` root:

```env
PORT=8080
MONGO_URI=mongodb://127.0.0.1:27017/leadgen
TOKEN_KEY=your_jwt_secret_key
FRONTEND_URL=http://localhost:3000

# DataForSEO Credentials
DATAFORSEO_LOGIN=your_dataforseo_login
DATAFORSEO_PASSWORD=your_dataforseo_password

# SMTP (OTP & Password Reset Emails)
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_SECURE=false
EMAIL_USER=your_email@gmail.com
EMAIL_PASS=your_app_password
MPA_ADMIN_EMAIL=your_email@gmail.com

# Optional Redis Configuration (defaults to 127.0.0.1:6379, 24h TTL)
# REDIS_URL=redis://127.0.0.1:6379
# REDIS_HOST=127.0.0.1
# REDIS_PORT=6379
# REDIS_PASSWORD=
# SEARCH_CACHE_TTL_SECONDS=86400
```

Run in development mode:

```bash
npm run dev
```

The server starts on `http://localhost:8080`.

---

## API Reference

### Health Monitoring
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` / `/api/health` | Public | Uptime monitor endpoint returning `{ "status": "ok" }` (`200`) |

### Auth & Usage (`/api/user`)
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/user/signup` | Public | Register account & send email verification OTP |
| `POST` | `/api/user/login` | Public | Authenticate user & issue JWT |
| `POST` | `/api/user/logout` | Public | Clear auth cookie |
| `POST` | `/api/user/verify-otp` | Public | Verify 6-digit email OTP |
| `POST` | `/api/user/resend-otp` | Public | Resend verification OTP |
| `POST` | `/api/user/forgot-password` | Public | Email password reset link |
| `POST` | `/api/user/reset-password` | Public | Reset password with token |
| `POST` | `/api/user/` | Cookie/JWT | Verify current session |
| `GET` | `/api/user/usage` | JWT | Credit balance, monthly search stats & recent logs |

### Leads & Locations (`/api/lead`)
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/lead/country` | Public | List supported countries |
| `GET` | `/api/lead/state?countryCode=...` | Public | List states/regions by country ISO code |
| `POST` | `/api/lead/search` | JWT | Search businesses with DataForSEO filters & Redis cache |
| `POST` | `/api/lead/save` | JWT | Idempotently upsert businesses & link to user/lists |
| `GET` | `/api/lead/saved` | JWT | Fetch saved leads (optional `?listId=` filter) |
| `PATCH` | `/api/lead/saved/:id` | JWT | Update lead status, list memberships, or notes |
| `DELETE` | `/api/lead/saved/:id` | JWT | Remove a saved lead |

### Custom Lists (`/api/lists`)
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/lists` | JWT | List user's custom lists with lead counts |
| `POST` | `/api/lists` | JWT | Create a list (`name`, `description`, `color`) |
| `PATCH` | `/api/lists/:id` | JWT | Update list details |
| `DELETE` | `/api/lists/:id` | JWT | Delete list without deleting saved leads |
| `POST` | `/api/lists/:id/leads` | JWT | Bulk-assign saved leads to a list |
| `DELETE` | `/api/lists/:id/leads` | JWT | Bulk-remove saved leads from a list |

---

## License

ISC
