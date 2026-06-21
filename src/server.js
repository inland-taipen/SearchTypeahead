const express = require('express');
const rateLimit = require('express-rate-limit');
const path = require('path');
const { createClient } = require('redis');
const db = require('./database');
const Trie = require('./trie');
const BatchWriter = require('./batchWriter');
const ConsistentHash = require('./consistentHash');
const CacheLayer = require('./cacheLayer');
const TrendingManager = require('./trending');
const MetricsTracker = require('./metrics');

const app = express();
const PORT = 3000;

// Rate limiting configurations
const suggestLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 200, // Limit each IP to 200 suggest requests per `window`
  message: { error: 'Too many search suggestions requested, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const searchLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 60, // Limit each IP to 60 search submissions per `window`
  message: { error: 'Too many searches submitted, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Parse JSON request bodies
app.use(express.json());

// Serve static files from the public folder
app.use(express.static('public'));

async function startServer() {
  console.log('🚀 Starting server...\n');

  // Connect to Redis
  const redisClient = createClient();
  redisClient.on('error', err => console.error('Redis Client Error', err));
  await redisClient.connect();
  console.log('🔗 Connected to Redis\n');

  console.log('📖 Loading queries from database into Trie...');
  const startTime = Date.now();
  const trie = new Trie();

  const allQueries = db.prepare('SELECT query, count FROM queries').all();
  allQueries.forEach(row => {
    trie.insert(row.query, row.count);
  });

  const loadTime = ((Date.now() - startTime) / 1000).toFixed(2);
  console.log(`✅ Loaded ${allQueries.length.toLocaleString()} queries into Trie`);
  console.log(`   Time taken: ${loadTime} seconds\n`);

  // Create all components
  const hashRing = new ConsistentHash(['Node-1', 'Node-2', 'Node-3', 'Node-4'], 150);
  const cache = new CacheLayer(hashRing, 30000, redisClient);
  const batchWriter = new BatchWriter(db, trie);
  const trending = new TrendingManager(db, trie, 60 * 60 * 1000, redisClient);
  const metrics = new MetricsTracker();

  // ============================================
  // GET /suggest?q=<prefix>&mode=basic|enhanced
  // ============================================
  app.get('/suggest', suggestLimiter, async (req, res) => {
    const requestStart = Date.now();
    const prefix = (req.query.q || '').toLowerCase().trim();
    const mode = req.query.mode || 'basic';
    
    if (!prefix) {
      return res.json([]);
    }
    
    let cacheHit = false;
    
    // Check cache only for basic mode
    if (mode === 'basic') {
      const cacheResult = await cache.get(prefix);
      
      if (cacheResult.hit) {
        cacheHit = true;
        const latency = Date.now() - requestStart;
        metrics.recordSuggest(latency, true);
        console.log(`⚡ Cache HIT:  "${prefix}" → ${cacheResult.nodeId} (${latency}ms)`);
        return res.json(cacheResult.data);
      }
    }
    
    // Get suggestions with trending mode
    const suggestions = await trending.getSuggestionsWithTrending(prefix, mode);
    
    // Cache only basic mode results
    if (mode === 'basic') {
      await cache.set(prefix, suggestions);
    }
    
    const latency = Date.now() - requestStart;
    metrics.recordSuggest(latency, cacheHit);
    
    if (mode === 'enhanced') {
      console.log(`📈 Enhanced:   "${prefix}" (${latency}ms)`);
    } else {
      const nodeId = hashRing.getNode(prefix);
      console.log(`💾 Cache MISS: "${prefix}" → ${nodeId} (${latency}ms)`);
    }
    
    res.json(suggestions);
  });

  // ============================================
  // POST /search
  // ============================================
  app.post('/search', searchLimiter, async (req, res) => {
    const { query } = req.body;
    
    if (!query || !query.trim()) {
      return res.status(400).json({ error: 'Query is required' });
    }
    
    const normalizedQuery = query.toLowerCase().trim();
    
    // Read current count from the in-memory Trie (always up-to-date, including
    // searches that haven't been flushed to DB yet by the batch writer)
    const trieSuggestions = trie.suggest(normalizedQuery);
    const existingInTrie = trieSuggestions.find(s => s.query === normalizedQuery);
    
    // If not found via prefix search, check full string by looking up a character-exact match
    // Fallback: check the DB for new queries not yet seen in any suggestion list
    let currentCount = 0;
    if (existingInTrie) {
      currentCount = existingInTrie.count;
    } else {
      const existing = db.prepare('SELECT count FROM queries WHERE query = ?').get(normalizedQuery);
      currentCount = existing ? existing.count : 0;
    }

    const newCount = currentCount + 1;
    
    trie.insert(normalizedQuery, newCount);
    batchWriter.add(normalizedQuery);
    await trending.recordSearch(normalizedQuery);
    metrics.recordSearch();
    
    res.json({ message: 'Searched' });
  });

  // ============================================
  // GET /trending?mode=basic|enhanced
  // ============================================
  app.get('/trending', async (req, res) => {
    const mode = req.query.mode || 'basic';
    const limit = parseInt(req.query.limit) || 10;
    const results = await trending.getTrending(mode, limit);
    res.json(results);
  });

  // ============================================
  // GET /cache/debug?prefix=<prefix>
  // ============================================
  app.get('/cache/debug', async (req, res) => {
    const prefix = (req.query.prefix || '').toLowerCase().trim();
    
    if (!prefix) {
      return res.status(400).json({ error: 'prefix parameter is required' });
    }
    
    const debugInfo = await cache.debug(prefix);
    res.json(debugInfo);
  });

  // ============================================
  // GET /metrics
  // ============================================
  app.get('/metrics', async (req, res) => {
    const batchStats = batchWriter.getStats();
    const cacheStats = await cache.getStats();
    const trendingStats = await trending.getStats();
    const latencyStats = metrics.getSnapshot();
    
    res.json({
      server: latencyStats.server,
      latency: latencyStats.latency,
      cache: {
        ...latencyStats.cache,
        nodes: cacheStats
      },
      batchWrites: {
        totalSearches: batchStats.totalSearches,
        totalDbWrites: batchStats.totalDbWrites,
        writesSaved: batchStats.writesSaved,
        savingsPercent: batchStats.savingsPercent + '%',
        totalFlushes: batchStats.totalFlushes
      },
      trending: trendingStats,
      trie: trie.getStats(),
      database: {
        totalQueries: db.prepare('SELECT COUNT(*) as count FROM queries').get().count
      }
    });
  });

  // ============================================
  // GET / — Serve the UI
  // ============================================
  app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
  });

  // ============================================
  // Graceful shutdown
  // ============================================
  process.on('SIGINT', async () => {
    console.log('\n⏳ Shutting down...');
    batchWriter.stop();
    trending.stop();
    await redisClient.quit();
    process.exit(0);
  });

  // ============================================
  // Start server
  // ============================================
  app.listen(PORT, () => {
    console.log(`🔍 Server running at: http://localhost:${PORT}\n`);
    console.log(`📋 Endpoints:`);
    console.log(`   UI:               http://localhost:${PORT}/`);
    console.log(`   Suggest:          http://localhost:${PORT}/suggest?q=iph`);
    console.log(`   Enhanced Suggest: http://localhost:${PORT}/suggest?q=iph&mode=enhanced`);
    console.log(`   Trending:         http://localhost:${PORT}/trending`);
    console.log(`   Enhanced Trending: http://localhost:${PORT}/trending?mode=enhanced`);
    console.log(`   Cache Debug:      http://localhost:${PORT}/cache/debug?prefix=iph`);
    console.log(`   Metrics:          http://localhost:${PORT}/metrics\n`);
  });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});