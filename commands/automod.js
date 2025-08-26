const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { checkPermissions } = require('../utils/permissions');
const InteractionHelper = require('../utils/interactionHelper');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('automod')
        .setDescription('Auto-moderation settings')
        .addSubcommand(subcommand =>
            subcommand
                .setName('antispam')
                .setDescription('Configure anti-spam settings')
                .addBooleanOption(option =>
                    option.setName('enabled')
                        .setDescription('Enable or disable anti-spam')
                        .setRequired(true))
                .addIntegerOption(option =>
                    option.setName('threshold')
                        .setDescription('Messages per second before action (default: 5)')
                        .setMinValue(2)
                        .setMaxValue(20)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('antilink')
                .setDescription('Configure anti-link settings')
                .addBooleanOption(option =>
                    option.setName('enabled')
                        .setDescription('Enable or disable anti-link')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('badwords')
                .setDescription('Configure bad word filter')
                .addBooleanOption(option =>
                    option.setName('enabled')
                        .setDescription('Enable or disable bad word filter')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('caps')
                .setDescription('Configure excessive caps filter')
                .addBooleanOption(option =>
                    option.setName('enabled')
                        .setDescription('Enable or disable caps filter')
                        .setRequired(true))
                .addIntegerOption(option =>
                    option.setName('percentage')
                        .setDescription('Percentage of caps before action (default: 70)')
                        .setMinValue(50)
                        .setMaxValue(100)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('mentions')
                .setDescription('Configure excessive mentions filter')
                .addBooleanOption(option =>
                    option.setName('enabled')
                        .setDescription('Enable or disable mention filter')
                        .setRequired(true))
                .addIntegerOption(option =>
                    option.setName('max_mentions')
                        .setDescription('Max mentions per message (default: 5)')
                        .setMinValue(1)
                        .setMaxValue(20)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('setup')
                .setDescription('Quick setup auto-moderation with recommended settings'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('whitelist')
                .setDescription('Manage auto-mod whitelist')
                .addStringOption(option =>
                    option.setName('action')
                        .setDescription('Action to perform')
                        .setRequired(true)
                        .addChoices(
                            { name: 'Add Channel', value: 'add_channel' },
                            { name: 'Remove Channel', value: 'remove_channel' },
                            { name: 'Add Role', value: 'add_role' },
                            { name: 'Remove Role', value: 'remove_role' },
                            { name: 'List All', value: 'list' }
                        ))
                .addChannelOption(option =>
                    option.setName('channel')
                        .setDescription('Channel to whitelist')
                        .setRequired(false))
                .addRoleOption(option =>
                    option.setName('role')
                        .setDescription('Role to whitelist')
                        .setRequired(false)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('logs')
                .setDescription('Set auto-moderation log channel')
                .addChannelOption(option =>
                    option.setName('channel')
                        .setDescription('Channel for auto-mod logs (leave empty to disable)')
                        .setRequired(false)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('status')
                .setDescription('View comprehensive auto-moderation status and statistics'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('settings')
                .setDescription('View current auto-moderation settings'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('action')
                .setDescription('Set punishment action for violations')
                .addStringOption(option =>
                    option.setName('type')
                        .setDescription('Type of punishment')
                        .setRequired(true)
                        .addChoices(
                            { name: 'Delete Message', value: 'delete' },
                            { name: 'Timeout (5 minutes)', value: 'timeout' },
                            { name: 'Kick', value: 'kick' },
                            { name: 'Ban', value: 'ban' }
                        ))),

    async execute(interaction, client, database, logger) {
        if (!checkPermissions(interaction.member, PermissionFlagsBits.ManageMessages)) {
            return InteractionHelper.safeReply(interaction, { 
                content: '❌ You need Manage Messages permission to configure auto-moderation!', 
                flags: 64
            }, 'automod');
        }

        if (!await InteractionHelper.safeDefer(interaction, {}, 'automod')) {
            return; // Interaction expired
        }

        const subcommand = interaction.options.getSubcommand();
        
        // Performance optimization: Object-based handler lookup for faster command routing
        const handlers = {
            'antispam': () => module.exports.handleAntiSpam(interaction, database),
            'antilink': () => module.exports.handleAntiLink(interaction, database),
            'badwords': () => module.exports.handleBadWords(interaction, database),
            'caps': () => module.exports.handleCaps(interaction, database),
            'mentions': () => module.exports.handleMentions(interaction, database),
            'setup': () => module.exports.handleSetup(interaction, database),
            'whitelist': () => module.exports.handleWhitelist(interaction, database),
            'logs': () => module.exports.handleLogs(interaction, database),
            'status': () => module.exports.handleStatus(interaction, database),
            'settings': () => module.exports.handleSettings(interaction, database),
            'action': () => module.exports.handleAction(interaction, database)
        };

        const handler = handlers[subcommand];
        if (handler) {
            try {
                await handler();
            } catch (error) {
                console.error(`Error in automod ${subcommand}:`, error);
                const errorEmbed = PremiumUI.createErrorEmbed(
                    'Auto-Moderation Error',
                    'Something went wrong with auto-moderation. Please try again!'
                );
                try {
                    if (interaction.deferred && !interaction.replied) {
                        await interaction.editReply({ embeds: [errorEmbed] });
                    } else if (!interaction.replied) {
                        await interaction.editReply({ embeds: [errorEmbed] });
                    }
                } catch (replyError) {
                    console.error('Failed to send error reply:', replyError);
                }
            }
        }
    },

    async handleAntiSpam(interaction, database) {
        const enabled = interaction.options.getBoolean('enabled');
        const threshold = interaction.options.getInteger('threshold') || 5;

        const config = database.getServerConfig(interaction.guild.id);
        if (!config.automod) config.automod = {};
        
        config.automod.antiSpam = {
            enabled,
            threshold
        };
        
        database.setServerConfig(interaction.guild.id, config);

        const embed = new EmbedBuilder()
            .setColor(config.colors.primary)
            .setTitle('🛡️ Anti-Spam Settings Updated')
            .addFields(
                { name: 'Status', value: enabled ? 'Enabled ✅' : 'Disabled ❌', inline: true },
                { name: 'Threshold', value: `${threshold} messages/second`, inline: true }
            )
            .setTimestamp();

        await interaction.editReply({ embeds: [embed] });
    },

    async handleAntiLink(interaction, database) {
        const enabled = interaction.options.getBoolean('enabled');

        const config = database.getServerConfig(interaction.guild.id);
        if (!config.automod) config.automod = {};
        
        config.automod.antiLink = { enabled };
        database.setServerConfig(interaction.guild.id, config);

        const embed = new EmbedBuilder()
            .setColor(config.colors.primary)
            .setTitle('🔗 Anti-Link Settings Updated')
            .addFields(
                { name: 'Status', value: enabled ? 'Enabled ✅' : 'Disabled ❌', inline: true }
            )
            .setDescription(enabled ? 'Links will be automatically deleted' : 'Link filtering is disabled')
            .setTimestamp();

        await interaction.editReply({ embeds: [embed] });
    },

    async handleBadWords(interaction, database) {
        const enabled = interaction.options.getBoolean('enabled');

        const config = database.getServerConfig(interaction.guild.id);
        if (!config.automod) config.automod = {};
        
        config.automod.badWords = { enabled };
        database.setServerConfig(interaction.guild.id, config);

        const embed = new EmbedBuilder()
            .setColor(config.colors.primary)
            .setTitle('🤬 Bad Word Filter Updated')
            .addFields(
                { name: 'Status', value: enabled ? 'Enabled ✅' : 'Disabled ❌', inline: true }
            )
            .setDescription(enabled ? 'Inappropriate language will be filtered' : 'Bad word filter is disabled')
            .setTimestamp();

        await interaction.editReply({ embeds: [embed] });
    },

    async handleCaps(interaction, database) {
        const enabled = interaction.options.getBoolean('enabled');
        const percentage = interaction.options.getInteger('percentage') || 70;

        const config = database.getServerConfig(interaction.guild.id);
        if (!config.automod) config.automod = {};
        
        config.automod.caps = {
            enabled,
            percentage
        };
        
        database.setServerConfig(interaction.guild.id, config);

        const embed = new EmbedBuilder()
            .setColor(config.colors.primary)
            .setTitle('📢 Caps Filter Updated')
            .addFields(
                { name: 'Status', value: enabled ? 'Enabled ✅' : 'Disabled ❌', inline: true },
                { name: 'Threshold', value: `${percentage}% caps`, inline: true }
            )
            .setTimestamp();

        await interaction.editReply({ embeds: [embed] });
    },

    async handleMentions(interaction, database) {
        const enabled = interaction.options.getBoolean('enabled');
        const limit = interaction.options.getInteger('max_mentions') || 5;

        const config = database.getServerConfig(interaction.guild.id);
        if (!config.automod) config.automod = {};
        
        config.automod.mentions = {
            enabled,
            limit
        };
        
        database.setServerConfig(interaction.guild.id, config);

        const embed = new EmbedBuilder()
            .setColor(config.colors.primary)
            .setTitle('📢 Mentions Filter Updated')
            .addFields(
                { name: 'Status', value: enabled ? 'Enabled ✅' : 'Disabled ❌', inline: true },
                { name: 'Limit', value: `${limit} mentions max`, inline: true }
            )
            .setTimestamp();

        await interaction.editReply({ embeds: [embed] });
    },



    async handleAction(interaction, database) {
        const actionType = interaction.options.getString('type');

        const config = database.getServerConfig(interaction.guild.id);
        if (!config.automod) config.automod = {};
        
        config.automod.action = actionType;
        database.setServerConfig(interaction.guild.id, config);

        const actionNames = {
            delete: 'Delete Message',
            timeout: 'Timeout (5 minutes)',
            kick: 'Kick User',
            ban: 'Ban User'
        };

        const embed = new EmbedBuilder()
            .setColor(config.colors.primary)
            .setTitle('⚡ Auto-Mod Action Updated')
            .setDescription(`Violation punishment set to: **${actionNames[actionType]}**`)
            .setTimestamp();

        await interaction.editReply({ embeds: [embed] });
    },

    async handleStatus(interaction, database) {
        const config = database.getServerConfig(interaction.guild.id);
        const automod = config.automod || {};

        const embed = PremiumUI.createPremiumEmbed({
            title: 'Auto-Moderation Status',
            description: PremiumUI.createGradientDescription('Current auto-moderation configuration'),
            color: config.colors?.primary || config.colors.primary
        });

        const statusFields = [
            { name: '🛡️ Anti-Spam', value: automod.antiSpam?.enabled ? '✅ Enabled' : '❌ Disabled', inline: true },
            { name: '🔗 Anti-Link', value: automod.antiLink?.enabled ? '✅ Enabled' : '❌ Disabled', inline: true },
            { name: '🤬 Bad Words', value: automod.badWords?.enabled ? '✅ Enabled' : '❌ Disabled', inline: true },
            { name: '📢 Anti-Caps', value: automod.caps?.enabled ? '✅ Enabled' : '❌ Disabled', inline: true },
            { name: '📢 Anti-Mentions', value: automod.mentions?.enabled ? '✅ Enabled' : '❌ Disabled', inline: true },
            { name: '⚡ Action', value: automod.action ? automod.action.replace('delete', 'Delete Message').replace('timeout', 'Timeout').replace('kick', 'Kick').replace('ban', 'Ban') : 'Delete Message', inline: true }
        ];

        embed.addFields(...statusFields);
        await interaction.editReply({ embeds: [embed] });
    },

    async handleLogs(interaction, database) {
        const logChannel = interaction.options.getChannel('channel');
        
        const config = database.getServerConfig(interaction.guild.id);
        if (!config.automod) config.automod = {};
        
        config.automod.logChannel = logChannel?.id || null;
        database.setServerConfig(interaction.guild.id, config);

        const embed = PremiumUI.createSuccessEmbed(
            'Auto-Mod Logs Updated',
            logChannel ? `Log channel set to ${logChannel}` : 'Auto-mod logging disabled'
        );

        await interaction.editReply({ embeds: [embed] });
    },

    async handleSettings(interaction, database) {
        const config = database.getServerConfig(interaction.guild.id);
        const automod = config.automod || {};

        const embed = PremiumUI.createPremiumEmbed({
            title: 'Auto-Moderation Settings',
            description: PremiumUI.createGradientDescription('Detailed configuration settings'),
            color: config.colors?.primary || config.colors.primary
        });

        const settingsText = `
**Anti-Spam Settings:**
• Enabled: ${automod.antiSpam?.enabled ? 'Yes' : 'No'}
• Threshold: ${automod.antiSpam?.threshold || 5} messages/second

**Anti-Link Settings:**
• Enabled: ${automod.antiLink?.enabled ? 'Yes' : 'No'}

**Bad Words Filter:**
• Enabled: ${automod.badWords?.enabled ? 'Yes' : 'No'}

**Anti-Caps Filter:**
• Enabled: ${automod.caps?.enabled ? 'Yes' : 'No'}

**Anti-Mentions Filter:**
• Enabled: ${automod.mentions?.enabled ? 'Yes' : 'No'}

**Punishment Action:**
• Type: ${automod.action || 'Delete Message'}

**Log Channel:**
• Channel: ${automod.logChannel ? `<#${automod.logChannel}>` : 'Not set'}
        `;

        embed.setDescription(settingsText);
        await interaction.editReply({ embeds: [embed] });
    },

    async handleSetup(interaction, database) {
        const embed = PremiumUI.createInfoEmbed(
            'Auto-Moderation Setup',
            'Use the individual subcommands to configure auto-moderation:\n\n' +
            '• `/automod antispam` - Configure spam protection\n' +
            '• `/automod antilink` - Configure link filtering\n' +
            '• `/automod badwords` - Configure profanity filter\n' +
            '• `/automod caps` - Configure caps filtering\n' +
            '• `/automod mentions` - Configure mention limiting\n' +
            '• `/automod action` - Set punishment type\n' +
            '• `/automod logs` - Set log channel\n' +
            '• `/automod status` - View current settings'
        );

        await interaction.editReply({ embeds: [embed] });
    },

    async handleWhitelist(interaction, database) {
        const embed = PremiumUI.createInfoEmbed(
            'Auto-Mod Whitelist',
            'Whitelist functionality is not yet implemented. Users with Manage Messages permission bypass auto-moderation by default.'
        );

        await interaction.editReply({ embeds: [embed] });
    }
};