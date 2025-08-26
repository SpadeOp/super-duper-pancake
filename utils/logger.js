const fs = require('fs');
const path = require('path');
const { EmbedBuilder } = require('discord.js');
const LogRotator = require('./logRotator');

class Logger {
    constructor() {
        this.logDir = './logs';
        this.rotator = new LogRotator(this.logDir);
        this.logQueue = [];
        this.processingQueue = false;
        this.ensureLogDirectory();
    }

    ensureLogDirectory() {
        if (!fs.existsSync(this.logDir)) {
            fs.mkdirSync(this.logDir, { recursive: true });
        }
    }

    getLogFilename(type) {
        const date = new Date().toISOString().split('T')[0];
        return path.join(this.logDir, `${type}_${date}.log`);
    }

    async writeLog(type, data) {
        const filename = this.getLogFilename(type);
        const timestamp = new Date().toISOString();
        const logEntry = {
            timestamp,
            ...data
        };
        
        const logLine = JSON.stringify(logEntry) + '\n';
        
        // Queue log writes to prevent blocking
        this.logQueue.push({ filename, logLine });
        this.processLogQueue();
    }

    async processLogQueue() {
        if (this.processingQueue || this.logQueue.length === 0) return;
        
        this.processingQueue = true;
        
        while (this.logQueue.length > 0) {
            const batch = this.logQueue.splice(0, 10); // Process 10 logs at a time
            
            await Promise.all(batch.map(async ({ filename, logLine }) => {
                try {
                    await this.rotator.writeLog(filename, logLine);
                } catch (error) {
                    console.error('Error writing log:', error);
                }
            }));
        }
        
        this.processingQueue = false;
    }

    logModerationAction(guildId, actionData) {
        this.writeLog('moderation', {
            guildId,
            ...actionData
        });

        console.log(`[MODERATION] ${actionData.action} by ${actionData.moderator?.tag || 'Unknown'} on ${actionData.target?.tag || 'Unknown'}`);
    }

    logAutoModeration(guildId, violationData) {
        this.writeLog('automod', {
            guildId,
            ...violationData
        });

        console.log(`[AUTO-MOD] ${violationData.type} detected for ${violationData.user?.tag || 'Unknown'}`);
    }

    logError(error, context = {}) {
        this.writeLog('errors', {
            error: {
                message: error.message,
                stack: error.stack,
                name: error.name
            },
            context
        });

        console.error(`[ERROR] ${error.message}`, error);
    }

    logEvent(eventType, eventData) {
        this.writeLog('events', {
            type: eventType,
            ...eventData
        });

        console.log(`[EVENT] ${eventType}:`, eventData);
    }

    logCommand(commandData) {
        this.writeLog('commands', commandData);
        console.log(`[COMMAND] ${commandData.command} used by ${commandData.user?.tag || 'Unknown'} in ${commandData.guild || 'DM'}`);
    }

    getTodayCommandCount() {
        try {
            const filename = this.getLogFilename('commands');
            if (!fs.existsSync(filename)) return 0;
            
            const content = fs.readFileSync(filename, 'utf8');
            const lines = content.trim().split('\n').filter(line => line.trim());
            return lines.length;
        } catch (error) {
            console.error('Error getting command count:', error);
            return 0;
        }
    }

    async createModerationEmbed(actionData) {
        const colors = {
            ban: '#ff0000',
            kick: '#ff4757',
            timeout: '#ff9500',
            warn: '#ffcc4d',
            mute: '#747d8c',
            unban: '#2ed573',
            unmute: '#2ed573'
        };

        const embed = new EmbedBuilder()
            .setColor(colors[actionData.action] || '#8A2BE2')
            .setTitle(`🔨 Moderation Action: ${actionData.action.toUpperCase()}`)
            .addFields(
                { name: 'Moderator', value: actionData.moderator?.tag || 'Unknown', inline: true },
                { name: 'Target', value: actionData.target?.tag || 'Unknown', inline: true },
                { name: 'Reason', value: actionData.reason || 'No reason provided', inline: false }
            )
            .setTimestamp();

        if (actionData.duration) {
            embed.addFields({ name: 'Duration', value: actionData.duration.toString(), inline: true });
        }

        if (actionData.target?.id) {
            embed.addFields({ name: 'Target ID', value: actionData.target.id, inline: true });
        }

        return embed;
    }

    async sendLogToChannel(client, guildId, embed, logType = 'moderation') {
        try {
            // Get server config to find log channel
            const config = client.database?.getServerConfig(guildId);
            if (!config?.logChannel) return;

            const guild = await client.guilds.fetch(guildId);
            const logChannel = await guild.channels.fetch(config.logChannel);
            
            if (logChannel && logChannel.isTextBased()) {
                await logChannel.send({ embeds: [embed] });
            }
        } catch (error) {
            console.error('Error sending log to channel:', error);
        }
    }

    readLogs(type, date) {
        const filename = path.join(this.logDir, `${type}_${date}.log`);
        
        if (!fs.existsSync(filename)) {
            return [];
        }

        try {
            const content = fs.readFileSync(filename, 'utf8');
            return content.split('\n')
                .filter(line => line.trim())
                .map(line => JSON.parse(line));
        } catch (error) {
            console.error('Error reading logs:', error);
            return [];
        }
    }

    getLogsSummary(guildId, days = 7) {
        const summary = {
            moderation: 0,
            automod: 0,
            commands: 0,
            errors: 0
        };

        const endDate = new Date();
        const startDate = new Date(endDate - days * 24 * 60 * 60 * 1000);

        for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
            const dateStr = d.toISOString().split('T')[0];
            
            for (const type of Object.keys(summary)) {
                const logs = this.readLogs(type, dateStr);
                summary[type] += logs.filter(log => log.guildId === guildId).length;
            }
        }

        return summary;
    }

    cleanupOldLogs(daysToKeep = 30) {
        try {
            const files = fs.readdirSync(this.logDir);
            const cutoffDate = new Date();
            cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);

            for (const file of files) {
                if (!file.endsWith('.log')) continue;

                const filePath = path.join(this.logDir, file);
                const stats = fs.statSync(filePath);
                
                if (stats.mtime < cutoffDate) {
                    fs.unlinkSync(filePath);
                    console.log(`Cleaned up old log file: ${file}`);
                }
            }
        } catch (error) {
            console.error('Error cleaning up logs:', error);
        }
    }

    exportLogs(guildId, type, startDate, endDate) {
        const logs = [];
        const start = new Date(startDate);
        const end = new Date(endDate);

        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
            const dateStr = d.toISOString().split('T')[0];
            const dayLogs = this.readLogs(type, dateStr);
            logs.push(...dayLogs.filter(log => log.guildId === guildId));
        }

        const exportData = {
            guildId,
            type,
            startDate: startDate,
            endDate: endDate,
            exportedAt: new Date().toISOString(),
            logs
        };

        const exportFilename = `export_${guildId}_${type}_${Date.now()}.json`;
        const exportPath = path.join(this.logDir, exportFilename);
        
        fs.writeFileSync(exportPath, JSON.stringify(exportData, null, 2));
        
        return exportPath;
    }
}

module.exports = Logger;
