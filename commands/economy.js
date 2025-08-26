const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('economy')
        .setDescription('Simple economy system')
        .addSubcommand(subcommand =>
            subcommand
                .setName('balance')
                .setDescription('Check your or someone else\'s balance')
                .addUserOption(option =>
                    option.setName('user')
                        .setDescription('User to check balance for')
                        .setRequired(false)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('daily')
                .setDescription('Claim your daily coins'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('work')
                .setDescription('Work to earn coins'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('transfer')
                .setDescription('Transfer coins to another user')
                .addUserOption(option =>
                    option.setName('user')
                        .setDescription('User to transfer coins to')
                        .setRequired(true))
                .addIntegerOption(option =>
                    option.setName('amount')
                        .setDescription('Amount of coins to transfer')
                        .setMinValue(1)
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('leaderboard')
                .setDescription('View the coin leaderboard')),

    async execute(interaction, client, database, logger) {
        try {
            // Defer reply with timeout handling
            try {
                await interaction.deferReply();
            } catch (error) {
                if (error.code === 10062) {
                    console.log('[ECONOMY] Interaction expired during defer');
                    return;
                }
                throw error;
            }
            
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

            switch (subcommand) {
                case 'balance':
                    await module.exports.handleBalance(interaction, database);
                    break;
                case 'daily':
                    await module.exports.handleDaily(interaction, database);
                    break;
                case 'work':
                    await module.exports.handleWork(interaction, database);
                    break;
                case 'transfer':
                    await module.exports.handleTransfer(interaction, database);
                    break;
                case 'leaderboard':
                    await module.exports.handleLeaderboard(interaction, database);
                    break;
            }

        } catch (error) {
            console.error('Error in economy command:', error);
            
            const errorEmbed = PremiumUI.createErrorEmbed(
                'Economy Error',
                'Something went wrong with the economy system. Please try again.'
            );

            try {
                if (interaction.deferred && !interaction.replied) {
                    await interaction.editReply({ embeds: [errorEmbed] });
                } else if (!interaction.replied) {
                    await interaction.editReply({ embeds: [errorEmbed] });
                }
            } catch (replyError) {
                console.error('Failed to send error response:', replyError);
            }
        }
    },

    async handleBalance(interaction, database) {
        const targetUser = interaction.options.getUser('user') || interaction.user;
        const userId = targetUser.id;
        const guildId = interaction.guild.id;

        const userEconomy = database.getUserBalance(guildId, userId);
        const balance = userEconomy.coins || 0;

        const embed = PremiumUI.createPremiumEmbed({
            title: 'Balance',
            description: `**${targetUser.displayName}'s Balance**\n\`\`\`${balance.toLocaleString()} coins\`\`\``,
            color: config.colors.economy,
            thumbnail: targetUser.displayAvatarURL()
        });

        await interaction.editReply({ embeds: [embed] });
    },

    async handleDaily(interaction, database) {
        const userId = interaction.user.id;
        const guildId = interaction.guild.id;

        const userEconomy = database.getUserBalance(guildId, userId);
        const now = Date.now();
        const lastDaily = userEconomy.lastDaily || 0;
        const dailyCooldown = 24 * 60 * 60 * 1000; // 24 hours

        if (now - lastDaily < dailyCooldown) {
            const timeLeft = dailyCooldown - (now - lastDaily);
            const hours = Math.floor(timeLeft / (60 * 60 * 1000));
            const minutes = Math.floor((timeLeft % (60 * 60 * 1000)) / (60 * 1000));

            const embed = PremiumUI.createWarningEmbed(
                'Daily Cooldown',
                `You've already claimed your daily reward! Try again in **${hours}h ${minutes}m**.`
            );

            return await interaction.editReply({ embeds: [embed] });
        }

        const reward = Math.floor(Math.random() * 300) + 100; // 100-400 coins
        
        // Use the correct database methods
        database.addCoins(guildId, userId, reward);
        database.setDailyClaimed(guildId, userId);
        
        // Get updated balance
        const updatedBalance = database.getUserBalance(guildId, userId);

        const embed = PremiumUI.createSuccessEmbed(
            'Daily Reward Claimed!',
            `You received **${reward} coins**!\n\n\`\`\`New Balance: ${updatedBalance.coins.toLocaleString()} coins\`\`\``
        );

        await interaction.editReply({ embeds: [embed] });
    },

    async handleWork(interaction, database) {
        const userId = interaction.user.id;
        const guildId = interaction.guild.id;

        const userEconomy = database.getUserBalance(guildId, userId);
        const now = Date.now();
        const lastWork = database.getLastWorkTime(guildId, userId);
        const workCooldown = 60 * 60 * 1000; // 1 hour

        if (now - lastWork < workCooldown) {
            const timeLeft = workCooldown - (now - lastWork);
            const minutes = Math.ceil(timeLeft / (60 * 1000));

            const embed = PremiumUI.createWarningEmbed(
                'Work Cooldown',
                `You're too tired to work! Try again in **${minutes} minutes**.`
            );

            return await interaction.editReply({ embeds: [embed] });
        }

        const jobs = [
            { name: 'delivery driver', reward: [50, 150] },
            { name: 'cashier', reward: [40, 120] },
            { name: 'dog walker', reward: [30, 100] },
            { name: 'freelance writer', reward: [60, 180] },
            { name: 'tutor', reward: [70, 200] }
        ];

        const job = jobs[Math.floor(Math.random() * jobs.length)];
        const reward = Math.floor(Math.random() * (job.reward[1] - job.reward[0] + 1)) + job.reward[0];

        // Use correct database methods
        database.addCoins(guildId, userId, reward);
        database.setLastWorkTime(guildId, userId, now);
        
        // Get updated balance
        const updatedBalance = database.getUserBalance(guildId, userId);

        const embed = new EmbedBuilder()
            .setColor(config.colors.success)
            .setTitle('💼 Work Complete!')
            .setDescription(`You worked as a **${job.name}** and earned **${reward} coins**!\n\n\`\`\`💎 New Balance: ${updatedBalance.coins.toLocaleString()} coins\`\`\``)
            .setTimestamp();

        await interaction.editReply({ embeds: [embed] });
    },

    async handleTransfer(interaction, database) {
        const targetUser = interaction.options.getUser('user');
        const amount = interaction.options.getInteger('amount');
        const userId = interaction.user.id;
        const targetId = targetUser.id;
        const guildId = interaction.guild.id;

        if (targetId === userId) {
            const embed = new EmbedBuilder()
                .setColor(config.colors.error)
                .setTitle('❌ Cannot Transfer to Yourself')
                .setDescription('You cannot transfer coins to yourself!')
                .setTimestamp();
            return await interaction.editReply({ embeds: [embed] });
        }

        const userEconomy = database.getUserBalance(guildId, userId);
        const userBalance = userEconomy.coins || 0;

        if (userBalance < amount) {
            const embed = new EmbedBuilder()
                .setColor(config.colors.error)
                .setTitle('💸 Insufficient Funds')
                .setDescription(`You don't have enough coins! You have **${userBalance.toLocaleString()}** coins but tried to transfer **${amount.toLocaleString()}** coins.`)
                .setTimestamp();
            return await interaction.editReply({ embeds: [embed] });
        }

        // Use correct database methods for transfer
        database.removeCoins(guildId, userId, amount);
        database.addCoins(guildId, targetId, amount);
        
        // Get updated balances
        const updatedUserBalance = database.getUserBalance(guildId, userId);
        const updatedTargetBalance = database.getUserBalance(guildId, targetId);

        const embed = new EmbedBuilder()
            .setColor(config.colors.success)
            .setTitle('💸 Transfer Complete!')
            .setDescription(`Successfully transferred **${amount.toLocaleString()} coins** to ${targetUser.displayName}!`)
            .addFields(
                { name: 'Your Balance', value: `\`\`\`💎 ${updatedUserBalance.coins.toLocaleString()} coins\`\`\``, inline: true },
                { name: `${targetUser.displayName}'s Balance`, value: `\`\`\`💎 ${updatedTargetBalance.coins.toLocaleString()} coins\`\`\``, inline: true }
            )
            .setTimestamp();

        await interaction.editReply({ embeds: [embed] });
    },

    async handleLeaderboard(interaction, database) {
        const guildId = interaction.guild.id;
        
        try {
            const leaderboard = database.getCoinLeaderboard(guildId, 10);
            
            if (!leaderboard || leaderboard.length === 0) {
                const embed = new EmbedBuilder()
                    .setColor(config.colors.primary)
                    .setTitle('📊 Economy Leaderboard')
                    .setDescription('No economic activity yet! Start earning coins with `/economy daily` or `/economy work`.')
                    .setTimestamp();
                return await interaction.editReply({ embeds: [embed] });
            }

            const sortedUsers = Object.entries(allUsers)
                .filter(([_, data]) => data.balance > 0)
                .sort(([, a], [, b]) => (b.balance || 0) - (a.balance || 0))
                .slice(0, 10);

            if (sortedUsers.length === 0) {
                const embed = new EmbedBuilder()
                    .setColor(config.colors.primary)
                    .setTitle('📊 Economy Leaderboard')
                    .setDescription('No coins earned yet! Start earning with `/economy daily` or `/economy work`.')
                    .setTimestamp();
                return await interaction.editReply({ embeds: [embed] });
            }

            const leaderboardText = await Promise.all(
                sortedUsers.map(async ([userId, data], index) => {
                    try {
                        const user = await interaction.client.users.fetch(userId);
                        const position = index + 1;
                        const medal = position === 1 ? '🥇' : position === 2 ? '🥈' : position === 3 ? '🥉' : `${position}.`;
                        return `${medal} **${user.displayName}** - ${data.balance.toLocaleString()} coins`;
                    } catch (error) {
                        return `${index + 1}. *Unknown User* - ${data.balance.toLocaleString()} coins`;
                    }
                })
            );

            const embed = new EmbedBuilder()
                .setColor(config.colors.primary)
                .setTitle(`👑 Economy Leaderboard`)
                .setDescription(`**Top ${sortedUsers.length} Richest Members**\n\n${leaderboardText.join('\n')}`)
                .setFooter({ text: 'Keep earning! ♡' })
                .setTimestamp();

            await interaction.editReply({ embeds: [embed] });
        } catch (error) {
            console.error('Error in leaderboard:', error);
            const embed = new EmbedBuilder()
                .setColor(config.colors.error)
                .setTitle('❌ Leaderboard Error')
                .setDescription('Could not load the leaderboard. Please try again.')
                .setTimestamp();
            await interaction.editReply({ embeds: [embed] });
        }
    }
};