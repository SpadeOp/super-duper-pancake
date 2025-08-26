const { SlashCommandBuilder, PermissionFlagsBits, ChannelType, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const InteractionHelper = require('../utils/interactionHelper');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('backup')
        .setDescription('Server backup and restoration system')
        .addSubcommand(subcommand =>
            subcommand
                .setName('create')
                .setDescription('Create a server backup')
                .addStringOption(option =>
                    option.setName('name')
                        .setDescription('Backup name/description')
                        .setRequired(true))
                .addBooleanOption(option =>
                    option.setName('include_messages')
                        .setDescription('Include recent messages (last 50 per channel)'))
                .addBooleanOption(option =>
                    option.setName('include_bans')
                        .setDescription('Include ban list'))
                .addBooleanOption(option =>
                    option.setName('include_settings')
                        .setDescription('Include bot settings and configurations')))
        .addSubcommand(subcommand =>
            subcommand
                .setName('restore')
                .setDescription('Restore from backup')
                .addStringOption(option =>
                    option.setName('backup_id')
                        .setDescription('Backup ID to restore')
                        .setRequired(true))
                .addBooleanOption(option =>
                    option.setName('confirm')
                        .setDescription('Confirm restoration (WARNING: This will overwrite current server)')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('list')
                .setDescription('List all server backups'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('delete')
                .setDescription('Delete a backup')
                .addStringOption(option =>
                    option.setName('backup_id')
                        .setDescription('Backup ID to delete')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('info')
                .setDescription('Get detailed backup information')
                .addStringOption(option =>
                    option.setName('backup_id')
                        .setDescription('Backup ID')
                        .setRequired(true))),

    async execute(interaction, client, database, logger) {
        // Check if command is used in a guild
        if (!interaction.guild) {
            return InteractionHelper.safeReply(interaction, {
                content: '✗ This command can only be used in servers, not in DMs.',
                flags: 64
            }, 'backup');
        }

        // Check if member exists and has permissions
        if (!interaction.member || !interaction.member.permissions.has(PermissionFlagsBits.Administrator)) {
            return InteractionHelper.safeReply(interaction, {
                content: '❌ You need Administrator permission to manage backups.',
                flags: 64
            }, 'backup');
        }

        if (!await InteractionHelper.safeDefer(interaction, {}, 'backup')) {
            return; // Interaction expired
        }

        const subcommand = interaction.options.getSubcommand();

        switch (subcommand) {
            case 'create':
                await module.exports.createBackup(interaction, database);
                break;
            case 'restore':
                await module.exports.restoreBackup(interaction, database);
                break;
            case 'list':
                await module.exports.listBackups(interaction, database);
                break;
            case 'delete':
                await module.exports.deleteBackup(interaction, database);
                break;
            case 'info':
                await module.exports.backupInfo(interaction, database);
                break;
        }
    },

    async createBackup(interaction, database) {
        const name = interaction.options.getString('name');
        const includeMessages = interaction.options.getBoolean('include_messages') || false;
        const includeBans = interaction.options.getBoolean('include_bans') || false;
        const includeSettings = interaction.options.getBoolean('include_settings') || true;

        await interaction.deferReply();

        try {
            const guild = interaction.guild;
            const backupId = Date.now().toString();

            const backupData = {
                id: backupId,
                name,
                guildId: guild.id,
                guildName: guild.name,
                createdBy: interaction.user.id,
                createdAt: Date.now(),
                includeMessages,
                includeBans,
                includeSettings,
                data: {}
            };

            // Backup guild info
            backupData.data.guild = {
                name: guild.name,
                description: guild.description,
                icon: guild.iconURL({ dynamic: true, size: 1024 }),
                banner: guild.bannerURL({ dynamic: true, size: 1024 }),
                splash: guild.splashURL({ dynamic: true, size: 1024 }),
                verificationLevel: guild.verificationLevel,
                defaultMessageNotifications: guild.defaultMessageNotifications,
                explicitContentFilter: guild.explicitContentFilter,
                preferredLocale: guild.preferredLocale,
                afkChannelId: guild.afkChannelId,
                afkTimeout: guild.afkTimeout,
                systemChannelId: guild.systemChannelId,
                systemChannelFlags: guild.systemChannelFlags,
                rulesChannelId: guild.rulesChannelId,
                publicUpdatesChannelId: guild.publicUpdatesChannelId
            };

            // Backup roles
            backupData.data.roles = guild.roles.cache
                .filter(role => role.id !== guild.id) // Exclude @everyone
                .map(role => ({
                    id: role.id,
                    name: role.name,
                    color: role.color,
                    permissions: role.permissions.bitfield.toString(),
                    position: role.position,
                    hoist: role.hoist,
                    mentionable: role.mentionable,
                    managed: role.managed
                }));

            // Backup categories and channels
            backupData.data.categories = [];
            backupData.data.channels = [];

            guild.channels.cache
                .filter(channel => channel.type === ChannelType.GuildCategory)
                .sort((a, b) => a.position - b.position)
                .forEach(category => {
                    const categoryData = {
                        id: category.id,
                        name: category.name,
                        position: category.position,
                        permissionOverwrites: category.permissionOverwrites.cache.map(overwrite => ({
                            id: overwrite.id,
                            type: overwrite.type,
                            allow: overwrite.allow.bitfield.toString(),
                            deny: overwrite.deny.bitfield.toString()
                        }))
                    };
                    backupData.data.categories.push(categoryData);
                });

            for (const channel of guild.channels.cache.values()) {
                if (channel.type === ChannelType.GuildCategory) continue;

                const channelData = {
                    id: channel.id,
                    name: channel.name,
                    type: channel.type,
                    position: channel.position,
                    parentId: channel.parentId,
                    topic: channel.topic,
                    nsfw: channel.nsfw,
                    bitrate: channel.bitrate,
                    userLimit: channel.userLimit,
                    rateLimitPerUser: channel.rateLimitPerUser,
                    permissionOverwrites: channel.permissionOverwrites.cache.map(overwrite => ({
                        id: overwrite.id,
                        type: overwrite.type,
                        allow: overwrite.allow.bitfield.toString(),
                        deny: overwrite.deny.bitfield.toString()
                    }))
                };

                // Include recent messages if requested
                if (includeMessages && channel.type === ChannelType.GuildText) {
                    try {
                        const messages = await channel.messages.fetch({ limit: 50 });
                        channelData.messages = messages.map(msg => ({
                            id: msg.id,
                            content: msg.content,
                            authorId: msg.author.id,
                            authorTag: msg.author.tag,
                            timestamp: msg.createdTimestamp,
                            embeds: msg.embeds.length,
                            attachments: msg.attachments.size,
                            reactions: msg.reactions.cache.size
                        }));
                    } catch (error) {
                        // Skip if can't fetch messages
                    }
                }

                backupData.data.channels.push(channelData);
            }

            // Backup emojis
            backupData.data.emojis = guild.emojis.cache.map(emoji => ({
                id: emoji.id,
                name: emoji.name,
                url: emoji.url,
                animated: emoji.animated,
                managed: emoji.managed,
                requiresColons: emoji.requiresColons,
                available: emoji.available
            }));

            // Backup bans if requested
            if (includeBans) {
                try {
                    const bans = await guild.bans.fetch();
                    backupData.data.bans = bans.map(ban => ({
                        userId: ban.user.id,
                        userTag: ban.user.tag,
                        reason: ban.reason
                    }));
                } catch (error) {
                    backupData.data.bans = [];
                }
            }

            // Backup bot settings if requested
            if (includeSettings) {
                const serverConfig = database.getServerConfig(guild.id);
                backupData.data.botSettings = {
                    automod: serverConfig.automod || {},
                    welcome: serverConfig.welcome || {},
                    moderation: {
                        logChannel: serverConfig.logChannel,
                        muteRole: serverConfig.muteRole,
                        autoWarnPunishment: serverConfig.autoWarnPunishment,
                        autoWarnThreshold: serverConfig.autoWarnThreshold
                    },
                    economy: serverConfig.economy || {},
                    leveling: serverConfig.leveling || {}
                };
            }

            // Store backup
            const serverBackups = database.getServerConfig(guild.id).backups || [];
            serverBackups.push(backupData);
            
            // Keep only last 10 backups to save space
            if (serverBackups.length > 10) {
                serverBackups.shift();
            }
            
            database.updateServerConfig(guild.id, { backups: serverBackups });

            const embed = PremiumUI.createSuccessEmbed(
                'Backup Created Successfully',
                `Server backup "${name}" has been created!`
            );

            const stats = {
                roles: backupData.data.roles.length,
                categories: backupData.data.categories.length,
                channels: backupData.data.channels.length,
                emojis: backupData.data.emojis.length,
                messages: includeMessages ? backupData.data.channels.reduce((sum, ch) => sum + (ch.messages?.length || 0), 0) : 0,
                bans: includeBans ? (backupData.data.bans?.length || 0) : 0
            };

            embed.addFields(
                { name: `⭐ Backup ID`, value: `\`${backupId}\``, inline: true },
                { name: `✨ Size`, value: `\`${this.formatBytes(JSON.stringify(backupData).length)}\``, inline: true },
                { name: `✧ Contents`, value: `\`\`\`yaml\nRoles: ${stats.roles}\nCategories: ${stats.categories}\nChannels: ${stats.channels}\nEmojis: ${stats.emojis}\nMessages: ${stats.messages}\nBans: ${stats.bans}\`\`\``, inline: false },
                { name: `⚠️ Important`, value: 'Store your Backup ID safely! Use `/backup restore` to restore this backup.', inline: false }
            );

            await interaction.editReply({ embeds: [embed] });

        } catch (error) {
            console.error('Backup creation error:', error);
            await interaction.editReply({
                content: '❌ Failed to create backup. Please check bot permissions and try again.'
            });
        }
    },

    async restoreBackup(interaction, database) {
        const backupId = interaction.options.getString('backup_id');
        const confirm = interaction.options.getBoolean('confirm');

        if (!confirm) {
            const embed = PremiumUI.createWarningEmbed(
                'Confirmation Required',
                'You must set the confirm option to `true` to proceed with restoration.'
            );

            embed.addFields({
                name: `⚠️ WARNING`,
                value: '**This will completely overwrite your current server settings, channels, roles, and permissions!**\n\nThis action cannot be undone. Make sure you have a recent backup before proceeding.',
                inline: false
            });

            return interaction.editReply({ embeds: [embed] });
        }

        const serverBackups = database.getServerConfig(interaction.guild.id).backups || [];
        const backup = serverBackups.find(b => b.id === backupId);

        if (!backup) {
            return interaction.editReply({
                content: '❌ Backup not found. Use `/backup list` to see available backups.',
                flags: 64
            });
        }

        await interaction.deferReply();

        try {
            const guild = interaction.guild;
            
            // Restore in phases to prevent rate limits
            await this.restoreGuildSettings(guild, backup.data.guild);
            await this.restoreRoles(guild, backup.data.roles);
            await this.restoreChannels(guild, backup.data.categories, backup.data.channels);
            
            if (backup.includeBans && backup.data.bans) {
                await this.restoreBans(guild, backup.data.bans);
            }

            if (backup.includeSettings && backup.data.botSettings) {
                database.updateServerConfig(guild.id, backup.data.botSettings);
            }

            const embed = PremiumUI.createSuccessEmbed(
                'Backup Restored Successfully',
                `Server has been restored from backup "${backup.name}"`
            );

            embed.addFields(
                { name: `⭐ Backup ID`, value: `\`${backup.id}\``, inline: true },
                { name: `✨ Created`, value: `<t:${Math.floor(backup.createdAt / 1000)}:R>`, inline: true },
                { name: `✧ Status`, value: 'Restoration completed successfully', inline: false }
            );

            await interaction.editReply({ embeds: [embed] });

        } catch (error) {
            console.error('Backup restoration error:', error);
            await interaction.editReply({
                content: '❌ Failed to restore backup. The server may be partially restored. Please check manually.'
            });
        }
    },

    async restoreGuildSettings(guild, guildData) {
        try {
            const updates = {};
            if (guildData.name) updates.name = guildData.name;
            if (guildData.description) updates.description = guildData.description;
            if (guildData.verificationLevel !== undefined) updates.verificationLevel = guildData.verificationLevel;
            if (guildData.defaultMessageNotifications !== undefined) updates.defaultMessageNotifications = guildData.defaultMessageNotifications;
            if (guildData.explicitContentFilter !== undefined) updates.explicitContentFilter = guildData.explicitContentFilter;

            if (Object.keys(updates).length > 0) {
                await guild.edit(updates);
            }
        } catch (error) {
            console.error('Error restoring guild settings:', error);
        }
    },

    async restoreRoles(guild, rolesData) {
        try {
            // Delete existing roles (except @everyone and managed roles)
            const rolesToDelete = guild.roles.cache.filter(role => 
                role.id !== guild.id && !role.managed && role.editable
            );

            for (const role of rolesToDelete.values()) {
                try {
                    await role.delete('Backup restoration');
                } catch (error) {
                    // Skip if can't delete
                }
            }

            // Create new roles
            for (const roleData of rolesData.sort((a, b) => a.position - b.position)) {
                try {
                    await guild.roles.create({
                        name: roleData.name,
                        color: roleData.color,
                        permissions: roleData.permissions,
                        hoist: roleData.hoist,
                        mentionable: roleData.mentionable,
                        reason: 'Backup restoration'
                    });
                } catch (error) {
                    console.error('Error creating role:', roleData.name, error);
                }
            }
        } catch (error) {
            console.error('Error restoring roles:', error);
        }
    },

    async restoreChannels(guild, categoriesData, channelsData) {
        try {
            // Delete existing channels (except system channels)
            const channelsToDelete = guild.channels.cache.filter(channel => 
                channel.id !== guild.systemChannelId && 
                channel.id !== guild.rulesChannelId &&
                channel.id !== guild.publicUpdatesChannelId
            );

            for (const channel of channelsToDelete.values()) {
                try {
                    await channel.delete('Backup restoration');
                } catch (error) {
                    // Skip if can't delete
                }
            }

            // Create categories first
            const categoryMap = new Map();
            for (const categoryData of categoriesData.sort((a, b) => a.position - b.position)) {
                try {
                    const category = await guild.channels.create({
                        name: categoryData.name,
                        type: ChannelType.GuildCategory,
                        reason: 'Backup restoration'
                    });
                    categoryMap.set(categoryData.id, category.id);
                } catch (error) {
                    console.error('Error creating category:', categoryData.name, error);
                }
            }

            // Create channels
            for (const channelData of channelsData.sort((a, b) => a.position - b.position)) {
                try {
                    const createOptions = {
                        name: channelData.name,
                        type: channelData.type,
                        topic: channelData.topic,
                        nsfw: channelData.nsfw,
                        bitrate: channelData.bitrate,
                        userLimit: channelData.userLimit,
                        rateLimitPerUser: channelData.rateLimitPerUser,
                        parent: categoryMap.get(channelData.parentId),
                        reason: 'Backup restoration'
                    };

                    await guild.channels.create(createOptions);
                } catch (error) {
                    console.error('Error creating channel:', channelData.name, error);
                }
            }
        } catch (error) {
            console.error('Error restoring channels:', error);
        }
    },

    async restoreBans(guild, bansData) {
        try {
            for (const banData of bansData) {
                try {
                    await guild.bans.create(banData.userId, {
                        reason: `Restored ban: ${banData.reason || 'No reason provided'}`
                    });
                } catch (error) {
                    // Skip if user is already banned or can't be banned
                }
            }
        } catch (error) {
            console.error('Error restoring bans:', error);
        }
    },

    async listBackups(interaction, database) {
        const serverBackups = database.getServerConfig(interaction.guild.id).backups || [];

        const embed = PremiumUI.createPremiumEmbed({
            title: `⭐ Server Backups`,
            description: PremiumUI.createGradientDescription(`Found ${serverBackups.length} backup${serverBackups.length !== 1 ? 's' : ''}`),
            color: config.colors.primary
        });

        if (serverBackups.length === 0) {
            embed.addFields({
                name: `⚠️ No Backups Found`,
                value: 'Use `/backup create` to create your first backup!',
                inline: false
            });
        } else {
            serverBackups.forEach((backup, index) => {
                const size = this.formatBytes(JSON.stringify(backup).length);
                embed.addFields({
                    name: `${index + 1}. ${backup.name}`,
                    value: `\`\`\`yaml\nID: ${backup.id}\nCreated: ${new Date(backup.createdAt).toLocaleString()}\nSize: ${size}\nBy: ${backup.createdBy}\n\nIncludes:\n- Messages: ${backup.includeMessages ? 'Yes' : 'No'}\n- Bans: ${backup.includeBans ? 'Yes' : 'No'}\n- Settings: ${backup.includeSettings ? 'Yes' : 'No'}\`\`\``,
                    inline: false
                });
            });
        }

        await interaction.editReply({ embeds: [embed] });
    },

    async deleteBackup(interaction, database) {
        const backupId = interaction.options.getString('backup_id');
        const serverBackups = database.getServerConfig(interaction.guild.id).backups || [];
        const backupIndex = serverBackups.findIndex(b => b.id === backupId);

        if (backupIndex === -1) {
            return interaction.editReply({
                content: '❌ Backup not found.',
                flags: 64
            });
        }

        const backup = serverBackups[backupIndex];
        serverBackups.splice(backupIndex, 1);
        database.updateServerConfig(interaction.guild.id, { backups: serverBackups });

        const embed = PremiumUI.createSuccessEmbed(
            'Backup Deleted',
            `Backup "${backup.name}" has been deleted successfully.`
        );

        await interaction.editReply({ embeds: [embed] });
    },

    async backupInfo(interaction, database) {
        const backupId = interaction.options.getString('backup_id');
        const serverBackups = database.getServerConfig(interaction.guild.id).backups || [];
        const backup = serverBackups.find(b => b.id === backupId);

        if (!backup) {
            return interaction.editReply({
                content: '❌ Backup not found.',
                flags: 64
            });
        }

        const embed = PremiumUI.createPremiumEmbed({
            title: `⭐ Backup Information`,
            description: PremiumUI.createGradientDescription(backup.name),
            color: config.colors.primary
        });

        const stats = {
            roles: backup.data.roles?.length || 0,
            categories: backup.data.categories?.length || 0,
            channels: backup.data.channels?.length || 0,
            emojis: backup.data.emojis?.length || 0,
            messages: backup.includeMessages ? backup.data.channels?.reduce((sum, ch) => sum + (ch.messages?.length || 0), 0) || 0 : 0,
            bans: backup.includeBans ? (backup.data.bans?.length || 0) : 0
        };

        embed.addFields(
            { name: `✨ Basic Info`, value: `\`\`\`yaml\nID: ${backup.id}\nCreated: ${new Date(backup.createdAt).toLocaleString()}\nCreated By: ${backup.createdBy}\nSize: ${this.formatBytes(JSON.stringify(backup).length)}\`\`\``, inline: false },
            { name: `✧ Contents`, value: `\`\`\`yaml\nRoles: ${stats.roles}\nCategories: ${stats.categories}\nChannels: ${stats.channels}\nEmojis: ${stats.emojis}\nMessages: ${stats.messages}\nBans: ${stats.bans}\`\`\``, inline: true },
            { name: `🛡️ Options`, value: `\`\`\`yaml\nInclude Messages: ${backup.includeMessages}\nInclude Bans: ${backup.includeBans}\nInclude Settings: ${backup.includeSettings}\`\`\``, inline: true }
        );

        await interaction.editReply({ embeds: [embed] });
    },

    formatBytes(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }
};