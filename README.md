# TradeMind AI

AI-powered market intelligence and virtual trading simulator.

- **Frontend:** React, Vite, Tailwind CSS, Recharts (`frontend/`). Hosted on GitHub Pages.
- **Backend:** Flask, MongoDB (`backend/`). Hosted on Render (see `render.yaml`).

Live site: https://eshaaaaann.github.io/TradeMind-AI/

## Run locally

```bash
# backend (Windows): double-click backend/start.bat, or
cd backend
python -m venv venv && venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env   # then fill in your keys
python app.py            # http://localhost:5000

# frontend
cd frontend
npm install
npm run dev              # http://localhost:5173
```

MongoDB must be running locally (`mongodb://localhost:27017`) or `MONGO_URI` must point to MongoDB Atlas.

## Deployment

- Every push to `main` rebuilds the frontend and publishes it to GitHub Pages (`.github/workflows/deploy.yml`).
- The frontend calls the backend at the repo variable `VITE_API_URL`
  (Settings → Secrets and variables → Actions → Variables).
- The backend is deployed on Render from `render.yaml`. Set `MONGO_URI`, `FINNHUB_API_KEY` and `NEWS_API_KEY` in Render.
  Render's free plan sleeps when idle, so the first request after a while can take about a minute.
