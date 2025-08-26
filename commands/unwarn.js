const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { checkPermissions } = require('../utils/permissions');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('unwarn')
        .setDescription('Remove the most recent warning from a user')
        .addUserOption(option =>
            option.setName('user')
                .setDescription('The user to remove warning from')
                .setRequired(true)),

    async execute(interaction, client, database, logger) {
        const member = interaction.member;

        if (!checkPermissions(member, PermissionFlagsBits.ModerateMembers)) {
            return interaction.reply({ 
                content: '❌ You don\'t have permission to remove warnings.', 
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

            const userWarnings = await database.getUserWarnings(interaction.guild.id, target.id)
                .catch(error => {
                    console.error('[UNWARN] Database error getting warnings:', error);
                    throw new Error('Database error retrieving warnings');
                });
            
            if (userWarnings.length === 0) {
                return interaction.editReply({ 
                    content: '❌ No warnings found for this user.' 
                });
            }

            // Remove most recent warning
            const mostRecentWarning = userWarnings[userWarnings.length - 1];
            const success = await database.removeWarning(mostRecentWarning.id)
                .catch(error => {
                    console.error('[UNWARN] Database error removing warning:', error);
                    throw new Error('Database error removing warning');
                });
            
            if (success) {
                logger.logModerationAction(interaction.guild.id, {
                    action: 'unwarn',
                    moderator: interaction.user,
                    target: target,
                    removedWarning: mostRecentWarning.reason
                });

                await interaction.editReply(`✅ Successfully removed most recent warning from ${target.tag}.\n**Removed:** ${mostRecentWarning.reason}`);
            } else {
                await interaction.editReply({ 
                    content: '❌ Failed to remove warning.' 
                });
            }
        } catch (error) {
            console.error('Error in unwarn command:', error);
            await interaction.editReply({ 
                content: '❌ An error occurred while removing the warning.' 
            });
        }
    }
};