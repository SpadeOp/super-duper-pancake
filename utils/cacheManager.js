class CacheManager {
    constructor() {
        this.cache = new Map();
        this.expiration = new Map();
        this.defaultTTL = 5 * 60 * 1000; // 5 minutes default
        
        // Cleanup expired entries every 2 minutes
        this.cleanupInterval = setInterval(() => {
            this.cleanup();
        }, 2 * 60 * 1000);
    }

    set(key, value, ttl = this.defaultTTL) {
        this.cache.set(key, value);
        this.expiration.set(key, Date.now() + ttl);
    }

    get(key) {
        if (!this.cache.has(key)) return null;
        
        const expiry = this.expiration.get(key);
        if (Date.now() > expiry) {
            this.delete(key);
            return null;
        }
        
        return this.cache.get(key);
    }

    has(key) {
        return this.get(key) !== null;
    }

    delete(key) {
        this.cache.delete(key);
        this.expiration.delete(key);
    }

    clear() {
        this.cache.clear();
        this.expiration.clear();
    }

    cleanup() {
        const now = Date.now();
        for (const [key, expiry] of this.expiration.entries()) {
            if (now > expiry) {
                this.delete(key);
            }
        }
    }

    // Cache frequently accessed data with automatic expiration
    setAdminWarnings(guildId, userId, warnings, ttl = 10 * 60 * 1000) {
        this.set(`warnings:${guildId}:${userId}`, warnings, ttl);
    }

    getAdminWarnings(guildId, userId) {
        return this.get(`warnings:${guildId}:${userId}`);
    }

    setBumpTimer(guildId, timer, ttl = 2 * 60 * 60 * 1000) {
        this.set(`bump:${guildId}`, timer, ttl);
    }

    getBumpTimer(guildId) {
        return this.get(`bump:${guildId}`);
    }

    setGuildConfig(guildId, config, ttl = 15 * 60 * 1000) {
        this.set(`config:${guildId}`, config, ttl);
    }

    getGuildConfig(guildId) {
        return this.get(`config:${guildId}`);
    }

    // Performance monitoring
    getStats() {
        return {
            cacheSize: this.cache.size,
            expirationSize: this.expiration.size,
            memoryUsage: process.memoryUsage()
        };
    }

    destroy() {
        if (this.cleanupInterval) {
            clearInterval(this.cleanupInterval);
        }
        this.clear();
    }
}

module.exports = CacheManager;