const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');

class AutoModeration {
    constructor(client, database, logger) {
        this.client = client;
        this.database = database;
        this.logger = logger;
        
        // Enhanced caching system
        this.spamCache = new Map();
        this.raidDetection = new Map();
        this.configCache = new Map();
        this.userReputationCache = new Map();
        
        // Aggressive memory cleanup - every 2 minutes for hosting environments
        setInterval(() => {
            this.performAggressiveCleanup();
        }, 2 * 60 * 1000);

        // Emergency cleanup every 10 minutes
        setInterval(() => {
            this.emergencyMemoryCleanup();
        }, 10 * 60 * 1000);
        
        // Enhanced cleanup with size limits
        this.maxCacheSize = 10000;
        this.cacheMetrics = {
            hits: 0,
            misses: 0,
            evictions: 0
        };
        
        this.loadBadWords();
    }

    loadBadWords() {
        // Load bad words from database or use default list
        this.badWords = [
            // Add your bad words here
            'spam', 'badword1', 'badword2'
        ];
    }

    async checkMessage(message) {
        if (message.author.bot) return;
        if (message.member?.permissions.has(PermissionFlagsBits.ManageMessages)) return;

        const config = this.database.getAutoModConfig(message.guild.id);
        if (!config.enabled) return;

        // Check for spam
        if (config.antiSpam && await this.checkSpam(message)) return;

        // Check for bad words
        if (config.profanityFilter && await this.checkProfanity(message)) return;

        // Check for excessive caps
        if (config.antiCaps && await this.checkCaps(message)) return;

        // Check for excessive mentions
        if (config.antiMention && await this.checkMentions(message)) return;

        // Check for link spam
        if (config.antiLink && await this.checkLinks(message)) return;
    }

    async checkSpam(message) {
        const userId = message.author.id;
        const guildId = message.guild.id;
        const now = Date.now();
        const key = `${guildId}-${userId}`;

        if (!this.spamCache.has(key)) {
            this.spamCache.set(key, []);
        }

        const userMessages = this.spamCache.get(key);
        userMessages.push(now);

        // Keep only messages from the last 5 seconds
        const recentMessages = userMessages.filter(time => now - time < 5000);
        this.spamCache.set(key, recentMessages);

        if (recentMessages.length >= 5) {
            await this.handleViolation(message, 'spam', 'Sending too many messages quickly');
            
            // Clear spam cache for user
            this.spamCache.delete(key);
            return true;
        }

        return false;
    }

    async checkProfanity(message) {
        const content = message.content.toLowerCase();
        
        for (const word of this.badWords) {
            if (content.includes(word.toLowerCase())) {
                await this.handleViolation(message, 'profanity', `Used prohibited word: ${word}`);
                return true;
            }
        }

        return false;
    }

    async checkCaps(message) {
        const content = message.content;
        if (content.length < 10) return false;

        const capsCount = (content.match(/[A-Z]/g) || []).length;
        const capsPercentage = capsCount / content.length;

        if (capsPercentage > 0.7) {
            await this.handleViolation(message, 'excessive_caps', 'Message contains too many capital letters');
            return true;
        }

        return false;
    }

    async checkMentions(message) {
        const mentions = message.mentions.users.size + message.mentions.roles.size;
        
        if (mentions > 5) {
            await this.handleViolation(message, 'mention_spam', `Mentioned ${mentions} users/roles`);
            return true;
        }

        return false;
    }

    async checkLinks(message) {
        const urlPattern = /(https?:\/\/[^\s]+)/g;
        const links = message.content.match(urlPattern);
        
        if (links && links.length > 2) {
            await this.handleViolation(message, 'link_spam', `Posted ${links.length} links`);
            return true;
        }

        return false;
    }

    async handleViolation(message, type, reason) {
        try {
            // Delete the message
            await message.delete().catch(() => {});

            const config = this.database.getAutoModConfig(message.guild.id);
            const action = config.actions[type] || 'warn';

            // Log the violation
            this.logger.logAutoModeration(message.guild.id, {
                type,
                user: message.author,
                reason,
                action,
                content: message.content
            });

            // Apply punishment
            switch (action) {
                case 'warn':
                    await this.warnUser(message, reason);
                    break;
                case 'timeout':
                    await this.timeoutUser(message, reason, 10); // 10 minute timeout
                    break;
                case 'kick':
                    await this.kickUser(message, reason);
                    break;
                case 'ban':
                    await this.banUser(message, reason);
                    break;
            }

            // Send notification to moderation channel
            await this.sendModerationAlert(message, type, reason, action);

        } catch (error) {
            console.error('Error handling auto-moderation violation:', error);
        }
    }

