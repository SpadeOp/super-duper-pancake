const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const InteractionHelper = require('../utils/interactionHelper');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('lockdown')
        .setDescription('Server lockdown management')
        .addSubcommand(subcommand =>
            subcommand
                .setName('enable')
                .setDescription('Enable complete server lockdown')
                .addStringOption(option =>
                    option.setName('reason')
                        .setDescription('Reason for lockdown')
                        .setRequired(false)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('disable')
                .setDescription('Disable server lockdown')
                .addStringOption(option =>
                    option.setName('reason')
                        .setDescription('Reason for ending lockdown')
                        .setRequired(false)))
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),

    async execute(interaction, client, database, logger) {
        // Check if command is used in a guild
        if (!interaction.guild) {
            return InteractionHelper.safeEditReply(interaction, {
                content: '✗ This command can only be used in servers, not in DMs.',
                flags: 64
            }, 'lockdown');
        }

        // Check if member exists and has permissions
        if (!interaction.member || !interaction.member.permissions.has(PermissionFlagsBits.ManageChannels)) {
            return InteractionHelper.safeEditReply(interaction, {
                content: '❌ You need Manage Channels permission to use lockdown commands.',
                flags: 64
            }, 'lockdown');
        }

        const subcommand = interaction.options.getSubcommand();

        switch (subcommand) {
            case 'enable':
                await this.enableLockdown(interaction, database, logger);
                break;
            case 'disable':
                await this.disableLockdown(interaction, database, logger);
                break;
        }
    },

    async enableLockdown(interaction, database, logger) {
        const reason = interaction.options.getString('reason') || 'Server lockdown enabled';

        await interaction.deferReply();

        try {
            const guild = interaction.guild;
            const lockdownData = {
                enabled: true,
                startedBy: interaction.user.id,
                startedAt: Date.now(),
                reason: reason,
                lockedChannels: [],
                originalPermissions: {}
            };

            // Get all text channels to lock
            const channelsToLock = guild.channels.cache.filter(channel => 
                channel.type === ChannelType.GuildText
            );

            let lockedCount = 0;

            for (const channel of channelsToLock.values()) {
                try {
                    // Store original permissions
                    const everyoneOverwrite = channel.permissionOverwrites.cache.get(guild.roles.everyone.id);
                    lockdownData.originalPermissions[channel.id] = {
                        allow: everyoneOverwrite?.allow.bitfield.toString() || '0',
                        deny: everyoneOverwrite?.deny.bitfield.toString() || '0'
                    };

                    // Apply lockdown permissions
                    await channel.permissionOverwrites.edit(guild.roles.everyone.id, {
                        deny: ['SendMessages', 'AddReactions', 'CreatePublicThreads', 'CreatePrivateThreads']
                    }, `Lockdown by ${interaction.user.tag}: ${reason}`);
                    
                    lockdownData.lockedChannels.push(channel.id);
                    lockedCount++;

                } catch (error) {
                    console.error(`Failed to lock channel ${channel.name}:`, error);
                }
            }

            // Save lockdown state
            database.updateServerConfig(guild.id, { lockdown: lockdownData });

            // Log the lockdown
            logger.logModerationAction(guild.id, {
                action: 'lockdown_enable',
                moderator: interaction.user,
                reason: reason,
                details: { channelsLocked: lockedCount }
            });

            const embed = PremiumUI.createWarningEmbed(
                'Server Lockdown Enabled',
                `All channels locked by ${interaction.user.tag}`
            );

            embed.addFields(
                { name: `🛡️ Details`, value: `\`\`\`yaml\nReason: ${reason}\nChannels Locked: ${lockedCount}\nStarted: ${new Date().toLocaleString()}\`\`\``, inline: false },
                { name: `✨ End Lockdown`, value: 'Use `/lockdown disable` to unlock all channels', inline: false }
            );

            await InteractionHelper.safeEditReply(interaction, { embeds: [embed] }, 'lockdown');

        } catch (error) {
            console.error('Lockdown enable error:', error);
            await InteractionHelper.safeEditReply(interaction, {
                content: '✗ Failed to enable lockdown. Check bot permissions.'
            }, 'lockdown');
        }
    },

    async disableLockdown(interaction, database, logger) {
        const reason = interaction.options.getString('reason') || 'Lockdown ended';

        await interaction.deferReply();

        try {
            const guild = interaction.guild;
            const serverConfig = database.getServerConfig(guild.id);
            const lockdownData = serverConfig.lockdown;

            if (!lockdownData?.enabled) {
                return InteractionHelper.safeEditReply(interaction, {
                    content: '✗ No active lockdown found on this server.'
                }, 'lockdown');
            }

            let restoredCount = 0;

            // Restore original permissions
            for (const channelId of lockdownData.lockedChannels) {
                try {
                    const channel = guild.channels.cache.get(channelId);
                    if (!channel) continue;

                    const originalPerms = lockdownData.originalPermissions[channelId];
                    if (originalPerms) {
                        // Restore original @everyone permissions
                        const allowBigInt = BigInt(originalPerms.allow);
                        const denyBigInt = BigInt(originalPerms.deny);

                        await channel.permissionOverwrites.edit(guild.roles.everyone.id, {
                            allow: allowBigInt,
                            deny: denyBigInt
                        }, `Lockdown ended by ${interaction.user.tag}: ${reason}`);
                    } else {
                        // Remove lockdown restrictions if no original permissions stored
                        await channel.permissionOverwrites.delete(guild.roles.everyone.id, `Lockdown ended by ${interaction.user.tag}: ${reason}`);
                    }

                    restoredCount++;

                } catch (error) {
                    console.error(`Failed to restore channel ${channelId}:`, error);
                }
            }

            // Update lockdown state
            lockdownData.enabled = false;
            lockdownData.endedBy = interaction.user.id;
            lockdownData.endedAt = Date.now();
            lockdownData.endReason = reason;
            database.updateServerConfig(guild.id, { lockdown: lockdownData });

            // Log the lockdown end
            logger.logModerationAction(guild.id, {
                action: 'lockdown_disable',
                moderator: interaction.user,
                reason: reason,
                details: {
                    channelsRestored: restoredCount,
                    duration: Date.now() - lockdownData.startedAt
                }
            });

            const duration = Math.round((Date.now() - lockdownData.startedAt) / 60000);

            const embed = PremiumUI.createSuccessEmbed(
                'Server Lockdown Disabled',
                `All channels unlocked by ${interaction.user.tag}`
            );

            embed.addFields(
                { name: `🛡️ Summary`, value: `\`\`\`yaml\nDuration: ${duration} minutes\nChannels Restored: ${restoredCount}\nEnded: ${new Date().toLocaleString()}\`\`\``, inline: false }
            );

            await InteractionHelper.safeEditReply(interaction, { embeds: [embed] }, 'lockdown');

        } catch (error) {
            console.error('Lockdown disable error:', error);
            await InteractionHelper.safeEditReply(interaction, {
                content: '✗ Failed to disable lockdown. Some channels may still be locked.'
            }, 'lockdown');
        }
    }
};