const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { checkPermissions } = require('../utils/permissions');
const InteractionHelper = require('../utils/interactionHelper');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('ban')
        .setDescription('Ban a member from the server')
        .addUserOption(option =>
            option.setName('user')
                .setDescription('The user to ban')
                .setRequired(true))
        .addStringOption(option =>
            option.setName('reason')
                .setDescription('Reason for the ban'))
        .addIntegerOption(option =>
            option.setName('delete_days')
                .setDescription('Days of messages to delete (0-7)')
                .setMaxValue(7)
                .setMinValue(0)),

    async execute(interaction, client, database, logger) {
        const member = interaction.member;

        if (!checkPermissions(member, PermissionFlagsBits.BanMembers)) {
            return InteractionHelper.safeReply(interaction, { 
                content: '❌ You don\'t have permission to ban members.', 
                flags: 64
            }, 'ban');
        }

        try {
            await interaction.deferReply();
        } catch (error) {
            if (error.code === 10062) {
                console.log('[BAN] Interaction expired during defer');
                return;
            }
            throw error;
        }

        const target = interaction.options.getUser('user');
        const reason = interaction.options.getString('reason') || 'No reason provided';
        const deleteDays = interaction.options.getInteger('delete_days') || 0;

        try {
            // Execute ban and logging in parallel for better performance
            const [banResult] = await Promise.all([
                interaction.guild.bans.create(target.id, {
                    reason,
                    deleteMessageSeconds: deleteDays * 24 * 60 * 60 // Convert days to seconds
                }),
                logger.logModerationAction(interaction.guild.id, {
                    action: 'ban',
                    moderator: interaction.user,
                    target,
                    reason,
                    deleteDays
                })
            ]);

            const cleanupMessages = [
                `✨ Deep cleaning in progress... ${target.tag} has been permanently removed.`,
                `🛡️ System security update complete. ${target.tag} has been banned.`,
                `♡ Server protection activated... ${target.tag} has been removed permanently.`,
                `✧ Major cleanup complete... ${target.tag} has been banned from the server.`,
                `🌹 Keeping our community safe... ${target.tag} has been permanently removed.`,
                `✨ Thorough cleaning! ${target.tag} has been banned from the server.`,
                `➡️ Security maintenance... ${target.tag} has been permanently disconnected.`
            ];
            
            const randomMessage = cleanupMessages[Math.floor(Math.random() * cleanupMessages.length)];

            const embed = PremiumUI.createSuccessEmbed(
                'Deep System Cleaning',
                randomMessage
            );

            embed.addFields(
                { 
                    name: `✧ Username`, 
                    value: `\`\`\`fix\n${target.tag}\`\`\``, 
                    inline: true 
                },
                { 
                    name: `🔢 User ID`, 
                    value: `\`\`\`yaml\n${target.id}\`\`\``, 
                    inline: true 
                },
                { 
                    name: `✧ Messages Deleted`, 
                    value: `\`\`\`diff\n${deleteDays} days\`\`\``, 
                    inline: true 
                },
                { 
                    name: `✧ Status`, 
                    value: `\`\`\`diff\n+ Permanently Banned\`\`\``, 
                    inline: true 
                },
                { 
                    name: `🌐 Ban Type`, 
                    value: `\`\`\`yaml\nServer-wide Ban\`\`\``, 
                    inline: true 
                },
                { 
                    name: `⏰ Applied`, 
                    value: `\`\`\`fix\n${new Date().toLocaleString()}\`\`\``, 
                    inline: true 
                },
                { 
                    name: `⭐ Reason`, 
                    value: `\`\`\`${reason}\`\`\``, 
                    inline: false 
                }
            );

            await interaction.editReply({ embeds: [embed] });
        } catch (error) {
            console.error('Error banning user:', error);
            try {
                if (interaction.deferred && !interaction.replied) {
                    await interaction.editReply({ content: '❌ Failed to ban the user.' });
                }
            } catch (replyError) {
                if (replyError.code !== 10062 && replyError.code !== 40060) {
                    console.error('Failed to send error reply:', replyError.message);
                }
            }
        }
    }
};