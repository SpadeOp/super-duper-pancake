const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { checkPermissions } = require('../utils/permissions');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('untimeout')
        .setDescription('Remove timeout from a member')
        .addUserOption(option =>
            option.setName('user')
                .setDescription('The user to remove timeout from')
                .setRequired(true))
        .addStringOption(option =>
            option.setName('reason')
                .setDescription('Reason for removing the timeout')),

    async execute(interaction, client, database, logger) {
        const member = interaction.member;

        if (!checkPermissions(member, PermissionFlagsBits.ModerateMembers)) {
            return interaction.reply({ 
                content: '❌ You don\'t have permission to remove timeouts.', 
                flags: 64 
            });
        }

        await interaction.deferReply();

        const target = interaction.options.getUser('user');
        const reason = interaction.options.getString('reason') || 'No reason provided';

        try {
            const targetMember = await interaction.guild.members.fetch(target.id).catch(error => {
                if (error.code === 10007) {
                    throw new Error('USER_NOT_IN_SERVER');
                }
                throw error;
            });
            
            // Check if user is actually timed out
            if (!targetMember.isCommunicationDisabled()) {
                return interaction.editReply({
                    content: '❌ This user is not currently timed out!'
                });
            }
            
            await targetMember.timeout(null, reason);
            
            logger.logModerationAction(interaction.guild.id, {
                action: 'untimeout',
                moderator: interaction.user,
                target,
                reason
            });

            const embed = PremiumUI.createSuccessEmbed(
                'Timeout Removed',
                `Successfully removed timeout from ${target.tag}`
            );
            
            embed.addFields(
                { name: 'User', value: `${target.tag} (${target.id})`, inline: true },
                { name: 'Moderator', value: interaction.user.tag, inline: true },
                { name: 'Reason', value: reason, inline: false }
            );

            await interaction.editReply({ embeds: [embed] });
        } catch (error) {
            console.error('Error removing timeout:', error);
            
            let errorMessage = '❌ Failed to remove timeout from the user.';
            if (error.message === 'USER_NOT_IN_SERVER') {
                errorMessage = '❌ This user is not in the server anymore!';
            }
            
            try {
                if (interaction.deferred && !interaction.replied) {
                    await interaction.editReply({ content: errorMessage });
                } else if (!interaction.replied) {
                    await interaction.editReply({ content: errorMessage });
                }
            } catch (replyError) {
                console.error('Failed to send error reply:', replyError);
            }
        }
    }
};