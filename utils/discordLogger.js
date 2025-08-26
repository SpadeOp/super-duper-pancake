const { EmbedBuilder } = require('discord.js');
const PremiumUI = require('./premiumUI');

class DiscordLogger {
    constructor(client) {
        this.client = client;
        this.logQueue = [];
        this.isProcessing = false;
        this.rateLimitDelay = 1000; // 1 second between log messages to avoid spam
        
        // Initialize from global variables if available
        this.logChannelId = global.logChannelId || null;
        this.logGuildId = global.logGuildId || null;
    }

    /**
     * Set up logging channel from configuration
     */
    async setupFromConfig(guildId, database) {
        try {
            const serverConfig = database.getServerConfig(guildId);
            if (serverConfig.logging && serverConfig.logging.enabled) {
                this.logChannelId = serverConfig.logging.channel_id;
                this.logGuildId = guildId;
                global.logChannelId = this.logChannelId;
                global.logGuildId = this.logGuildId;
                
                console.log(`[DISCORD LOGGER] Initialized for guild ${guildId}, channel ${this.logChannelId}`);
                return true;
            }
        } catch (error) {
            console.error('[DISCORD LOGGER] Setup error:', error);
        }
        return false;
    }

    /**
     * Add a log message to the queue
     */
    async log(type, title, description, fields = [], color = null) {
        if (!this.logChannelId) return;

        const logEntry = {
            type,
            title,
            description,
            fields,
            color: color || this.getColorForType(type),
            timestamp: new Date()
        };

        this.logQueue.push(logEntry);
        
        // Process queue if not already processing
        if (!this.isProcessing) {
            this.processQueue();
        }
    }

    /**
     * Process the log queue with rate limiting
     */
    async processQueue() {
        if (this.isProcessing || this.logQueue.length === 0) return;
        
        this.isProcessing = true;

        while (this.logQueue.length > 0) {
            const logEntry = this.logQueue.shift();
            
            try {
                await this.sendLogMessage(logEntry);
                
                // Rate limit to avoid Discord spam
                if (this.logQueue.length > 0) {
                    await new Promise(resolve => setTimeout(resolve, this.rateLimitDelay));
                }
            } catch (error) {
                console.error('[DISCORD LOGGER] Error sending log:', error);
                
                // If channel not found or permissions issue, disable logging
                if (error.code === 10003 || error.code === 50013) {
                    console.warn('[DISCORD LOGGER] Channel inaccessible, disabling logging');
                    this.logChannelId = null;
                    global.logChannelId = null;
                    break;
                }
            }
        }

        this.isProcessing = false;
    }

    /**
     * Send individual log message to Discord
     */
    async sendLogMessage(logEntry) {
        const channel = this.client.channels.cache.get(this.logChannelId);
        if (!channel) {
            throw new Error('Log channel not found');
        }

        const embed = new EmbedBuilder()
            .setTitle(`${this.getEmoji(logEntry.type)} ${logEntry.title}`)
            .setDescription(logEntry.description)
            .setColor(logEntry.color)
            .setTimestamp(logEntry.timestamp)
            .setFooter({ text: 'Berlin Bot Logger', iconURL: this.client.user.displayAvatarURL() });

        if (logEntry.fields && logEntry.fields.length > 0) {
            embed.addFields(logEntry.fields);
        }

        await channel.send({ embeds: [embed] });
    }

    /**
     * Get color for log type
     */
    getColorForType(type) {
        const colors = {
            'command': '#8A2BE2',    // Purple
            'event': '#9370DB',      // Medium Purple
            'error': '#FF6B6B',      // Red
            'warning': '#FFD93D',    // Yellow
            'success': '#6BCF7F',    // Green
            'performance': '#4ECDC4', // Teal
            'admin': '#FF8A65',      // Orange
            'security': '#EF5350',   // Dark Red
            'system': '#78909C'      // Blue Grey
        };
        return colors[type] || '#8A2BE2';
    }

    /**
     * Get emoji for log type
     */
    getEmoji(type) {
        const emojis = {
            'command': '⚡',
            'event': '📡',
            'error': '❌',
            'warning': '⚠️',
            'success': '✅',
            'performance': '📊',
            'admin': '🛡️',
            'security': '🔒',
            'system': '🖥️'
        };
        return emojis[type] || '📝';
    }

    /**
     * Convenience methods for different log types
     */
    async logCommand(commandName, userId, guildId, success = true, details = '') {
        await this.log(
            'command',
            `Command: ${commandName}`,
            `**User**: <@${userId}>\n**Guild**: ${guildId}\n**Status**: ${success ? 'Success' : 'Failed'}`,
            details ? [{ name: 'Details', value: details, inline: false }] : []
        );
    }

    async logEvent(eventName, details, performance = null) {
        const fields = [];
        if (performance) {
            fields.push({ name: '⏱️ Performance', value: `${performance}ms`, inline: true });
        }
        
        await this.log(
            'event',
            `Event: ${eventName}`,
            details,
            fields
        );
    }

    async logError(error, context = '', userId = null) {
        const fields = [
            { name: '🔍 Context', value: context || 'Unknown', inline: true }
        ];
        
        if (userId) {
            fields.push({ name: '👤 User', value: `<@${userId}>`, inline: true });
        }

        await this.log(
            'error',
            'Error Occurred',
            `\`\`\`${error.message || error}\`\`\``,
            fields
        );
    }

    async logWarning(message, details = '') {
        await this.log(
            'warning',
            'Warning',
            message,
            details ? [{ name: 'Details', value: details, inline: false }] : []
        );
    }

    async logPerformance(operation, duration, details = {}) {
        const fields = [
            { name: '⏱️ Duration', value: `${duration}ms`, inline: true }
        ];

        Object.entries(details).forEach(([key, value]) => {
            fields.push({ name: key, value: String(value), inline: true });
        });

        await this.log(
            'performance',
            `Performance: ${operation}`,
            duration > 1000 ? 'Slow operation detected' : 'Operation completed',
            fields
        );
    }

    async logAdminActivity(action, adminId, guildId, targetId = null) {
        const fields = [
            { name: '👮 Admin', value: `<@${adminId}>`, inline: true },
            { name: '🏠 Guild', value: guildId, inline: true }
        ];

        if (targetId) {
            fields.push({ name: '🎯 Target', value: `<@${targetId}>`, inline: true });
        }

        await this.log(
            'admin',
            `Admin Action: ${action}`,
            'Admin monitoring activity logged',
            fields
        );
    }

    async logSecurity(event, details, severity = 'medium') {
        const colors = {
            'low': '#FFD93D',
            'medium': '#FF8A65',
            'high': '#EF5350',
            'critical': '#D32F2F'
        };

        await this.log(
            'security',
            `Security Event: ${event}`,
            details,
            [{ name: '⚡ Severity', value: severity.toUpperCase(), inline: true }],
            colors[severity]
        );
    }

    async logSystem(message, component = 'Bot', status = 'info') {
        await this.log(
            'system',
            `System: ${component}`,
            message,
            [{ name: '📊 Status', value: status.toUpperCase(), inline: true }]
        );
    }
}

module.exports = DiscordLogger;