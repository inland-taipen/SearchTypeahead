/**
 * A single node in the Trie.
 * Each node = one character in a query string.
 */
class TrieNode {
	constructor() {
	  // Map: character → next TrieNode
	  // Why Map? Faster than plain object for add/lookup operations
	  this.children = new Map();
  
	  // Is this node the END of a complete query?
	  // Example: In "iphone", node "e" has isEnd = true
	  this.isEnd = false;
  
	  // How many times this exact query was searched
	  // Only meaningful when isEnd = true
	  this.count = 0;
  
	  // Precomputed top 10 suggestions for the prefix ending at this node
	  // Array of { query: string, count: number }
	  this.top = [];
	}
  }
  
  class Trie {
	constructor() {
	  // The root node represents an empty string ""
	  this.root = new TrieNode();
  
	  // Count total nodes (useful for debugging/memory estimation)
	  this.totalNodes = 1; // Start with root
	}
  
	/**
	 * Insert a query into the Trie.
	 * Also updates the top-10 list at every node along the path.
	 *
	 * @param {string} query - The search query
	 * @param {number} count - How many times it's been searched
	 *
	 * Time complexity: O(L) where L = query length
	 */
	insert(query, count) {
	  // Normalize: lowercase and trim whitespace
	  // "IPHONE" and "iphone" should be the same query
	  query = query.toLowerCase().trim();
  
	  // Start from the root
	  let node = this.root;
  
	  // Walk through each character
	  for (const char of query) {
		// If this character doesn't exist, create it
		if (!node.children.has(char)) {
		  node.children.set(char, new TrieNode());
		  this.totalNodes++;
		}
  
		// Move to the next node
		node = node.children.get(char);
  
		// IMPORTANT: Update top-10 at THIS node
		// Even though the query continues, this prefix should know about it
		this._updateTopList(node, query, count);
	  }
  
	  // We've reached the end of the query
	  node.isEnd = true;
	  node.count = count;
  
	  // Update top-10 one more time at the final node
	  this._updateTopList(node, query, count);
	}
  
	/**
	 * Maintain the sorted top-10 list at a given node.
	 * Called during insertion and count updates.
	 *
	 * @param {TrieNode} node - The node to update
	 * @param {string} query - The full query string
	 * @param {number} count - The query's count
	 */
	_updateTopList(node, query, count) {
	  // Step 1: Remove this query if it already exists
	  // (We're about to re-add it with the updated count)
	  node.top = node.top.filter(item => item.query !== query);
  
	  // Step 2: Add the query with its current count
	  node.top.push({ query, count });
  
	  // Step 3: Sort by count, highest first
	  node.top.sort((a, b) => b.count - a.count);
  
	  // Step 4: Keep only the top 10
	  if (node.top.length > 10) {
		node.top = node.top.slice(0, 10);
	  }
	}
  
	/**
	 * Get suggestions for a given prefix.
	 *
	 * @param {string} prefix - What the user has typed so far
	 * @returns {Array} Top 10 suggestions with their counts
	 *
	 * Time complexity: O(P) where P = prefix length
	 */
	suggest(prefix) {
	  // Normalize input
	  prefix = prefix.toLowerCase().trim();
  
	  // Handle empty input
	  if (!prefix) {
		return [];
	  }
  
	  // Start from root
	  let node = this.root;
  
	  // Walk to the node that represents this prefix
	  for (const char of prefix) {
		// If any character doesn't exist, the prefix has no matches
		if (!node.children.has(char)) {
		  return [];
		}
		node = node.children.get(char);
	  }
  
	  // We've found the node. Return its precomputed top-10 list.
	  // No sorting needed — it's already sorted.
	  return node.top;
	}
  
	/**
	 * Update the count for an existing query.
	 * Used after batch writes flush to the database.
	 *
	 * @param {string} query - The query to update
	 * @param {number} newCount - The new total count
	 */
	updateCount(query, newCount) {
	  // Simply re-insert with the new count.
	  // The _updateTopList method handles removing old entries.
	  this.insert(query, newCount);
	}
  
	/**
	 * Get statistics about the Trie.
	 * Useful for the /metrics endpoint.
	 */
	getStats() {
	  return {
		totalNodes: this.totalNodes,
		// Rough memory estimate: ~200 bytes per node
		estimatedMemoryKB: Math.round((this.totalNodes * 200) / 1024)
	  };
	}
  }
  
  module.exports = Trie;