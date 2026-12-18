# Cloud deployment

## Backend on Render

- Create a Docker Web Service with the repository root directory set to `backend`.
- Set `DATABASE_URL` to the Supabase PostgreSQL connection string. Use the session pooler URL and retain its SSL query parameters.
- Set `JWT_SECRET_KEY` to a private value of at least 32 UTF-8 bytes.
- Set `GEMINI_API_KEY` and `CORS_ORIGINS`, for example `https://ezam.vercel.app,http://localhost:5173`.
- Configure Render's health check path as `/api/health`.
- The server runs one Uvicorn worker because active Socket.IO room membership is held in process memory.
- Runtime exam packets, submissions, recovery state, and grades are stored in the `exam_runtime_data` PostgreSQL table. `python init_db.py` creates missing tables on startup; it does not migrate existing table schemas.

## Frontend on Vercel

- Import the repository with `frontend` as the root directory.
- Set `VITE_API_BASE_URL` to the Render service origin and `VITE_SOCKET_URL` to the same origin (unless Socket.IO uses a separate host).
- The Vercel rewrite serves the SPA entry point for client-side routes.
- To keep production deployment behind CI, disable Vercel's automatic production deployment from Git and configure the GitHub Deploy Hook below.

## GitHub Actions

The workflow runs on pushes and pull requests targeting `Main`. The deploy job only runs after backend tests, frontend build and browser tests, and the Docker build pass on a push to `Main`.

Add these repository secrets to enable deployment:

- `RENDER_DEPLOY_HOOK_URL`
- `VERCEL_DEPLOY_HOOK_URL`

Without a secret, that service's deploy step is skipped with a notice. The frontend test job installs Playwright Chromium on the runner.
