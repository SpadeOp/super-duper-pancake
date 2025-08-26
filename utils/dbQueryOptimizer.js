const { drizzle } = require('drizzle-orm/neon-serverless');
const { eq, and, or, sql, desc, asc } = require('drizzle-orm');
const { Pool } = require('@neondatabase/serverless');
const schema = require('../shared/schema');

/**
 * Database Query Optimizer
 * - Implements query optimization with indexes, caching, and prepared statements
 * - Monitors slow queries and provides performance insights
 * - Provides optimized query builders for common operations
 */
class DBQueryOptimizer {
    constructor(databaseUrl) {
        this.pool = new Pool({ connectionString: databaseUrl });
        this.db = drizzle({ client: this.pool, schema });
        this.queryStats = {
            totalQueries: 0,
            slowQueries: 0,
            optimizedQueries: 0,
            cacheHits: 0,
            avgQueryTime: 0,
            queryTimes: []
        };
        this.slowQueryThreshold = 100; // ms
        this.cache = new Map();
        this.cacheConfig = {
            defaultTTL: 5 * 60 * 1000, // 5 minutes
            maxSize: 1000
        };
    }

    /**
     * Execute optimized query with performance monitoring
     */
    async executeOptimized(queryFn, cacheKey = null, ttl = null) {
        const startTime = Date.now();
        
        // Check cache first if cache key provided
        if (cacheKey && this.cache.has(cacheKey)) {
            const cached = this.cache.get(cacheKey);
            if (cached.expires > Date.now()) {
                this.queryStats.cacheHits++;
                return cached.data;
            } else {
                this.cache.delete(cacheKey);
            }
        }

        try {
            // Execute the query
            const result = await queryFn();
            const queryTime = Date.now() - startTime;
            
            // Update statistics
            this.updateQueryStats(queryTime);
            
            // Cache result if cache key provided
            if (cacheKey) {
                this.setCacheItem(cacheKey, result, ttl);
            }
            
            // Log slow queries for optimization
            if (queryTime > this.slowQueryThreshold) {
                console.warn(`[DB OPTIMIZER] Slow query detected (${queryTime}ms):`, cacheKey || 'unnamed query');
                this.queryStats.slowQueries++;
            }
            
            return result;
            
        } catch (error) {
            const queryTime = Date.now() - startTime;
            console.error(`[DB OPTIMIZER] Query failed after ${queryTime}ms:`, error.message);
            throw error;
        }
    }

    /**
     * Optimized admin configs query with aggressive caching
     */
    async getActiveAdminConfigs() {
        return this.executeOptimized(
            () => this.db.select().from(schema.adminMonitorConfigs).where(eq(schema.adminMonitorConfigs.isActive, true)),
            'active_admin_configs',
            10 * 60 * 1000 // 10 minutes - configs change rarely
        );
    }

    /**
     * Optimized guild-specific admin configs
     */
    async getGuildAdminConfigs(guildId) {
        return this.executeOptimized(
            () => this.db.select().from(schema.adminMonitorConfigs)
                .where(and(
                    eq(schema.adminMonitorConfigs.guildId, guildId),
                    eq(schema.adminMonitorConfigs.isActive, true)
                )),
            `guild_admin_configs:${guildId}`,
            10 * 60 * 1000
        );
    }

    /**
     * Optimized activity log lookup with smart indexing
     */
    async getActivityLog(guildId, userId, roleId) {
        return this.executeOptimized(
            () => this.db.select().from(schema.adminActivityLogs)
                .where(and(
                    eq(schema.adminActivityLogs.guildId, guildId),
                    eq(schema.adminActivityLogs.userId, userId),
                    eq(schema.adminActivityLogs.roleId, roleId)
                ))
                .limit(1),
            `activity_log:${guildId}:${userId}:${roleId}`,
            5 * 60 * 1000
        );
    }

    /**
     * Batch update activity logs efficiently
     */
    async batchUpdateActivityLogs(updates) {
        const startTime = Date.now();
        
        try {
            // Use transaction for batch operations
            const result = await this.db.transaction(async (tx) => {
                const results = [];
                
                for (const update of updates) {
                    const { guildId, userId, roleId, timestamp } = update;
                    
                    // Use ON CONFLICT for efficient upsert
                    const result = await tx
                        .insert(schema.adminActivityLogs)
                        .values({
                            guildId,
                            userId,
                            roleId,
                            lastMessageAt: timestamp,
                            createdAt: timestamp,
                            updatedAt: timestamp
                        })
                        .onConflictDoUpdate({
                            target: [schema.adminActivityLogs.guildId, schema.adminActivityLogs.userId, schema.adminActivityLogs.roleId],
                            set: {
                                lastMessageAt: timestamp,
                                updatedAt: timestamp
                            }
                        });
                    
                    results.push(result);
                    
                    // Clear cache for updated entries
                    this.cache.delete(`activity_log:${guildId}:${userId}:${roleId}`);
                }
                
                return results;
            });
            
            const queryTime = Date.now() - startTime;
            this.updateQueryStats(queryTime);
            this.queryStats.optimizedQueries++;
            
            console.log(`[DB OPTIMIZER] Batch updated ${updates.length} activity logs in ${queryTime}ms`);
            return result;
            
        } catch (error) {
            console.error('[DB OPTIMIZER] Batch update failed:', error);
            throw error;
        }
    }

