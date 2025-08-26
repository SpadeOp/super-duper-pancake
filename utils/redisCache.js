const Redis = require('ioredis');

/**
 * Redis Cache Layer for Discord Bot
 * - Provides distributed caching for database queries
 * - Implements automatic expiration and memory management
 * - Falls back to in-memory cache if Redis is unavailable
 */
class RedisCache {
    constructor(options = {}) {
        this.options = {
            // Redis connection options
            host: options.host || process.env.REDIS_HOST || '127.0.0.1',
            port: options.port || process.env.REDIS_PORT || 6379,
            password: options.password || process.env.REDIS_PASSWORD || null,
            
            // Cache options
            defaultTTL: options.defaultTTL || 5 * 60, // 5 minutes in seconds
            keyPrefix: options.keyPrefix || 'discord_bot:',
            maxRetries: options.maxRetries || 3,
            connectTimeout: options.connectTimeout || 5000,
            
            // Fallback options
            enableFallback: options.enableFallback !== false,
            fallbackMaxSize: options.fallbackMaxSize || 1000
        };

        this.redis = null;
        this.fallbackCache = new Map();
        this.isRedisAvailable = false;
        this.stats = {
            hits: 0,
            misses: 0,
            sets: 0,
            errors: 0,
            fallbackHits: 0,
            fallbackSets: 0
        };

        this.init();
    }

    async init() {
        try {
            console.log('[REDIS CACHE] Initializing Redis connection...');
            
            this.redis = new Redis({
                host: this.options.host,
                port: this.options.port,
                password: this.options.password,
                retryDelayOnFailover: 100,
                maxRetriesPerRequest: this.options.maxRetries,
                connectTimeout: this.options.connectTimeout,
                lazyConnect: true,
                enableOfflineQueue: false,
                enableReadyCheck: false,
                maxRetriesPerRequest: 1,
                retryConnectOnFailure: false
            });

            // Event handlers
            this.redis.on('connect', () => {
                console.log('[REDIS CACHE] ✅ Connected to Redis server');
                this.isRedisAvailable = true;
            });

            this.redis.on('error', (error) => {
                this.isRedisAvailable = false;
                this.stats.errors++;
                
                if (error.code === 'ECONNREFUSED' || error.code === 'ENOTFOUND') {
                    // Only log once when Redis is first unavailable
                    if (this.stats.errors === 1) {
                        console.warn('[REDIS CACHE] ⚠️  Redis unavailable, using fallback cache');
                    }
                } else {
                    console.warn('[REDIS CACHE] ⚠️  Redis error:', error.message);
                }
            });

            this.redis.on('close', () => {
                this.isRedisAvailable = false;
                // Don't log close events to reduce console spam
            });

            this.redis.on('reconnecting', () => {
                // Don't log reconnection attempts to reduce console spam
            });

            // Try to connect with timeout
            try {
                await Promise.race([
                    this.redis.connect(),
                    new Promise((_, reject) => 
                        setTimeout(() => reject(new Error('Connection timeout')), 2000)
                    )
                ]);
            } catch (error) {
                // Connection failed, Redis will be handled by event handlers
                console.log('[REDIS CACHE] Using fallback cache (Redis unavailable)');
            }
            
        } catch (error) {
            console.warn('[REDIS CACHE] ⚠️  Failed to connect to Redis, using fallback cache:', error.message);
            this.isRedisAvailable = false;
        }
    }

    /**
     * Get value from cache with automatic fallback
     */
    async get(key) {
        const prefixedKey = this.options.keyPrefix + key;
        
        try {
            if (this.isRedisAvailable && this.redis) {
                const value = await this.redis.get(prefixedKey);
                if (value !== null) {
                    this.stats.hits++;
                    return JSON.parse(value);
                }
            }
            
            // Fallback to in-memory cache
            if (this.options.enableFallback && this.fallbackCache.has(key)) {
                const cached = this.fallbackCache.get(key);
                if (cached.expires > Date.now()) {
                    this.stats.fallbackHits++;
                    return cached.data;
                } else {
                    this.fallbackCache.delete(key);
                }
            }
            
            this.stats.misses++;
            return null;
            
        } catch (error) {
            console.warn('[REDIS CACHE] Get error:', error.message);
            this.stats.errors++;
            
            // Try fallback cache
            if (this.options.enableFallback && this.fallbackCache.has(key)) {
                const cached = this.fallbackCache.get(key);
                if (cached.expires > Date.now()) {
                    this.stats.fallbackHits++;
                    return cached.data;
                }
            }
            
            return null;
        }
    }

    /**
     * Set value in cache with TTL
     */
    async set(key, value, ttl = null) {
        const prefixedKey = this.options.keyPrefix + key;
        const expiration = ttl || this.options.defaultTTL;
        
        try {
            if (this.isRedisAvailable && this.redis) {
                await this.redis.setex(prefixedKey, expiration, JSON.stringify(value));
                this.stats.sets++;
            }
            
            // Also set in fallback cache
            if (this.options.enableFallback) {
                this.setFallback(key, value, expiration * 1000); // Convert to milliseconds
            }
            
            return true;
            
        } catch (error) {
            console.warn('[REDIS CACHE] Set error:', error.message);
            this.stats.errors++;
            
            // Try fallback cache
            if (this.options.enableFallback) {
                this.setFallback(key, value, expiration * 1000);
            }
            
            return false;
        }
    }

