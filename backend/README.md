# TradeMind AI backend (Node.js)

Express + MongoDB API for TradeMind AI. The React frontend talks to it through `/api` (the Vite dev server proxies `/api` to port 5000).

## Run it

Needs Node.js 18.17 or newer and a running MongoDB.

```
cd backend
npm install        # first time only
npm start          # or double-click start.bat
```

`npm run dev` restarts automatically when you edit a file.
No MongoDB on this machine? `npm run demo` runs the API on an in-memory database (everything resets when it stops).

## Configuration (`backend/.env`)

| Variable | What it does |
|---|---|
| `MONGO_URI` | MongoDB connection string. Data goes in the `trademind` database (override with `MONGO_DB`). |
| `JWT_SECRET_KEY` | Secret used to sign sign-in tokens. Use a long random string. |
| `FINNHUB_API_KEY` | Live quotes and real-time news from Finnhub. `demo` or missing uses simulated prices and sample articles. |
| `PORT` | Port to listen on (default 5000). Hosting platforms set this for you. |
| `SERVE_FRONTEND` | `true` makes this server also serve the built frontend (`frontend/dist`), so the whole site runs as one service. |

## Layout

```
src/
  server.js            starts the server, checks MongoDB
  app.js               Express app, routes, error handling
  config.js, db.js     settings and the MongoDB connection
  middleware/auth.js   JWT sign-in tokens
  routes/              auth, market, news, sentiment, trade, portfolio, insights, backtest, watchlist
  services/            prices, sentiment scoring, news, portfolio valuation
test/
  api.test.js          end-to-end API test (npm test)
  memoryDb.js          in-memory database used by the tests and npm run demo
```

## Notes

- Orders use a MongoDB transaction on a replica set (e.g. Atlas). On a standalone local MongoDB they fall back to a single atomic, version-checked update, so the same cash can't be spent twice.
- Passwords are stored as SHA-256 hashes, as in the earlier Flask version, so existing accounts still sign in. Sign-in tokens from the Flask version keep working too.
- Sentiment scores are a deterministic stand-in for FinBERT (`src/services/finbert.js`); replace `analyzeText()` with a call to a real model to get model-based scores.
