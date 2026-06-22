# 🔍 Search Typeahead System

A production-style search autocomplete system. As users type, they instantly receive up to **10 suggestions sorted by popularity**, powered by an in-memory **Prefix Trie**, a **4-node distributed cache** with consistent hashing, and **batched writes** to SQLite.

Built with **Node.js**, **Express**, **Redis**, and **SQLite**.

---

## 📸 Screenshots

### 1. Search Interface
![Search UI](./screenshots/search.png)
> Debounced input field fetches up to 10 suggestions as you type. Results are sorted by all-time search count, returned in O(prefix_length) time via the in-memory Prefix Trie.

![Search Java](./screenshots/search-java.png)
> Query "java" — suggestions ranked by popularity, showing how the Trie returns precomputed top-10 results instantly with no scanning.

### 2. Trending Searches
![Trending](./screenshots/trending.png)
> Two modes: **All Time** (sort by total count) and **Trending Now** (60-min sliding window). Enhanced mode uses `0.7 × total + 0.3 × recent` — recently active queries bubble up and naturally decay after 1 hour.

### 3. Cache Routing Debugger
![Cache Debug](./screenshots/cache-debug.png)
> Shows which of the 4 cache nodes owns a given prefix via consistent hashing, along with live hit/miss stats. Prevents hot-spots and ensures even distribution across nodes.

### 4. System Metrics
![Metrics](./screenshots/metrics.png)
> Live dashboard: average latency, p95/p99 response times, per-node cache hit rates, and Batch Writer savings — demonstrating up to 98% reduction in DB writes through aggregation.

### 5. Server Startup
![Terminal](./screenshots/terminal.png)
> Terminal output on boot — Trie loading 100k+ queries, consistent hash ring initializing with 4 physical nodes and 600 virtual points, batch writer and trending manager coming online.

---

## 🚀 Quick Start

### Prerequisites

| Software | Version | Purpose |
|----------|---------|---------|
| Node.js | v16+ | Runtime |
| npm | v7+ | Package manager |
| Docker | any | Runs Redis |

### Option A — With Docker (Recommended)

Redis is required. The easiest way is to spin it up with Docker:

```bash
# 1. Start Redis
docker-compose up -d

# 2. Install dependencies
npm install

# 3. Generate dataset + seed the database
npm run setup

# 4. Start the server
npm start
```

### Option B — With a Local Redis

If you already have Redis running locally on port 6379:

```bash
npm install && npm run setup && npm start
```

Open **http://localhost:3000** in your browser.

### npm Scripts

| Command | What It Does |
|---------|-------------|
| `npm run generate` | Generates `data/queries.csv` with 100k+ realistic queries |
| `npm run seed` | Reads CSV and loads it into SQLite |
| `npm start` | Starts the Express server |
| `npm run setup` | Runs `generate` + `seed` in sequence |

---

## 🏗️ Architecture

```
Browser
  └── Express Server (port 3000)
        ├── Trie            — in-memory prefix tree, O(P) lookup, precomputed top-10
        ├── Cache Layer     — 4 logical nodes, consistent hashing, 30s TTL (backed by Redis)
        ├── Batch Writer    — aggregates searches, flushes to DB every 10s or 100 items
        ├── Trending Manager— sliding 60-min window, basic & enhanced scoring
        └── SQLite DB       — persistent storage for queries + counts
```

**Suggestion request:**
```
GET /suggest?q=iph
  → consistent hash → Node-2 owns "iph"
  → cache hit  → return cached result  (0.3ms avg)
  → cache miss → query Trie → cache result → return  (2.3ms avg)
```

**Search submission:**
```
POST /search  { "query": "iphone" }
  → update Trie immediately (visible in next suggest)
  → add to batch queue
  → record in trending window
  → return { "message": "Searched" }

[Every 10s or 100 searches]
  → aggregate queue → bulk UPDATE SQLite
```

---

## ⚙️ Key Design Decisions

| Decision | Choice | Reason |
|----------|--------|--------|
| Data structure | Trie | O(prefix) lookup; top-10 precomputed at each node |
| Cache distribution | Consistent hashing (150 virtual nodes/physical) | ~25% key movement on node add/remove vs ~80% with modulo |
| Cache expiry | 30s TTL | Avoids active invalidation complexity for near-real-time accuracy |
| Write strategy | Batch (10s / 100 items) | 90–98% reduction in DB writes |
| Trending basic | Sort by `count` | Simple, fast, always correct |
| Trending enhanced | `0.7×total + 0.3×recent`, 1hr window | Recency boost that decays naturally |
| Enhanced mode cache | Bypassed | Scores change with every search; TTL would serve stale rankings |
| Database | SQLite | Zero setup, file-based, transactional — ideal for local use |

---

## 📡 API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/suggest?q=<prefix>&mode=basic\|enhanced` | Up to 10 suggestions |
| `POST` | `/search` | Record a search — body: `{"query":"..."}` |
| `GET` | `/trending?mode=basic\|enhanced&limit=10` | Top trending queries |
| `GET` | `/cache/debug?prefix=<prefix>` | Cache node owner + hit/miss stats |
| `GET` | `/metrics` | Latency, cache hit rates, batch savings |
| `GET` | `/` | Interactive UI |

---

## 📁 Project Structure

```
search-typeahead/
├── data/
│   ├── queries.csv          # 100k+ generated search queries
│   └── search.db            # SQLite database (auto-created on seed)
├── public/
│   └── index.html           # Full UI — vanilla HTML/CSS/JS
├── src/
│   ├── server.js            # Express routes + graceful shutdown
│   ├── trie.js              # Prefix Trie with precomputed top-10
│   ├── cacheLayer.js        # 4-node distributed cache with TTL
│   ├── consistentHash.js    # Hash ring with virtual nodes
│   ├── batchWriter.js       # Aggregated write queue + flush logic
│   ├── trending.js          # Basic & enhanced trending with sliding window
│   ├── metrics.js           # Latency tracking (avg, p95, p99)
│   ├── database.js          # SQLite connection & schema
│   └── seed.js              # CSV → database loader
├── generate-dataset.js      # Script to create 100k+ query CSV
├── docker-compose.yml       # Spins up Redis
└── package.json
```
