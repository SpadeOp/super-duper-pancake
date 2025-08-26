const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const InteractionHelper = require('../utils/interactionHelper');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('unlock')
        .setDescription('Unlock a specific channel')
        .addChannelOption(option =>
            option.setName('channel')
                .setDescription('Channel to unlock (current channel if not specified)')
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildVoice, ChannelType.GuildForum))
        .addStringOption(option =>
            option.setName('reason')
                .setDescription('Reason for unlocking the channel')
                .setRequired(false))
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),

    async execute(interaction, client, database, logger) {
        // Check if command is used in a guild
        if (!interaction.guild) {
            return InteractionHelper.safeEditReply(interaction, {
                content: '✗ This command can only be used in servers, not in DMs.',
                flags: 64
            }, 'unlock');
        }

        // Check if member exists and has permissions
        if (!interaction.member || !interaction.member.permissions.has(PermissionFlagsBits.ManageChannels)) {
            return InteractionHelper.safeEditReply(interaction, {
                content: '✗ You need Manage Channels permission to unlock channels.',
                flags: 64
            }, 'unlock');
        }

        const targetChannel = interaction.options.getChannel('channel') || interaction.channel;
        const reason = interaction.options.getString('reason') || 'Channel unlocked';

        await interaction.deferReply();

        try {
            // Check if channel is locked
            const everyoneOverwrite = targetChannel.permissionOverwrites.cache.get(interaction.guild.roles.everyone.id);
            const isLocked = everyoneOverwrite && (
                everyoneOverwrite.deny?.has('SendMessages') || 
                everyoneOverwrite.deny?.has('AddReactions') ||
                everyoneOverwrite.deny?.has('Connect')
            );

            if (!isLocked) {
                return InteractionHelper.safeEditReply(interaction, {
                    content: `✗ ${targetChannel.name} is not locked.`
                }, 'unlock');
            }

            // Unlock the channel by removing deny permissions
            const allowPermissions = ['SendMessages', 'AddReactions', 'CreatePublicThreads', 'CreatePrivateThreads'];
            
            if (targetChannel.type === ChannelType.GuildVoice) {
                allowPermissions.push('Connect', 'Speak');
            }

            // Remove the deny permissions by setting them to null
            const clearPermissions = {};
            const permissionsToRemove = ['SendMessages', 'AddReactions', 'CreatePublicThreads', 'CreatePrivateThreads'];
            
            if (targetChannel.type === ChannelType.GuildVoice) {
                permissionsToRemove.push('Connect', 'Speak');
            }
            
            // Set each permission to null to remove the deny
            permissionsToRemove.forEach(perm => {
                clearPermissions[perm] = null;
            });

            await targetChannel.permissionOverwrites.edit(interaction.guild.roles.everyone.id, clearPermissions, `Channel unlocked by ${interaction.user.tag}: ${reason}`);

            // Log the action
            logger.logModerationAction(interaction.guild.id, {
                action: 'channel_unlock',
                moderator: interaction.user,
                target: targetChannel.name,
                reason: reason
            });

            const embed = PremiumUI.createSuccessEmbed(
                'Channel Unlocked',
                `${targetChannel.name} has been unlocked`
            );

            embed.addFields(
                { name: `🛡️ Details`, value: `\`\`\`yaml\nChannel: ${targetChannel.name}\nReason: ${reason}\nUnlocked By: ${interaction.user.tag}\nTime: ${new Date().toLocaleString()}\`\`\``, inline: false }
            );

            await InteractionHelper.safeEditReply(interaction, { embeds: [embed] }, 'unlock');

            // Send unlock notice to the channel if it's not the same as interaction channel
            if (targetChannel.id !== interaction.channel.id && targetChannel.type === ChannelType.GuildText) {
                try {
                    const unlockNotice = PremiumUI.createSuccessEmbed(
                        'Channel Unlocked',
                        'This channel has been unlocked by a moderator'
                    );
                    
                    unlockNotice.addFields(
                        { name: 'Reason', value: reason, inline: true },
                        { name: 'Unlocked By', value: interaction.user.tag, inline: true }
                    );

                    await targetChannel.send({ embeds: [unlockNotice] });
                } catch (error) {
                    // Error sending message
                }
            }

        } catch (error) {
            console.error('Unlock channel error:', error);
            await InteractionHelper.safeEditReply(interaction, {
                content: '✗ Failed to unlock channel. Check bot permissions.'
            }, 'unlock');
        }
    }
};