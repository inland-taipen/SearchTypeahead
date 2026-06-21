/**
 * Consistent Hash Ring
 * 
 * Maps prefix strings to cache nodes.
 * Uses virtual nodes for even distribution.
 * Supports adding/removing nodes with minimal key movement.
 */

class ConsistentHash {
	/**
	 * @param {string[]} nodes - Array of node names, e.g. ["Node-1", "Node-2", "Node-3", "Node-4"]
	 * @param {number} virtualNodes - Virtual nodes per physical node (more = better distribution)
	 */
	constructor(nodes, virtualNodes = 150) {
	  this.nodes = nodes;
	  this.virtualNodes = virtualNodes;
	  
	  // The ring is a sorted array of { hash, node } objects
	  // Sorted by hash value for binary search
	  this.ring = [];
	  
	  // Build the ring
	  for (const node of nodes) {
		for (let i = 0; i < virtualNodes; i++) {
		  // Create virtual node key: "Node-1-vnode-0", "Node-1-vnode-1", etc.
		  const vnodeKey = `${node}-vnode-${i}`;
		  const hash = this._hash(vnodeKey);
		  
		  this.ring.push({ hash, node });
		}
	  }
	  
	  // Sort by hash (ascending)
	  this.ring.sort((a, b) => a.hash - b.hash);
	  
	  console.log(`🔗 Consistent Hash Ring created:`);
	  console.log(`   Physical nodes: ${nodes.length}`);
	  console.log(`   Virtual nodes:  ${virtualNodes}`);
	  console.log(`   Ring size:      ${this.ring.length} points\n`);
	}
  
	/**
	 * Hash a string to a number
	 * Simple but effective hash function (djb2 variant)
	 * 
	 * @param {string} str - String to hash
	 * @returns {number} Hash value
	 */
	_hash(str) {
	  let hash = 5381;
	  for (let i = 0; i < str.length; i++) {
		hash = ((hash << 5) + hash) + str.charCodeAt(i);
		hash = hash & hash; // Convert to 32-bit integer
	  }
	  return Math.abs(hash);
	}
  
	/**
	 * Find the node responsible for a given key
	 * 
	 * Walks clockwise around the ring from the key's hash
	 * and returns the first node found.
	 * 
	 * @param {string} key - The key to look up (e.g., "iph")
	 * @returns {string} Node name (e.g., "Node-2")
	 */
	getNode(key) {
	  if (this.ring.length === 0) {
		return null;
	  }
	  
	  const hash = this._hash(key);
	  
	  // Binary search to find the first node with hash >= key's hash
	  let left = 0;
	  let right = this.ring.length - 1;
	  
	  while (left <= right) {
		const mid = Math.floor((left + right) / 2);
		
		if (this.ring[mid].hash >= hash) {
		  right = mid - 1;
		} else {
		  left = mid + 1;
		}
	  }
	  
	  // If we went past the end, wrap around to the first node (the "circle")
	  const index = left % this.ring.length;
	  
	  return this.ring[index].node;
	}
  
	/**
	 * Get the distribution of keys across nodes
	 * Useful for debugging and the /cache/debug endpoint
	 * 
	 * @param {string[]} keys - Array of keys to check distribution for
	 * @returns {Object} Node → count mapping
	 */
	getDistribution(keys) {
	  const distribution = {};
	  
	  for (const node of this.nodes) {
		distribution[node] = 0;
	  }
	  
	  for (const key of keys) {
		const node = this.getNode(key);
		distribution[node]++;
	  }
	  
	  return distribution;
	}
  
	/**
	 * Add a new node to the ring
	 * Demonstrates that only ~1/N keys need to move
	 * 
	 * @param {string} nodeName - Name of the new node
	 */
	addNode(nodeName) {
	  if (this.nodes.includes(nodeName)) {
		return;
	  }
	  
	  this.nodes.push(nodeName);
	  
	  for (let i = 0; i < this.virtualNodes; i++) {
		const vnodeKey = `${nodeName}-vnode-${i}`;
		const hash = this._hash(vnodeKey);
		this.ring.push({ hash, node: nodeName });
	  }
	  
	  // Re-sort the ring
	  this.ring.sort((a, b) => a.hash - b.hash);
	  
	  console.log(`🔗 Added node: ${nodeName} (ring size: ${this.ring.length})`);
	}
  
	/**
	 * Remove a node from the ring
	 * 
	 * @param {string} nodeName - Name of the node to remove
	 */
	removeNode(nodeName) {
	  this.nodes = this.nodes.filter(n => n !== nodeName);
	  this.ring = this.ring.filter(entry => entry.node !== nodeName);
	  
	  console.log(`🔗 Removed node: ${nodeName} (ring size: ${this.ring.length})`);
	}
  }
  
  module.exports = ConsistentHash;