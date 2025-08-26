const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { checkPermissions } = require('../utils/permissions');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('warnings')
        .setDescription('View warnings for a user')
        .addUserOption(option =>
            option.setName('user')
                .setDescription('The user to check warnings for')
                .setRequired(true)),

    async execute(interaction, client, database, logger) {
        const member = interaction.member;

        if (!checkPermissions(member, PermissionFlagsBits.ModerateMembers)) {
            return interaction.reply({ 
                content: '❌ You don\'t have permission to view warnings.', 
                flags: 64
            });
        }

        await interaction.deferReply();

        const target = interaction.options.getUser('user');
        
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

            // Performance optimization: Async database call with error handling
            const warnings = await Promise.resolve(
                database.getUserWarnings(interaction.guild.id, target.id)
            ).catch(error => {
                console.error('[WARNINGS] Database error:', error);
                return []; // Fallback to empty array
            });

            const embed = PremiumUI.createInfoEmbed(
                `Warnings for ${target.tag}`,
                warnings.length === 0 ? 'No warnings found.' : ''
            );

            warnings.slice(0, 10).forEach((warning, index) => {
                embed.addFields({
                    name: `Warning ${index + 1}`,
                    value: `**Reason:** ${warning.reason}\n**Date:** <t:${Math.floor(warning.timestamp / 1000)}:F>\n**Moderator:** <@${warning.moderatorId}>`,
                    inline: false
                });
            });

            if (warnings.length > 10) {
                embed.setFooter({ text: `Showing 10 of ${warnings.length} warnings` });
            }

            await interaction.editReply({ embeds: [embed] });
        } catch (error) {
            console.error('Error in warnings command:', error);
            await interaction.editReply({ 
                content: '❌ An error occurred while retrieving warnings.' 
            });
        }
    }
};