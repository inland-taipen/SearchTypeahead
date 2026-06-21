/**
 * Trending Manager
 * 
 * Tracks trending searches using two modes:
 * - Basic: Sort by total count (all-time popularity)
 * - Enhanced: Sort by recency-aware score
 *   Score = (0.7 × total_count) + (0.3 × recent_count)
 * 
 * Uses Redis Sorted Sets for distributed time-windowed tracking.
 */

class TrendingManager {
	/**
	 * @param {Object} db - Database connection
	 * @param {Object} trie - Trie instance
	 * @param {number} windowMs - Time window for recency (default: 1 hour)
	 * @param {Object} redisClient - The Redis client
	 */
	constructor(db, trie, windowMs = 60 * 60 * 1000, redisClient) {
	  this.db = db;
	  this.trie = trie;
	  this.windowMs = windowMs; // 1 hour in milliseconds
	  this.redisClient = redisClient;
	  
	  // Cleanup interval: remove old entries every 60 seconds
	  this.cleanupInterval = setInterval(() => {
		this.cleanup();
	  }, 60000);
	  
	  console.log(`📈 Trending Manager (Redis) initialized`);
	  console.log(`   Window: ${windowMs / 1000 / 60} minutes\n`);
	}
  
	/**
	 * Record a search for trending
	 * Called every time a search is submitted
	 * 
	 * @param {string} query - The search query
	 */
	async recordSearch(query) {
	  const now = Date.now();
	  const member = JSON.stringify({ q: query, id: Math.random().toString(36).substring(2, 10) });
	  
	  // Add to Redis sorted set with timestamp as score
	  await this.redisClient.zAdd('trending_searches', [{
		score: now,
		value: member
	  }]);
	  
	  // Periodic cleanup (runs ~1% of the time inline to avoid overhead)
	  if (Math.random() < 0.01) {
		await this.cleanup();
	  }
	}
  
	/**
	 * Remove timestamps older than the window
	 * Called automatically every 60 seconds and periodically
	 */
	async cleanup() {
	  const cutoff = Date.now() - this.windowMs;
	  
	  // Remove all elements with a score < cutoff
	  const removedCount = await this.redisClient.zRemRangeByScore('trending_searches', '-inf', cutoff);
	  
	  if (removedCount > 0) {
		console.log(`🧹 Trending cleanup: removed ${removedCount} stale queries from Redis`);
	  }
	}
  
	/**
	 * Fetch current window's recent counts from Redis
	 * @returns {Object} Map of query -> recent_count
	 */
	async getRecentCountsMap() {
	  // Fetch all recent searches in the current window
	  const members = await this.redisClient.zRange('trending_searches', 0, -1);
	  const counts = {};
	  
	  for (const memberStr of members) {
		try {
		  const obj = JSON.parse(memberStr);
		  counts[obj.q] = (counts[obj.q] || 0) + 1;
		} catch (e) {
		  // ignore malformed JSON
		}
	  }
	  
	  return counts;
	}
  
	/**
	 * Get trending searches - Basic mode
	 * Sorted by total count (all-time popularity)
	 * 
	 * @param {number} limit - Number of results (default: 10)
	 * @returns {Array} Top trending queries
	 */
	async getBasicTrending(limit = 10) {
	  const results = this.db.prepare(`
		SELECT query, count 
		FROM queries 
		ORDER BY count DESC 
		LIMIT ?
	  `).all(limit);
	  
	  return results;
	}
  
