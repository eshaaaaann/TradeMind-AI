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
- The frontend calls the backend URL in `frontend/.env.production` (`VITE_API_URL`).
- The backend is deployed on Render from `render.yaml`. Set `MONGO_URI` and `FINNHUB_API_KEY` in Render.
- Finnhub's free key gives live prices and real-time news. Price-history charts need a paid Finnhub plan,
  so on the free key the chart history is simulated and ends at the real current price.
  Render's free plan sleeps when idle, so the first request after a while can take about a minute.
