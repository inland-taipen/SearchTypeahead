const fs = require('fs');
const path = require('path');
const db = require('./database');
const Trie = require('./trie');

console.log('🌱 Starting database seed...\n');

// ============================================
// STEP 1: Check if CSV file exists
// ============================================

const csvPath = path.join(__dirname, '..', 'data', 'queries.csv');

if (!fs.existsSync(csvPath)) {
  console.error('❌ Error: data/queries.csv not found!');
  console.error('   Run "node generate-dataset.js" first to create the dataset.');
  process.exit(1); // Stop the script with an error code
}

// ============================================
// STEP 2: Read the CSV file
// ============================================

console.log('📖 Reading CSV file...');

const csvContent = fs.readFileSync(csvPath, 'utf-8');
const lines = csvContent.trim().split('\n');

// First line is the header: "query,count"
// Everything else is data
const header = lines[0];
const dataLines = lines.slice(1);

console.log(`   Found ${dataLines.length.toLocaleString()} data rows\n`);

// ============================================
// STEP 3: Clear existing data from database
// ============================================

console.log('🗑️  Clearing existing data from database...');

db.exec('DELETE FROM queries');

// Verify it's empty
const remainingCount = db.prepare('SELECT COUNT(*) as count FROM queries').get();
console.log(`   Database now has ${remainingCount.count} rows\n`);

// ============================================
// STEP 4: Prepare the SQL insert statement
// ============================================

// Decision: Prepare once, reuse many times
// Why: Compiling SQL 100,000 times would be slow.
// Preparing once and running with different values is much faster.

const insertStmt = db.prepare(`
  INSERT INTO queries (query, count, last_searched_at)
  VALUES (?, ?, NULL)
`);

// ============================================
// STEP 5: Create the Trie
// ============================================

console.log('🌳 Building Trie in memory...');

const trie = new Trie();

// ============================================
// STEP 6: Insert all data (in a transaction)
// ============================================

// Decision: Wrap database inserts in a transaction
// Why: Without a transaction, each INSERT writes to disk separately.
// With a transaction, all 100k inserts write to disk ONCE.
// This makes seeding 50-100x faster.

let successCount = 0;
let errorCount = 0;
let dbInsertCount = 0;
let trieInsertCount = 0;

console.log('💾 Inserting into database and Trie...\n');

const startTime = Date.now();

const seedTransaction = db.transaction(() => {
  for (let i = 0; i < dataLines.length; i++) {
    const line = dataLines[i];
    
    // Skip empty lines
    if (!line.trim()) continue;
    
    try {
      // Parse the CSV line
      // Lines look like: "iphone",187234
      // We need to extract: query="iphone", count=187234
      
      // Find the last comma (count is after it)
      const lastCommaIndex = line.lastIndexOf(',');
      
      // Everything before the last comma is the query
      let query = line.substring(0, lastCommaIndex);
      
      // Everything after the last comma is the count
      let countStr = line.substring(lastCommaIndex + 1);
      
      // Remove surrounding quotes from query
      query = query.replace(/^"/, '').replace(/"$/, '');
      
      // Remove any remaining quotes
      query = query.replace(/"/g, '');
      
      // Normalize query
      query = query.toLowerCase().trim();
      
      // Parse count as integer
      const count = parseInt(countStr, 10);
      
      // Skip invalid rows
      if (!query || isNaN(count)) {
        errorCount++;
        continue;
      }
      
      // Insert into database
      insertStmt.run(query, count);
      dbInsertCount++;
      
      // Insert into Trie
      trie.insert(query, count);
      trieInsertCount++;
      
      successCount++;
      
      // Show progress every 10,000 rows
      if (successCount % 10000 === 0) {
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
        console.log(`   ${successCount.toLocaleString()} queries processed... (${elapsed}s)`);
      }
      
    } catch (err) {
      errorCount++;
      // Only log first few errors to avoid flooding console
      if (errorCount <= 3) {
        console.error(`   ⚠️  Error on line ${i + 2}: ${err.message}`);
      }
    }
  }
});

// Execute the transaction
seedTransaction();

const totalTime = ((Date.now() - startTime) / 1000).toFixed(1);

// ============================================
// STEP 7: Print results
// ============================================

console.log('\n✅ Seed complete!\n');
console.log('─────────────────────────────────');
console.log(`   Database inserts:  ${dbInsertCount.toLocaleString()}`);
console.log(`   Trie inserts:      ${trieInsertCount.toLocaleString()}`);
console.log(`   Errors:            ${errorCount}`);
console.log(`   Time taken:        ${totalTime} seconds`);
console.log('─────────────────────────────────\n');

// ============================================
// STEP 8: Verify the data
// ============================================

console.log('🔍 Verifying data...\n');

// Check database
const dbCount = db.prepare('SELECT COUNT(*) as count FROM queries').get();
console.log(`   Database rows: ${dbCount.count.toLocaleString()}`);

// Check top query in database
const topDB = db.prepare('SELECT query, count FROM queries ORDER BY count DESC LIMIT 1').get();
console.log(`   Top DB query:  "${topDB.query}" (${topDB.count.toLocaleString()} searches)`);

// Check Trie
const trieStats = trie.getStats();
console.log(`   Trie nodes:    ${trieStats.totalNodes.toLocaleString()}`);
console.log(`   Trie memory:   ~${trieStats.estimatedMemoryKB.toLocaleString()} KB`);

// Test a suggestion
const testPrefix = 'iph';
const suggestions = trie.suggest(testPrefix);
console.log(`\n   Test suggest("${testPrefix}"):`);
suggestions.forEach((s, i) => {
  console.log(`     ${i + 1}. "${s.query}" (${s.count.toLocaleString()})`);
});

// ============================================
// STEP 9: Export the Trie for use by the server
// ============================================

// Decision: Save the Trie to a file so the server can load it
// Why: The seed script builds the Trie. The server needs it.
// We save it using a simple approach: export from this module.

console.log('\n📦 Trie is ready for the server to use.\n');
console.log('   Run "npm start" to launch the server.');
console.log('   Or in the next step, we will integrate it.\n');