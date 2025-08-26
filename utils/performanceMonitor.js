const { getInstance } = require('./connectionPool');

class PerformanceMonitor {
    constructor(client) {
        this.client = client;
        this.metrics = {
            commandsExecuted: 0,
            messagesProcessed: 0,
            errorsEncountered: 0,
            lastCleanup: Date.now(),
            startTime: Date.now()
        };
        
        // Monitor performance every 5 minutes
        this.monitorInterval = setInterval(() => {
            this.checkPerformance();
        }, 5 * 60 * 1000);
        
        // Self-optimization every 30 minutes
        this.optimizationInterval = setInterval(() => {
            this.performOptimization();
        }, 30 * 60 * 1000);
    }

    incrementCommand() {
        this.metrics.commandsExecuted++;
    }

    incrementMessage() {
        this.metrics.messagesProcessed++;
    }

    incrementError() {
        this.metrics.errorsEncountered++;
    }

    async checkPerformance() {
        try {
            const memUsage = process.memoryUsage();
            const dbStats = getInstance().getStats();
            const cacheStats = this.client.cache?.getStats() || {};
            
            // Log performance metrics
            console.log('[PERFORMANCE] Memory Usage:', {
                rss: `${Math.round(memUsage.rss / 1024 / 1024)}MB`,
                heapUsed: `${Math.round(memUsage.heapUsed / 1024 / 1024)}MB`,
                external: `${Math.round(memUsage.external / 1024 / 1024)}MB`
            });
            
            console.log('[PERFORMANCE] Database:', dbStats);
            console.log('[PERFORMANCE] Cache:', cacheStats);
            console.log('[PERFORMANCE] Metrics:', this.metrics);
            
            // Alert on high memory usage
            if (memUsage.heapUsed > 500 * 1024 * 1024) { // 500MB
                console.warn('[PERFORMANCE] High memory usage detected, triggering cleanup');
                await this.performOptimization();
            }
            
        } catch (error) {
            console.error('[PERFORMANCE] Error checking performance:', error);
        }
    }

    async performOptimization() {
        try {
            console.log('[OPTIMIZATION] Starting self-optimization...');
            
            // Cleanup cache safely
            if (this.client.cache) {
                try {
                    await this.client.cache.cleanup();
                } catch (error) {
                    console.log('[OPTIMIZATION] Cache cleanup error (ignored):', error.message);
                }
            }
            
            // Force garbage collection if available
            if (global.gc) {
                global.gc();
                console.log('[OPTIMIZATION] Garbage collection completed');
            }
            
            // Clean up old command cooldowns
            if (this.client.cooldowns) {
                this.client.cooldowns.clear();
            }
            
            // Cleanup expired timers in admin monitor
            if (this.client.adminMonitor && this.client.adminMonitor.cache) {
                this.client.adminMonitor.cache.cleanup();
            }
            
            this.metrics.lastCleanup = Date.now();
            console.log('[OPTIMIZATION] Self-optimization completed');
            
        } catch (error) {
            console.error('[OPTIMIZATION] Error during optimization:', error);
        }
    }

    getUptime() {
        return Date.now() - this.metrics.startTime;
    }

    getStats() {
        return {
            ...this.metrics,
            uptime: this.getUptime(),
            uptimeFormatted: this.formatUptime(this.getUptime())
        };
    }

    formatUptime(ms) {
        const seconds = Math.floor(ms / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        const days = Math.floor(hours / 24);
        
        if (days > 0) return `${days}d ${hours % 24}h ${minutes % 60}m`;
        if (hours > 0) return `${hours}h ${minutes % 60}m`;
        if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
        return `${seconds}s`;
    }

    destroy() {
        if (this.monitorInterval) {
            clearInterval(this.monitorInterval);
        }
        if (this.optimizationInterval) {
            clearInterval(this.optimizationInterval);
        }
    }
}

module.exports = PerformanceMonitor;