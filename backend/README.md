# CallSathi — Backend

CallSathi is a personal AI call assistant. Eventually, a caller will speak directly with an AI receptionist, while the owner can review transcripts, audio recordings, and summaries in a web dashboard.

Development progresses in small, testable checkpoints.

- **V1C1 (Current Checkpoint):** Gemini SDK and Configuration.
- **V1C2 (Next Checkpoint):** Live AI Connection (bidirectional streaming session).

---

## Architecture & Tech Stack

- **Runtime:** Node.js 22+
- **Language:** TypeScript (strict mode enabled, CommonJS output)
- **Framework:** Express
- **AI SDK:** Official Google Gen AI SDK (`@google/genai`)
- **Configuration & Validation:** Zod & dotenv (with deferred lazy validation for AI configuration)
- **Security:** Helmet & strict CORS
- **Logging:** Pino (structured JSON logging)
- **Development Tooling:** tsx (TypeScript execute & watch)

---

## Directory Structure

```text
backend/
├── src/
│   ├── config/
│   │   ├── ai.ts                # Lazy Gemini configuration retrieval & validation
│   │   └── env.ts               # Startup environment schema & safe error reporting
│   ├── middleware/
│   │   ├── error-handler.ts     # Centralized HTTP error handler (400, 413, 500)
│   │   └── not-found.ts         # 404 handler for unknown routes
│   ├── routes/
│   │   └── health.routes.ts     # Health verification endpoint
│   ├── services/
│   │   └── ai/
│   │       └── gemini-client.ts # Reusable Gemini SDK client factory (createGeminiClient)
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

Verify your installed versions:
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

Configuration is loaded from `.env`:

| Variable | Required at Startup | Type | Allowed Values / Format | Default | Description |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `NODE_ENV` | Yes | String | `development`, `test`, `production` | `development` | Runtime environment mode |
| `PORT` | Yes | Integer | `1` – `65535` | `4000` | Port for the HTTP server to listen on |
| `FRONTEND_ORIGIN` | Yes | URL | Valid `http://` or `https://` origin | `http://localhost:5173` | Allowed browser origin for CORS |
| `LOG_LEVEL` | Yes | String | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent` | `info` | Minimum log level for Pino |
| `GEMINI_API_KEY` | When AI invoked | String | Non-empty string | *None* | Secret API key from Google AI Studio |
| `GEMINI_LIVE_MODEL` | When AI invoked | String | Non-empty model name | *None* | Voice-capable Live model identifier |

*Note: Core server variables are validated when the Express server starts. AI variables are validated lazily when `getGeminiConfig()` or `createGeminiClient()` is invoked.*

---

## Gemini SDK & Configuration (V1C1)

### 1. Obtaining a Gemini API Key
Generate an API key in Google AI Studio:
- [Google AI Studio API Keys](https://aistudio.google.com/app/apikey)

### 2. Required `.env` Variables
Add your credentials to `backend/.env` (which is git-ignored and never committed):
```env
GEMINI_API_KEY=your_actual_api_key_here
GEMINI_LIVE_MODEL=gemini-2.0-flash-exp
```

### 3. Selecting a Supported Live Model
For real-time bidirectional voice streaming, use a model that supports the Multimodal Live API. Examples:
- `gemini-2.0-flash-exp`: Standard experimental multimodal Live API endpoint.
- `gemini-2.0-flash`: General flash model endpoint.

*Check your account's model list and regional availability in Google AI Studio.*

### 4. Why the Health Endpoint Works Without Gemini Credentials
Validation for Gemini settings is intentionally **lazy**: `getGeminiConfig()` and `createGeminiClient()` only validate `GEMINI_API_KEY` and `GEMINI_LIVE_MODEL` when called. Merely booting the HTTP server or hitting `/api/health` does not require Gemini credentials.

### 5. Client Factory Usage
In V1C2, the Live connection service will consume the factory:
```typescript
import { createGeminiClient } from './services/ai/gemini-client';

const { client, model } = createGeminiClient();
// client: GoogleGenAI SDK client instance
// model: validated model string (e.g. 'gemini-2.0-flash-exp')
```

### Documentation References
- [Google Gen AI SDK for JavaScript / TypeScript (GitHub)](https://github.com/googleapis/js-genai)
- [Gemini Multimodal Live API Documentation](https://ai.google.dev/gemini-api/docs/multimodal-live)
- [Gemini API Models Overview](https://ai.google.dev/models/gemini)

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

- **CORS vs Authentication:** The CORS header restricts which browser origin is allowed to interact with the API, preventing unauthorized cross-origin requests from external web pages. **CORS is not an authentication or authorization layer**.
- **Credentials Protection:** `GEMINI_API_KEY` must remain strictly local in `.env`. Error messages from `getGeminiConfig()` never leak key values.
- **Request ID Tracking:** Every incoming request receives a unique UUID in `X-Request-Id`, attached to both response headers and internal structured logs.
- **Data Protection:** The logging layer explicitly avoids logging request bodies, authorization headers, cookies, and sensitive query strings.

---

## Next Milestone: V1C2 (Live AI Connection)

The subsequent phase will integrate:
1. Live bidirectional audio and streaming connectivity (WebSocket to Gemini Live API).
2. Audio stream capture and real-time audio playback handling.
3. Call session lifecycle management and conversation state tracking.
