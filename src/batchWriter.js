/**
 * Batch Writer
 * 
 * Collects search queries in memory and writes them to the database
 * in bulk, reducing the number of database writes.
 * 
 * Flush triggers:
 * - Every 10 seconds (time-based)
 * - Every 100 accumulated searches (size-based)
 * - Whichever comes first
 */

class BatchWriter {
	/**
	 * @param {Object} db - Database connection
	 * @param {Object} trie - Trie instance (for syncing counts)
	 */
	constructor(db, trie) {
	  this.db = db;
	  this.trie = trie;
	  
	  // The queue holds raw searches before aggregation
	  // ["iphone", "iphone", "java", "iphone", "python", ...]
	  this.queue = [];
	  
	  // Stats for the /metrics endpoint
	  this.stats = {
		totalSearches: 0,       // Total searches received
		totalDbWrites: 0,       // Total database writes performed
		totalFlushes: 0,        // Number of times we flushed
		lastFlushTime: null,    // When the last flush happened
		queueSize: 0            // Current queue size
	  };
	  
	  // Configuration
	  this.FLUSH_INTERVAL = 10000;  // 10 seconds
	  this.FLUSH_SIZE = 100;        // 100 searches
	  
	  // Start the periodic flush timer
	  this.timer = setInterval(() => {
		this.flush();
	  }, this.FLUSH_INTERVAL);
	  
	  console.log('📦 Batch Writer initialized');
	  console.log(`   Flush every: ${this.FLUSH_INTERVAL / 1000} seconds OR ${this.FLUSH_SIZE} searches\n`);
	}
  
	/**
	 * Add a search query to the batch queue
	 * 
	 * @param {string} query - The search query to record
	 */
	add(query) {
	  // Add to queue
	  this.queue.push(query);
	  this.stats.totalSearches++;
	  this.stats.queueSize = this.queue.length;
	  
	  // Check if we should flush based on size
	  if (this.queue.length >= this.FLUSH_SIZE) {
		this.flush();
	  }
	}
  
	/**
	 * Flush: Aggregate queue and write to database
	 */
	flush() {
	  // Nothing to flush
	  if (this.queue.length === 0) {
		return;
	  }
	  
	  const flushStartTime = Date.now();
	  const queueSize = this.queue.length;
	  
	  // ============================================
	  // Step 1: Aggregate the queue
	  // ============================================
	  // Convert ["iphone", "iphone", "java", "iphone"]
	  // Into:    { "iphone": 3, "java": 1 }
	  
	  const aggregated = new Map();
	  
	  for (const query of this.queue) {
		const current = aggregated.get(query) || 0;
		aggregated.set(query, current + 1);
	  }
	  
	  // Clear the queue immediately
	  // (If new searches come in during flush, they go into a fresh queue)
	  this.queue = [];
	  this.stats.queueSize = 0;
	  
	  // ============================================
	  // Step 2: Write to database in a transaction
	  // ============================================
	  
	  const uniqueQueries = aggregated.size;
	  
	  // Prepare statements (prepared once, used many times)
	  const updateStmt = this.db.prepare(`
		UPDATE queries 
		SET count = count + ?,
			last_searched_at = datetime('now'),
			updated_at = datetime('now')
		WHERE query = ?
	  `);
	  
	  const insertStmt = this.db.prepare(`
		INSERT INTO queries (query, count, last_searched_at)
		VALUES (?, ?, datetime('now'))
	  `);
	  
	  const getCountStmt = this.db.prepare(`
		SELECT count FROM queries WHERE query = ?
	  `);
	  
	  // Wrap all writes in a single transaction
	  const flushTransaction = this.db.transaction(() => {
		for (const [query, delta] of aggregated) {
		  // Try to update existing query
		  const updateResult = updateStmt.run(delta, query);
		  
		  // If no row was updated, this is a new query — insert it
		  if (updateResult.changes === 0) {
			insertStmt.run(query, delta);
		  }
		  
		  // Get the new total count for the Trie
		  const row = getCountStmt.get(query);
		  if (row) {
			// Sync the Trie with the latest count from database
			this.trie.insert(query, row.count);
		  }
		}
	  });
	  
	  // Execute the transaction
	  flushTransaction();
	  
	  // ============================================
	  // Step 3: Update stats
	  // ============================================
	  
	  this.stats.totalDbWrites += uniqueQueries;
	  this.stats.totalFlushes++;
	  this.stats.lastFlushTime = new Date().toISOString();
	  
	  const flushDuration = Date.now() - flushStartTime;
	  
	  // ============================================
	  // Step 4: Log the flush
	  // ============================================
	  
	  const savings = queueSize - uniqueQueries;
	  const savingsPercent = ((savings / queueSize) * 100).toFixed(1);
	  
	  console.log('📦 Batch Flush:');
	  console.log(`   Searches received: ${queueSize}`);
	  console.log(`   Unique queries:    ${uniqueQueries}`);
	  console.log(`   DB writes saved:   ${savings} (${savingsPercent}%)`);
	  console.log(`   Duration:          ${flushDuration}ms`);
	  console.log(`   Total flushes:     ${this.stats.totalFlushes}`);
	  console.log(`   Total searches:    ${this.stats.totalSearches.toLocaleString()}`);
	  console.log(`   Total DB writes:   ${this.stats.totalDbWrites.toLocaleString()}\n`);
	}
  
	/**
	 * Get current statistics
	 */
	getStats() {
	  return {
		...this.stats,
		currentQueueSize: this.queue.length,
		writesSaved: this.stats.totalSearches - this.stats.totalDbWrites,
		savingsPercent: this.stats.totalSearches > 0 
		  ? (((this.stats.totalSearches - this.stats.totalDbWrites) / this.stats.totalSearches) * 100).toFixed(1)
		  : 0
	  };
	}
  
	/**
	 * Stop the batch writer (clean up timer)
	 */
	stop() {
	  if (this.timer) {
		clearInterval(this.timer);
		this.timer = null;
	  }
	  // Final flush to save any remaining data
	  this.flush();
	  console.log('📦 Batch Writer stopped. Final flush complete.\n');
	}
  }
  
  module.exports = BatchWriter;