/**
 * Metrics Tracker
 * 
 * Tracks latency, cache performance, and batch write statistics.
 * Uses a rolling window of the last 1000 requests for percentile calculation.
 */

class MetricsTracker {
	constructor() {
	  // Rolling window of recent latencies (milliseconds)
	  this.latencies = [];
	  this.maxLatencySamples = 1000;
	  
	  // Cache counters
	  this.cacheHits = 0;
	  this.cacheMisses = 0;
	  
	  // Request counters
	  this.totalRequests = 0;
	  this.totalSearches = 0;
	  
	  // Timing
	  this.serverStartTime = Date.now();
	}
  
	/**
	 * Record a suggest API request
	 * 
	 * @param {number} latencyMs - Response time in milliseconds
	 * @param {boolean} cacheHit - Whether it was a cache hit
	 */
	recordSuggest(latencyMs, cacheHit) {
	  this.totalRequests++;
	  
	  // Add latency to rolling window
	  this.latencies.push(latencyMs);
	  
	  // Keep only the last N samples
	  if (this.latencies.length > this.maxLatencySamples) {
		this.latencies.shift(); // Remove oldest
	  }
	  
	  // Track cache performance
	  if (cacheHit) {
		this.cacheHits++;
	  } else {
		this.cacheMisses++;
	  }
	}
  
	/**
	 * Record a search submission
	 */
	recordSearch() {
	  this.totalSearches++;
	}
  
	/**
	 * Calculate average latency
	 */
	getAverageLatency() {
	  if (this.latencies.length === 0) return 0;
	  const sum = this.latencies.reduce((a, b) => a + b, 0);
	  return (sum / this.latencies.length).toFixed(2);
	}
  
	/**
	 * Calculate p95 latency
	 * p95 = 95% of requests are faster than this value
	 */
	getP95Latency() {
	  if (this.latencies.length === 0) return 0;
	  
	  // Sort a copy of the array
	  const sorted = [...this.latencies].sort((a, b) => a - b);
	  
	  // Find the 95th percentile index
	  const index = Math.ceil(sorted.length * 0.95) - 1;
	  
	  return sorted[index].toFixed(2);
	}
  
	/**
	 * Calculate p99 latency
	 */
	getP99Latency() {
	  if (this.latencies.length === 0) return 0;
	  
	  const sorted = [...this.latencies].sort((a, b) => a - b);
	  const index = Math.ceil(sorted.length * 0.99) - 1;
	  
	  return sorted[index].toFixed(2);
	}
  
	/**
	 * Get cache hit rate
	 */
	getCacheHitRate() {
	  const total = this.cacheHits + this.cacheMisses;
	  if (total === 0) return '0.0%';
	  return ((this.cacheHits / total) * 100).toFixed(1) + '%';
	}
  
	/**
	 * Get server uptime
	 */
	getUptime() {
	  const uptimeMs = Date.now() - this.serverStartTime;
	  const seconds = Math.floor(uptimeMs / 1000);
	  const minutes = Math.floor(seconds / 60);
	  const hours = Math.floor(minutes / 60);
	  
	  return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
	}
  
	/**
	 * Get all metrics
	 */
	getSnapshot() {
	  return {
		server: {
		  uptime: this.getUptime(),
		  totalRequests: this.totalRequests,
		  totalSearches: this.totalSearches
		},
		latency: {
		  average: this.getAverageLatency() + 'ms',
		  p95: this.getP95Latency() + 'ms',
		  p99: this.getP99Latency() + 'ms',
		  samplesCollected: this.latencies.length
		},
		cache: {
		  hits: this.cacheHits,
		  misses: this.cacheMisses,
		  hitRate: this.getCacheHitRate()
		}
	  };
	}
  }
  
  module.exports = MetricsTracker;