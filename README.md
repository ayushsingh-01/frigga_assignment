# IncidentHub

IncidentHub is a MERN application for tracking IT incidents from the first report through investigation and resolution. It gives an on-call engineer one place to record what broke, filter current incidents, and preserve the investigation history.

![IncidentHub overview with four example incidents](screenshots/dashboard.png)

## Features

- Register and sign in. Each account has its own incident register.
- Report, read, edit, and delete incidents. Assign a category and Critical, High, Medium, or Low severity.
- Move incidents between Open, Investigating, and Resolved. Resolving requires a note and records the resolution time.
- Add progress notes and review status changes, edits, and resolution history.
- Search incident titles and descriptions, combine filters, and page through results.
- View incident counts, severity and status distributions, and mean time to resolution.
- Use the dashboard on desktop or mobile.

[Incident timeline screenshot](screenshots/timeline.png) · [Mobile analytics screenshot](screenshots/mobile.png)

## Run locally

Prerequisites are Node.js 22.12 or later on the 22.x line (or Node.js 24), npm, and MongoDB. You can use a local MongoDB instance or an Atlas connection string.

1. Clone the repository and install dependencies.

   ```bash
   git clone https://github.com/ayushsingh-01/frigga_assignment.git
   cd frigga_assignment
   npm ci
   ```

2. Copy `.env.example` to `.env`. Set `MONGODB_URI` to your database and set `JWT_SECRET` to a random secret. Generate one with:

   ```bash
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

3. Run `npm run dev` and open http://localhost:5173. Vite proxies API requests to port 3000, so keep the default API port for local development.
4. Create an account and report an incident. Open its details to add a progress note, change the status, or add a resolution.

For a single production service, set `MONGODB_URI` and `JWT_SECRET` in the hosting environment, run `npm ci` and `npm run build` during the build, then use `npm start` with Node 22. Express serves the built frontend and API on the same origin.

## Architecture

| Layer | Implementation |
| --- | --- |
| Client | React and Vite, Tailwind CSS, Lucide icons, Recharts, and a JSON fetch wrapper |
| HTTP | Express routes with Zod request validation, JSON errors, and rate limiting on authentication |
| Identity | bcrypt password hashes and expiring JWT bearer tokens |
| Persistence | MongoDB with Mongoose schemas, an owner/date index, and an embedded timeline |
| Verification | Vitest, Supertest, a temporary MongoDB server, Playwright, and GitHub Actions |

React sends relative `/api` requests. Express verifies the JWT and includes its user ID in every incident query. The incident and timeline are stored in one MongoDB document, so a status change and its timeline entries save together. Optimistic concurrency detects changes while a document is being saved. Analytics come from an owner-scoped MongoDB aggregation. The overview's Critical active count excludes resolved incidents. Mean time to resolution uses elapsed time from reporting to the latest resolution for incidents currently marked Resolved.

## API

Incident endpoints require an `Authorization: Bearer <token>` header. Register or sign in to obtain the token.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Check database readiness |
| POST | `/api/auth/register` | Create account and return session |
| POST | `/api/auth/login` | Return session for valid credentials |
| GET | `/api/incidents` | List incidents with optional `search`, `severity`, `status`, `category`, and `page` |
| POST | `/api/incidents` | Create an incident from `title`, `description`, `category`, and `severity` |
| GET | `/api/incidents/analytics` | Return aggregate counts and mean resolution time |
| GET | `/api/incidents/:id` | Read an incident with its timeline |
| PATCH | `/api/incidents/:id` | Update incident fields or status and record resolution notes |
| POST | `/api/incidents/:id/notes` | Append a progress note from a `message` |
| DELETE | `/api/incidents/:id` | Delete an incident and its timeline |

## Testing

```bash
npm test
npx playwright install chromium
npm run test:browser
```

The tests start a temporary MongoDB server and may download a MongoDB binary on the first run. They never use the configured application database. The API suite checks authentication, validation, ownership, persistence, timeline integrity, filters, pagination, analytics, and deletion. The browser test builds and loads the production app, exercises the incident workflow, signs out and back in, and verifies the mobile layout.

To regenerate the screenshots, build the app and run `node tests/browser.js --screenshots`. Set `BROWSER_CHANNEL=msedge` to use an installed Microsoft Edge instead of Playwright Chromium.

## Code0 development experience

Code-Zero was installed in VS Code and used to request a detailed explanation of the IncidentHub code. With Copilot as the provider and Default as the model, the chat still displayed “Code-Zero is working” after 17 minutes and 17 seconds. See [issue #1](https://github.com/ayushsingh-01/frigga_assignment/issues/1) for the observed settings and behavior.

The attempt returned no visible response to verify. The assessment's 3–5 completed Code-Zero activities remain pending.

## Known limitations

- Workspaces are private to one account. Team roles, assignment, and shared queues are outside this release.
- Sessions last eight hours and are stored in the current browser tab. Signing out clears the browser session. Issued tokens expire on their original schedule.
- Incident deletion is permanent. The embedded timeline and literal text search suit a small register. Larger volumes would benefit from bounded history and indexed search.
