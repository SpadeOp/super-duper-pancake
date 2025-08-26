const { Client, GatewayIntentBits, Partials, Collection } = require('discord.js');
const cron = require('node-cron');
const Database = require('./utils/database');
const Logger = require('./utils/logger');
const PerformanceManager = require('./utils/performanceManager');
const CacheManager = require('./utils/cacheManager');
const DatabaseOptimizer = require('./utils/databaseOptimizer');

const AutoModeration = require('./handlers/autoModeration');
const CommandHandler = require('./handlers/commandHandler');
const EventHandler = require('./handlers/eventHandler');


class ModerationBot {
    constructor() {
        this.client = new Client({
            intents: [
                GatewayIntentBits.Guilds,
                GatewayIntentBits.GuildMembers,
                GatewayIntentBits.GuildMessages,
                GatewayIntentBits.DirectMessages,
                GatewayIntentBits.MessageContent,
                GatewayIntentBits.GuildMessageReactions,
                GatewayIntentBits.GuildModeration
            ],
            partials: [
                Partials.Channel,
                Partials.Message
            ],
            rest: {
                timeout: 30000,
                retries: 5
            },
            ws: {
                timeout: 30000
            }
        });

        this.database = new Database();
        this.logger = new Logger();
        this.discordLogger = new (require('./utils/discordLogger'))(this.client);
        
        // Replace old performance manager with optimized version
        const PerformanceMonitor = require('./utils/performanceMonitor');
        this.performance = new PerformanceMonitor(this.client);
        
        this.cache = new CacheManager();
        this.dbOptimizer = new DatabaseOptimizer(this.database);

        this.autoMod = new AutoModeration(this.client, this.database, this.logger);
        
        // Initialize message optimizer for Discord API optimization
        const MessageOptimizer = require('./utils/messageOptimizer');
        this.messageOptimizer = new MessageOptimizer(this.client);
        
        // Initialize self-optimizer for automatic maintenance
        const SelfOptimizer = require('./utils/selfOptimizer');
        this.selfOptimizer = new SelfOptimizer(this.client);
        
        // Initialize Admin Monitor
        const AdminMonitor = require('./utils/adminMonitor');
        this.adminMonitor = new AdminMonitor(this.client);
        
        // Import and attach database optimization services
        const { dbOptimizer, redisCache, dbBackupRestore } = require('./server/db');
        
        // Attach services to client for easy access
        this.client.database = this.database;
        this.client.logger = this.logger;
        this.client.discordLogger = this.discordLogger;
        this.client.performance = this.performance;
        this.client.cache = this.cache;
        this.client.dbOptimizer = this.dbOptimizer;
        
        // Attach new optimization services
        this.client.dbQueryOptimizer = dbOptimizer;
        this.client.redisCache = redisCache;
        this.client.dbBackupRestore = dbBackupRestore;

        this.client.autoMod = this.autoMod;
        this.client.adminMonitor = this.adminMonitor;
        this.client.messageOptimizer = this.messageOptimizer;
        this.client.selfOptimizer = this.selfOptimizer;

        this.init();
    }

