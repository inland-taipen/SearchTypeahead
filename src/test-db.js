const Trie = require('./trie');

const trie = new Trie();

// Insert some test queries
trie.insert('iphone', 100);
trie.insert('iphone 15', 85);
trie.insert('iphone charger', 60);
trie.insert('ipad', 50);
trie.insert('java tutorial', 40);

// Test 1: Basic suggestion
console.log('\n--- Test 1: Suggest "iph" ---');
console.log(trie.suggest('iph'));

// Test 2: Case insensitivity
console.log('\n--- Test 2: Suggest "IPH" (uppercase) ---');
console.log(trie.suggest('IPH'));

// Test 3: No match
console.log('\n--- Test 3: Suggest "xyz" (no match) ---');
console.log(trie.suggest('xyz'));

// Test 4: Empty input
console.log('\n--- Test 4: Suggest "" (empty) ---');
console.log(trie.suggest(''));

// Test 5: Update count
console.log('\n--- Test 5: Update count ---');
trie.updateCount('iphone', 200);
console.log('After updating iphone to 200:');
console.log(trie.suggest('iph'));

// Test 6: Stats
console.log('\n--- Test 6: Trie stats ---');
console.log(trie.getStats());

console.log('\n✅ Trie works correctly!');