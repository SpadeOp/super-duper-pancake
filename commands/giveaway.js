const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } = require('discord.js');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('giveaway')
        .setDescription('Create and manage giveaways')
        .addSubcommand(subcommand =>
            subcommand
                .setName('create')
                .setDescription('Start a new giveaway')
                .addStringOption(option =>
                    option.setName('prize')
                        .setDescription('What is being given away')
                        .setRequired(true))
                .addIntegerOption(option =>
                    option.setName('duration')
                        .setDescription('Duration in minutes')
                        .setRequired(true)
                        .setMinValue(1)
                        .setMaxValue(10080)) // 7 days
                .addIntegerOption(option =>
                    option.setName('winners')
                        .setDescription('Number of winners (default: 1)')
                        .setMinValue(1)
                        .setMaxValue(20))
                .addStringOption(option =>
                    option.setName('requirements')
                        .setDescription('Entry requirements'))
                .addRoleOption(option =>
                    option.setName('required_role')
                        .setDescription('Role required to enter'))
                .addChannelOption(option =>
                    option.setName('channel')
                        .setDescription('Channel to post giveaway (default: current)')))
        .addSubcommand(subcommand =>
            subcommand
                .setName('end')
                .setDescription('End a giveaway early')
                .addStringOption(option =>
                    option.setName('message_id')
                        .setDescription('Giveaway message ID')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('reroll')
                .setDescription('Reroll winners')
                .addStringOption(option =>
                    option.setName('message_id')
                        .setDescription('Giveaway message ID')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('list')
                .setDescription('List active giveaways')),

    async execute(interaction, client, database, logger) {
        await interaction.deferReply();
        
        const subcommand = interaction.options.getSubcommand();

        switch (subcommand) {
            case 'create':
                await module.exports.createGiveaway(interaction, client, database);
                break;
            case 'end':
                await module.exports.endGiveaway(interaction, database);
                break;
            case 'reroll':
                await module.exports.rerollGiveaway(interaction, database);
                break;
            case 'list':
                await module.exports.listGiveaways(interaction, database);
                break;
        }
    },

    async createGiveaway(interaction, client, database) {
        // Check if command is used in a guild
        if (!interaction.guild) {
            return interaction.editReply({
                content: '✗ This command can only be used in servers, not in DMs.',
                flags: 64
            });
        }

        // Check if member exists and has permissions
        if (!interaction.member || !interaction.member.permissions.has(PermissionFlagsBits.ManageMessages)) {
            return interaction.editReply({
                content: '❌ You need Manage Messages permission to create giveaways.',
                flags: 64
            });
        }

        const prize = interaction.options.getString('prize');
        const duration = interaction.options.getInteger('duration');
        const winners = interaction.options.getInteger('winners') || 1;
        const requirements = interaction.options.getString('requirements');
        const requiredRole = interaction.options.getRole('required_role');
        const channel = interaction.options.getChannel('channel') || interaction.channel;

        const endTime = Date.now() + (duration * 60 * 1000);
        const endTimeString = Math.floor(endTime / 1000);

        const embed = PremiumUI.createPremiumEmbed({
            title: `✧ GIVEAWAY`,
            description: PremiumUI.createGradientDescription(prize),
            color: config.colors.primary
        });

        embed.addFields(
            { name: `✧ Prize`, value: `**${prize}**`, inline: true },
            { name: `✧ Winners`, value: `**${winners}** winner${winners > 1 ? 's' : ''}`, inline: true },
            { name: `✧ Ends`, value: `<t:${endTimeString}:R>`, inline: true }
        );

        if (requirements) {
            embed.addFields({ name: `✧ Requirements`, value: requirements, inline: false });
        }

        if (requiredRole) {
            embed.addFields({ name: `✧ Required Role`, value: `${requiredRole}`, inline: false });
        }

        embed.addFields(
            { name: `✧ How to Enter`, value: 'Click the button below to enter!', inline: false }
        );

        embed.setFooter({ 
            text: `✧ Hosted by ${interaction.user.tag}`, 
            iconURL: interaction.user.displayAvatarURL() 
        });
        embed.setTimestamp(endTime);

        const button = new ActionRowBuilder()
            .addComponents(
                new ButtonBuilder()
                    .setCustomId('giveaway_enter')
                    .setLabel('Enter Giveaway')
                    .setStyle(ButtonStyle.Success)
                    .setEmoji('🎁')
            );

        const giveawayMessage = await channel.send({
            embeds: [embed],
            components: [button]
        });

        // Store giveaway data
        const giveawayData = {
            messageId: giveawayMessage.id,
            channelId: channel.id,
            guildId: interaction.guild.id,
            hostId: interaction.user.id,
            prize,
            winners,
            requirements,
            requiredRoleId: requiredRole?.id,
            startTime: Date.now(),
            endTime,
            duration,
            entries: [],
            ended: false,
            winnerIds: []
        };

        const serverGiveaways = database.getServerConfig(interaction.guild.id).giveaways || [];
        serverGiveaways.push(giveawayData);
        database.updateServerConfig(interaction.guild.id, { giveaways: serverGiveaways });

        // Schedule auto-end
        setTimeout(() => {
            this.endGiveawayAuto(client, giveawayData, database);
        }, duration * 60 * 1000);

        const confirmEmbed = PremiumUI.createSuccessEmbed(
            'Giveaway Created',
            `Giveaway posted in ${channel}!`
        );

        confirmEmbed.addFields(
            { name: `✧ Prize`, value: prize, inline: true },
            { name: `✧ Duration`, value: `${duration} minutes`, inline: true },
            { name: `✧ Winners`, value: `${winners}`, inline: true }
        );

        await interaction.editReply({ embeds: [confirmEmbed] });
    },

    async endGiveaway(interaction, database) {
        // Check if command is used in a guild
        if (!interaction.guild) {
            return interaction.editReply({
                content: '✗ This command can only be used in servers, not in DMs.',
                flags: 64
            });
        }

        // Check if member exists and has permissions
        if (!interaction.member || !interaction.member.permissions.has(PermissionFlagsBits.ManageMessages)) {
            return interaction.editReply({
                content: '❌ You need Manage Messages permission to end giveaways.',
                flags: 64
            });
        }

        const messageId = interaction.options.getString('message_id');
        const serverConfig = database.getServerConfig(interaction.guild.id);
        const giveaways = serverConfig.giveaways || [];
        const giveaway = giveaways.find(g => g.messageId === messageId && !g.ended);

        if (!giveaway) {
            return interaction.editReply({
                content: '❌ Giveaway not found or already ended.',
                flags: 64
            });
        }

        await this.endGiveawayManual(interaction, giveaway, database);
    },

    async endGiveawayManual(interaction, giveaway, database) {
        try {
            const channel = await interaction.client.channels.fetch(giveaway.channelId);
            const message = await channel.messages.fetch(giveaway.messageId);

            await this.processGiveawayEnd(giveaway, message, database, interaction.client);

            await interaction.editReply({
                content: '✅ Giveaway ended successfully!',
                flags: 64
            });

        } catch (error) {
            console.error('Error ending giveaway:', error);
            await interaction.editReply({
                content: '❌ Error ending giveaway. Message may have been deleted.',
                flags: 64
            });
        }
    },

    async endGiveawayAuto(client, giveaway, database) {
        try {
            const channel = await client.channels.fetch(giveaway.channelId);
            const message = await channel.messages.fetch(giveaway.messageId);

            await this.processGiveawayEnd(giveaway, message, database, client);

        } catch (error) {
            console.error('Error auto-ending giveaway:', error);
        }
    },

    async processGiveawayEnd(giveaway, message, database, client) {
        giveaway.ended = true;
        giveaway.endedAt = Date.now();

        // Select winners
        const winners = this.selectWinners(giveaway.entries, giveaway.winners);
        giveaway.winnerIds = winners.map(w => w.id);

        // Update database
        const serverConfig = database.getServerConfig(giveaway.guildId);
        const giveaways = serverConfig.giveaways || [];
        const giveawayIndex = giveaways.findIndex(g => g.messageId === giveaway.messageId);
        if (giveawayIndex !== -1) {
            giveaways[giveawayIndex] = giveaway;
            database.updateServerConfig(giveaway.guildId, { giveaways });
        }

        // Create results embed
        const embed = PremiumUI.createPremiumEmbed({
            title: `✧ GIVEAWAY ENDED!`,
            description: PremiumUI.createGradientDescription(giveaway.prize),
            color: config.colors.success
        });

        if (winners.length > 0) {
            const winnerMentions = winners.map(w => `<@${w.id}>`).join(', ');
            embed.addFields(
                { name: `✧ Winner${winners.length > 1 ? 's' : ''}`, value: winnerMentions, inline: false },
                { name: `⭐ Total Entries`, value: `${giveaway.entries.length}`, inline: true },
                { name: `✨ Hosted by`, value: `<@${giveaway.hostId}>`, inline: true }
            );
        } else {
            embed.addFields(
                { name: `⚠️ No Winners`, value: 'Not enough entries to determine winners.', inline: false }
            );
        }

        await message.edit({
            embeds: [embed],
            components: []
        });

        // Announce winners
        if (winners.length > 0) {
            const winnerAnnouncement = `✧ Congratulations ${winners.map(w => `<@${w.id}>`).join(', ')}! You won **${giveaway.prize}**!`;
            
            await message.channel.send({
                content: winnerAnnouncement,
                reply: { messageReference: message.id, failIfNotExists: false }
            });

            // DM winners with premium styling
            for (const winner of winners) {
                try {
                    const user = await client.users.fetch(winner.id);
                    const dmEmbed = PremiumUI.createPremiumDMEmbed({
                        title: `✧ Giveaway Winner!`,
                        message: `Congratulations! You won **${giveaway.prize}** in our magical giveaway!`,
                        authorName: `Victory from ${message.guild.name}`,
                        authorIcon: message.guild.iconURL({ dynamic: true }) || client.user.displayAvatarURL({ dynamic: true }),
                        thumbnail: client.user.displayAvatarURL({ dynamic: true, size: 256 }),
                        footerText: `Delivered by Lunar Ophelia`,
                        fields: [
                            {
                                name: `𖹭 Prize Won`,
                                value: `🌹 **${giveaway.prize}**`,
                                inline: false
                            },
                            {
                                name: ` From Server`,
                                value: `💎 **${message.guild.name}**`,
                                inline: true
                            },
                            {
                                name: `🕐 Won At`,
                                value: `✧ <t:${Math.floor(Date.now()/1000)}:R>`,
                                inline: true
                            }
                        ]
                    });
                    
                    await user.send({ embeds: [dmEmbed] });
                } catch (error) {
                    // User might have DMs disabled
                }
            }
        }
    },

    selectWinners(entries, winnerCount) {
        if (entries.length === 0) return [];
        
        const shuffled = [...entries].sort(() => 0.5 - Math.random());
        return shuffled.slice(0, Math.min(winnerCount, entries.length));
    },

    async rerollGiveaway(interaction, database) {
        // Check if command is used in a guild
        if (!interaction.guild) {
            return interaction.editReply({
                content: '✗ This command can only be used in servers, not in DMs.',
                flags: 64
            });
        }

        // Check if member exists and has permissions
        if (!interaction.member || !interaction.member.permissions.has(PermissionFlagsBits.ManageMessages)) {
            return interaction.editReply({
                content: '❌ You need Manage Messages permission to reroll giveaways.',
                flags: 64
            });
        }

        const messageId = interaction.options.getString('message_id');
        const serverConfig = database.getServerConfig(interaction.guild.id);
        const giveaways = serverConfig.giveaways || [];
        const giveaway = giveaways.find(g => g.messageId === messageId && g.ended);

        if (!giveaway) {
            return interaction.editReply({
                content: '❌ Giveaway not found or not ended yet.',
                flags: 64
            });
        }

        if (giveaway.entries.length === 0) {
            return interaction.editReply({
                content: '❌ Cannot reroll - no entries found.',
                flags: 64
            });
        }

        // Select new winners
        const newWinners = this.selectWinners(giveaway.entries, giveaway.winners);
        giveaway.winnerIds = newWinners.map(w => w.id);

        // Update database
        const giveawayIndex = giveaways.findIndex(g => g.messageId === messageId);
        giveaways[giveawayIndex] = giveaway;
        database.updateServerConfig(interaction.guild.id, { giveaways });

        const embed = PremiumUI.createSuccessEmbed(
            'Giveaway Rerolled!',
            `New winner${newWinners.length > 1 ? 's' : ''} selected for **${giveaway.prize}**`
        );

        const winnerMentions = newWinners.map(w => `<@${w.id}>`).join(', ');
        embed.addFields(
            { name: `👑 New Winner${newWinners.length > 1 ? 's' : ''}`, value: winnerMentions, inline: false }
        );

        await interaction.editReply({ embeds: [embed] });
    },

    async listGiveaways(interaction, database) {
        const serverConfig = database.getServerConfig(interaction.guild.id);
        const giveaways = serverConfig.giveaways || [];
        const activeGiveaways = giveaways.filter(g => !g.ended);

        const embed = PremiumUI.createPremiumEmbed({
            title: `✧ Active Giveaways`,
            description: PremiumUI.createGradientDescription(`Found ${activeGiveaways.length} active giveaway${activeGiveaways.length !== 1 ? 's' : ''}`),
            color: config.colors.primary
        });

        if (activeGiveaways.length === 0) {
            embed.addFields(
                { name: `⚠️ No Active Giveaways`, value: 'Use `/giveaway create` to start one!', inline: false }
            );
        } else {
            activeGiveaways.forEach((giveaway, index) => {
                const timeLeft = Math.max(0, Math.floor((giveaway.endTime - Date.now()) / 60000));
                embed.addFields({
                    name: `${index + 1}. ${giveaway.prize}`,
                    value: `**Channel:** <#${giveaway.channelId}>\n**Ends:** <t:${Math.floor(giveaway.endTime / 1000)}:R>\n**Entries:** ${giveaway.entries.length}`,
                    inline: true
                });
            });
        }

        await interaction.editReply({ embeds: [embed] });
    }
};