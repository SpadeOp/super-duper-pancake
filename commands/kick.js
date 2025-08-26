const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { checkPermissions } = require('../utils/permissions');
const InteractionHelper = require('../utils/interactionHelper');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('kick')
        .setDescription('Kick a member from the server')
        .addUserOption(option =>
            option.setName('user')
                .setDescription('The user to kick')
                .setRequired(true))
        .addStringOption(option =>
            option.setName('reason')
                .setDescription('Reason for the kick')),

    async execute(interaction, client, database, logger) {
        const member = interaction.member;

        if (!checkPermissions(member, PermissionFlagsBits.KickMembers)) {
            return InteractionHelper.safeReply(interaction, { 
                content: '❌ You don\'t have permission to kick members.', 
                flags: 64
            }, 'kick');
        }

        try {
            await interaction.deferReply();
        } catch (error) {
            if (error.code === 10062) {
                console.log('[KICK] Interaction expired during defer');
                return;
            }
            throw error;
        }

        const target = interaction.options.getUser('user');
        const reason = interaction.options.getString('reason') || 'No reason provided';

        try {
            const targetMember = await interaction.guild.members.fetch(target.id).catch(error => {
                if (error.code === 10007) {
                    throw new Error('USER_NOT_IN_SERVER');
                }
                throw error;
            });
            
            // Performance optimization: Execute kick and logging in parallel
            const [kickResult] = await Promise.all([
                targetMember.kick(reason),
                logger.logModerationAction(interaction.guild.id, {
                    action: 'kick',
                    moderator: interaction.user,
                    target,
                    reason
                })
            ]);

            const cleanupMessages = [
                `✨ Cleaning up bugs... ${target.tag} has been removed from the server.`,
                `🛡️ System maintenance complete. ${target.tag} has been disconnected.`,
                `♡ Server optimization in progress... ${target.tag} has been removed.`,
                `✧ Tidying up the community... ${target.tag} has been kicked.`,
                `🌹 Keeping things fresh... ${target.tag} has been removed from the server.`,
                `✨ Spring cleaning! ${target.tag} has been kicked from the server.`,
                `➡️ Routine maintenance... ${target.tag} has been disconnected.`
            ];
            
            const randomMessage = cleanupMessages[Math.floor(Math.random() * cleanupMessages.length)];

            const embed = PremiumUI.createSuccessEmbed(
                'Cleaning Up Bugs',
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
                    name: `✧ Status`, 
                    value: `\`\`\`diff\n+ Successfully Removed\`\`\``, 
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
            console.error('Error kicking user:', error);
            
            let errorMessage = '❌ Failed to kick the user. They may have higher permissions.';
            if (error.message === 'USER_NOT_IN_SERVER') {
                errorMessage = '❌ This user is not in the server anymore!';
            }
            
            try {
                if (interaction.deferred && !interaction.replied) {
                    await interaction.editReply({ content: errorMessage });
                }
            } catch (replyError) {
                if (replyError.code !== 10062 && replyError.code !== 40060) {
                    console.error('Failed to send error reply:', replyError.message);
                }
            }
        }
    }
};