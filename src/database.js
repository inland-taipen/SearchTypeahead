// Step 1: Import the library
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// Step 2: Decide where to store the database file
// __dirname = current folder (src/)
// .. = go up one level
// data/ = put it in the data folder
const DB_PATH = path.join(__dirname, '..', 'data', 'search.db');

// Step 3: Create or open the database
const db = new Database(DB_PATH);

// Step 4: Enable WAL mode for better performance
db.pragma('journal_mode = WAL');

// Step 5: Create the queries table (only if it doesn't exist)
db.exec(`
  CREATE TABLE IF NOT EXISTS queries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    query TEXT NOT NULL UNIQUE,
    count INTEGER DEFAULT 0,
    last_searched_at TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )
`);

// Step 6: Create an index on the query column
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_queries_query ON queries(query)
`);

// Step 7: Export the database connection
module.exports = db;

console.log('✅ Database ready at:', DB_PATH);