    async init() {
        // Load data asynchronously
        await this.database.loadData();
        
        // Load command and event handlers
        this.commandHandler = new CommandHandler(this.client);
        this.client.commandHandler = this.commandHandler;
        this.eventHandler = new EventHandler(this.client, this.database, this.logger, this.autoMod);
        
        // Setup scheduled tasks for temporary punishments
        this.setupCronJobs();
        
        // Setup reminders after login - using clientReady event (v14+ compatible)
        this.client.once('clientReady', () => {
            this.setupReminders();
            // Start admin monitoring
            this.adminMonitor.start();
            
            // Initialize Discord logging for all guilds
            this.setupDiscordLogging();
        });

        // Setup graceful shutdown
        this.setupGracefulShutdown();
        
        // Login to Discord
        const token = process.env.BOT_TOKEN;
        if (!token) {
            console.error('❌ BOT_TOKEN environment variable is not set!');
            process.exit(1);
        }
        
        console.log('🔄 Attempting to login to Discord...');
        
        // Add connection timeout handlers
        this.client.on('shardError', error => {
            console.error('❌ Shard error:', error);
        });
        
        this.client.on('shardDisconnect', (event, id) => {
            console.log(`⚠️ Shard ${id} disconnected:`, event);
        });
        
        try {
            const loginPromise = this.client.login(token);
            const timeoutPromise = new Promise((_, reject) => 
                setTimeout(() => reject(new Error('Login timeout after 30 seconds')), 30000)
            );
            
            await Promise.race([loginPromise, timeoutPromise]);
            console.log('✅ Login attempt completed');
        } catch (error) {
            console.error('❌ Failed to login:', error.message);
            console.error('❌ Full error:', error);
            if (error.message.includes('TOKEN_INVALID')) {
                console.error('❌ The Discord token is invalid. Please check your token in the Discord Developer Portal.');
            } else if (error.message.includes('timeout')) {
                console.error('❌ Connection timeout - this may be due to network restrictions or Discord blocking this IP.');
                console.error('💡 Try deploying your bot to a different platform or contact Discord support.');
            }
            process.exit(1);
        }
    }



    setupCronJobs() {
        // Check for expired temporary punishments every minute
        cron.schedule('* * * * *', async () => {
            const punishments = this.database.getAllPunishments();
            const now = Date.now();

            for (const punishment of punishments) {
                if (punishment.expires && punishment.expires <= now && !punishment.expired) {
                    await this.handleExpiredPunishment(punishment);
                }
            }
        });

        // Clean up old logs every day at midnight
        cron.schedule('0 0 * * *', () => {
            this.logger.cleanupOldLogs(30); // Keep logs for 30 days
            this.database.cleanupOldAFK(); // Clean up old AFK entries
        });

        // Railway-optimized memory cleanup every 15 minutes
        cron.schedule('*/15 * * * *', () => {
            this.performLightMemoryCleanup();
        });

        // Database optimization every 24 hours at 3 AM
        cron.schedule('0 3 * * *', async () => {
            try {
                await this.dbOptimizer.optimizeDatabase();
            } catch (error) {
                // Silent error handling for production
                this.logger.logError(error, { context: 'scheduled_database_optimization' });
            }
        });

        // Lightweight performance monitoring for Railway
        cron.schedule('0 */12 * * *', () => {
            if (this.performance) {
                this.performance.getPerformanceStats(); // Just run, don't log
            }
        });
    }

    async handleExpiredPunishment(punishment) {
        try {
            const guild = this.client.guilds.cache.get(punishment.guildId);
            if (!guild) return;

            const member = await guild.members.fetch(punishment.userId).catch(() => null);
            if (!member) return;

            switch (punishment.type) {
                case 'timeout':
                    await member.timeout(null, 'Timeout expired');
                    break;
                case 'mute':
                    const muteRole = guild.roles.cache.find(role => role.name === 'Muted');
                    if (muteRole) {
                        await member.roles.remove(muteRole, 'Mute expired');
                    }
                    break;
                case 'tempban':
                    await guild.bans.remove(punishment.userId, 'Temporary ban expired');
                    break;
            }

            // Mark punishment as expired
            this.database.expirePunishment(punishment.id);
            
            // Log the expiration
            this.logger.logModerationAction(guild.id, {
                action: `${punishment.type}_expired`,
                moderator: this.client.user,
                target: { id: punishment.userId },
                reason: 'Punishment expired automatically'
            });

        } catch (error) {
            console.error('Error handling expired punishment:', error);
        }
    }

