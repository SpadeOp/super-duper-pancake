const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('userinfo')
        .setDescription('Get detailed information about a user')
        .addUserOption(option =>
            option.setName('user')
                .setDescription('User to get info about (defaults to you)')
                .setRequired(false)),

    async execute(interaction, client, database, logger) {
        const targetUser = interaction.options.getUser('user') || interaction.user;
        const targetMember = await interaction.guild.members.fetch(targetUser.id).catch(() => null);

        if (!targetMember) {
            return interaction.editReply({
                content: '❌ User not found in this server.',
                flags: 64
            });
        }

        // Defer reply with timeout handling
        try {
            await interaction.deferReply();
        } catch (error) {
            if (error.code === 10062) {
                console.log('[USERINFO] Interaction expired during defer');
                return;
            }
            throw error;
        }

        // Get user data from database in parallel for better performance with error handling
        let warnings = [];
        let punishments = [];
        
        try {
            if (!database) {
                console.error('[USERINFO] Database not available');
                warnings = [];
                punishments = [];
            } else if (!database.dataLoaded) {
                console.warn('[USERINFO] Database not loaded, using empty data');
                warnings = [];
                punishments = [];
            } else {
                [warnings, punishments] = await Promise.all([
                    database.getUserWarnings(interaction.guild.id, targetUser.id),
                    database.getUserPunishments(interaction.guild.id, targetUser.id)
                ]);
            }
        } catch (error) {
            console.error('[USERINFO] Database error:', error);
            // Fallback to empty arrays if database fails
            warnings = [];
            punishments = [];
        }
        
        // Calculate user stats efficiently
        const totalWarnings = warnings.length;
        const now = Date.now();
        const activePunishments = punishments.filter(p => !p.expired && p.expires > now).length;
        
        // Optimized join position calculation - avoid sorting the entire cache
        let joinPosition = 1;
        const targetJoinTime = targetMember.joinedTimestamp;
        for (const member of interaction.guild.members.cache.values()) {
            if (member.joinedTimestamp < targetJoinTime) {
                joinPosition++;
            }
        }

        // Get permissions
        const keyPermissions = [
            'Administrator', 'ManageGuild', 'ManageRoles', 'ManageChannels', 
            'KickMembers', 'BanMembers', 'ManageMessages', 'MentionEveryone'
        ];
        const { checkPermissions } = require('../utils/permissions');
        const userPermissions = keyPermissions.filter(perm => 
            checkPermissions(targetMember, PermissionFlagsBits[perm])
        );

        const statusEmoji = {
            'online': '🟢',
            'idle': '🟡', 
            'dnd': '🔴',
            'offline': '⚫'
        };

        const embed = PremiumUI.createPremiumEmbedWithBot(client, {
            title: `${statusEmoji[targetMember.presence?.status] || '⚫'} ${targetUser.username}`,
            description: PremiumUI.createGradientDescription(`${targetMember.displayName} • ${targetUser.bot ? `🛡️ Bot Account` : `♡ Human User`}`),
            color: targetMember.displayHexColor || config.colors.primary,
            thumbnail: targetUser.displayAvatarURL({ dynamic: true, size: 256 })
        })
            .addFields(
                { 
                    name: '🆔 **Account Details**', 
                    value: `**ID:** \`${targetUser.id}\`\n**Created:** <t:${Math.floor(targetUser.createdTimestamp / 1000)}:R>\n**Join Position:** #${joinPosition}`, 
                    inline: true 
                },
                { 
                    name: '🏠 **Server Presence**', 
                    value: `**Joined:** <t:${Math.floor(targetMember.joinedTimestamp / 1000)}:R>\n**Nickname:** ${targetMember.nickname || 'None'}\n**Top Role:** ${targetMember.roles.highest.name}`, 
                    inline: true 
                },
                { 
                    name: '⚡ **Live Status**', 
                    value: `**Status:** ${(targetMember.presence?.status || 'offline').toUpperCase()}\n**Activity:** ${targetMember.presence?.activities[0]?.name || 'None'}\n**Platform:** ${targetMember.presence?.clientStatus ? Object.keys(targetMember.presence.clientStatus)[0] : 'Unknown'}`, 
                    inline: true 
                },
                { 
                    name: `🛡️ **Moderation Record**`, 
                    value: totalWarnings > 0 ? `⚠️ **${totalWarnings}** warnings\n❌ **${activePunishments}** active punishments\n🕐 Last: ${warnings.length > 0 ? `<t:${Math.floor(warnings[warnings.length - 1].timestamp / 1000)}:R>` : 'None'}` : `✅ **Clean record**\n⭐ No warnings or punishments`, 
                    inline: false 
                },
                { 
                    name: `୨ৎ **Roles [${targetMember.roles.cache.size - 1}]**`, 
                    value: targetMember.roles.cache.size <= 2 ? 'No additional roles' : `**Highest:** ${targetMember.roles.highest}\n**Count:** ${targetMember.roles.cache.size - 1} roles`, 
                    inline: true 
                }
            )
            .setFooter({ text: 'I\'m Berlin ♡', iconURL: interaction.guild.iconURL() })
            .setTimestamp();

        // Add permissions if user has any key permissions
        if (userPermissions.length > 0) {
            embed.addFields({
                name: '🔑 Key Permissions',
                value: userPermissions.map(p => `• ${p}`).join('\n') || 'None',
                inline: false
            });
        }

        // Add roles if not too many
        if (targetMember.roles.cache.size <= 20) {
            const roles = targetMember.roles.cache
                .filter(role => role.id !== interaction.guild.id)
                .sort((a, b) => b.position - a.position)
                .map(role => role.toString())
                .join(', ');
            
            if (roles.length > 0 && roles.length <= 1000) {
                embed.addFields({
                    name: `୨ৎ Roles [${targetMember.roles.cache.size - 1}]`,
                    value: roles || 'None',
                    inline: false
                });
            }
        }

        await interaction.editReply({ embeds: [embed] });
    }
};