    /**
     * Delete key from cache
     */
    async del(key) {
        const prefixedKey = this.options.keyPrefix + key;
        
        try {
            if (this.isRedisAvailable && this.redis) {
                await this.redis.del(prefixedKey);
            }
            
            // Also delete from fallback
            if (this.options.enableFallback) {
                this.fallbackCache.delete(key);
            }
            
            return true;
            
        } catch (error) {
            console.warn('[REDIS CACHE] Delete error:', error.message);
            this.stats.errors++;
            
            // Try fallback
            if (this.options.enableFallback) {
                this.fallbackCache.delete(key);
            }
            
            return false;
        }
    }

    /**
     * Clear all cache entries
     */
    async clear() {
        try {
            if (this.isRedisAvailable && this.redis) {
                const keys = await this.redis.keys(this.options.keyPrefix + '*');
                if (keys.length > 0) {
                    await this.redis.del(...keys);
                }
            }
            
            this.fallbackCache.clear();
            return true;
            
        } catch (error) {
            console.warn('[REDIS CACHE] Clear error:', error.message);
            this.stats.errors++;
            this.fallbackCache.clear();
            return false;
        }
    }

    /**
     * Check if key exists
     */
    async exists(key) {
        const prefixedKey = this.options.keyPrefix + key;
        
        try {
            if (this.isRedisAvailable && this.redis) {
                return await this.redis.exists(prefixedKey) === 1;
            }
            
            // Check fallback
            if (this.options.enableFallback && this.fallbackCache.has(key)) {
                const cached = this.fallbackCache.get(key);
                return cached.expires > Date.now();
            }
            
            return false;
            
        } catch (error) {
            console.warn('[REDIS CACHE] Exists error:', error.message);
            this.stats.errors++;
            return false;
        }
    }

    /**
     * Get multiple keys at once
     */
    async mget(keys) {
        try {
            if (this.isRedisAvailable && this.redis) {
                const prefixedKeys = keys.map(key => this.options.keyPrefix + key);
                const values = await this.redis.mget(...prefixedKeys);
                
                return values.map((value, index) => {
                    if (value !== null) {
                        this.stats.hits++;
                        return { key: keys[index], value: JSON.parse(value) };
                    } else {
                        this.stats.misses++;
                        return { key: keys[index], value: null };
                    }
                });
            }
            
            // Fallback to sequential gets
            const results = [];
            for (const key of keys) {
                const value = await this.get(key);
                results.push({ key, value });
            }
            return results;
            
        } catch (error) {
            console.warn('[REDIS CACHE] Mget error:', error.message);
            this.stats.errors++;
            return keys.map(key => ({ key, value: null }));
        }
    }

    /**
     * Get cache statistics
     */
    getStats() {
        const total = this.stats.hits + this.stats.misses;
        return {
            ...this.stats,
            hitRate: total > 0 ? ((this.stats.hits / total) * 100).toFixed(2) + '%' : '0%',
            fallbackCacheSize: this.fallbackCache.size,
            isRedisAvailable: this.isRedisAvailable
        };
    }

    /**
     * Helper methods for fallback cache
     */
    setFallback(key, value, ttlMs) {
        // Prevent memory overflow
        if (this.fallbackCache.size >= this.options.fallbackMaxSize) {
            this.clearExpiredFallback();
            
            // If still full, remove oldest entries
            if (this.fallbackCache.size >= this.options.fallbackMaxSize) {
                const entries = Array.from(this.fallbackCache.entries());
                entries.sort((a, b) => a[1].expires - b[1].expires);
                const toRemove = Math.floor(this.options.fallbackMaxSize * 0.1);
                for (let i = 0; i < toRemove; i++) {
                    this.fallbackCache.delete(entries[i][0]);
                }
            }
        }
        
        const expires = Date.now() + ttlMs;
        this.fallbackCache.set(key, { data: value, expires });
        this.stats.fallbackSets++;
    }

    clearExpiredFallback() {
        const now = Date.now();
        let cleared = 0;
        
        for (const [key, value] of this.fallbackCache.entries()) {
            if (value.expires <= now) {
                this.fallbackCache.delete(key);
                cleared++;
            }
        }
        
        if (cleared > 0) {
            console.log(`[REDIS CACHE] Cleared ${cleared} expired fallback entries`);
        }
        
        return cleared;
    }

    /**
     * Health check for monitoring
     */
    async healthCheck() {
        try {
            if (this.isRedisAvailable && this.redis) {
                const start = Date.now();
                await this.redis.ping();
                const latency = Date.now() - start;
                
                return {
                    status: 'healthy',
                    redis: true,
                    latency: latency + 'ms',
                    fallbackSize: this.fallbackCache.size
                };
            } else {
                return {
                    status: 'degraded',
                    redis: false,
                    latency: 'N/A',
                    fallbackSize: this.fallbackCache.size,
                    message: 'Using fallback cache only'
                };
            }
        } catch (error) {
            return {
                status: 'error',
                redis: false,
                error: error.message,
                fallbackSize: this.fallbackCache.size
            };
        }
    }

    /**
     * Cleanup and close connections
     */
    async cleanup() {
        try {
            if (this.redis && this.isRedisAvailable && this.redis.status === 'ready') {
                await this.redis.quit();
            } else if (this.redis && this.redis.disconnect) {
                // Force disconnect if connection exists but not ready
                this.redis.disconnect();
            }
        } catch (error) {
            console.log('[REDIS CACHE] Error during cleanup, ignoring:', error.message);
        } finally {
            // Always clear fallback cache regardless of Redis state
            this.fallbackCache.clear();
            this.isRedisAvailable = false;
            console.log('[REDIS CACHE] Cleanup complete');
        }
    }
}

module.exports = RedisCache;