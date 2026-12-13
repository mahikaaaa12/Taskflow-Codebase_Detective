# TaskFlow — Codebase Detective Challenge

**Student project | MERN | Intermediate | 3 days**

TaskFlow is a deliberately imperfect project/task management application. Your assignment is to investigate the existing code, identify bugs, incomplete functionality, security weaknesses, and performance problems, then implement and verify appropriate fixes.

## Important safety notice
- This repository is intentionally vulnerable and is for **local training only**.
- Never deploy it publicly or connect it to a production database.
- Use dummy data and a local MongoDB database.
- Do not add real credentials, API keys, or personal data.
- Work on your own copy and commit before making changes.

## Tech stack
- Frontend: React + Vite + Axios
- Backend: Node.js + Express + Mongoose
- Database: MongoDB

## Prerequisites
- Node.js 18+
- npm
- MongoDB Community Server running locally (or a disposable local MongoDB instance)

## Setup

### 1. Backend
```bash
cd server
cp .env.example .env
npm install
npm run seed
npm run dev
```

The backend runs at `http://localhost:5000`.

### 2. Frontend
Open a second terminal:
```bash
cd client
npm install
npm run dev
```

Open the URL printed by Vite (normally `http://localhost:5173`).

## Demo accounts
The seed script creates the following dummy accounts:

| Role | Email | Password |
|---|---|---|
| Admin | admin@taskflow.local | Admin123! |
| Member 1 | member1@taskflow.local | Member123! |
| Member | member2@taskflow.local | Member123! |

These are training-only credentials. Do not reuse them elsewhere.

`npm run seed` is restricted to a local MongoDB instance and the `taskflow_training` database; it refuses production or remote database URIs. It synchronizes the name, email, role, and configured demo password for the three accounts above, and the name, description, owner, and membership of the two demo projects. Passwords are bcrypt-hashed and are only re-hashed when the configured demo password no longer matches. Demo project IDs are retained across runs. Other user and project records are not synchronized or removed. Seeded demo project fields will be restored to the values in `server/src/seed.js` on each run.

## Available functionality
- Register and log in
- View dashboard
- Create and list projects
- Create, list, update and delete tasks
- Assign tasks to users
- Add comments to tasks

Some functionality is incomplete or behaves incorrectly by design. Discover the issues; do not assume this README lists them.

## Student workflow
1. Map the repository and explain the application architecture.
2. Run the application and establish a baseline.
3. Investigate bugs, missing features, security and performance.
4. Record each finding with evidence, severity, affected file and reproduction steps.
5. Explain root causes before changing code.
6. Implement fixes in small, reviewable commits.
7. Add tests and run regression checks.
8. Submit the required reports and demonstrate selected fixes.

## Useful commands
Backend:
```bash
npm run dev
npm run seed
npm test
```
Frontend:
```bash
npm run dev
npm run build
```

## Submission reminder
Submit your updated source code, architecture report, issue register, missing-feature report, security report, performance report, implementation summary, test evidence and AI interaction log.

**Do not simply ask an AI agent to "fix the whole project." Investigate first, verify findings, and understand every important change.**
