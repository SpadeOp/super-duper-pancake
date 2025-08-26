const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { checkPermissions } = require('../utils/permissions');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('dm')
        .setDescription('Send a direct message to a user')
        .addUserOption(option =>
            option.setName('user')
                .setDescription('The user to send the message to')
                .setRequired(true))
        .addStringOption(option =>
            option.setName('message')
                .setDescription('The message to send')
                .setRequired(true))
        .addBooleanOption(option =>
            option.setName('embed')
                .setDescription('Send as a premium floral embed?')
                .setRequired(false))
        .addStringOption(option =>
            option.setName('title')
                .setDescription('Title for embed (only if embed is true)')
                .setRequired(false)),

    async execute(interaction, client, database, logger) {
        try {
            // Defer reply immediately to prevent timeout
            await interaction.deferReply({ flags: 64 });
            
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

            const member = interaction.member;

            // Check if user has administrator permission
            if (!checkPermissions(member, PermissionFlagsBits.Administrator)) {
                return interaction.editReply({ 
                    content: '❌ Only administrators can use this command.'
                });
            }

            const targetUser = interaction.options.getUser('user');
            const message = interaction.options.getString('message');
            const useEmbed = interaction.options.getBoolean('embed') ?? true; // Default to true for premium styling
            const embedTitle = interaction.options.getString('title') || `Enchanted Message`;

            // Validate inputs
            if (!message || message.length < 1) {
                return interaction.editReply({
                    content: '❌ Message cannot be empty!'
                });
            }

            if (message.length > 2000) {
                return interaction.editReply({
                    content: '❌ Message is too long! Maximum 2000 characters.'
                });
            }

            // Check if target user is a bot
            if (targetUser.bot) {
                return interaction.editReply({
                    content: '❌ You cannot send DMs to bots!'
                });
            }

            // Check if target user is the command user
            if (targetUser.id === interaction.user.id) {
                return interaction.editReply({
                    content: '❌ You cannot send a DM to yourself!'
                });
            }

            let sentMessage;
            
            if (useEmbed) {
                // Create enhanced premium floral DM embed using new styling system
                const embed = PremiumUI.createPremiumDMEmbed({
                    title: embedTitle,
                    message: `\"${message}\"`,
                    authorName: `Message from ${interaction.guild.name}`,
                    authorIcon: interaction.guild.iconURL({ dynamic: true }) || client.user.displayAvatarURL({ dynamic: true }),
                    thumbnail: client.user.displayAvatarURL({ dynamic: true, size: 256 }),
                    footerText: `Delivered by ${interaction.user.username}`,
                    fields: [
                        {
                            name: `From Server`,
                            value: `**${interaction.guild.name}**`,
                            inline: true
                        },
                        {
                            name: `Delivered`,
                            value: `<t:${Math.floor(Date.now()/1000)}:R>`,
                            inline: true
                        }
                    ]
                });

                sentMessage = await targetUser.send({ embeds: [embed] });
            } else {
                // Enhanced premium text message using new styling system
                const premiumTextMessage = PremiumUI.createPremiumTextDM(
                    interaction.guild.name,
                    message,
                    interaction.user.username,
                    'message'
                );
                
                sentMessage = await targetUser.send(premiumTextMessage);
            }

            // Log the action
            logger.logModerationAction(interaction.guild.id, {
                action: 'dm_command',
                moderator: interaction.user,
                target: targetUser,
                reason: `DM sent to ${targetUser.tag}`,
                messageContent: message.substring(0, 100) + (message.length > 100 ? '...' : '')
            });

            // Log the outgoing DM to DM logs system
            const dmLog = {
                userId: targetUser.id,
                userTag: targetUser.tag,
                username: targetUser.username,
                content: message,
                timestamp: new Date().toISOString(),
                direction: 'outgoing', // Bot -> User
                attachments: [], // DM command doesn't support attachments
                embeds: useEmbed,
                messageId: sentMessage.id,
                sentBy: interaction.user.tag,
                sentFrom: interaction.guild.name
            };
            database.logDM(dmLog);

            // Premium success response
            const successEmbed = PremiumUI.createSuccessEmbed(
                'Message Delivered!',
                PremiumUI.createGradientDescription(`Your message has been successfully delivered to ${targetUser.username}!`),
                {
                    client: client,
                    thumbnail: client.user.displayAvatarURL({ dynamic: true, size: 256 })
                }
            );

            successEmbed.addFields(
                {
                    name: `Recipient`,
                    value: `${targetUser.toString()}`,
                    inline: true
                },
                {
                    name: `Type`,
                    value: `${useEmbed ? 'Embed' : 'Text'}`,
                    inline: true
                },
                {
                    name: `Length`,
                    value: `${message.length} chars`,
                    inline: true
                },
                {
                    name: `Status`,
                    value: `✅ Successfully delivered`,
                    inline: false
                }
            );

            await interaction.editReply({ embeds: [successEmbed] });

        } catch (error) {
            console.error('Error in dm command:', error);
            
            let errorMessage = '❌ Failed to send DM.';
            
            // Handle specific errors
            if (error.code === 50007) {
                errorMessage = '❌ Cannot send DM to this user. They may have DMs disabled or have blocked the bot.';
            } else if (error.code === 10013) {
                errorMessage = '❌ User not found.';
            }
            
            try {
                if (interaction.deferred && !interaction.replied) {
                    await interaction.editReply({ content: errorMessage });
                } else if (!interaction.replied) {
                    await interaction.editReply({ content: errorMessage });
                }
            } catch (replyError) {
                console.error('Failed to send command error response - interaction may have expired');
            }
        }
    }
};