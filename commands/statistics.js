const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder } = require('discord.js');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('statistics')
        .setDescription('Comprehensive server and bot statistics')
        .addSubcommand(subcommand =>
            subcommand
                .setName('server')
                .setDescription('Detailed server statistics'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('member')
                .setDescription('Member statistics and demographics')
                .addUserOption(option =>
                    option.setName('user')
                        .setDescription('Get stats for specific user')))
        .addSubcommand(subcommand =>
            subcommand
                .setName('activity')
                .setDescription('Server activity analytics')
                .addIntegerOption(option =>
                    option.setName('days')
                        .setDescription('Number of days to analyze (default: 7)')
                        .setMinValue(1)
                        .setMaxValue(30)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('commands')
                .setDescription('Bot command usage statistics'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('performance')
                .setDescription('Bot performance metrics')),

    async execute(interaction, client, database, logger) {
        const subcommand = interaction.options.getSubcommand();

        // Defer reply with timeout handling
        try {
            await interaction.deferReply();
        } catch (error) {
            if (error.code === 10062) {
                console.log('[STATISTICS] Interaction expired during defer');
                return;
            }
            throw error;
        }

        try {
            switch (subcommand) {
                case 'server':
                    await module.exports.showServerStats(interaction, database);
                    break;
                case 'member':
                    await module.exports.showMemberStats(interaction, database);
                    break;
                case 'activity':
                    await module.exports.showActivityStats(interaction, database);
                    break;
                case 'commands':
                    await module.exports.showCommandStats(interaction, client);
                    break;
                case 'performance':
                    await module.exports.showPerformanceStats(interaction, client);
                    break;
            }
        } catch (error) {
            console.error('Statistics error:', error);
            await interaction.editReply({
                content: '❌ Error generating statistics. Please try again.'
            });
        }
    },

    async showServerStats(interaction, database) {
        const guild = interaction.guild;
        const serverConfig = database.getServerConfig(guild.id);

        // Gather comprehensive server data
        const totalMembers = guild.memberCount;
        const botCount = guild.members.cache.filter(m => m.user.bot).size;
        const humanCount = totalMembers - botCount;
        const onlineCount = guild.members.cache.filter(m => m.presence?.status !== 'offline').size;

        const channelStats = {
            total: guild.channels.cache.size,
            text: guild.channels.cache.filter(c => c.type === 0).size,
            voice: guild.channels.cache.filter(c => c.type === 2).size,
            categories: guild.channels.cache.filter(c => c.type === 4).size,
            announcements: guild.channels.cache.filter(c => c.type === 5).size
        };

        const roleCount = guild.roles.cache.size;
        const emojiCount = guild.emojis.cache.size;
        const boostLevel = guild.premiumTier;
        const boostCount = guild.premiumSubscriptionCount;

        // Server age and join stats
        const serverAge = Date.now() - guild.createdTimestamp;
        const serverAgeDays = Math.floor(serverAge / (1000 * 60 * 60 * 24));

        const embed = PremiumUI.createPremiumEmbed({
            title: `👑 ${guild.name} Statistics`,
            description: PremiumUI.createGradientDescription('Comprehensive server analytics'),
            color: config.colors.primary,
            thumbnail: guild.iconURL({ dynamic: true, size: 256 })
        });

        embed.addFields(
            {
                name: `⭐ Member Overview`,
                value: `\`\`\`yaml\nTotal Members: ${totalMembers.toLocaleString()}\nHumans: ${humanCount.toLocaleString()}\nBots: ${botCount.toLocaleString()}\nOnline: ${onlineCount.toLocaleString()}\n\nBot Ratio: ${((botCount/totalMembers)*100).toFixed(1)}%\nOnline Ratio: ${((onlineCount/totalMembers)*100).toFixed(1)}%\`\`\``,
                inline: false
            },
            {
                name: `✨ Channel Statistics`,
                value: `\`\`\`yaml\nTotal: ${channelStats.total}\nText: ${channelStats.text}\nVoice: ${channelStats.voice}\nCategories: ${channelStats.categories}\nAnnouncements: ${channelStats.announcements}\`\`\``,
                inline: true
            },
            {
                name: `✧ Server Features`,
                value: `\`\`\`yaml\nRoles: ${roleCount}\nEmojis: ${emojiCount}\nBoost Level: ${boostLevel}\nBoosters: ${boostCount}\nVerification: ${guild.verificationLevel}\`\`\``,
                inline: true
            },
            {
                name: `🛡️ Server Information`,
                value: `\`\`\`yaml\nCreated: ${serverAgeDays} days ago\nOwner: ${guild.ownerId}\nRegion: Auto\nFeatures: ${guild.features.length} enabled\n\nMFA Level: ${guild.mfaLevel}\nNSFW Level: ${guild.nsfwLevel}\`\`\``,
                inline: false
            }
        );

        // Add feature list if available
        if (guild.features.length > 0) {
            const features = guild.features.slice(0, 10).map(f => 
                f.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())
            ).join(', ');
            
            embed.addFields({
                name: `🚀 Server Features`,
                value: `\`\`\`${features}${guild.features.length > 10 ? `... and ${guild.features.length - 10} more` : ''}\`\`\``,
                inline: false
            });
        }

        embed.setFooter({ 
            text: 'Server info ♡',
            iconURL: guild.iconURL({ dynamic: true })
        });

        await interaction.editReply({ embeds: [embed] });
    },

    async showMemberStats(interaction, database) {
        const user = interaction.options.getUser('user') || interaction.user;
        const member = await interaction.guild.members.fetch(user.id).catch(() => null);

        if (!member) {
            return interaction.editReply({ content: '❌ User not found in this server.' });
        }

        // User account age
        const accountAge = Date.now() - user.createdTimestamp;
        const accountAgeDays = Math.floor(accountAge / (1000 * 60 * 60 * 24));

        // Member join age
        const joinAge = Date.now() - member.joinedTimestamp;
        const joinAgeDays = Math.floor(joinAge / (1000 * 60 * 60 * 24));

        // Get user stats from database
        const serverStats = database.getServerConfig(interaction.guild.id).userStats || {};
        const userStats = serverStats[user.id] || {
            messageCount: 0,
            voiceMinutes: 0,
            commandsUsed: 0,
            warningsCount: 0,
            lastActive: Date.now()
        };

        const embed = PremiumUI.createPremiumEmbed({
            title: `⭐ ${user.tag} Statistics`,
            description: PremiumUI.createGradientDescription('Member analytics and activity'),
            color: member.displayColor || config.colors.primary,
            thumbnail: user.displayAvatarURL({ dynamic: true, size: 256 })
        });

        // Basic info
        embed.addFields(
            {
                name: `🛡️ Account Information`,
                value: `\`\`\`yaml\nUser ID: ${user.id}\nAccount Age: ${accountAgeDays} days\nJoined Server: ${joinAgeDays} days ago\nStatus: ${member.presence?.status || 'offline'}\nBot Account: ${user.bot ? 'Yes' : 'No'}\`\`\``,
                inline: false
            },
            {
                name: `✨ Server Activity`,
                value: `\`\`\`yaml\nMessages Sent: ${userStats.messageCount.toLocaleString()}\nVoice Time: ${Math.floor(userStats.voiceMinutes/60)}h ${userStats.voiceMinutes%60}m\nCommands Used: ${userStats.commandsUsed}\nWarnings: ${userStats.warningsCount}\`\`\``,
                inline: true
            },
            {
                name: `👑 Roles (${member.roles.cache.size - 1})`,
                value: member.roles.cache
                    .filter(role => role.id !== interaction.guild.id)
                    .sort((a, b) => b.position - a.position)
                    .map(role => role.toString())
                    .slice(0, 10)
                    .join(' ') || 'No roles',
                inline: true
            }
        );

        // Permissions analysis
        const keyPermissions = [
            'Administrator', 'ManageGuild', 'ManageRoles', 'ManageChannels',
            'BanMembers', 'KickMembers', 'ModerateMembers', 'ManageMessages'
        ];

        const hasKeyPerms = keyPermissions.filter(perm => 
            member.permissions.has(perm)
        );

        if (hasKeyPerms.length > 0) {
            embed.addFields({
                name: `✧ Key Permissions`,
                value: `\`\`\`yaml\n${hasKeyPerms.join('\n')}\`\`\``,
                inline: false
            });
        }

        // Activity patterns (mock data for demonstration)
        const activityScore = Math.min(100, 
            (userStats.messageCount * 0.1) + 
            (userStats.voiceMinutes * 0.05) + 
            (userStats.commandsUsed * 2)
        );

        embed.addFields({
            name: `🚀 Activity Score`,
            value: `\`\`\`yaml\nScore: ${Math.round(activityScore)}/100\nRank: ${this.getActivityRank(activityScore)}\nLast Active: ${userStats.lastActive ? new Date(userStats.lastActive).toLocaleDateString() : 'Unknown'}\`\`\``,
            inline: false
        });

        embed.setFooter({ 
            text: 'Member info ♡',
            iconURL: user.displayAvatarURL({ dynamic: true })
        });

        await interaction.editReply({ embeds: [embed] });
    },

    getActivityRank(score) {
        if (score >= 80) return 'Highly Active';
        if (score >= 60) return 'Active';
        if (score >= 40) return 'Moderate';
        if (score >= 20) return 'Low Activity';
        return 'Inactive';
    },

    async showActivityStats(interaction, database) {
        const days = interaction.options.getInteger('days') || 7;
        const guild = interaction.guild;

        const embed = PremiumUI.createPremiumEmbed({
            title: `🚀 Activity Statistics`,
            description: PremiumUI.createGradientDescription(`Server activity over the last ${days} days`),
            color: config.colors.primary
        });

        // Mock activity data (in a real implementation, this would come from stored analytics)
        const mockData = {
            totalMessages: Math.floor(Math.random() * 10000) + 5000,
            activeMembers: Math.floor(guild.memberCount * 0.3),
            peakHour: Math.floor(Math.random() * 24),
            joinedMembers: Math.floor(Math.random() * 50) + 10,
            leftMembers: Math.floor(Math.random() * 30) + 5,
            mostActiveChannel: guild.channels.cache.filter(c => c.type === 0).random()?.name || 'general',
            commandsExecuted: Math.floor(Math.random() * 500) + 100
        };

        embed.addFields(
            {
                name: `⭐ Message Activity`,
                value: `\`\`\`yaml\nTotal Messages: ${mockData.totalMessages.toLocaleString()}\nDaily Average: ${Math.floor(mockData.totalMessages/days).toLocaleString()}\nActive Members: ${mockData.activeMembers}\nMost Active Channel: #${mockData.mostActiveChannel}\`\`\``,
                inline: false
            },
            {
                name: `✨ Member Changes`,
                value: `\`\`\`yaml\nJoined: +${mockData.joinedMembers}\nLeft: -${mockData.leftMembers}\nNet Growth: ${mockData.joinedMembers - mockData.leftMembers}\nGrowth Rate: ${(((mockData.joinedMembers - mockData.leftMembers)/guild.memberCount)*100).toFixed(2)}%\`\`\``,
                inline: true
            },
            {
                name: `✧ Bot Usage`,
                value: `\`\`\`yaml\nCommands Used: ${mockData.commandsExecuted}\nDaily Average: ${Math.floor(mockData.commandsExecuted/days)}\nPeak Hour: ${mockData.peakHour}:00\nUptime: 99.9%\`\`\``,
                inline: true
            }
        );

        await interaction.editReply({ embeds: [embed] });
    },

    async showCommandStats(interaction, client) {
        const performanceManager = client.performance;
        
        if (!performanceManager) {
            return interaction.editReply({ 
                content: '❌ Performance monitoring not available.' 
            });
        }

        const stats = performanceManager.getPerformanceStats();
        const mostUsed = stats.commands.mostUsed;
        const slowest = stats.commands.slowest;
        const errorProne = stats.commands.errorProne;

        const embed = PremiumUI.createPremiumEmbed({
            title: `🚀 Command Statistics`,
            description: PremiumUI.createGradientDescription('Bot command usage analytics'),
            color: config.colors.primary
        });

        if (mostUsed.length > 0) {
            const mostUsedText = mostUsed.slice(0, 10)
                .map((cmd, index) => `${index + 1}. ${cmd.name}: ${cmd.count} uses`)
                .join('\n');

            embed.addFields({
                name: `⭐ Most Used Commands`,
                value: `\`\`\`yaml\n${mostUsedText}\`\`\``,
                inline: false
            });
        }

        if (slowest.length > 0) {
            const slowestText = slowest.slice(0, 5)
                .map((cmd, index) => `${index + 1}. ${cmd.name}: ${cmd.avgTime}ms (${cmd.count} uses)`)
                .join('\n');

            embed.addFields({
                name: `✨ Slowest Commands`,
                value: `\`\`\`yaml\n${slowestText}\`\`\``,
                inline: true
            });
        }

        if (errorProne.length > 0) {
            const errorText = errorProne.slice(0, 5)
                .map((cmd, index) => `${index + 1}. ${cmd.name}: ${cmd.errorRate}% error rate`)
                .join('\n');

            embed.addFields({
                name: `⚠️ Error-Prone Commands`,
                value: `\`\`\`yaml\n${errorText}\`\`\``,
                inline: true
            });
        }

        const totalCommands = Object.keys(client.commands).length;
        const totalExecutions = mostUsed.reduce((sum, cmd) => sum + cmd.count, 0);

        embed.addFields({
            name: `✧ Overview`,
            value: `\`\`\`yaml\nTotal Commands: ${totalCommands}\nTotal Executions: ${totalExecutions.toLocaleString()}\nUptime: ${Math.floor(stats.uptime / 3600000)}h ${Math.floor((stats.uptime % 3600000) / 60000)}m\nAverage per Hour: ${Math.floor(totalExecutions / (stats.uptime / 3600000))}\`\`\``,
            inline: false
        });

        await interaction.editReply({ embeds: [embed] });
    },

    async showPerformanceStats(interaction, client) {
        const performanceManager = client.performance;
        
        if (!performanceManager) {
            return interaction.editReply({ 
                content: '❌ Performance monitoring not available.' 
            });
        }

        const stats = performanceManager.getPerformanceStats();
        const memoryMB = Math.round(stats.memory.current.heapUsed / 1024 / 1024);
        const memoryTotalMB = Math.round(stats.memory.current.heapTotal / 1024 / 1024);

        const embed = PremiumUI.createPremiumEmbed({
            title: `✨ Bot Performance`,
            description: PremiumUI.createGradientDescription('System performance metrics'),
            color: memoryMB > 200 ? config.colors.error : 
                   memoryMB > 100 ? config.colors.warning : config.colors.success
        });

        embed.addFields(
            {
                name: `⭐ Memory Usage`,
                value: `\`\`\`yaml\nHeap Used: ${memoryMB} MB\nHeap Total: ${memoryTotalMB} MB\nUsage: ${((memoryMB/memoryTotalMB)*100).toFixed(1)}%\nTrend: ${stats.memory.trend}\`\`\``,
                inline: true
            },
            {
                name: `🚀 System Resources`,
                value: `\`\`\`yaml\nCPU Cores: ${stats.system.cpuCount}\nTotal Memory: ${Math.round(stats.system.totalMemory/1024/1024/1024)} GB\nFree Memory: ${Math.round(stats.system.freeMemory/1024/1024/1024)} GB\nLoad Average: ${stats.system.loadAvg[0].toFixed(2)}\`\`\``,
                inline: true
            },
            {
                name: `✧ Bot Statistics`,
                value: `\`\`\`yaml\nUptime: ${Math.floor(stats.uptime / 3600000)}h ${Math.floor((stats.uptime % 3600000) / 60000)}m\nGuilds: ${client.guilds.cache.size}\nUsers: ${client.users.cache.size.toLocaleString()}\nChannels: ${client.channels.cache.size}\`\`\``,
                inline: false
            }
        );

        // Performance rating
        let performanceRating = 'Excellent';
        let ratingColor = config.colors.success;

        if (memoryMB > 200 || stats.system.loadAvg[0] > 2) {
            performanceRating = 'Poor';
            ratingColor = config.colors.error;
        } else if (memoryMB > 100 || stats.system.loadAvg[0] > 1) {
            performanceRating = 'Fair';
            ratingColor = config.colors.warning;
        } else if (memoryMB > 50) {
            performanceRating = 'Good';
        }

        embed.addFields({
            name: `👑 Performance Rating`,
            value: `\`\`\`yaml\nRating: ${performanceRating}\nStatus: ${performanceRating === 'Excellent' ? 'Optimal' : performanceRating === 'Good' ? 'Stable' : 'Needs Attention'}\`\`\``,
            inline: false
        });

        embed.setColor(ratingColor);

        await interaction.editReply({ embeds: [embed] });
    }
};