const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { checkPermissions } = require('../utils/permissions');
const InteractionHelper = require('../utils/interactionHelper');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('timeout')
        .setDescription('Timeout a member')
        .addUserOption(option =>
            option.setName('user')
                .setDescription('The user to timeout')
                .setRequired(true))
        .addIntegerOption(option =>
            option.setName('duration')
                .setDescription('Duration in minutes')
                .setRequired(true))
        .addStringOption(option =>
            option.setName('reason')
                .setDescription('Reason for the timeout')),

    async execute(interaction, client, database, logger) {
        const member = interaction.member;

        if (!checkPermissions(member, PermissionFlagsBits.ModerateMembers)) {
            return InteractionHelper.safeReply(interaction, { 
                content: '❌ You don\'t have permission to timeout members.', 
                flags: 64
            }, 'timeout');
        }

        if (!await InteractionHelper.safeDefer(interaction, {}, 'timeout')) {
            return; // Interaction expired
        }

        const target = interaction.options.getUser('user');
        const duration = interaction.options.getInteger('duration');
        const reason = interaction.options.getString('reason') || 'No reason provided';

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

            const targetMember = await interaction.guild.members.fetch(target.id).catch(error => {
                if (error.code === 10007) {
                    throw new Error('USER_NOT_IN_SERVER');
                }
                throw error;
            });
            const timeoutDuration = duration * 60 * 1000; // Convert to milliseconds
            
            const punishment = {
                id: Date.now().toString(),
                type: 'timeout',
                userId: target.id,
                guildId: interaction.guild.id,
                moderatorId: interaction.user.id,
                reason,
                timestamp: Date.now(),
                expires: Date.now() + timeoutDuration,
                expired: false
            };
            
            // Performance optimization: Execute timeout, database write, and logging in parallel with error handling
            const [timeoutResult] = await Promise.all([
                targetMember.timeout(timeoutDuration, reason),
                database.addPunishment(punishment).catch(error => {
                    console.error('[TIMEOUT] Database error adding punishment:', error);
                    throw new Error('Failed to save punishment record');
                }),
                logger.logModerationAction(interaction.guild.id, {
                    action: 'timeout',
                    moderator: interaction.user,
                    target,
                    reason,
                    duration
                }).catch(error => {
                    console.error('[TIMEOUT] Logging error:', error);
                    // Don't throw for logging errors, continue with timeout
                })
            ]);

            const embed = PremiumUI.createSuccessEmbed(
                'Timeout Applied',
                `✧ ${target.tag} has been placed in timeout for ${duration} minutes`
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
                    name: `⏰ Duration`, 
                    value: `\`\`\`fix\n${duration} minutes\`\`\``, 
                    inline: true 
                },
                { 
                    name: `✧ Status`, 
                    value: `\`\`\`diff\n+ Timeout Active\`\`\``, 
                    inline: true 
                },
                { 
                    name: `⌛ Expires`, 
                    value: `\`\`\`yaml\n<t:${Math.floor((Date.now() + duration * 60000) / 1000)}:R>\`\`\``, 
                    inline: true 
                },
                { 
                    name: `🔄 Type`, 
                    value: `\`\`\`fix\nTemporary Timeout\`\`\``, 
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
            console.error('Error timing out user:', error);
            
            let errorMessage = '❌ Failed to timeout the user. They may have higher permissions.';
            if (error.message === 'USER_NOT_IN_SERVER') {
                errorMessage = '❌ This user is not in the server anymore!';
            }
            
            await interaction.editReply({ 
                content: errorMessage, 
                flags: 64 
            });
        }
    }
};