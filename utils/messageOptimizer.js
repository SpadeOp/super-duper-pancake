class MessageOptimizer {
    constructor(client) {
        this.client = client;
        this.messageCache = new Map();
        this.userCache = new Map();
        this.guildCache = new Map();
        
        // Clear caches every 10 minutes
        setInterval(() => {
            this.cleanupCaches();
        }, 10 * 60 * 1000);
    }

    // Optimize Discord API calls by using cached data
    async getGuildSafely(guildId) {
        if (this.guildCache.has(guildId)) {
            return this.guildCache.get(guildId);
        }

        try {
            const guild = this.client.guilds.cache.get(guildId) || await this.client.guilds.fetch(guildId);
            this.guildCache.set(guildId, guild);
            return guild;
        } catch (error) {
            console.warn(`[MESSAGE OPT] Failed to fetch guild ${guildId}:`, error.message);
            return null;
        }
    }

    async getMemberSafely(guild, userId) {
        const cacheKey = `${guild.id}:${userId}`;
        if (this.userCache.has(cacheKey)) {
            return this.userCache.get(cacheKey);
        }

        try {
            const member = guild.members.cache.get(userId) || await guild.members.fetch(userId);
            this.userCache.set(cacheKey, member);
            return member;
        } catch (error) {
            console.warn(`[MESSAGE OPT] Failed to fetch member ${userId} in ${guild.id}:`, error.message);
            return null;
        }
    }

    async getChannelSafely(channelId) {
        try {
            return this.client.channels.cache.get(channelId) || await this.client.channels.fetch(channelId);
        } catch (error) {
            console.warn(`[MESSAGE OPT] Failed to fetch channel ${channelId}:`, error.message);
            return null;
        }
    }

    // Batch fetch members for better performance
    async batchFetchMembers(guild, userIds) {
        const uncachedIds = userIds.filter(id => !this.userCache.has(`${guild.id}:${id}`));
        
        if (uncachedIds.length === 0) {
            return userIds.map(id => this.userCache.get(`${guild.id}:${id}`));
        }

        try {
            const fetchedMembers = await guild.members.fetch({ user: uncachedIds });
            fetchedMembers.forEach(member => {
                this.userCache.set(`${guild.id}:${member.id}`, member);
            });

            return userIds.map(id => 
                this.userCache.get(`${guild.id}:${id}`) || 
                guild.members.cache.get(id)
            ).filter(Boolean);
        } catch (error) {
            console.warn(`[MESSAGE OPT] Failed to batch fetch members:`, error.message);
            return [];
        }
    }

    // Optimize role checks
    hasRoleOptimized(member, roleId) {
        if (!member || !roleId) return false;
        return member.roles.cache.has(roleId);
    }

    hasPermissionOptimized(member, permission) {
        if (!member) return false;
        return member.permissions.has(permission);
    }

    cleanupCaches() {
        const now = Date.now();
        const maxAge = 15 * 60 * 1000; // 15 minutes

        // Clean message cache
        for (const [key, data] of this.messageCache.entries()) {
            if (now - data.timestamp > maxAge) {
                this.messageCache.delete(key);
            }
        }

        // Clean user cache
        for (const [key, data] of this.userCache.entries()) {
            if (data.fetchedAt && now - data.fetchedAt > maxAge) {
                this.userCache.delete(key);
            }
        }

        // Clean guild cache  
        for (const [key, data] of this.guildCache.entries()) {
            if (data.fetchedAt && now - data.fetchedAt > maxAge) {
                this.guildCache.delete(key);
            }
        }

        console.log(`[MESSAGE OPT] Cache cleanup completed. Sizes: messages=${this.messageCache.size}, users=${this.userCache.size}, guilds=${this.guildCache.size}`);
    }

    // Rate limiting helper
    async rateLimitSafe(operation, fallback = null) {
        try {
            return await operation();
        } catch (error) {
            if (error.code === 50013 || error.code === 50001) {
                console.warn('[MESSAGE OPT] Missing permissions, using fallback');
                return fallback;
            } else if (error.code === 429) {
                console.warn('[MESSAGE OPT] Rate limited, using fallback');
                return fallback;
            }
            throw error;
        }
    }

    getStats() {
        return {
            messageCacheSize: this.messageCache.size,
            userCacheSize: this.userCache.size,
            guildCacheSize: this.guildCache.size
        };
    }
}

module.exports = MessageOptimizer;