const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { checkPermissions } = require('../utils/permissions');
const InteractionHelper = require('../utils/interactionHelper');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('say')
        .setDescription('Send a message to a specific channel')
        .addChannelOption(option =>
            option.setName('channel')
                .setDescription('The channel to send the message to')
                .setRequired(true))
        .addStringOption(option =>
            option.setName('message')
                .setDescription('The message to send')
                .setRequired(true))
        .addBooleanOption(option =>
            option.setName('embed')
                .setDescription('Send as a beautiful purple embed?')
                .setRequired(false))
        .addStringOption(option =>
            option.setName('title')
                .setDescription('Title for embed (only if embed is true)')
                .setRequired(false)),

    async execute(interaction, client, database, logger) {
        // Prevent duplicate execution
        if (interaction.replied || interaction.deferred) {
            return;
        }
        
        // Implement a simple cooldown to prevent rapid duplicate calls
        const cooldownKey = `say_${interaction.user.id}_${interaction.guild.id}`;
        if (!client.commandCooldowns) client.commandCooldowns = new Map();
        
        const now = Date.now();
        const cooldownAmount = 2000; // 2 second cooldown
        
        if (client.commandCooldowns.has(cooldownKey)) {
            const expirationTime = client.commandCooldowns.get(cooldownKey) + cooldownAmount;
            if (now < expirationTime) {
                const timeLeft = (expirationTime - now) / 1000;
                return InteractionHelper.safeReply(interaction, {
                    content: `⏰ Please wait ${timeLeft.toFixed(1)} more second(s) before using this command again.`,
                    flags: 64
                }, 'say');
            }
        }
        
        client.commandCooldowns.set(cooldownKey, now);
        
        // Clean up old cooldowns every 50 commands
        if (client.commandCooldowns.size > 50) {
            const expiredKeys = [];
            for (const [key, timestamp] of client.commandCooldowns.entries()) {
                if (now - timestamp > cooldownAmount) {
                    expiredKeys.push(key);
                }
            }
            expiredKeys.forEach(key => client.commandCooldowns.delete(key));
        }

        const member = interaction.member;

        // Check if user has administrator permission
        if (!checkPermissions(member, PermissionFlagsBits.Administrator)) {
            return InteractionHelper.safeReply(interaction, { 
                content: '✗ Only administrators can use this command.', 
                flags: 64
            }, 'say');
        }

        if (!await InteractionHelper.safeDefer(interaction, { flags: 64 }, 'say')) {
            return; // Interaction expired
        }

        const targetChannel = interaction.options.getChannel('channel');
        const message = interaction.options.getString('message');
        const useEmbed = interaction.options.getBoolean('embed') || false;
        const embedTitle = interaction.options.getString('title') || '📢 Announcement';

        // Validate inputs
        if (!message || message.length < 1) {
            return interaction.editReply({
                content: '✗ Message cannot be empty!',
                flags: 64
            });
        }

        if (message.length > 2000) {
            return interaction.editReply({
                content: '✗ Message is too long! Maximum 2000 characters.',
                flags: 64
            });
        }

        // Validate embed title length
        if (embedTitle && embedTitle.length > 256) {
            return interaction.editReply({
                content: '✗ Embed title is too long! Maximum 256 characters.',
                flags: 64
            });
        }

        // Check if the target channel is a text channel
        if (!targetChannel.isTextBased()) {
            return interaction.editReply({
                content: '✗ You can only send messages to text channels!',
                flags: 64
            });
        }

        // Check bot permissions in target channel
        const botMember = interaction.guild.members.me;
        if (!targetChannel.permissionsFor(botMember).has([PermissionFlagsBits.SendMessages, PermissionFlagsBits.ViewChannel])) {
            return interaction.editReply({
                content: `✗ I don't have permission to send messages in ${targetChannel}!`,
                flags: 64
            });
        }

        try {
            let sentMessage;
            
            if (useEmbed) {
                const embed = PremiumUI.createPremiumEmbedWithBot(client, {
                    title: embedTitle,
                    description: message,
                    color: config.colors.primary,
                    footer: `Sent by ${interaction.user.username}`,
                    footerIcon: interaction.user.displayAvatarURL({ dynamic: true })
                });

                sentMessage = await targetChannel.send({ embeds: [embed] });
            } else {
                sentMessage = await targetChannel.send(message);
            }

            // Delete the interaction reply to make the command silent
            try {
                await interaction.deleteReply();
            } catch (error) {
                // If delete fails, just ignore - the command still worked
            }

            // Log the action (after successful reply to avoid interaction conflicts)
            try {
                logger.logModerationAction(interaction.guild.id, {
                    action: 'say_command',
                    moderator: interaction.user,
                    target: { id: targetChannel.id, tag: targetChannel.name },
                    reason: `Message sent to #${targetChannel.name}`,
                    messageContent: message.substring(0, 100) + (message.length > 100 ? '...' : '')
                });
            } catch (loggingError) {
                console.error('Say command logging error:', loggingError);
                // Don't throw - interaction already replied successfully
            }

        } catch (error) {
            console.error('Error in say command:', error);
            
            // Clear cooldown on error so user can retry
            const cooldownKey = `say_${interaction.user.id}_${interaction.guild.id}`;
            if (client.commandCooldowns && client.commandCooldowns.has(cooldownKey)) {
                client.commandCooldowns.delete(cooldownKey);
            }
            
            throw error; // Let the interaction handler manage the error response
        }
    }
};