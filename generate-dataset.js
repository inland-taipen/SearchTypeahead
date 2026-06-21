const fs = require('fs');
const path = require('path');

// ============================================
// STEP 1: Define our word lists (categories)
// ============================================

const brands = [
  'iphone', 'samsung galaxy', 'oneplus', 'google pixel', 'macbook',
  'dell laptop', 'hp laptop', 'lenovo', 'asus', 'acer',
  'xiaomi', 'oppo', 'vivo', 'realme', 'nokia'
];

const products = [
  '15', '16', 'pro', 'pro max', 'charger', 'case',
  'screen guard', 'laptop', 'tablet', 'watch',
  'buds', 'keyboard', 'mouse', 'monitor', 'headphones'
];

const topics = [
  'java', 'python', 'javascript', 'react', 'angular', 'vue',
  'node.js', 'docker', 'kubernetes', 'aws', 'azure', 'git',
  'machine learning', 'data science', 'sql', 'mongodb',
  'c++', 'c#', 'golang', 'rust', 'typescript'
];

const modifiers = [
  'tutorial', 'course', 'interview questions', 'documentation',
  'vs', 'jobs', 'salary', 'certification', 'projects', 'examples',
  'for beginners', 'advanced', 'cheat sheet', 'roadmap'
];

const general = [
  'weather', 'news', 'cricket score', 'football', 'movies',
  'songs', 'recipes', 'near me', 'translate', 'calculator',
  'stock market', 'covid cases', 'election results', 'olympics'
];

const cities = [
  'mumbai', 'delhi', 'bangalore', 'hyderabad', 'chennai',
  'pune', 'kolkata', 'ahmedabad', 'jaipur', 'lucknow'
];

// ============================================
// STEP 2: Helper function for random numbers
// ============================================

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

// ============================================
// STEP 3: Generate counts that look real
// ============================================

/**
 * Real search data follows a "power law":
 * - Very few queries are extremely popular
 * - Most queries are rarely searched
 * 
 * This function assigns higher counts to top-ranked queries
 * and lower counts to everything else.
 */
function getRealisticCount(rank) {
  if (rank < 10)      return randomInt(80000, 200000);   // Super popular
  if (rank < 50)      return randomInt(30000, 80000);    // Very popular
  if (rank < 200)     return randomInt(10000, 30000);    // Popular
  if (rank < 1000)    return randomInt(1000, 10000);     // Moderate
  if (rank < 10000)   return randomInt(100, 1000);       // Uncommon
  return randomInt(10, 100);                              // Rare (long tail)
}

// ============================================
// STEP 4: Build the query list
// ============================================

console.log('🔨 Generating dataset...\n');

const queries = [];

// --- Category 1: Brand-only queries ---
// These are the most popular (people search brand names directly)
console.log('  Adding brand queries...');
brands.forEach((brand, index) => {
  queries.push({
    query: brand,
    count: getRealisticCount(index) // Top brands get highest counts
  });
});

// --- Category 2: Brand + Product combinations ---
// "iphone 15", "samsung galaxy watch", etc.
console.log('  Adding brand+product combinations...');
brands.forEach(brand => {
  products.forEach(product => {
    queries.push({
      query: `${brand} ${product}`,
      count: randomInt(500, 80000)
    });
  });
});

// --- Category 3: Topic-only queries ---
console.log('  Adding topic queries...');
topics.forEach((topic, index) => {
  queries.push({
    query: topic,
    count: getRealisticCount(index + 100) // Offset so they're popular but not top
  });
});

// --- Category 4: Topic + Modifier combinations ---
// "java tutorial", "python interview questions", etc.
console.log('  Adding topic+modifier combinations...');
topics.forEach(topic => {
  modifiers.forEach(mod => {
    queries.push({
      query: `${topic} ${mod}`,
      count: randomInt(200, 60000)
    });
  });
});

// --- Category 5: General/Everyday queries ---
console.log('  Adding general queries...');
general.forEach(query => {
  queries.push({
    query: query,
    count: randomInt(5000, 100000)
  });
});

// --- Category 6: Location-based queries ---
console.log('  Adding location queries...');
cities.forEach(city => {
  queries.push({ query: `weather in ${city}`, count: randomInt(1000, 30000) });
  queries.push({ query: `jobs in ${city}`, count: randomInt(500, 20000) });
  queries.push({ query: `${city} news`, count: randomInt(1000, 25000) });
  queries.push({ query: `hotels in ${city}`, count: randomInt(500, 15000) });
  queries.push({ query: `${city} to delhi flight`, count: randomInt(200, 10000) });
});

// ============================================
// STEP 5: Pad to reach 100,000 minimum
// ============================================

console.log(`\n  Current count: ${queries.length} queries`);
console.log('  Padding to reach 100,000+...');

let counter = 0;
while (queries.length < 100000) {
  const brand = brands[Math.floor(Math.random() * brands.length)];
  const product = products[Math.floor(Math.random() * products.length)];
  const variation = counter++;
  
  queries.push({
    query: `${brand} ${product} version ${variation}`,
    count: randomInt(10, 5000) // Long tail - low counts
  });
}

// ============================================
// STEP 6: Remove duplicates
// ============================================

console.log('  Removing duplicates...');

const unique = new Map();
queries.forEach(q => {
  const key = q.query.toLowerCase().trim();
  // If duplicate, keep the one with higher count
  if (!unique.has(key) || unique.get(key).count < q.count) {
    unique.set(key, q);
  }
});

// ============================================
// STEP 7: Sort by count (for readability)
// ============================================

const sorted = Array.from(unique.values())
  .sort((a, b) => b.count - a.count);

// ============================================
// STEP 8: Write to CSV file
// ============================================

console.log('  Writing CSV file...');

// CSV header
let csvContent = 'query,count\n';

// Add each query as a row
// Wrap query in quotes to handle commas inside queries
sorted.forEach(q => {
  csvContent += `"${q.query}",${q.count}\n`;
});

// Ensure data folder exists
const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Write the file
const outputPath = path.join(dataDir, 'queries.csv');
fs.writeFileSync(outputPath, csvContent);

// ============================================
// STEP 9: Print summary
// ============================================

console.log('\n✅ Dataset generated successfully!\n');
console.log(`   File: data/queries.csv`);
console.log(`   Total queries: ${sorted.length.toLocaleString()}`);
console.log(`   File size: ${(fs.statSync(outputPath).size / 1024 / 1024).toFixed(2)} MB\n`);

console.log('📊 Top 10 most popular queries:');
sorted.slice(0, 10).forEach((q, i) => {
  console.log(`   ${i + 1}. "${q.query}" — ${q.count.toLocaleString()} searches`);
});

console.log('\n📊 Sample rare queries (long tail):');
sorted.slice(-5).forEach((q) => {
  console.log(`   "${q.query}" — ${q.count.toLocaleString()} searches`);
});