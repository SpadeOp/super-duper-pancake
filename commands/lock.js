const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const InteractionHelper = require('../utils/interactionHelper');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('lock')
        .setDescription('Lock a specific channel')
        .addChannelOption(option =>
            option.setName('channel')
                .setDescription('Channel to lock (current channel if not specified)')
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildVoice, ChannelType.GuildForum))
        .addStringOption(option =>
            option.setName('reason')
                .setDescription('Reason for locking the channel')
                .setRequired(false))
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),

    async execute(interaction, client, database, logger) {
        // Check if command is used in a guild
        if (!interaction.guild) {
            return InteractionHelper.safeEditReply(interaction, {
                content: '✗ This command can only be used in servers, not in DMs.',
                flags: 64
            }, 'lock');
        }

        // Check if member exists and has permissions
        if (!interaction.member || !interaction.member.permissions.has(PermissionFlagsBits.ManageChannels)) {
            return InteractionHelper.safeEditReply(interaction, {
                content: '✗ You need Manage Channels permission to lock channels.',
                flags: 64
            }, 'lock');
        }

        const targetChannel = interaction.options.getChannel('channel') || interaction.channel;
        const reason = interaction.options.getString('reason') || 'Channel locked';

        await interaction.deferReply();

        try {
            // Check if channel is already locked
            const everyoneOverwrite = targetChannel.permissionOverwrites.cache.get(interaction.guild.roles.everyone.id);
            const isAlreadyLocked = everyoneOverwrite?.deny.has('SendMessages');

            if (isAlreadyLocked) {
                return InteractionHelper.safeEditReply(interaction, {
                    content: `✗ ${targetChannel.name} is already locked.`
                }, 'lock');
            }

            // Lock the channel
            const denyPermissions = ['SendMessages', 'AddReactions', 'CreatePublicThreads', 'CreatePrivateThreads'];
            
            if (targetChannel.type === ChannelType.GuildVoice) {
                denyPermissions.push('Connect', 'Speak');
            }

            await targetChannel.permissionOverwrites.edit(interaction.guild.roles.everyone.id, {
                deny: denyPermissions
            }, `Channel locked by ${interaction.user.tag}: ${reason}`);

            // Log the action
            logger.logModerationAction(interaction.guild.id, {
                action: 'channel_lock',
                moderator: interaction.user,
                target: targetChannel.name,
                reason: reason
            });

            const embed = PremiumUI.createWarningEmbed(
                'Channel Locked',
                `${targetChannel.name} has been locked`
            );

            embed.addFields(
                { name: `🛡️ Details`, value: `\`\`\`yaml\nChannel: ${targetChannel.name}\nReason: ${reason}\nLocked By: ${interaction.user.tag}\nTime: ${new Date().toLocaleString()}\`\`\``, inline: false },
                { name: `✨ Unlock`, value: 'Use `/unlock` to unlock this channel', inline: false }
            );

            await InteractionHelper.safeEditReply(interaction, { embeds: [embed] }, 'lock');

            // Send lock notice to the channel if it's not the same as interaction channel
            if (targetChannel.id !== interaction.channel.id && targetChannel.type === ChannelType.GuildText) {
                try {
                    const lockNotice = PremiumUI.createErrorEmbed(
                        'Channel Locked',
                        'This channel has been locked by a moderator'
                    );
                    
                    lockNotice.addFields(
                        { name: 'Reason', value: reason, inline: true },
                        { name: 'Locked By', value: interaction.user.tag, inline: true }
                    );

                    await targetChannel.send({ embeds: [lockNotice] });
                } catch (error) {
                    // Channel might already be locked for the bot too
                }
            }

        } catch (error) {
            console.error('Lock channel error:', error);
            await InteractionHelper.safeEditReply(interaction, {
                content: '✗ Failed to lock channel. Check bot permissions.'
            }, 'lock');
        }
    }
};