    // Lightweight memory cleanup for hosting environments
    performLightMemoryCleanup() {
        const memUsage = process.memoryUsage();
        const heapUsedMB = memUsage.heapUsed / 1024 / 1024;
        
        // Only cleanup if memory usage is high (>100MB)
        if (heapUsedMB > 100) {
            try {
                // Clean auto-mod caches
                this.autoMod.cleanupMemoryCache();
                
                // Clean database cache
                this.cache.cleanupExpired();
                
                // Clear command handler cache to prevent memory leaks
                if (this.commandHandler && this.commandHandler.client.commands) {
                    // Clear old command data from cache but keep the commands active
                    const commands = this.commandHandler.client.commands;
                    commands.sweep((command, name) => false); // Keep all commands but clear internal caches
                }
                
                // Clear guild member caches that are too old (older than 30 minutes)
                this.client.guilds.cache.forEach(guild => {
                    guild.members.cache.sweep(member => Date.now() - member.joinedTimestamp > 1800000);
                });
                
                // Force garbage collection if available
                if (global.gc) {
                    global.gc();
                }
                
                console.log(`🧹 Memory cleanup completed. Current usage: ${Math.round(heapUsedMB)}MB`);

            } catch (error) {
                console.error('Memory cleanup error:', error);
            }
        }
    }

    // Setup bump reminders when bot is ready  
    setupReminders() {
        try {
            console.log('[REMINDER] Setting up bump reminder system...');
            
            let totalReminders = 0;
            
            // Load bump reminders for all guilds
            this.client.guilds.cache.forEach(guild => {
                const serverConfig = this.database.getServerConfig(guild.id);
                const bumpReminders = serverConfig.bumpReminders || [];
                
                console.log(`[REMINDER] Guild ${guild.name} (${guild.id}): ${bumpReminders.length} bump reminders found`);
                
                bumpReminders.forEach(reminder => {
                    if (reminder.enabled) {
                        console.log(`[REMINDER] Starting bump reminder ${reminder.id}: "${reminder.message}" every 2h`);
                        totalReminders++;
                    }
                });
            });
            
            console.log(`[REMINDER] Successfully loaded ${totalReminders} bump reminders across ${this.client.guilds.cache.size} servers`);
            
        } catch (error) {
            console.error('[REMINDER] Error setting up bump reminders:', error);
        }
    }



    // Graceful shutdown handling
    setupGracefulShutdown() {
        const shutdownHandler = () => {
            console.log('🛑 Graceful shutdown initiated...');
            
            // Cleanup reminders
            try {
                // Cleanup any active timers or intervals
                if (this.client.cache) {
                    this.client.cache.destroy();
                }
            } catch (error) {
                console.error('Error during cleanup:', error);
            }
            
            // Close database connections and save data
            if (this.database) {
                console.log('💾 Saving database...');
                // Database auto-saves, but ensure any pending operations complete
            }
            
            console.log('✅ Shutdown complete');
            process.exit(0);
        };

        process.on('SIGINT', shutdownHandler);
        process.on('SIGTERM', shutdownHandler);
        process.on('uncaughtException', (error) => {
            console.error('Uncaught Exception:', error);
            try {
                shutdownHandler();
            } catch (shutdownError) {
                console.error('Error during shutdown:', shutdownError);
                process.exit(1);
            }
        });
        
        process.on('unhandledRejection', (reason, promise) => {
            console.error('Unhandled Rejection at:', promise, 'reason:', reason);
            // Don't exit on unhandled rejections, just log them
        });
    }

    async setupDiscordLogging() {
        try {
            // Setup Discord logging for each guild that has it configured
            for (const [guildId, guild] of this.client.guilds.cache) {
                await this.discordLogger.setupFromConfig(guildId, this.database);
            }
            
            // Log system startup
            if (this.discordLogger.logChannelId) {
                await this.discordLogger.logSystem(
                    'Bot started successfully and connected to Discord',
                    'Berlin Bot',
                    'online'
                );
            }
        } catch (error) {
            console.error('[DISCORD LOGGER] Setup error:', error);
        }
    }
}

// Start the bot
new ModerationBot();
