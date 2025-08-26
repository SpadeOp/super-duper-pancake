class RateLimiter {
    constructor() {
        this.limits = new Map();
        this.cleanup();
    }

    // Set up automatic cleanup every 5 minutes
    cleanup() {
        setInterval(() => {
            const now = Date.now();
            const expired = [];
            
            for (const [key, data] of this.limits.entries()) {
                // Remove entries older than 1 hour
                if (now - data.resetTime > 3600000) {
                    expired.push(key);
                }
            }
            
            expired.forEach(key => this.limits.delete(key));
        }, 300000); // 5 minutes
    }

    // Check if action is rate limited
    isLimited(identifier, maxRequests = 5, windowMs = 60000) {
        const now = Date.now();
        const key = identifier;
        
        if (!this.limits.has(key)) {
            this.limits.set(key, {
                count: 1,
                resetTime: now + windowMs,
                firstRequest: now
            });
            return false;
        }

        const limit = this.limits.get(key);
        
        // Reset if window has passed
        if (now >= limit.resetTime) {
            this.limits.set(key, {
                count: 1,
                resetTime: now + windowMs,
                firstRequest: now
            });
            return false;
        }

        // Increment counter
        limit.count++;
        
        // Check if limit exceeded
        return limit.count > maxRequests;
    }

    // Get remaining requests
    getRemaining(identifier, maxRequests = 5) {
        const limit = this.limits.get(identifier);
        if (!limit) return maxRequests;
        
        return Math.max(0, maxRequests - limit.count);
    }

    // Get reset time
    getResetTime(identifier) {
        const limit = this.limits.get(identifier);
        return limit ? limit.resetTime : Date.now();
    }

    // Manual reset for specific identifier
    reset(identifier) {
        this.limits.delete(identifier);
    }

    // Get all active limits (for monitoring)
    getActiveLimits() {
        const active = [];
        const now = Date.now();
        
        for (const [key, data] of this.limits.entries()) {
            if (now < data.resetTime) {
                active.push({
                    identifier: key,
                    count: data.count,
                    resetTime: data.resetTime,
                    timeRemaining: Math.max(0, data.resetTime - now)
                });
            }
        }
        
        return active;
    }

    // Advanced: Exponential backoff rate limiting
    isLimitedWithBackoff(identifier, baseWindowMs = 60000, maxMultiplier = 8) {
        const key = `backoff_${identifier}`;
        const now = Date.now();
        
        if (!this.limits.has(key)) {
            this.limits.set(key, {
                violations: 0,
                resetTime: now + baseWindowMs,
                multiplier: 1
            });
            return false;
        }

        const limit = this.limits.get(key);
        
        // Reset if window has passed
        if (now >= limit.resetTime) {
            // Reduce multiplier on successful reset
            const newMultiplier = Math.max(1, limit.multiplier / 2);
            this.limits.set(key, {
                violations: 0,
                resetTime: now + (baseWindowMs * newMultiplier),
                multiplier: newMultiplier
            });
            return false;
        }

        // Increase violations and multiplier
        limit.violations++;
        limit.multiplier = Math.min(maxMultiplier, limit.multiplier * 2);
        limit.resetTime = now + (baseWindowMs * limit.multiplier);
        
        return limit.violations > 1; // Allow first violation
    }
}

module.exports = RateLimiter;