    async warnUser(message, reason) {
        const warning = {
            id: Date.now().toString(),
            userId: message.author.id,
            guildId: message.guild.id,
            moderatorId: this.client.user.id,
            reason: `[AUTO] ${reason}`,
            timestamp: Date.now()
        };

        this.database.addWarning(warning);
    }

    async timeoutUser(message, reason, minutes) {
        try {
            const member = await message.guild.members.fetch(message.author.id).catch(error => {
                if (error.code === 10007) {
                    return null; // User left server
                }
                throw error;
            });
            
            if (member) {
                await member.timeout(minutes * 60 * 1000, `[AUTO] ${reason}`);
            }
        } catch (error) {
            console.error('Error timing out user:', error);
        }
    }

    async kickUser(message, reason) {
        try {
            const member = await message.guild.members.fetch(message.author.id).catch(error => {
                if (error.code === 10007) {
                    return null; // User left server
                }
                throw error;
            });
            
            if (member) {
                await member.kick(`[AUTO] ${reason}`);
            }
        } catch (error) {
            console.error('Error kicking user:', error);
        }
    }

    async banUser(message, reason) {
        try {
            await message.guild.bans.create(message.author.id, {
                reason: `[AUTO] ${reason}`,
                deleteMessageDays: 1
            });
        } catch (error) {
            console.error('Error banning user:', error);
        }
    }

    async sendModerationAlert(message, type, reason, action) {
        const config = this.database.getServerConfig(message.guild.id);
        if (!config.moderationChannel) return;

        try {
            const channel = await message.guild.channels.fetch(config.moderationChannel);
            
            const embed = new EmbedBuilder()
                .setColor('#8A2BE2')
                .setTitle('🤖 Auto-Moderation Action')
                .addFields(
                    { name: 'User', value: `${message.author.tag} (${message.author.id})`, inline: true },
                    { name: 'Violation', value: type.replace('_', ' '), inline: true },
                    { name: 'Action', value: action, inline: true },
                    { name: 'Reason', value: reason, inline: false },
                    { name: 'Channel', value: message.channel.toString(), inline: true }
                )
                .setTimestamp();

            if (message.content && message.content.length > 0) {
                embed.addFields({
                    name: 'Message Content',
                    value: message.content.length > 1000 ? 
                        message.content.substring(0, 1000) + '...' : 
                        message.content,
                    inline: false
                });
            }

            await channel.send({ embeds: [embed] });
        } catch (error) {
            console.error('Error sending moderation alert:', error);
        }
    }

    async checkRaid(member) {
        const guildId = member.guild.id;
        const now = Date.now();
        
        if (!this.raidDetection.has(guildId)) {
            this.raidDetection.set(guildId, []);
        }

        const joins = this.raidDetection.get(guildId);
        joins.push(now);

        // Keep only joins from the last 10 seconds
        const recentJoins = joins.filter(time => now - time < 10000);
        this.raidDetection.set(guildId, recentJoins);

        const config = this.database.getAutoModConfig(guildId);
        
        if (recentJoins.length >= config.raidThreshold) {
            await this.handleRaid(member.guild);
            return true;
        }

        return false;
    }

    async handleRaid(guild) {
        try {
            // Enable verification level
            await guild.setVerificationLevel(4, 'Raid detected - auto protection');

            // Log the raid detection
            this.logger.logAutoModeration(guild.id, {
                type: 'raid_detected',
                reason: 'Multiple users joined in short time period',
                action: 'verification_increased'
            });

            // Send alert to moderation channel
            const config = this.database.getServerConfig(guild.id);
            if (config.moderationChannel) {
                const channel = await guild.channels.fetch(config.moderationChannel);
                
                const embed = new EmbedBuilder()
                    .setColor('#8A2BE2')
                    .setTitle('🚨 Raid Detected!')
                    .setDescription('Multiple users joined in a short time period. Verification level has been increased.')
                    .addFields({
                        name: 'Automatic Actions Taken',
                        value: '• Verification level set to Very High\n• Consider reviewing recent joins',
                        inline: false
                    })
                    .setTimestamp();

                await channel.send({ embeds: [embed] });
            }

            // Clear raid detection cache
            this.raidDetection.delete(guild.id);

        } catch (error) {
            console.error('Error handling raid:', error);
        }
    }

