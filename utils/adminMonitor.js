const { getInstance } = require('./connectionPool');
const { PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { dbOptimizer, redisCache } = require('../server/db');
const PremiumUI = require('./premiumUI');

class AdminMonitor {
    constructor(client) {
        this.client = client;
        this.checkInterval = 6 * 60 * 60 * 1000; // Check every 6 hours
        this.isRunning = false;
        this.pool = getInstance();
        this.cache = redisCache || client.cache || new (require('./cacheManager'))();
        this.dbOptimizer = dbOptimizer;
        
        // Enhanced caching system with different TTLs for different data types
        this.CACHE_KEYS = {
            ADMIN_CONFIGS: 'admin_configs_all',
            GUILD_CONFIGS: (guildId) => `admin_configs:${guildId}`,
            ACTIVITY_LOG: (guildId, userId, roleId) => `activity:${guildId}:${userId}:${roleId}`,
            WARNING_RECORD: (guildId, userId, roleId) => `warnings:${guildId}:${userId}:${roleId}`,
            BULK_ACTIVITY: (guildId, roleId) => `bulk_activity:${guildId}:${roleId}`
        };
        
        // Cache TTL settings in milliseconds
        this.CACHE_TTL = {
            ADMIN_CONFIGS: 10 * 60 * 1000,      // 10 minutes - configs change rarely
            GUILD_CONFIGS: 10 * 60 * 1000,       // 10 minutes - guild-specific configs
            ACTIVITY_LOG: 5 * 60 * 1000,         // 5 minutes - activity data changes more frequently
            WARNING_RECORD: 15 * 60 * 1000,      // 15 minutes - warnings change less frequently
            BULK_ACTIVITY: 2 * 60 * 1000         // 2 minutes - bulk data for faster batch processing
        };
        
        // Performance monitoring
        this.queryStats = {
            slowQueries: 0,
            cacheHits: 0,
            cacheMisses: 0,
            totalQueries: 0
        };
    }

    async start() {
        if (this.isRunning) return;
        this.isRunning = true;
        
        console.log('[ADMIN MONITOR] Starting admin activity monitoring...');
        
        // Run initial check
        setTimeout(() => this.checkInactiveAdmins(), 5000);
        
        // Set up interval
        this.interval = setInterval(() => {
            this.checkInactiveAdmins();
        }, this.checkInterval);
    }

    stop() {
        if (this.interval) {
            clearInterval(this.interval);
            this.interval = null;
        }
        this.isRunning = false;
        console.log('[ADMIN MONITOR] Stopped admin activity monitoring');
    }

    /**
     * Optimized activity update method with enhanced caching
     * Updates both cache and database efficiently with non-blocking database operations
     */
    async updateActivity(guildId, userId, messageTimestamp = new Date()) {
        try {
            // Get all monitored roles in this guild using optimized cache key
            const guildCacheKey = this.CACHE_KEYS.GUILD_CONFIGS(guildId);
            let configs = this.cache.get(guildCacheKey);
            
            if (!configs) {
                // Use the optimized query system
                configs = await this.dbOptimizer.getGuildAdminConfigs(guildId);
                this.queryStats.totalQueries++;
                this.queryStats.cacheMisses++;
            } else {
                this.queryStats.cacheHits++;
            }

            if (!configs || configs.length === 0) return;

            const guild = this.client.guilds.cache.get(guildId);
            if (!guild) return;

            const member = guild.members.cache.get(userId);
            if (!member || member.user.bot) return;

            // Process role updates in batch for efficiency
            const updatePromises = [];
            const rolesToUpdate = [];

            // Check which monitored roles this user has
            for (const config of (configs || [])) {
                const role = guild.roles.cache.get(config.role_id);
                if (!role || !member.roles.cache.has(role.id)) continue;

                // Update cache immediately for fast access
                const activityCacheKey = this.CACHE_KEYS.ACTIVITY_LOG(guildId, userId, role.id);
                this.cache.set(activityCacheKey, messageTimestamp, this.CACHE_TTL.ACTIVITY_LOG);

                rolesToUpdate.push(config.role_id);
                
                // Prepare database update (non-blocking)
                const updatePromise = this.pool.query(
                    'INSERT INTO admin_activity_logs (guild_id, user_id, role_id, last_message_at, updated_at) VALUES ($1, $2, $3, $4, $4) ON CONFLICT (guild_id, user_id, role_id) DO UPDATE SET last_message_at = $4, updated_at = $4',
                    [guildId, userId, role.id, messageTimestamp]
                ).catch(error => {
                    console.error(`[ADMIN MONITOR] Error updating activity log for role ${role.id}:`, error);
                });
                
                updatePromises.push(updatePromise);
            }

            // Execute all database updates asynchronously (non-blocking)
            if (updatePromises.length > 0) {
                Promise.allSettled(updatePromises).then(results => {
                    const failures = results.filter(result => result.status === 'rejected');
                    if (failures.length > 0) {
                        console.warn(`[ADMIN MONITOR] ${failures.length}/${updatePromises.length} activity updates failed for user ${userId}`);
                    }
                });
            }

        } catch (error) {
            console.error('[ADMIN MONITOR] Error updating activity:', error);
        }
    }

    /**
     * Main method to check for inactive admins across all guilds
     * Uses optimized caching and batch processing for better performance
     */
    async checkInactiveAdmins() {
        const startTime = Date.now();
        try {
            console.log('[ADMIN MONITOR] Checking for inactive admins...');
            
            // Try cache first for all active configs
            let configs = this.cache.get(this.CACHE_KEYS.ADMIN_CONFIGS);
            
            if (!configs) {
                // Use the optimized query system with built-in caching
                configs = await this.dbOptimizer.getActiveAdminConfigs();
                this.queryStats.cacheMisses++;
                this.queryStats.totalQueries++;
                
                console.log(`[ADMIN MONITOR] Loaded ${configs.length} active admin configs from optimized database`);
            } else {
                this.queryStats.cacheHits++;
                console.log(`[ADMIN MONITOR] Using cached admin configs (${configs.length} configs)`);
            }

            // Process configs in parallel with controlled concurrency
            const concurrencyLimit = 3; // Process 3 guilds simultaneously to avoid overwhelming the database
            const promises = [];
            
            for (let i = 0; i < configs.length; i += concurrencyLimit) {
                const batch = configs.slice(i, i + concurrencyLimit);
                const batchPromises = batch.map(config => this.checkGuildInactivity(config));
                promises.push(...batchPromises);
                
                // Process batch and wait before next batch to avoid rate limits
                await Promise.allSettled(batchPromises);
                
                // Small delay between batches to prevent overwhelming the database
                if (i + concurrencyLimit < configs.length) {
                    await new Promise(resolve => setTimeout(resolve, 100));
                }
            }
            
            const totalTime = Date.now() - startTime;
            console.log(`[ADMIN MONITOR] Inactive admin check completed (${totalTime}ms, processed ${configs.length} configs)`);
            console.log(`[ADMIN MONITOR] Cache stats - Hits: ${this.queryStats.cacheHits}, Misses: ${this.queryStats.cacheMisses}, Slow queries: ${this.queryStats.slowQueries}`);
            
        } catch (error) {
            console.error('[ADMIN MONITOR] Error during inactivity check:', error);
        }
    }

    async checkGuildInactivity(config) {
        try {
            const guild = this.client.guilds.cache.get(config.guild_id);
            if (!guild) return;

            const role = guild.roles.cache.get(config.role_id);
            if (!role) {
                console.log(`[ADMIN MONITOR] Role ${config.role_id} not found in guild ${config.guild_id}`);
                return;
            }

            const inactiveThreshold = new Date(Date.now() - (config.inactive_days * 24 * 60 * 60 * 1000));

            // Get all members with this role
            const roleMembers = role.members.filter(member => !member.user.bot);

            for (const [memberId, member] of roleMembers) {
                await this.checkMemberActivity(config, member, inactiveThreshold);
            }
        } catch (error) {
            console.error(`[ADMIN MONITOR] Error checking guild ${config.guild_id}:`, error);
        }
    }

    /**
     * Optimized method to check individual member activity with caching
     * Uses cache-first approach to minimize database queries
     */
    async checkMemberActivity(config, member, inactiveThreshold) {
        const startTime = Date.now();
        try {
            const cacheKey = this.CACHE_KEYS.ACTIVITY_LOG(config.guild_id, member.id, config.role_id);
            
            // Try cache first for this member's activity
            let lastActivity = this.cache.get(cacheKey);
            
            if (lastActivity === undefined) {
                // Cache miss - query database with optimized query (specific fields only)
                const queryStart = Date.now();
                const activityLog = await this.pool.query(
                    'SELECT last_message_at FROM admin_activity_logs WHERE guild_id = $1 AND user_id = $2 AND role_id = $3',
                    [config.guild_id, member.id, config.role_id]
                );
                const queryTime = Date.now() - queryStart;
                
                this.queryStats.totalQueries++;
                this.queryStats.cacheMisses++;
                
                if (queryTime > 50) {
                    console.warn(`[ADMIN MONITOR] Slow activity query for ${member.id} (${queryTime}ms)`);
                    this.queryStats.slowQueries++;
                }

                if (activityLog.rows.length > 0) {
                    lastActivity = new Date(activityLog.rows[0].last_message_at);
                    
                    // Cache the result with shorter TTL since activity changes frequently
                    this.cache.set(cacheKey, lastActivity, this.CACHE_TTL.ACTIVITY_LOG);
                } else {
                    // No activity log found, create one with current time (non-blocking)
                    // This gives new role members a grace period
                    const currentTime = new Date();
                    this.pool.query(
                        'INSERT INTO admin_activity_logs (guild_id, user_id, role_id, last_message_at) VALUES ($1, $2, $3, $4)',
                        [config.guild_id, member.id, config.role_id, currentTime]
                    ).catch(error => {
                        console.error(`[ADMIN MONITOR] Error creating activity log for ${member.id}:`, error);
                    });
                    
                    // Cache the new activity time and return early
                    this.cache.set(cacheKey, currentTime, this.CACHE_TTL.ACTIVITY_LOG);
                    return;
                }
            } else {
                this.queryStats.cacheHits++;
            }

            // Check if member is inactive
            if (lastActivity && lastActivity < inactiveThreshold) {
                await this.handleInactiveAdmin(config, member, lastActivity);
            }
            
            const totalTime = Date.now() - startTime;
            if (totalTime > 200) { // Log if this single member check takes too long
                console.warn(`[ADMIN MONITOR] Slow member activity check for ${member.user.tag} (${totalTime}ms)`);
            }
            
        } catch (error) {
            console.error(`[ADMIN MONITOR] Error checking member ${member.id}:`, error);
        }
    }

    /**
     * Optimized method to handle inactive admin with cached warning records
     * Uses database upsert pattern and caching to minimize queries
     */
    async handleInactiveAdmin(config, member, lastActivity) {
        const startTime = Date.now();
        try {
            const cacheKey = this.CACHE_KEYS.WARNING_RECORD(config.guild_id, member.id, config.role_id);
            
            // Try cache first for warning record
            let warningData = this.cache.get(cacheKey);
            
            if (!warningData) {
                // Cache miss - query database with optimized query (specific fields only)
                const queryStart = Date.now();
                const warningRecord = await this.pool.query(
                    'SELECT warning_count, last_warning_at FROM admin_warnings WHERE guild_id = $1 AND user_id = $2 AND role_id = $3',
                    [config.guild_id, member.id, config.role_id]
                );
                const queryTime = Date.now() - queryStart;
                
                this.queryStats.totalQueries++;
                this.queryStats.cacheMisses++;
                
                if (queryTime > 50) {
                    console.warn(`[ADMIN MONITOR] Slow warning query for ${member.id} (${queryTime}ms)`);
                    this.queryStats.slowQueries++;
                }

                if (warningRecord.rows.length > 0) {
                    warningData = {
                        warning_count: warningRecord.rows[0].warning_count,
                        last_warning_at: warningRecord.rows[0].last_warning_at
                    };
                } else {
                    // Create new warning record using INSERT ... ON CONFLICT for upsert efficiency
                    await this.pool.query(
                        'INSERT INTO admin_warnings (guild_id, user_id, role_id, warning_count) VALUES ($1, $2, $3, 0) ON CONFLICT (guild_id, user_id, role_id) DO NOTHING',
                        [config.guild_id, member.id, config.role_id]
                    );
                    warningData = { warning_count: 0, last_warning_at: null };
                }
                
                // Cache the warning data with longer TTL since warnings change less frequently
                this.cache.set(cacheKey, warningData, this.CACHE_TTL.WARNING_RECORD);
            } else {
                this.queryStats.cacheHits++;
            }

            const currentWarnings = warningData.warning_count;
            const newWarningCount = currentWarnings + 1;

            // Check if we should remove the role
            if (newWarningCount >= config.max_warnings) {
                await this.removeAdminRole(config, member, newWarningCount);
            } else {
                await this.sendWarning(config, member, newWarningCount, lastActivity);
            }

            // Update warning count using efficient upsert and invalidate cache
            const updateStart = Date.now();
            await this.pool.query(
                'UPDATE admin_warnings SET warning_count = $1, last_warning_at = NOW(), updated_at = NOW() WHERE guild_id = $2 AND user_id = $3 AND role_id = $4',
                [newWarningCount, config.guild_id, member.id, config.role_id]
            );
            const updateTime = Date.now() - updateStart;
            
            if (updateTime > 50) {
                console.warn(`[ADMIN MONITOR] Slow warning update for ${member.id} (${updateTime}ms)`);
                this.queryStats.slowQueries++;
            }
            
            // Invalidate cache since we updated the warning count
            this.cache.delete(cacheKey);
            
            const totalTime = Date.now() - startTime;
            if (totalTime > 300) { // Log if handling inactive admin takes too long
                console.warn(`[ADMIN MONITOR] Slow inactive admin handling for ${member.user.tag} (${totalTime}ms)`);
            }

        } catch (error) {
            console.error(`[ADMIN MONITOR] Error handling inactive admin ${member.id}:`, error);
        }
    }

    async sendWarning(config, member, warningCount, lastActivity) {
        try {
            const guild = member.guild;
            const role = guild.roles.cache.get(config.role_id);
            const daysSinceActivity = Math.floor((Date.now() - lastActivity.getTime()) / (1000 * 60 * 60 * 24));
            const remainingWarnings = config.max_warnings - warningCount;

            const warningEmbed = new EmbedBuilder()
                .setColor('#FF6B35')
                .setTitle('⚠️ Admin Inactivity Warning')
                .setDescription(
                    `You've been inactive in **${guild.name}** for **${daysSinceActivity} days**.\n\n` +
                    `**This is warning ${warningCount}/${config.max_warnings}**\n` +
                    `**${remainingWarnings} more warning(s) and your ${role?.name || 'admin'} role will be removed.**\n\n` +
                    `Stay active in the server to maintain your admin privileges.`
                )
                .addFields([
                    {
                        name: '📊 Activity Status',
                        value: `Last Message: <t:${Math.floor(lastActivity.getTime() / 1000)}:R>\nInactive Period: ${config.inactiveDays} days`,
                        inline: true
                    },
                    {
                        name: '🎯 Requirements',
                        value: `Send at least 1 message every ${config.inactive_days} days in any server channel`,
                        inline: true
                    }
                ])
                .setFooter({ text: `♔ ${guild.name} Admin Monitor`, iconURL: guild.iconURL() })
                .setTimestamp();

            try {
                await member.send({ embeds: [warningEmbed] });
                console.log(`[ADMIN MONITOR] Warning ${warningCount} sent to ${member.user.tag} in ${guild.name}`);
            } catch (dmError) {
                console.log(`[ADMIN MONITOR] Could not DM ${member.user.tag}: ${dmError.message}`);
                
                // Try to find a general or admin channel to post the warning
                const channel = guild.channels.cache.find(c => 
                    c.isTextBased() && 
                    (c.name.includes('admin') || c.name.includes('staff') || c.name.includes('general'))
                );
                
                if (channel && channel.permissionsFor(guild.members.me).has(['SendMessages', 'EmbedLinks'])) {
                    warningEmbed.setDescription(
                        `${member} has been inactive for **${daysSinceActivity} days**.\n\n` +
                        `**Warning ${warningCount}/${config.max_warnings}** - Could not send DM\n` +
                        `**${remainingWarnings} more warning(s) and their ${role?.name || 'admin'} role will be removed.**`
                    );
                    
                    await channel.send({ embeds: [warningEmbed] });
                }
            }
        } catch (error) {
            console.error(`[ADMIN MONITOR] Error sending warning to ${member.id}:`, error);
        }
    }

    async removeAdminRole(config, member, finalWarningCount) {
        try {
            const guild = member.guild;
            const role = guild.roles.cache.get(config.role_id);
            
            if (!role) {
                console.log(`[ADMIN MONITOR] Role ${config.role_id} not found for removal`);
                return;
            }

            // Check if bot can remove the role
            const botMember = guild.members.cache.get(this.client.user.id);
            if (botMember.roles.highest.position <= role.position) {
                console.log(`[ADMIN MONITOR] Cannot remove role ${role.name} - insufficient permissions`);
                return;
            }

            // Remove the role
            await member.roles.remove(role, `Admin Monitor: ${finalWarningCount} inactivity warnings`);

            // Update database
            await pool.query(
                'UPDATE admin_warnings SET role_removed_at = NOW(), updated_at = NOW() WHERE guild_id = $1 AND user_id = $2 AND role_id = $3',
                [config.guild_id, member.id, config.role_id]
            );

            // Send final notification
            const removalEmbed = new EmbedBuilder()
                .setColor('#DC143C')
                .setTitle('🚫 Admin Role Removed')
                .setDescription(
                    `Your **${role.name}** role has been removed from **${guild.name}** due to prolonged inactivity.\n\n` +
                    `**Final Warning Count:** ${finalWarningCount}/${config.max_warnings}\n\n` +
                    `You can contact server administrators if you believe this was done in error.`
                )
                .setFooter({ text: `♔ ${guild.name} Admin Monitor`, iconURL: guild.iconURL() })
                .setTimestamp();

            try {
                await member.send({ embeds: [removalEmbed] });
            } catch (dmError) {
                console.log(`[ADMIN MONITOR] Could not DM role removal notification to ${member.user.tag}`);
            }

            console.log(`[ADMIN MONITOR] Removed ${role.name} from ${member.user.tag} in ${guild.name} after ${finalWarningCount} warnings`);
        } catch (error) {
            console.error(`[ADMIN MONITOR] Error removing role from ${member.id}:`, error);
        }
    }

    /**
     * Cache management and performance monitoring methods
     */
    
    /**
     * Clear expired cache entries and perform memory cleanup
     * Called periodically to prevent memory leaks and optimize performance
     */
    cleanupCache() {
        try {
            const beforeCleanup = Object.keys(this.cache.cache || {}).length;
            
            // Clear expired entries (this is handled automatically by cacheManager, 
            // but we can force cleanup if needed)
            if (this.cache.cleanup && typeof this.cache.cleanup === 'function') {
                this.cache.cleanup();
            }
            
            const afterCleanup = Object.keys(this.cache.cache || {}).length;
            const removedEntries = beforeCleanup - afterCleanup;
            
            if (removedEntries > 0) {
                console.log(`[ADMIN MONITOR] Cache cleanup: removed ${removedEntries} expired entries`);
            }
            
            // Reset query statistics periodically to prevent overflow
            if (this.queryStats.totalQueries > 10000) {
                console.log(`[ADMIN MONITOR] Resetting query statistics. Final stats: Hits: ${this.queryStats.cacheHits}, Misses: ${this.queryStats.cacheMisses}, Slow: ${this.queryStats.slowQueries}, Total: ${this.queryStats.totalQueries}`);
                this.queryStats = {
                    slowQueries: 0,
                    cacheHits: 0,
                    cacheMisses: 0,
                    totalQueries: 0
                };
            }
            
        } catch (error) {
            console.error('[ADMIN MONITOR] Error during cache cleanup:', error);
        }
    }
    
    /**
     * Invalidate cache entries for a specific guild
     * Useful when admin monitor configurations are updated
     */
    invalidateGuildCache(guildId) {
        try {
            const keysToDelete = [
                this.CACHE_KEYS.GUILD_CONFIGS(guildId),
                this.CACHE_KEYS.BULK_ACTIVITY(guildId, '*') // Wildcard pattern
            ];
            
            // Find and delete all cache keys related to this guild
            const cacheKeys = Object.keys(this.cache.cache || {});
            const guildKeys = cacheKeys.filter(key => 
                key.includes(`${guildId}:`) || 
                key.includes(`guild_configs:${guildId}`) ||
                key.includes(`activity:${guildId}:`) ||
                key.includes(`warnings:${guildId}:`)
            );
            
            guildKeys.forEach(key => this.cache.delete(key));
            
            if (guildKeys.length > 0) {
                console.log(`[ADMIN MONITOR] Invalidated ${guildKeys.length} cache entries for guild ${guildId}`);
            }
            
            // Also invalidate the global admin configs cache since it might include this guild
            this.cache.delete(this.CACHE_KEYS.ADMIN_CONFIGS);
            
        } catch (error) {
            console.error(`[ADMIN MONITOR] Error invalidating cache for guild ${guildId}:`, error);
        }
    }
    
    /**
     * Get performance statistics and cache health
     */
    getPerformanceStats() {
        try {
            const cacheSize = Object.keys(this.cache.cache || {}).length;
            const hitRate = this.queryStats.totalQueries > 0 
                ? (this.queryStats.cacheHits / this.queryStats.totalQueries * 100).toFixed(1)
                : 0;
            
            return {
                cacheHits: this.queryStats.cacheHits,
                cacheMisses: this.queryStats.cacheMisses,
                totalQueries: this.queryStats.totalQueries,
                slowQueries: this.queryStats.slowQueries,
                cacheHitRate: `${hitRate}%`,
                cacheSize: cacheSize,
                isRunning: this.isRunning
            };
        } catch (error) {
            console.error('[ADMIN MONITOR] Error getting performance stats:', error);
            return null;
        }
    }
    
    /**
     * Periodic maintenance method - called by the self-optimization system
     * Performs cache cleanup and performance monitoring
     */
    performMaintenance() {
        try {
            console.log('[ADMIN MONITOR] Performing maintenance...');
            
            // Clean up expired cache entries
            this.cleanupCache();
            
            // Log performance statistics
            const stats = this.getPerformanceStats();
            if (stats) {
                console.log(`[ADMIN MONITOR] Performance stats: Hit rate: ${stats.cacheHitRate}, Cache size: ${stats.cacheSize}, Slow queries: ${stats.slowQueries}`);
                
                // Warn if cache hit rate is too low (might indicate cache TTL is too short)
                if (stats.totalQueries > 50 && parseFloat(stats.cacheHitRate) < 60) {
                    console.warn(`[ADMIN MONITOR] Low cache hit rate (${stats.cacheHitRate}) - consider increasing cache TTL`);
                }
                
                // Warn if too many slow queries
                if (stats.slowQueries > stats.totalQueries * 0.1) {
                    console.warn(`[ADMIN MONITOR] High slow query rate (${stats.slowQueries}/${stats.totalQueries}) - database may need optimization`);
                }
            }
            
            console.log('[ADMIN MONITOR] Maintenance completed');
            
        } catch (error) {
            console.error('[ADMIN MONITOR] Error during maintenance:', error);
        }
    }
}

module.exports = AdminMonitor;