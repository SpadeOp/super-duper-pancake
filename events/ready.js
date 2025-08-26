const { ActivityType } = require('discord.js');
const config = require('../config/config.json');

// Initialize meme posting intervals for all guilds
function initializeMemeIntervals(client, database) {
    if (!global.memeIntervals) {
        global.memeIntervals = {};
    }

    client.guilds.cache.forEach(guild => {
        const serverConfig = database.getServerConfig(guild.id);
        if (serverConfig.memeConfig) {
            Object.values(serverConfig.memeConfig).forEach(config => {
                if (config.enabled) {
                    const memesCommand = client.commands.get('memes');
                    if (memesCommand) {
                        memesCommand.startMemeInterval(client, guild.id, config.channelId, config.interval, database);
                    }
                }
            });
        }
    });
}

module.exports = {
    name: 'clientReady',
    once: true,
    execute(client, database, logger, autoMod) {
        console.log(`✅ Bot logged in as ${client.user.tag}`);
        
        // Premium bot activities with dynamic server count
        const epicActivities = [
            {
                name: `Ruling Over ${client.guilds.cache.size} servers`,
                type: ActivityType.Watching
            },
            {
                name: "💥 Crushing Bugs",
                type: ActivityType.Playing
            },
            {
                name: "Server Protection",
                type: ActivityType.Playing
            },
            {
                name: `${client.guilds.cache.reduce((acc, guild) => acc + guild.memberCount, 0)} Users`,
                type: ActivityType.Watching
            },
            {
                name: "Moderation Tools",
                type: ActivityType.Playing
            },
            {
                name: "Auto-Moderation",
                type: ActivityType.Playing
            },
            {
                name: "Premium Features",
                type: ActivityType.Playing
            },
            {
                name: "Server Analytics",
                type: ActivityType.Watching
            }
        ];

        let currentActivity = 0;
        
        // Set initial epic activity
        client.user.setPresence({
            activities: [epicActivities[currentActivity]],
            status: 'online' // Online status as requested
        });

        // Rotate activities every 10 seconds
        setInterval(() => {
            currentActivity = (currentActivity + 1) % epicActivities.length;
            const activity = { ...epicActivities[currentActivity] }; // Create a copy to avoid modifying original
            
            // Update dynamic counts
            const serverCount = client.guilds.cache.size;
            const userCount = client.guilds.cache.reduce((acc, guild) => acc + guild.memberCount, 0);
            
            if (activity.name.includes('Users')) {
                activity.name = `${userCount} Users`;
            }
            if (activity.name.includes('Ruling Over')) {
                activity.name = `Ruling Over ${serverCount} servers`;
            }
            
            client.user.setPresence({
                activities: [activity],
                status: 'online'
            });
        }, 10000); // Change every 10 seconds

        // Log the ready event
        logger.logEvent('bot_ready', {
            botTag: client.user.tag,
            guildCount: client.guilds.cache.size,
            userCount: client.guilds.cache.reduce((acc, guild) => acc + guild.memberCount, 0)
        });

        console.log(`🌟 Monitoring ${client.guilds.cache.size} servers with ${client.guilds.cache.reduce((acc, guild) => acc + guild.memberCount, 0)} total members`);

        // Initialize invite tracking cache
        client.inviteCache = new Map();
        client.guilds.cache.forEach(async (guild) => {
            try {
                const invites = await guild.invites.fetch();
                client.inviteCache.set(guild.id, invites);
            } catch (error) {
                // Silently handle invite fetch failure
            }
        });

        // Initialize meme drop intervals
        client.memeIntervals = new Map();
        client.guilds.cache.forEach(guild => {
            const configs = database.getMemeDropConfigs(guild.id);
            configs.forEach(config => {
                if (config.enabled) {
                    const memeCommand = client.commands?.get('memedrops');
                    if (memeCommand) {
                        memeCommand.setupMemeDropInterval(client, database, guild.id, config.channelId, config.interval);
                    }
                }
            });
        });

        console.log('✨ Initialized invite tracking and meme drop systems');
        
        // Initialize auto meme posting intervals
        initializeMemeIntervals(client, database);
    }
};
