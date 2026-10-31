# Personal AI Call Receptionist — Backend (Checkpoint 1)

This repository contains the backend service for the Personal AI Call Receptionist college project. Checkpoint 1 establishes the production-ready backend foundation, environment validation, structured logging, centralized error handling, and health monitoring.

---

## Architecture & Tech Stack

- **Runtime:** Node.js 22+
- **Language:** TypeScript (strict mode enabled)
- **Framework:** Express
- **Configuration & Validation:** Zod & dotenv
- **Security:** Helmet & strict CORS
- **Logging:** Pino (structured JSON logging)
- **Development Tooling:** tsx (TypeScript execute & watch)

---

## Directory Structure

```text
backend/
├── src/
│   ├── config/
│   │   └── env.ts               # Zod-validated environment schema & safe error reporting
│   ├── middleware/
│   │   ├── error-handler.ts     # Centralized HTTP error handler (400, 413, 500)
│   │   └── not-found.ts         # 404 handler for unknown routes
│   ├── routes/
│   │   └── health.routes.ts     # Health verification endpoint
│   ├── utils/
│   │   └── logger.ts            # Structured Pino logger instance
│   ├── app.ts                   # Express app configuration & middleware pipeline
│   └── server.ts                # HTTP server initialization & graceful shutdown
├── .env.example                 # Safe sample environment configuration
├── .gitignore                   # Ignored files (node_modules, dist, .env, logs)
├── package.json                 # Project dependencies and operational scripts
├── tsconfig.json                # TypeScript compiler configuration (strict CommonJS)
└── README.md                    # Project documentation
```

---

## Prerequisites

- **Node.js:** version `22.0.0` or higher
- **npm:** version `10.0.0` or higher

Check your installed versions:
```bash
node -v
npm -v
```

---

## Installation & Setup

1. Navigate to the `backend` directory:
   ```bash
   cd backend
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Create your local environment configuration:
   ```bash
   cp .env.example .env
   ```
   *(On Windows PowerShell: `Copy-Item .env.example .env`)*

---

## Environment Variables

Configuration is loaded from `.env` and strictly validated at process startup using Zod:

| Variable | Type | Allowed Values / Format | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `NODE_ENV` | String | `development`, `test`, `production` | `development` | Runtime environment mode |
| `PORT` | Integer | `1` – `65535` | `4000` | Port for the HTTP server to listen on |
| `FRONTEND_ORIGIN` | URL | Valid `http://` or `https://` origin | `http://localhost:5173` | Allowed browser origin for CORS |
| `LOG_LEVEL` | String | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent` | `info` | Minimum log level for Pino |

*Note: If any configuration variable is invalid (for instance, an out-of-range port), the process halts immediately with a clear error without leaking sensitive environment values.*

---

## Available Scripts

| Command | Action |
| :--- | :--- |
| `npm run dev` | Starts server in watch mode with `tsx` (reloads on code changes) |
| `npm run typecheck` | Validates TypeScript types across `src/` without emitting files |
| `npm run build` | Compiles TypeScript source code into `dist/` directory |
| `npm start` | Executes the compiled production server (`dist/server.js`) |

---

## Health Check Endpoint

### `GET /api/health`

Verifies that the backend process is running and reachable.

**Request:**
```http
GET /api/health HTTP/1.1
Host: localhost:4000
```

**Response (HTTP 200 OK):**
```json
{
  "success": true,
  "data": {
    "status": "ok",
    "service": "ai-receptionist-backend",
    "timestamp": "2026-11-01T03:30:00.000Z",
    "uptimeSeconds": 42
  }
}
```

*Note: This endpoint strictly confirms process availability; it does not claim database or AI connectivity at this stage.*

---

## Error Handling Standards

All errors follow a uniform JSON structure:

```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human readable message"
  }
}
```

Standard error codes:
- `NOT_FOUND` (HTTP 404): Unmapped route requested.
- `INVALID_JSON` (HTTP 400): Malformed JSON sent in request body.
- `PAYLOAD_TOO_LARGE` (HTTP 413): Request body exceeds the 100 KB limit.
- `INTERNAL_SERVER_ERROR` (HTTP 500): Unexpected failure. Internal details and stack traces are suppressed from client responses and logged server-side.

---

## Security & Privacy Considerations

- **CORS vs Authentication:** The CORS header restricts which browser origin is allowed to interact with the API, preventing unauthorized cross-origin requests from external web pages. However, **CORS is not an authentication or authorization layer**. Checkpoint 1 does not yet store or expose private user data. Proper session or token authentication will be introduced in subsequent milestones.
- **Request ID Tracking:** Every incoming request receives a unique UUID in `X-Request-Id`, attached to both response headers and internal structured logs.
- **Data Protection:** The logging layer explicitly avoids logging request bodies, authorization headers, cookies, and sensitive query strings.

---

## Next Milestone: Checkpoint 2 (Live AI Connection)

The subsequent phase will integrate:
1. Live bidirectional audio and streaming connectivity (WebRTC / WebSocket).
2. Integration with conversational AI models for real-time speech responses.
3. Call session lifecycle management and conversation state tracking.
