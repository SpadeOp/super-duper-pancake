const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { checkPermissions } = require('../utils/permissions');
const InteractionHelper = require('../utils/interactionHelper');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('clear')
        .setDescription('Delete multiple messages')
        .addIntegerOption(option =>
            option.setName('amount')
                .setDescription('Number of messages to delete (1-100)')
                .setMaxValue(100)
                .setMinValue(1)
                .setRequired(true))
        .addUserOption(option =>
            option.setName('user')
                .setDescription('Only delete messages from this user')),

    async execute(interaction, client, database, logger) {
        const member = interaction.member;

        if (!checkPermissions(member, PermissionFlagsBits.ManageMessages)) {
            return InteractionHelper.safeReply(interaction, { 
                content: '❌ You don\'t have permission to manage messages.', 
                flags: 64
            }, 'clear');
        }

        const amount = interaction.options.getInteger('amount');
        const targetUser = interaction.options.getUser('user');

        // Check bot permissions first
        if (!interaction.guild.members.me.permissions.has(PermissionFlagsBits.ManageMessages)) {
            return InteractionHelper.safeReply(interaction, { 
                content: '❌ I don\'t have permission to manage messages in this channel.',
                flags: 64
            }, 'clear');
        }

        try {
            try {
                await interaction.deferReply({ flags: 64 });
            } catch (error) {
                if (error.code === 10062) {
                    console.log('[CLEAR] Interaction expired during defer');
                    return;
                }
                throw error;
            }
            
            // Optimized message fetching strategy
            const fetchLimit = Math.min(amount * 1.5, 100); // More precise calculation
            const messages = await interaction.channel.messages.fetch({ 
                limit: fetchLimit,
                cache: false // Don't cache to save memory
            });
            
            // Filter by user if specified and exclude the interaction response
            if (targetUser) {
                messages = messages.filter(msg => msg.author.id === targetUser.id);
            }
            
            // Convert to array, filter out system messages, and limit to requested amount
            let messagesToDelete = Array.from(messages.values())
                .filter(msg => msg.deletable && !msg.system)
                .slice(0, amount);
            
            if (messagesToDelete.length === 0) {
                return interaction.editReply({ 
                    content: '❌ No deletable messages found.'
                });
            }
            
            let deletedCount = 0;
            const twoWeeksAgo = Date.now() - (14 * 24 * 60 * 60 * 1000);
            
            // Separate messages by age
            const recentMessages = messagesToDelete.filter(msg => msg.createdTimestamp > twoWeeksAgo);
            const oldMessages = messagesToDelete.filter(msg => msg.createdTimestamp <= twoWeeksAgo);
            
            // Bulk delete recent messages (under 14 days)
            if (recentMessages.length > 0) {
                try {
                    const bulkDeleted = await interaction.channel.bulkDelete(recentMessages, true);
                    deletedCount += bulkDeleted.size;
                } catch (bulkError) {
                    console.error('Bulk delete failed, trying individually:', bulkError);
                    // Fallback to individual deletion
                    for (const message of recentMessages) {
                        try {
                            if (message.deletable) {
                                await message.delete();
                                deletedCount++;
                                await new Promise(resolve => setTimeout(resolve, 100));
                            }
                        } catch (individualError) {
                            console.error('Individual delete failed:', individualError);
                        }
                    }
                }
            }
            
            // Delete old messages individually
            for (const message of oldMessages) {
                try {
                    if (message.deletable) {
                        await message.delete();
                        deletedCount++;
                        await new Promise(resolve => setTimeout(resolve, 150));
                    }
                } catch (error) {
                    console.error('Error deleting old message:', error);
                }
            }
            
            // Log the action
            logger.logModerationAction(interaction.guild.id, {
                action: 'purge',
                moderator: interaction.user,
                channel: interaction.channel,
                amount: deletedCount,
                targetUser
            });

            // Create success embed
            const embed = PremiumUI.createSuccessEmbed(
                'Messages Cleared',
                `Successfully cleaned up ${PremiumUI.formatNumber(deletedCount)} messages`
            );

            embed.addFields(
                { 
                    name: `✧ Deleted`, 
                    value: `\`\`\`diff\n+ ${PremiumUI.formatNumber(deletedCount)} messages\`\`\``, 
                    inline: true 
                },
                { 
                    name: `⭐ Channel`, 
                    value: `\`\`\`yaml\n${interaction.channel.name}\`\`\``, 
                    inline: true 
                }
            );

            if (targetUser) {
                embed.addFields({ 
                    name: `🛡️ Target User`, 
                    value: `\`\`\`fix\n${targetUser.tag}\`\`\``, 
                    inline: true 
                });
            }

            // Send the response
            await interaction.editReply({ embeds: [embed] });
            
        } catch (error) {
            console.error('Error in clear command:', error);
            
            // Simple error response
            const errorMessage = '❌ An error occurred while clearing messages. The messages may have been partially deleted.';
            
            try {
                if (interaction.deferred && !interaction.replied) {
                    await interaction.editReply({ content: errorMessage });
                }
            } catch (responseError) {
                if (responseError.code !== 10062 && responseError.code !== 40060) {
                    console.error('Could not send error response:', responseError.message);
                }
            }
        }
    }
};