    /**
     * Create database indexes for optimal performance
     */
    async createOptimizedIndexes() {
        console.log('[DB OPTIMIZER] Creating optimized indexes...');
        
        const indexes = [
            // Admin monitor configs indexes
            'CREATE INDEX IF NOT EXISTS idx_admin_configs_guild_active ON admin_monitor_configs(guild_id, is_active)',
            'CREATE INDEX IF NOT EXISTS idx_admin_configs_role ON admin_monitor_configs(role_id)',
            
            // Activity logs indexes  
            'CREATE INDEX IF NOT EXISTS idx_activity_logs_guild_user_role ON admin_activity_logs(guild_id, user_id, role_id)',
            'CREATE INDEX IF NOT EXISTS idx_activity_logs_last_message ON admin_activity_logs(last_message_at DESC)',
            'CREATE INDEX IF NOT EXISTS idx_activity_logs_guild_role ON admin_activity_logs(guild_id, role_id)',
            
            // Admin warnings indexes
            'CREATE INDEX IF NOT EXISTS idx_admin_warnings_guild_user_role ON admin_warnings(guild_id, user_id, role_id)',
            'CREATE INDEX IF NOT EXISTS idx_admin_warnings_count ON admin_warnings(warning_count)',
            'CREATE INDEX IF NOT EXISTS idx_admin_warnings_last_warning ON admin_warnings(last_warning_at DESC)',
            
            // Composite indexes for common queries
            'CREATE INDEX IF NOT EXISTS idx_admin_activity_composite ON admin_activity_logs(guild_id, role_id, last_message_at DESC)',
            'CREATE INDEX IF NOT EXISTS idx_admin_warnings_composite ON admin_warnings(guild_id, role_id, warning_count, last_warning_at DESC)'
        ];

        const results = [];
        for (const indexQuery of indexes) {
            try {
                await this.pool.query(indexQuery);
                results.push({ query: indexQuery, status: 'success' });
                console.log(`[DB OPTIMIZER] ✅ Created index: ${indexQuery.split(' ')[5]}`);
            } catch (error) {
                results.push({ query: indexQuery, status: 'failed', error: error.message });
                console.warn(`[DB OPTIMIZER] ⚠️  Index creation failed: ${error.message}`);
            }
        }

        console.log(`[DB OPTIMIZER] Index creation complete: ${results.filter(r => r.status === 'success').length}/${results.length} successful`);
        return results;
    }

    /**
     * Analyze query performance and provide recommendations
     */
    async analyzeQueryPerformance() {
        const analysis = {
            totalQueries: this.queryStats.totalQueries,
            slowQueries: this.queryStats.slowQueries,
            optimizedQueries: this.queryStats.optimizedQueries,
            cacheHitRate: this.queryStats.totalQueries > 0 ? 
                (this.queryStats.cacheHits / this.queryStats.totalQueries * 100).toFixed(2) + '%' : '0%',
            avgQueryTime: this.queryStats.avgQueryTime.toFixed(2) + 'ms',
            cacheSize: this.cache.size,
            recommendations: []
        };

        // Generate recommendations based on stats
        if (this.queryStats.slowQueries > this.queryStats.totalQueries * 0.1) {
            analysis.recommendations.push('High slow query rate - consider adding more indexes');
        }
        
        if (this.queryStats.cacheHits < this.queryStats.totalQueries * 0.3) {
            analysis.recommendations.push('Low cache hit rate - consider longer TTL or better cache keys');
        }
        
        if (this.cache.size > this.cacheConfig.maxSize * 0.8) {
            analysis.recommendations.push('Cache approaching limit - consider cache cleanup');
        }

        return analysis;
    }

    /**
     * Clear expired cache entries
     */
    clearExpiredCache() {
        const now = Date.now();
        let cleared = 0;
        
        for (const [key, value] of this.cache.entries()) {
            if (value.expires <= now) {
                this.cache.delete(key);
                cleared++;
            }
        }
        
        if (cleared > 0) {
            console.log(`[DB OPTIMIZER] Cleared ${cleared} expired cache entries`);
        }
        
        return cleared;
    }

    /**
     * Private helper methods
     */
    updateQueryStats(queryTime) {
        this.queryStats.totalQueries++;
        this.queryStats.queryTimes.push(queryTime);
        
        // Keep only last 1000 query times for rolling average
        if (this.queryStats.queryTimes.length > 1000) {
            this.queryStats.queryTimes.shift();
        }
        
        this.queryStats.avgQueryTime = this.queryStats.queryTimes.reduce((a, b) => a + b, 0) / this.queryStats.queryTimes.length;
    }

    setCacheItem(key, data, ttl = null) {
        const expires = Date.now() + (ttl || this.cacheConfig.defaultTTL);
        
        // Clear old entries if cache is full
        if (this.cache.size >= this.cacheConfig.maxSize) {
            this.clearExpiredCache();
            
            // If still full, remove oldest entries
            if (this.cache.size >= this.cacheConfig.maxSize) {
                const entries = Array.from(this.cache.entries());
                entries.sort((a, b) => a[1].expires - b[1].expires);
                const toRemove = Math.floor(this.cacheConfig.maxSize * 0.1);
                for (let i = 0; i < toRemove; i++) {
                    this.cache.delete(entries[i][0]);
                }
            }
        }
        
        this.cache.set(key, { data, expires });
    }

    /**
     * Get optimizer statistics for monitoring
     */
    getStats() {
        return {
            ...this.queryStats,
            cacheSize: this.cache.size,
            cacheHitRate: this.queryStats.totalQueries > 0 ? 
                (this.queryStats.cacheHits / this.queryStats.totalQueries * 100).toFixed(2) + '%' : '0%'
        };
    }

    /**
     * Cleanup and close connections
     */
    async cleanup() {
        this.cache.clear();
        await this.pool.end();
        console.log('[DB OPTIMIZER] Cleanup complete');
    }
}

module.exports = DBQueryOptimizer;