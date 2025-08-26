const { Pool, neonConfig } = require('@neondatabase/serverless');
const { drizzle } = require('drizzle-orm/neon-serverless');
const ws = require("ws");
const schema = require("../shared/schema");
const DBQueryOptimizer = require('../utils/dbQueryOptimizer');
const RedisCache = require('../utils/redisCache');
const DBBackupRestore = require('../utils/dbBackupRestore');

neonConfig.webSocketConstructor = ws;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle({ client: pool, schema });

// Initialize optimization systems
const dbOptimizer = new DBQueryOptimizer(process.env.DATABASE_URL);
const redisCache = new RedisCache();
const dbBackupRestore = new DBBackupRestore(process.env.DATABASE_URL);

// Initialize database optimizations
async function initializeOptimizations() {
  try {
    console.log('[DB INIT] Initializing database optimizations...');
    
    // Create optimized indexes
    await dbOptimizer.createOptimizedIndexes();
    
    // Schedule auto-backups (every 12 hours)
    dbBackupRestore.scheduleAutoBackups(12);
    
    // Validate database integrity
    const integrity = await dbBackupRestore.validateIntegrity();
    if (!integrity.valid) {
      console.warn('[DB INIT] Database integrity issues found:', integrity.issues);
    } else {
      console.log('[DB INIT] ✅ Database integrity validated');
    }
    
    console.log('[DB INIT] ✅ Database optimizations initialized');
    
  } catch (error) {
    console.error('[DB INIT] Failed to initialize optimizations:', error);
  }
}

// Initialize on startup
initializeOptimizations();

module.exports = { 
  db, 
  pool, 
  dbOptimizer, 
  redisCache, 
  dbBackupRestore,
  initializeOptimizations
};