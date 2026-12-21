# Kents Coffee stock tracker

Needs Node 20+ and MongoDB (local or MongoDB Atlas).

## Run locally

1. Copy `.env.example` to `.env` and set `MONGO_URI` to your MongoDB connection string.
2. Run `npm install`, then `npm start`.
3. Open http://localhost:4000.

Products are loaded from MongoDB. A fresh database starts with no products: add them under "Settings", then manage their quantities in "Add stock".

## Deploy to Render

This repository includes a Render Blueprint (`render.yaml`) for one web service. In Render, create a new Blueprint from the repository and set the prompted `MONGO_URI` to your MongoDB Atlas connection string. For Atlas, allow connections from Render (or use `0.0.0.0/0` if you accept that exposure) and URL-encode special characters in the database username and password.

The service builds the React client and serves it, the API, and `/api/health` from the same Node process. Visiting the app wakes a sleeping free-tier service; the first load can take up to a minute, and the page retries automatically. Render free services still sleep after inactivity, so continuous uptime requires a paid instance.

### Optional scheduled keep-awake ping

The `.github/workflows/render-keepalive.yml` workflow requests `/health` every 10 minutes. To enable it, add a GitHub Actions repository variable named `RENDER_SERVICE_URL` with the service's base URL (for example, `https://kents-stock.onrender.com`), then ensure the workflow is on the repository's default branch. The schedule is best-effort and can be delayed by GitHub; it is not an uptime guarantee.

An always-awake free service uses about 720–744 of Render's 750 monthly free instance hours, so it leaves little free capacity for other services in the same workspace. Use a paid instance for reliable, continuous uptime.

No login: add one before putting this online.
