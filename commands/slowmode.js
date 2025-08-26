const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { checkPermissions } = require('../utils/permissions');
const PremiumUI = require('../utils/premiumUI');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('slowmode')
        .setDescription('Set slowmode for a channel')
        .addIntegerOption(option =>
            option.setName('seconds')
                .setDescription('Slowmode duration in seconds (0 to disable)')
                .setMaxValue(21600)
                .setMinValue(0)
                .setRequired(true)),

    async execute(interaction, client, database, logger) {
        const member = interaction.member;

        if (!checkPermissions(member, PermissionFlagsBits.ManageChannels)) {
            return interaction.reply({ 
                content: '❌ You don\'t have permission to manage channels.', 
                flags: 64 
            });
        }

        await interaction.deferReply();

        const seconds = interaction.options.getInteger('seconds');

        try {
            // Execute slowmode setting and logging in parallel for better performance
            const [rateLimitResult] = await Promise.all([
                interaction.channel.setRateLimitPerUser(seconds),
                logger.logModerationAction(interaction.guild.id, {
                    action: 'slowmode',
                    moderator: interaction.user,
                    channel: interaction.channel,
                    duration: seconds
                })
            ]);

            const embed = PremiumUI.createSuccessEmbed(
                'Slowmode Updated',
                `Channel slowmode has been ${seconds === 0 ? 'disabled' : `set to ${seconds} seconds`}.`
            );
            
            embed.addFields(
                { name: 'Channel', value: interaction.channel.toString(), inline: true },
                { name: 'Duration', value: seconds === 0 ? 'Disabled' : `${seconds} seconds`, inline: true }
            );

            await interaction.editReply({ embeds: [embed] });
        } catch (error) {
            console.error('Error setting slowmode:', error);
            try {
                if (interaction.deferred && !interaction.replied) {
                    await interaction.editReply({ content: '❌ Failed to set slowmode.' });
                } else if (!interaction.replied) {
                    await interaction.editReply({ content: '❌ Failed to set slowmode.' });
                }
            } catch (replyError) {
                console.error('Failed to send error reply:', replyError);
            }
        }
    }
};