const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('level')
        .setDescription('Leveling system commands!')
        .addSubcommand(subcommand =>
            subcommand
                .setName('check')
                .setDescription('Check your or someone else\'s level')
                .addUserOption(option =>
                    option.setName('user')
                        .setDescription('User to check level for')
                        .setRequired(false)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('leaderboard')
                .setDescription('View the level leaderboard'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('rewards')
                .setDescription('View level rewards'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('settings')
                .setDescription('Configure advanced leveling settings (Admin only)')
                .addBooleanOption(option =>
                    option.setName('enabled')
                        .setDescription('Enable or disable leveling system')
                        .setRequired(false))
                .addChannelOption(option =>
                    option.setName('channel')
                        .setDescription('Channel for level up announcements')
                        .setRequired(false))
                .addIntegerOption(option =>
                    option.setName('xp_multiplier')
                        .setDescription('XP multiplier (1-10, default: 1)')
                        .setMinValue(1)
                        .setMaxValue(10)
                        .setRequired(false))
                .addIntegerOption(option =>
                    option.setName('message_cooldown')
                        .setDescription('Cooldown between XP gains in seconds (10-300)')
                        .setMinValue(10)
                        .setMaxValue(300)
                        .setRequired(false)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('reset')
                .setDescription('Reset leveling data (Admin only)')
                .addUserOption(option =>
                    option.setName('user')
                        .setDescription('User to reset (leave empty for server-wide reset)')
                        .setRequired(false)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('boost')
                .setDescription('Give XP boost event (Admin only)')
                .addIntegerOption(option =>
                    option.setName('multiplier')
                        .setDescription('XP boost multiplier (2-5)')
                        .setMinValue(2)
                        .setMaxValue(5)
                        .setRequired(true))
                .addIntegerOption(option =>
                    option.setName('duration')
                        .setDescription('Boost duration in hours (1-24)')
                        .setMinValue(1)
                        .setMaxValue(24)
                        .setRequired(true))),

    async execute(interaction, client, database, logger) {
        await interaction.deferReply();
        
        try {
            // Database validation
            if (!database) {
                return interaction.editReply({ 
                    content: '❌ Database not available. Please try again later.' 
                });
            }
            
            if (!database.dataLoaded) {
                return interaction.editReply({ 
                    content: '❌ Database not ready. Please try again in a moment.' 
                });
            }
            
            const subcommand = interaction.options.getSubcommand();
            
            // Use object lookup for better performance than switch
            const handlers = {
                'check': () => module.exports.handleCheck(interaction, database),
                'leaderboard': () => module.exports.handleLeaderboard(interaction, database),
                'rewards': () => module.exports.handleRewards(interaction, database),
                'settings': () => module.exports.handleSettings(interaction, database),
                'reset': () => module.exports.handleReset(interaction, database),
                'boost': () => module.exports.handleBoost(interaction, database)
            };

            const handler = handlers[subcommand];
            if (handler) {
                await handler();
            } else {
                await interaction.editReply({
                    content: '✗ Unknown leveling subcommand.',
                    flags: 64
                });
            }
        } catch (error) {
            console.error(`Error in leveling command:`, error);
            
            try {
                const errorEmbed = PremiumUI.createErrorEmbed(
                    'Leveling Error',
                    'Something went wrong with the leveling system. Please try again!'
                );

                await interaction.editReply({ embeds: [errorEmbed] });
            } catch (replyError) {
                console.error('Failed to send error message:', replyError);
            }
        }
    },

    async handleCheck(interaction, database) {
        const target = interaction.options.getUser('user') || interaction.user;
        const userData = module.exports.getUserData(database, interaction.guild.id, target.id);
        
        const level = module.exports.calculateLevel(userData.xp || 0);
        const currentLevelXP = module.exports.getXPForLevel(level);
        const nextLevelXP = module.exports.getXPForLevel(level + 1);
        const progress = userData.xp - currentLevelXP;
        const needed = nextLevelXP - currentLevelXP;
        
        const progressBar = module.exports.createProgressBar(progress, needed);
        
        const embed = PremiumUI.createPremiumEmbed({
            title: `${target.username}'s Level`,
            description: PremiumUI.createGradientDescription(`Level ${level} user profile`),
            color: config.colors.primary,
            thumbnail: target.displayAvatarURL({ dynamic: true })
        });

        embed.addFields(
            { name: `Level`, value: `**${level}**`, inline: true },
            { name: `XP`, value: `**${(userData.xp || 0).toLocaleString()}**`, inline: true },
            { name: `Messages`, value: `**${(userData.messages || 0).toLocaleString()}**`, inline: true },
            { name: `Progress`, value: `${progressBar}\n**${progress}**/**${needed}** XP (${Math.round((progress/needed)*100)}%)`, inline: false }
        );

        await interaction.editReply({ embeds: [embed] });
    },

    async handleLeaderboard(interaction, database) {
        
        const guildId = interaction.guild.id;
        const levelData = database.loadJSON('leveling.json', {});
        const guildData = levelData[guildId] || {};

        const users = Object.entries(guildData)
            .map(([userId, userData]) => ({
                userId,
                xp: userData.xp || 0,
                level: module.exports.calculateLevel(userData.xp || 0),
                messages: userData.messages || 0
            }))
            .sort((a, b) => b.xp - a.xp)
            .slice(0, 10);

        if (users.length === 0) {
            const embed = PremiumUI.createInfoEmbed(
                'Level Leaderboard',
                'No one has any XP yet! Start chatting to earn levels!'
            );
            return interaction.editReply({ embeds: [embed] });
        }

        const leaderboard = await Promise.all(users.map(async (user, index) => {
            try {
                const member = await interaction.guild.members.fetch(user.userId);
                const medal = index === 0 ? '♔' : index === 1 ? '♦' : index === 2 ? '★' : `${index + 1}.`;
                return `${medal} **${member.user.username}** - Level **${user.level}** (${user.xp.toLocaleString()} XP)`;
            } catch {
                return `${index + 1}. *Unknown User* - Level **${user.level}** (${user.xp.toLocaleString()} XP)`;
            }
        }));

        const embed = PremiumUI.createPremiumEmbed({
            title: 'Level Leaderboard',
            description: `${PremiumUI.createGradientDescription('Top 10 leveled users')}\n\n${leaderboard.join('\n')}`,
            color: config.colors.primary,
            footer: 'Keep chatting to climb the ranks!'
        });

        await interaction.editReply({ embeds: [embed] });
    },

    async handleRewards(interaction, database) {
        const guildId = interaction.guild.id;
        const serverConfig = database.getServerConfig(guildId);
        
        const defaultRewards = [
            { level: 5, reward: `✧ First milestone!`, type: 'title', value: 'Rising Star' },
            { level: 10, reward: `⭐ Active member!`, type: 'role', value: 'Active Member' },
            { level: 15, reward: `🔥 Community regular!`, type: 'coins', value: 100 },
            { level: 20, reward: `💎 Dedicated user!`, type: 'title', value: 'Dedicated' },
            { level: 25, reward: `👑 Community leader!`, type: 'role', value: 'Community Leader' },
            { level: 30, reward: `💎 Hall of fame!`, type: 'coins', value: 500 },
            { level: 40, reward: `✨ Elite member!`, type: 'title', value: 'Elite' },
            { level: 50, reward: `🚀 Legend status!`, type: 'role', value: 'Server Legend' },
            { level: 75, reward: ` Ultimate member!`, type: 'coins', value: 1000 },
            { level: 100, reward: `🦄 Transcendent being!`, type: 'special', value: 'Custom Title' }
        ];

        const rewards = serverConfig.levelRewards || defaultRewards;
        
        let description = `${PremiumUI.createGradientDescription('Level up rewards system')}\n\n`;
        description += '**Legend:**\n';
        description += `୨ৎ Title • 👑 Role • 💰 Coins • ✧ Special\n\n`;

        const embed = PremiumUI.createPremiumEmbed({
            title: 'Level Rewards System',
            description: description,
            color: config.colors.primary
        });

        // Group rewards for better display
        let rewardText = '';
        for (const reward of rewards) {
            const icon = reward.type === 'title' ? '୨ৎ' : 
                        reward.type === 'role' ? '👑' : 
                        reward.type === 'coins' ? '💰' : '✧';
            
            rewardText += `**Level ${reward.level}** ${icon} ${reward.reward}\n`;
            if (reward.type === 'coins') {
                rewardText += `➡️ Earn ${reward.value} coins\n`;
            } else if (reward.type === 'role') {
                rewardText += `➡️ Get "${reward.value}" role\n`;
            } else if (reward.type === 'title') {
                rewardText += `➡️ Unlock "${reward.value}" title\n`;
            }
            rewardText += '\n';
        }

        embed.addFields({ name: `💎 Available Rewards`, value: rewardText, inline: false });

        await interaction.editReply({ embeds: [embed] });
    },

    async handleSettings(interaction, database) {
        const { checkPermissions } = require('../utils/permissions');
        const { PermissionFlagsBits } = require('discord.js');
        
        if (!checkPermissions(interaction.member, PermissionFlagsBits.Administrator)) {
            return interaction.editReply({ 
                content: `❌ You need Administrator permissions to use this command!`, 
                flags: 64 
            });
        }

        const enabled = interaction.options.getBoolean('enabled');
        const channel = interaction.options.getChannel('channel');
        
        const serverConfig = database.getServerConfig(interaction.guild.id);
        
        if (enabled !== null) {
            serverConfig.levelingEnabled = enabled;
        }
        
        if (channel) {
            serverConfig.levelingChannel = channel.id;
        }
        
        database.setServerConfig(interaction.guild.id, serverConfig);

        const embed = PremiumUI.createSuccessEmbed(
            'Leveling Settings Updated',
            `${PremiumUI.createGradientDescription('Configuration saved successfully')}`
        );

        embed.addFields(
            { name: `✅ Enabled`, value: serverConfig.levelingEnabled ? `✅ Yes` : `❌ No`, inline: true },
            { name: `✨ Announcement Channel`, value: serverConfig.levelingChannel ? `<#${serverConfig.levelingChannel}>` : 'Not set', inline: true }
        );

        await interaction.editReply({ embeds: [embed] });
    },

    // Utility functions
    calculateLevel(xp) {
        return Math.floor(0.1 * Math.sqrt(xp));
    },

    getXPForLevel(level) {
        return Math.pow(level / 0.1, 2);
    },

    createProgressBar(current, max, length = 20) {
        const percentage = Math.max(0, Math.min(1, current / max));
        const filled = Math.round(length * percentage);
        const empty = length - filled;
        
        const filledBar = '█'.repeat(filled);
        const emptyBar = '░'.repeat(empty);
        
        return `[${filledBar}${emptyBar}]`;
    },

    getUserData(database, guildId, userId) {
        const levelData = database.loadJSON('leveling.json', {});
        if (!levelData[guildId]) levelData[guildId] = {};
        if (!levelData[guildId][userId]) levelData[guildId][userId] = { xp: 0, messages: 0, lastMessage: 0 };
        return levelData[guildId][userId];
    },

    // Critical function for XP processing
    processMessage(database, message) {
        if (!message.guild || message.author.bot) return;
        
        try {
            const serverConfig = database.getServerConfig(message.guild.id);
            if (!serverConfig.levelingEnabled) return;

            const now = Date.now();
            
            // Load level data
            const levelData = database.loadJSON('leveling.json', {});
            if (!levelData[message.guild.id]) levelData[message.guild.id] = {};
            if (!levelData[message.guild.id][message.author.id]) {
                levelData[message.guild.id][message.author.id] = { xp: 0, messages: 0, lastMessage: 0 };
            }
            
            const userData = levelData[message.guild.id][message.author.id];
            
            // Cooldown check (15 seconds default)
            const cooldown = serverConfig.levelingCooldown || 15000;
            if (now - userData.lastMessage < cooldown) {
                return;
            }

            // Give XP (5-15 random XP per message)
            const xpGain = Math.floor(Math.random() * 11) + 5;
            const oldLevel = module.exports.calculateLevel(userData.xp || 0);
            
            userData.xp = (userData.xp || 0) + xpGain;
            userData.messages = (userData.messages || 0) + 1;
            userData.lastMessage = now;
            
            const newLevel = module.exports.calculateLevel(userData.xp);
            
            // XP gain processed silently for production

            // Save data
            database.saveJSON('leveling.json', levelData);

            // Level up notification
            if (newLevel > oldLevel) {
                // Level up processed
                module.exports.handleLevelUp(message, newLevel, database);
            }
        } catch (error) {
            console.error('[XP] Error processing message:', error);
        }
    },

    // Handle level up notifications
    async handleLevelUp(message, newLevel, database) {
        try {
            const serverConfig = database.getServerConfig(message.guild.id);
            const channelId = serverConfig.levelingChannel || message.channel.id;
            const channel = message.guild.channels.cache.get(channelId);
            
            if (!channel) return;

            const embed = PremiumUI.createSuccessEmbed(
                'Level Up!',
                `✧ **${message.author.username}** reached level **${newLevel}**!`
            );
            
            embed.setThumbnail(message.author.displayAvatarURL({ dynamic: true }));
            embed.addFields(
                { name: `⭐ New Level`, value: `**${newLevel}**`, inline: true },
                { name: `✨ Total XP`, value: `**${module.exports.getXPForLevel(newLevel).toLocaleString()}**`, inline: true }
            );

            await channel.send({ 
                content: `<@${message.author.id}>`,
                embeds: [embed] 
            });

        } catch (error) {
            console.error('Level up notification error:', error);
        }
    },

    // Additional utility functions for reset, boost, etc.
    async handleReset(interaction, database) {
        const { checkPermissions } = require('../utils/permissions');
        
        if (!checkPermissions(interaction.member, PermissionFlagsBits.Administrator)) {
            return interaction.editReply({ 
                content: `❌ You need Administrator permissions to use this command!`, 
                flags: 64 
            });
        }

        const targetUser = interaction.options.getUser('user');
        const guildId = interaction.guild.id;
        
        if (targetUser) {
            // Reset specific user
            const levelData = database.loadJSON('leveling.json', {});
            if (levelData[guildId] && levelData[guildId][targetUser.id]) {
                delete levelData[guildId][targetUser.id];
                database.saveJSON('leveling.json', levelData);
            }
            
            const embed = PremiumUI.createSuccessEmbed(
                'User Reset Complete',
                `✅ Reset leveling data for ${targetUser.username}`
            );
            await interaction.editReply({ embeds: [embed] });
        } else {
            // Reset entire server
            const levelData = database.loadJSON('leveling.json', {});
            if (levelData[guildId]) {
                delete levelData[guildId];
                database.saveJSON('leveling.json', levelData);
            }
            
            const embed = PremiumUI.createSuccessEmbed(
                'Server Reset Complete',
                `✅ Reset all leveling data for this server`
            );
            await interaction.editReply({ embeds: [embed] });
        }
    },

    async handleBoost(interaction, database) {
        const { checkPermissions } = require('../utils/permissions');
        
        if (!checkPermissions(interaction.member, PermissionFlagsBits.Administrator)) {
            return interaction.editReply({ 
                content: `❌ You need Administrator permissions to use this command!`, 
                flags: 64 
            });
        }

        const multiplier = interaction.options.getInteger('multiplier');
        const duration = interaction.options.getInteger('duration');
        const guildId = interaction.guild.id;
        
        const serverConfig = database.getServerConfig(guildId);
        serverConfig.xpBoost = {
            multiplier,
            endTime: Date.now() + (duration * 60 * 60 * 1000) // Convert hours to milliseconds
        };
        database.setServerConfig(guildId, serverConfig);

        const embed = PremiumUI.createSuccessEmbed(
            'XP Boost Activated!',
            `🚀 **${multiplier}x** XP boost for **${duration}** hours!`
        );
        
        embed.addFields(
            { name: `✧ Boost Multiplier`, value: `${multiplier}x`, inline: true },
            { name: `🕐 Duration`, value: `${duration} hours`, inline: true }
        );

        await interaction.editReply({ embeds: [embed] });
        
        // Announce to the server
        if (interaction.channel.permissionsFor(interaction.guild.members.me).has(PermissionFlagsBits.SendMessages)) {
            const announcement = PremiumUI.createInfoEmbed(
                'Server XP Boost Active!',
                `🔥 Everyone gets **${multiplier}x** XP for the next **${duration}** hours! Start chatting! ✧`
            );
            
            await interaction.followUp({ embeds: [announcement] });
        }
    }
};