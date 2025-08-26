const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('afk')
        .setDescription('Set yourself as AFK or remove AFK status')
        .addSubcommand(subcommand =>
            subcommand
                .setName('set')
                .setDescription('Set yourself as AFK')
                .addStringOption(option =>
                    option.setName('reason')
                        .setDescription('Reason for being AFK')
                        .setMaxLength(200)
                        .setRequired(false)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('remove')
                .setDescription('Remove your AFK status'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('list')
                .setDescription('List all AFK users in the server')),

    async execute(interaction, client, database, logger) {
        await interaction.deferReply();
        
        const subcommand = interaction.options.getSubcommand();
        const guildId = interaction.guild.id;
        const userId = interaction.user.id;

        switch (subcommand) {
            case 'set':
                await this.handleSetAFK(interaction, database, guildId, userId);
                break;
            case 'remove':
                await this.handleRemoveAFK(interaction, database, guildId, userId);
                break;
            case 'list':
                await this.handleListAFK(interaction, database, guildId);
                break;
        }
    },

    async handleSetAFK(interaction, database, guildId, userId) {
        const reason = interaction.options.getString('reason') || 'No reason provided';
        
        const afkData = {
            userId: userId,
            guildId: guildId,
            reason: reason,
            timestamp: Date.now(),
            mentions: 0
        };

        database.setUserAFK(guildId, userId, afkData);

        // Try to add [AFK] prefix to nickname
        try {
            const member = interaction.member;
            const currentNickname = member.nickname || member.user.username;
            
            if (!currentNickname.startsWith('[AFK]')) {
                const newNickname = `[AFK] ${currentNickname}`;
                if (newNickname.length <= 32) { // Discord nickname limit
                    await member.setNickname(newNickname, 'User set as AFK');
                }
            }
        } catch (error) {
            // Silently handle nickname update failure
        }

        const embed = PremiumUI.createSuccessEmbed(
            'AFK Status Set',
            `${interaction.user.toString()} is now AFK!`
        );
        
        embed.addFields(
            { name: 'Reason', value: reason, inline: false },
            { name: 'Since', value: `<t:${Math.floor(Date.now() / 1000)}:R>`, inline: true }
        );
        
        embed.setThumbnail(interaction.user.displayAvatarURL({ dynamic: true }));
        embed.setFooter({ text: 'I\'ll notify people who mention you that you\'re away' });

        await interaction.editReply({ embeds: [embed] });
    },

    async handleRemoveAFK(interaction, database, guildId, userId) {
        const afkStatus = database.getUserAFK(guildId, userId);
        
        if (!afkStatus) {
            return interaction.editReply({
                content: '❌ You are not currently AFK.'
            });
        }

        database.removeUserAFK(guildId, userId);

        // Try to remove [AFK] prefix from nickname
        try {
            const member = interaction.member;
            const currentNickname = member.nickname;
            
            if (currentNickname && currentNickname.startsWith('[AFK]')) {
                const newNickname = currentNickname.replace('[AFK] ', '').trim();
                await member.setNickname(newNickname || null, 'User no longer AFK');
            }
        } catch (error) {
            // Silently handle nickname update failure
        }

        const afkDuration = Date.now() - afkStatus.timestamp;
        const durationText = this.formatDuration(afkDuration);

        const embed = PremiumUI.createSuccessEmbed(
            'Welcome Back!',
            `${interaction.user.toString()} is no longer AFK`
        );
        
        embed.addFields(
            { name: 'AFK Duration', value: durationText, inline: true },
            { name: 'Mentions Received', value: afkStatus.mentions.toString(), inline: true },
            { name: 'Previous Reason', value: afkStatus.reason, inline: false }
        );
        
        embed.setThumbnail(interaction.user.displayAvatarURL({ dynamic: true }));

        await interaction.editReply({ embeds: [embed] });
    },

    async handleListAFK(interaction, database, guildId) {
        const afkUsers = database.getAllAFKUsers(guildId);
        
        if (afkUsers.length === 0) {
            return interaction.editReply({
                content: '✅ No one is currently AFK in this server.'
            });
        }

        let description = '';
        for (const afkUser of afkUsers.slice(0, 15)) { // Limit to 15 users
            try {
                const user = await interaction.client.users.fetch(afkUser.userId);
                const duration = this.formatDuration(Date.now() - afkUser.timestamp);
                description += `😴 **${user.username}** - AFK for ${duration}\n`;
                description += `└ *${afkUser.reason}*\n\n`;
            } catch (error) {
                description += `😴 **Unknown User** - AFK for ${this.formatDuration(Date.now() - afkUser.timestamp)}\n\n`;
            }
        }

        const embed = PremiumUI.createInfoEmbed(
            'AFK Users List',
            description || 'No AFK users found'
        );
        
        embed.setFooter({ text: `${afkUsers.length} total AFK user${afkUsers.length === 1 ? '' : 's'}` });

        await interaction.editReply({ embeds: [embed] });
    },

    formatDuration(milliseconds) {
        const seconds = Math.floor(milliseconds / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        const days = Math.floor(hours / 24);

        if (days > 0) return `${days}d ${hours % 24}h`;
        if (hours > 0) return `${hours}h ${minutes % 60}m`;
        if (minutes > 0) return `${minutes}m`;
        return `${seconds}s`;
    },

    // Function to handle AFK mentions in messageCreate event
    async handleAFKMention(message, database) {
        if (message.author.bot || !message.guild) return;

        const guildId = message.guild.id;
        const mentions = message.mentions.users;
        
        // Check if the message author is AFK and remove their status
        const authorAFK = database.getUserAFK(guildId, message.author.id);
        if (authorAFK) {
            database.removeUserAFK(guildId, message.author.id);
            
            // Try to remove [AFK] from nickname
            try {
                const member = message.member;
                const currentNickname = member.nickname;
                
                if (currentNickname && currentNickname.startsWith('[AFK]')) {
                    const newNickname = currentNickname.replace('[AFK] ', '').trim();
                    await member.setNickname(newNickname || null, 'User no longer AFK');
                }
            } catch (error) {
                // Silently handle nickname update failure
            }

            const durationText = this.formatDuration(Date.now() - authorAFK.timestamp);
            
            const welcomeBackEmbed = new EmbedBuilder()
                .setColor(config.colors.success)
                .setTitle('✅ Welcome Back!')
                .setDescription(`${message.author.toString()} is no longer AFK`)
                .addFields(
                    { name: '⏱️ AFK Duration', value: durationText, inline: true },
                    { name: '📞 Mentions Received', value: authorAFK.mentions.toString(), inline: true }
                )
                .setTimestamp();

            await message.reply({ embeds: [welcomeBackEmbed] });
        }

        // Check for AFK users being mentioned
        const afkMentions = [];
        for (const [userId, user] of mentions) {
            if (userId === message.author.id) continue; // Skip self mentions
            
            const afkStatus = database.getUserAFK(guildId, userId);
            if (afkStatus) {
                afkMentions.push({ user, afkStatus });
                
                // Increment mention count
                afkStatus.mentions++;
                database.setUserAFK(guildId, userId, afkStatus);
            }
        }

        if (afkMentions.length > 0) {
            let afkResponse = '';
            for (const { user, afkStatus } of afkMentions) {
                const duration = this.formatDuration(Date.now() - afkStatus.timestamp);
                afkResponse += `😴 **${user.username}** is AFK (${duration})\n`;
                afkResponse += `└ *${afkStatus.reason}*\n\n`;
            }

            const afkEmbed = new EmbedBuilder()
                .setColor(config.colors.info)
                .setTitle('😴 AFK Users Mentioned')
                .setDescription(afkResponse)
                .setFooter({ text: 'They\'ll be notified when they return' })
                .setTimestamp();

            await message.reply({ embeds: [afkEmbed] });
        }
    }
};