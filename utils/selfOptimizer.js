class SelfOptimizer {
    constructor(client) {
        this.client = client;
        this.optimizationInterval = 30 * 60 * 1000; // 30 minutes
        this.lastOptimization = Date.now();
        
        // Start optimization cycle
        this.startOptimizationCycle();
    }

    startOptimizationCycle() {
        setInterval(() => {
            this.performOptimization();
        }, this.optimizationInterval);
        
        console.log('[SELF-OPT] Self-optimization cycle started (30 minute intervals)');
    }

    async performOptimization() {
        try {
            console.log('[SELF-OPT] Starting comprehensive optimization...');
            const startTime = Date.now();
            
            // 1. Memory cleanup
            await this.cleanupMemory();
            
            // 2. Cache optimization
            await this.optimizeCaches();
            
            // 3. Database cleanup
            await this.optimizeDatabase();
            
            // 4. Discord cache cleanup
            await this.cleanupDiscordCaches();
            
            // 5. Performance monitoring
            await this.checkPerformanceMetrics();
            
            const duration = Date.now() - startTime;
            console.log(`[SELF-OPT] Optimization completed in ${duration}ms`);
            
            this.lastOptimization = Date.now();
            
        } catch (error) {
            console.error('[SELF-OPT] Error during optimization:', error);
        }
    }

    async cleanupMemory() {
        try {
            // Force garbage collection if available
            if (global.gc) {
                global.gc();
                console.log('[SELF-OPT] ✓ Garbage collection executed');
            }
            
            // Clear expired timers and intervals
            if (this.client.cache) {
                this.client.cache.cleanup();
                console.log('[SELF-OPT] ✓ Cache cleanup completed');
            }
            
            // Clean up cooldowns
            if (this.client.cooldowns) {
                this.client.cooldowns.sweep(cooldowns => {
                    cooldowns.sweep((timestamp, userId) => Date.now() - timestamp > 300000); // 5 minutes
                    return false;
                });
                console.log('[SELF-OPT] ✓ Command cooldowns cleaned');
            }
            
        } catch (error) {
            console.error('[SELF-OPT] Memory cleanup error:', error);
        }
    }

    async optimizeCaches() {
        try {
            // Optimize message optimizer caches
            if (this.client.messageOptimizer) {
                this.client.messageOptimizer.cleanupCaches();
                console.log('[SELF-OPT] ✓ Message optimizer caches cleaned');
            }
            
            // Optimize admin monitor cache
            if (this.client.adminMonitor && this.client.adminMonitor.cache) {
                this.client.adminMonitor.cache.cleanup();
                console.log('[SELF-OPT] ✓ Admin monitor cache cleaned');
            }
            
        } catch (error) {
            console.error('[SELF-OPT] Cache optimization error:', error);
        }
    }

    async optimizeDatabase() {
        try {
            // Clean up old logs (older than 7 days)
            const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
            
            if (this.client.database) {
                // Clean up old warning logs
                const guilds = this.client.guilds.cache;
                for (const [guildId, guild] of guilds) {
                    try {
                        const warnings = this.client.database.getWarnings(guildId);
                        const activeWarnings = warnings.filter(w => new Date(w.timestamp) > sevenDaysAgo);
                        
                        if (activeWarnings.length < warnings.length) {
                            this.client.database.setWarnings(guildId, activeWarnings);
                        }
                    } catch (error) {
                        // Ignore guild-specific errors
                    }
                }
                console.log('[SELF-OPT] ✓ Database cleanup completed');
            }
            
        } catch (error) {
            console.error('[SELF-OPT] Database optimization error:', error);
        }
    }

    async cleanupDiscordCaches() {
        try {
            const now = Date.now();
            const cacheLifetime = 30 * 60 * 1000; // 30 minutes
            
            // Clean up guild member caches
            this.client.guilds.cache.forEach(guild => {
                guild.members.cache.sweep(member => {
                    return now - member.joinedTimestamp > cacheLifetime;
                });
            });
            
            // Clean up message caches in channels
            this.client.channels.cache.forEach(channel => {
                if (channel.messages) {
                    channel.messages.cache.sweep(message => {
                        return now - message.createdTimestamp > cacheLifetime;
                    });
                }
            });
            
            console.log('[SELF-OPT] ✓ Discord caches cleaned');
            
        } catch (error) {
            console.error('[SELF-OPT] Discord cache cleanup error:', error);
        }
    }

    async checkPerformanceMetrics() {
        try {
            const memUsage = process.memoryUsage();
            const heapUsedMB = Math.round(memUsage.heapUsed / 1024 / 1024);
            const rssMB = Math.round(memUsage.rss / 1024 / 1024);
            
            console.log(`[SELF-OPT] Memory: ${heapUsedMB}MB heap, ${rssMB}MB RSS`);
            
            // Get performance stats if available
            if (this.client.performance && this.client.performance.getStats) {
                const stats = this.client.performance.getStats();
                console.log(`[SELF-OPT] Commands: ${stats.commandsExecuted}, Messages: ${stats.messagesProcessed}, Errors: ${stats.errorsEncountered}`);
            }
            
            // Get database stats if available
            if (this.client.adminMonitor && this.client.adminMonitor.pool) {
                const dbStats = this.client.adminMonitor.pool.getStats();
                console.log(`[SELF-OPT] DB: ${dbStats.queryCount} queries, ${dbStats.totalConnections} connections`);
            }
            
            // Warn on high memory usage
            if (heapUsedMB > 400) {
                console.warn(`[SELF-OPT] ⚠️ High memory usage detected: ${heapUsedMB}MB`);
            }
            
        } catch (error) {
            console.error('[SELF-OPT] Performance check error:', error);
        }
    }

    // Manual optimization trigger
    async forceOptimization() {
        console.log('[SELF-OPT] Manual optimization triggered');
        await this.performOptimization();
    }

    getLastOptimization() {
        return {
            timestamp: this.lastOptimization,
            timeSince: Date.now() - this.lastOptimization,
            nextOptimization: this.lastOptimization + this.optimizationInterval
        };
    }

    destroy() {
        if (this.interval) {
            clearInterval(this.interval);
        }
    }
}

module.exports = SelfOptimizer;