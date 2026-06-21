/**
 * Cache Layer
 * 
 * Uses Redis as a distributed cache with multiple logical nodes.
 * Consistent hashing decides which node handles which prefix.
 */

class CacheNode {
	/**
	 * @param {string} name - Node name (e.g., "Node-1")
	 * @param {number} ttl - Time-to-live in milliseconds
	 * @param {Object} redisClient - The Redis client
	 */
	constructor(name, ttl = 30000, redisClient) {
	  this.name = name;
	  this.ttl = ttl; // 30 seconds default
	  this.redisClient = redisClient;
	  
	  // Stats for metrics (kept locally for reporting)
	  this.hits = 0;
	  this.misses = 0;
	}
  
	/**
	 * Get cached data for a prefix
	 * 
	 * @param {string} prefix - The search prefix
	 * @returns {Array|null} Cached suggestions or null if miss
	 */
	async get(prefix) {
	  const key = `cache:${this.name}:${prefix}`;
	  const dataStr = await this.redisClient.get(key);
	  
	  if (!dataStr) {
		this.misses++;
		return null;
	  }
	  
	  this.hits++;
	  return JSON.parse(dataStr);
	}
  
	/**
	 * Store data in the cache
	 * 
	 * @param {string} prefix - The search prefix
	 * @param {Array} data - The suggestions array
	 */
	async set(prefix, data) {
	  const key = `cache:${this.name}:${prefix}`;
	  await this.redisClient.set(key, JSON.stringify(data), {
		PX: this.ttl
	  });
	}
  
	/**
	 * Get hit rate as a percentage
	 */
	getHitRate() {
	  const total = this.hits + this.misses;
	  if (total === 0) return 0;
	  return ((this.hits / total) * 100).toFixed(1);
	}
  
	/**
	 * Clear all cached data
	 */
	async clear() {
	  const keys = await this.redisClient.keys(`cache:${this.name}:*`);
	  if (keys.length > 0) {
		await this.redisClient.del(keys);
	  }
	  this.hits = 0;
	  this.misses = 0;
	}
  }
  
  class CacheLayer {
	/**
	 * @param {ConsistentHash} hashRing - The consistent hash ring
	 * @param {number} ttl - Cache TTL in milliseconds
	 * @param {Object} redisClient - The Redis client
	 */
	constructor(hashRing, ttl = 30000, redisClient) {
	  this.hashRing = hashRing;
	  this.ttl = ttl;
	  this.redisClient = redisClient;
	  
	  // Create a cache node for each physical node in the ring
	  this.nodes = {};
	  for (const nodeName of hashRing.nodes) {
		this.nodes[nodeName] = new CacheNode(nodeName, ttl, redisClient);
	  }
	  
	  console.log(`🗄️  Cache Layer (Redis) created:`);
	  console.log(`   Nodes: ${Object.keys(this.nodes).join(', ')}`);
	  console.log(`   TTL:   ${ttl / 1000} seconds\n`);
	}
  
	/**
	 * Get suggestions from cache (or return null on miss)
	 * 
	 * @param {string} prefix - The search prefix
	 * @returns {{ data: Array, nodeId: string, hit: boolean }}
	 */
	async get(prefix) {
	  // Determine which node owns this prefix
	  const nodeId = this.hashRing.getNode(prefix);
	  
	  // Get from that node's cache
	  const data = await this.nodes[nodeId].get(prefix);
	  
	  if (data !== null) {
		return { data, nodeId, hit: true };
	  }
	  
	  return { data: null, nodeId, hit: false };
	}
  
	/**
	 * Store suggestions in the appropriate cache node
	 * 
	 * @param {string} prefix - The search prefix
	 * @param {Array} data - The suggestions to cache
	 */
	async set(prefix, data) {
	  const nodeId = this.hashRing.getNode(prefix);
	  await this.nodes[nodeId].set(prefix, data);
	}
  
	/**
	 * Debug info for a prefix
	 * Used by the /cache/debug endpoint
	 * 
	 * @param {string} prefix - The prefix to debug
	 * @returns {Object} Debug information
	 */
	async debug(prefix) {
	  const nodeId = this.hashRing.getNode(prefix);
	  const node = this.nodes[nodeId];
	  
	  const key = `cache:${nodeId}:${prefix}`;
	  const exists = await this.redisClient.exists(key);
	  
	  // Count entries using KEYS for stats (in production use SCAN or specific stats mechanism)
	  const keys = await this.redisClient.keys(`cache:${nodeId}:*`);
	  
	  return {
		prefix: prefix,
		cacheNode: nodeId,
		cacheHit: exists === 1,
		ttl: this.ttl,
		nodeStats: {
		  hits: node.hits,
		  misses: node.misses,
		  hitRate: node.getHitRate() + '%',
		  entries: keys.length
		}
	  };
	}
  
	/**
	 * Get overall cache statistics
	 */
	async getStats() {
	  const stats = {};
	  
	  for (const [name, node] of Object.entries(this.nodes)) {
		const keys = await this.redisClient.keys(`cache:${name}:*`);
		stats[name] = {
		  hits: node.hits,
		  misses: node.misses,
		  hitRate: node.getHitRate() + '%',
		  entries: keys.length
		};
	  }
	  
	  return stats;
	}
  }
  
  module.exports = CacheLayer;