    cleanupMemoryCache() {
        const now = Date.now();
        const CLEANUP_TIME = 10 * 60 * 1000; // 10 minutes
        
        // Clean spam cache - spamCache stores arrays of timestamps
        for (const [key, timestamps] of this.spamCache.entries()) {
            if (Array.isArray(timestamps)) {
                const recentTimestamps = timestamps.filter(time => now - time < CLEANUP_TIME);
                if (recentTimestamps.length === 0) {
                    this.spamCache.delete(key);
                } else {
                    this.spamCache.set(key, recentTimestamps);
                }
            }
        }
        
        // Clean raid detection cache - raidDetection stores arrays of timestamps
        for (const [guildId, data] of this.raidDetection.entries()) {
            if (Array.isArray(data)) {
                const recentJoins = data.filter(timestamp => now - timestamp < CLEANUP_TIME);
                if (recentJoins.length === 0) {
                    this.raidDetection.delete(guildId);
                } else {
                    this.raidDetection.set(guildId, recentJoins);
                }
            }
        }
        
        // Silent memory cleanup
    }

    // Aggressive memory cleanup for hosting environments
    performAggressiveCleanup() {
        const beforeMemory = process.memoryUsage().heapUsed;
        
        try {
            // 1. Run normal cleanup first
            this.cleanupMemoryCache();

            // 2. Force garbage collection if available
            if (global.gc) {
                global.gc();
                global.gc(); // Run twice for better cleanup
            }

            // 3. Clear any accumulated data structures
            this.clearAccumulatedData();

            // 4. Optimize memory usage
            this.optimizeMemoryUsage();

            const afterMemory = process.memoryUsage().heapUsed;
            const freed = Math.max(0, beforeMemory - afterMemory);
            
            // Aggressive cleanup completed silently

        } catch (error) {
            console.error('Error in aggressive cleanup:', error);
        }
    }

    // Emergency memory cleanup
    emergencyMemoryCleanup() {
        const memUsage = process.memoryUsage();
        const heapUsedMB = memUsage.heapUsed / 1024 / 1024;
        
        // Trigger emergency cleanup if heap usage > 200MB
        if (heapUsedMB > 200) {
            // Emergency cleanup triggered silently
            
            // Multiple aggressive cleanup passes
            for (let i = 0; i < 3; i++) {
                this.performAggressiveCleanup();
                
                // Force multiple GC passes
                if (global.gc) {
                    global.gc();
                    global.gc();
                    global.gc();
                }
            }
            
            // Clear all caches completely if still high
            const newUsage = process.memoryUsage().heapUsed / 1024 / 1024;
            if (newUsage > 150) {
                this.nuclearCleanup();
            }
        }
    }

    // Clear accumulated data that might build up
    clearAccumulatedData() {
        // Clear old spam tracking data more aggressively
        const now = Date.now();
        const veryShortAge = 5 * 60 * 1000; // 5 minutes instead of 30

        for (const [key, messages] of this.spamCache.entries()) {
            if (Array.isArray(messages)) {
                const recentMessages = messages.filter(time => now - time < veryShortAge);
                if (recentMessages.length === 0) {
                    this.spamCache.delete(key);
                } else {
                    this.spamCache.set(key, recentMessages);
                }
            }
        }

        // Clear raid detection more frequently
        for (const [guildId, data] of this.raidDetection.entries()) {
            if (data.lastJoin && now - data.lastJoin > veryShortAge) {
                this.raidDetection.delete(guildId);
            }
        }
    }

    // Optimize memory usage patterns
    optimizeMemoryUsage() {
        // Enforce smaller cache limits in hosting environments
        const maxCacheSize = 1000; // Reduced from 10000
        
        if (this.spamCache.size > maxCacheSize) {
            const entries = Array.from(this.spamCache.entries());
            const toDelete = this.spamCache.size - maxCacheSize;
            
            for (let i = 0; i < toDelete; i++) {
                this.spamCache.delete(entries[i][0]);
            }
        }

        if (this.raidDetection.size > 100) {
            const entries = Array.from(this.raidDetection.entries());
            const toDelete = this.raidDetection.size - 100;
            
            for (let i = 0; i < toDelete; i++) {
                this.raidDetection.delete(entries[i][0]);
            }
        }
    }

    // Nuclear option - clear everything and start fresh
    nuclearCleanup() {
        // Nuclear cleanup initiated silently
        
        this.spamCache.clear();
        this.raidDetection.clear();
        if (this.configCache) this.configCache.clear();
        if (this.userReputationCache) this.userReputationCache.clear();
        
        // Reset metrics if they exist
        if (this.cacheMetrics) {
            this.cacheMetrics = {
                hits: 0,
                misses: 0,
                evictions: 0
            };
        }

        // Force aggressive garbage collection
        if (global.gc) {
            for (let i = 0; i < 5; i++) {
                global.gc();
            }
        }

        // Nuclear cleanup completed
    }
}

module.exports = AutoModeration;