	/**
	 * Get trending searches - Enhanced mode
	 * Sorted by recency-aware score
	 * 
	 * Score = (0.7 × total_count) + (0.3 × recent_count)
	 * 
	 * @param {number} limit - Number of results (default: 10)
	 * @returns {Array} Top trending queries with scores
	 */
	async getEnhancedTrending(limit = 10) {
	  await this.cleanup();
	  const recentCounts = await this.getRecentCountsMap();
	  
	  // 1. Get the top historical queries to ensure baseline representation
	  const topQueries = this.db.prepare(`
		SELECT query, count 
		FROM queries 
		ORDER BY count DESC 
		LIMIT 1000
	  `).all();
	  
	  // Map to hold queries we need to score
	  const queriesToScore = new Map();
	  
	  // Add historical top queries
	  for (const row of topQueries) {
		queriesToScore.set(row.query, { query: row.query, count: row.count, recentCount: 0 });
	  }
	  
	  // 2. Add queries that have recent activity
	  const recentQueries = Object.keys(recentCounts);
	  if (recentQueries.length > 0) {
		const getCountStmt = this.db.prepare('SELECT count FROM queries WHERE query = ?');
		for (const query of recentQueries) {
		  if (!queriesToScore.has(query)) {
			const row = getCountStmt.get(query);
			queriesToScore.set(query, {
			  query: query,
			  count: row ? row.count : 0,
			  recentCount: recentCounts[query]
			});
		  } else {
			queriesToScore.get(query).recentCount = recentCounts[query];
		  }
		}
	  }
	  
	  // 3. Calculate scores
	  const scored = Array.from(queriesToScore.values()).map(item => {
		const score = (0.7 * item.count) + (0.3 * item.recentCount);
		return {
		  query: item.query,
		  count: item.count,
		  recentCount: item.recentCount,
		  score: Math.round(score)
		};
	  });
	  
	  // 4. Sort by score (descending)
	  scored.sort((a, b) => b.score - a.score);
	  
	  // Return top results
	  return scored.slice(0, limit);
	}
  
	/**
	 * Get trending based on mode
	 * 
	 * @param {string} mode - "basic" or "enhanced"
	 * @param {number} limit - Number of results
	 * @returns {Array} Trending queries
	 */
	async getTrending(mode = 'basic', limit = 10) {
	  if (mode === 'enhanced') {
		return await this.getEnhancedTrending(limit);
	  }
	  return await this.getBasicTrending(limit);
	}
  
	/**
	 * Get suggestions with optional trending mode
	 * This integrates trending ranking into the suggest API
	 * 
	 * @param {string} prefix - Search prefix
	 * @param {string} mode - "basic" or "enhanced"
	 * @returns {Array} Suggestions sorted by the chosen mode
	 */
	async getSuggestionsWithTrending(prefix, mode = 'basic') {
	  // Get prefix matches from Trie (already sorted by total count)
	  const suggestions = this.trie.suggest(prefix);
	  
	  if (mode === 'basic' || suggestions.length === 0) {
		// Basic mode: return as-is (already sorted by count)
		return suggestions;
	  }
	  
	  // Enhanced mode: re-sort using recency-aware score
	  await this.cleanup();
	  const recentCounts = await this.getRecentCountsMap();
	  
	  const scored = suggestions.map(item => {
		const totalCount = item.count;
		const recentCount = recentCounts[item.query] || 0;
		const score = (0.7 * totalCount) + (0.3 * recentCount);
		
		return {
		  ...item,
		  recentCount,
		  score: Math.round(score)
		};
	  });
	  
	  // Sort by score descending
	  scored.sort((a, b) => b.score - a.score);
	  
	  // Return without the extra fields (keep API consistent)
	  return scored.map(({ query, count }) => ({ query, count }));
	}
  
	/**
	 * Get trending statistics
	 */
	async getStats() {
	  const totalRecent = await this.redisClient.zCard('trending_searches');
	  const recentCounts = await this.getRecentCountsMap();
	  
	  return {
		trackedQueries: Object.keys(recentCounts).length,
		windowMinutes: this.windowMs / 1000 / 60,
		totalRecentSearches: totalRecent
	  };
	}
  
	/**
	 * Stop the trending manager
	 */
	stop() {
	  if (this.cleanupInterval) {
		clearInterval(this.cleanupInterval);
	  }
	}
  }
  
  module.exports = TrendingManager;