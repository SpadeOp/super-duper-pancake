const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const PremiumUI = require('../utils/premiumUI');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('log')
        .setDescription('Configure server logging system')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
        .addSubcommand(subcommand =>
            subcommand
                .setName('setup')
                .setDescription('Setup logging channels for different events')
                .addChannelOption(option =>
                    option.setName('moderation')
                        .setDescription('Channel for moderation logs (bans, kicks, warnings)')
                        .addChannelTypes(ChannelType.GuildText)
                        .setRequired(false))
                .addChannelOption(option =>
                    option.setName('messages')
                        .setDescription('Channel for message logs (edits, deletes)')
                        .addChannelTypes(ChannelType.GuildText)
                        .setRequired(false))
                .addChannelOption(option =>
                    option.setName('members')
                        .setDescription('Channel for member logs (joins, leaves)')
                        .addChannelTypes(ChannelType.GuildText)
                        .setRequired(false))
                .addChannelOption(option =>
                    option.setName('voice')
                        .setDescription('Channel for voice activity logs')
                        .addChannelTypes(ChannelType.GuildText)
                        .setRequired(false))
                .addChannelOption(option =>
                    option.setName('server')
                        .setDescription('Channel for server changes (roles, channels)')
                        .addChannelTypes(ChannelType.GuildText)
                        .setRequired(false)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('config')
                .setDescription('Configure logging settings')
                .addBooleanOption(option =>
                    option.setName('enabled')
                        .setDescription('Enable or disable all logging')
                        .setRequired(false))
                .addBooleanOption(option =>
                    option.setName('log_bots')
                        .setDescription('Include bot actions in logs')
                        .setRequired(false))
                .addBooleanOption(option =>
                    option.setName('ignore_commands')
                        .setDescription('Ignore command messages in message logs')
                        .setRequired(false)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('status')
                .setDescription('View current logging configuration'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('disable')
                .setDescription('Disable specific logging categories')
                .addStringOption(option =>
                    option.setName('category')
                        .setDescription('Category to disable')
                        .setRequired(true)
                        .addChoices(
                            { name: 'Moderation Logs', value: 'moderation' },
                            { name: 'Message Logs', value: 'messages' },
                            { name: 'Member Logs', value: 'members' },
                            { name: 'Voice Logs', value: 'voice' },
                            { name: 'Server Logs', value: 'server' },
                            { name: 'All Logs', value: 'all' }
                        )))
        .addSubcommand(subcommand =>
            subcommand
                .setName('test')
                .setDescription('Send a test log message to verify configuration')),

    async execute(interaction) {
        await interaction.deferReply();
        
        const subcommand = interaction.options.getSubcommand();
        const database = interaction.client.database;
        const guildId = interaction.guild.id;

        // Check permissions
        if (!interaction.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
            return await interaction.editReply({
                embeds: [PremiumUI.createErrorEmbed(
                    'Permission Denied',
                    'You need **Manage Server** permission to configure logging.'
                )]
            });
        }

        // Database validation
        if (!database) {
            return interaction.editReply({
                embeds: [PremiumUI.createErrorEmbed(
                    'Database Error',
                    'Database not available. Please try again later.'
                )]
            });
        }
        
        if (!database.dataLoaded) {
            return interaction.editReply({
                embeds: [PremiumUI.createErrorEmbed(
                    'Database Error', 
                    'Database not ready. Please try again in a moment.'
                )]
            });
        }

        const serverConfig = database.getServerConfig(guildId);
        let logConfig = serverConfig.logConfig || {
            enabled: false,
            channels: {},
            settings: {
                logBots: false,
                ignoreCommands: true
            }
        };

        switch (subcommand) {
            case 'setup':
                await handleSetup(interaction, database, logConfig);
                break;
                
            case 'config':
                await handleConfig(interaction, database, logConfig);
                break;
                
            case 'status':
                await handleStatus(interaction, logConfig);
                break;
                
            case 'disable':
                await handleDisable(interaction, database, logConfig);
                break;
                
            case 'test':
                await handleTest(interaction, logConfig);
                break;
        }
    }
};

async function handleSetup(interaction, database, logConfig) {
    const guildId = interaction.guild.id;
    const moderationChannel = interaction.options.getChannel('moderation');
    const messagesChannel = interaction.options.getChannel('messages');
    const membersChannel = interaction.options.getChannel('members');
    const voiceChannel = interaction.options.getChannel('voice');
    const serverChannel = interaction.options.getChannel('server');

    let updated = false;
    let setupSummary = [];

    if (moderationChannel) {
        logConfig.channels.moderation = moderationChannel.id;
        setupSummary.push(`🔨 **Moderation logs**: ${moderationChannel}`);
        updated = true;
    }

    if (messagesChannel) {
        logConfig.channels.messages = messagesChannel.id;
        setupSummary.push(`💬 **Message logs**: ${messagesChannel}`);
        updated = true;
    }

    if (membersChannel) {
        logConfig.channels.members = membersChannel.id;
        setupSummary.push(`👥 **Member logs**: ${membersChannel}`);
        updated = true;
    }

    if (voiceChannel) {
        logConfig.channels.voice = voiceChannel.id;
        setupSummary.push(`🎵 **Voice logs**: ${voiceChannel}`);
        updated = true;
    }

    if (serverChannel) {
        logConfig.channels.server = serverChannel.id;
        setupSummary.push(`⚙️ **Server logs**: ${serverChannel}`);
        updated = true;
    }

    if (!updated) {
        return await interaction.editReply({
            embeds: [PremiumUI.createErrorEmbed(
                'No Changes Made',
                'Please specify at least one logging channel to configure.'
            )]
        });
    }

    // Enable logging if channels are configured
    logConfig.enabled = true;

    // Save configuration
    database.updateServerConfig(guildId, { logConfig });

    const embed = PremiumUI.createSuccessEmbed(
        'Logging Setup Complete',
        `Successfully configured logging channels:\n\n${setupSummary.join('\n')}\n\n✅ **Logging system enabled**\n\nUse \`/logs config\` to adjust additional settings.`
    );

    await interaction.editReply({ embeds: [embed] });
}

async function handleConfig(interaction, database, logConfig) {
    const guildId = interaction.guild.id;
    const enabled = interaction.options.getBoolean('enabled');
    const logBots = interaction.options.getBoolean('log_bots');
    const ignoreCommands = interaction.options.getBoolean('ignore_commands');

    let changes = [];

    if (enabled !== null) {
        logConfig.enabled = enabled;
        changes.push(`**Logging**: ${enabled ? 'Enabled' : 'Disabled'}`);
    }

    if (logBots !== null) {
        logConfig.settings.logBots = logBots;
        changes.push(`**Log bot actions**: ${logBots ? 'Yes' : 'No'}`);
    }

    if (ignoreCommands !== null) {
        logConfig.settings.ignoreCommands = ignoreCommands;
        changes.push(`**Ignore commands**: ${ignoreCommands ? 'Yes' : 'No'}`);
    }

    if (changes.length === 0) {
        return await interaction.editReply({
            embeds: [PremiumUI.createErrorEmbed(
                'No Changes Made',
                'Please specify at least one setting to change.'
            )]
        });
    }

    // Save configuration
    database.updateServerConfig(guildId, { logConfig });

    const embed = PremiumUI.createSuccessEmbed(
        'Logging Configuration Updated',
        `Updated settings:\n\n${changes.join('\n')}`
    );

    await interaction.editReply({ embeds: [embed] });
}

async function handleStatus(interaction, logConfig) {
    const guild = interaction.guild;
    
    const statusEmbed = new EmbedBuilder()
        .setTitle('📋 Logging System Status')
        .setColor(PremiumUI.colors.primary)
        .setThumbnail(guild.iconURL({ dynamic: true }))
        .setTimestamp();

    // Main status
    statusEmbed.addFields({
        name: '🔧 **System Status**',
        value: `**Enabled**: ${logConfig.enabled ? '✅ Yes' : '❌ No'}\n**Log Bots**: ${logConfig.settings?.logBots ? 'Yes' : 'No'}\n**Ignore Commands**: ${logConfig.settings?.ignoreCommands ? 'Yes' : 'No'}`,
        inline: true
    });

    // Configured channels
    let channelStatus = [];
    const channels = logConfig.channels || {};

    for (const [type, channelId] of Object.entries(channels)) {
        const channel = guild.channels.cache.get(channelId);
        const icon = getChannelIcon(type);
        if (channel) {
            channelStatus.push(`${icon} **${capitalizeFirst(type)}**: ${channel}`);
        } else {
            channelStatus.push(`${icon} **${capitalizeFirst(type)}**: ⚠️ Channel not found`);
        }
    }

    if (channelStatus.length === 0) {
        channelStatus.push('No logging channels configured.');
    }

    statusEmbed.addFields({
        name: '📺 **Configured Channels**',
        value: channelStatus.join('\n'),
        inline: false
    });

    // Quick setup guide
    if (!logConfig.enabled || Object.keys(channels).length === 0) {
        statusEmbed.addFields({
            name: '💡 **Quick Setup**',
            value: 'Use `/logs setup` to configure logging channels\nUse `/logs config enabled:true` to enable logging',
            inline: false
        });
    }

    await interaction.editReply({ embeds: [statusEmbed] });
}

async function handleDisable(interaction, database, logConfig) {
    const guildId = interaction.guild.id;
    const category = interaction.options.getString('category');

    if (category === 'all') {
        logConfig.enabled = false;
        logConfig.channels = {};
        
        database.updateServerConfig(guildId, { logConfig });
        
        return await interaction.editReply({
            embeds: [PremiumUI.createSuccessEmbed(
                'All Logging Disabled',
                'All logging has been disabled and channels have been cleared.'
            )]
        });
    }

    if (!logConfig.channels[category]) {
        return await interaction.editReply({
            embeds: [PremiumUI.createErrorEmbed(
                'Category Not Found',
                `The **${category}** logging category is not currently configured.`
            )]
        });
    }

    delete logConfig.channels[category];
    
    // If no channels remain, disable logging
    if (Object.keys(logConfig.channels).length === 0) {
        logConfig.enabled = false;
    }

    database.updateServerConfig(guildId, { logConfig });

    await interaction.editReply({
        embeds: [PremiumUI.createSuccessEmbed(
            'Logging Category Disabled',
            `**${capitalizeFirst(category)}** logging has been disabled.`
        )]
    });
}

async function handleTest(interaction, logConfig) {
    if (!logConfig.enabled) {
        return await interaction.editReply({
            embeds: [PremiumUI.createErrorEmbed(
                'Logging Disabled',
                'Logging is currently disabled. Use `/logs config enabled:true` to enable it first.'
            )]
        });
    }

    const channels = logConfig.channels || {};
    if (Object.keys(channels).length === 0) {
        return await interaction.editReply({
            embeds: [PremiumUI.createErrorEmbed(
                'No Channels Configured',
                'No logging channels are configured. Use `/logs setup` to configure them first.'
            )]
        });
    }

    const testEmbed = new EmbedBuilder()
        .setTitle('🧪 Test Log Message')
        .setDescription('This is a test message to verify your logging configuration is working correctly.')
        .setColor(PremiumUI.colors.success)
        .addFields({
            name: '📊 Test Details',
            value: `**Triggered by**: ${interaction.user}\n**Time**: <t:${Math.floor(Date.now() / 1000)}:F>\n**Channel**: ${interaction.channel}`,
            inline: false
        })
        .setTimestamp()
        .setFooter({ text: 'I\'m Berlin ♡', iconURL: interaction.client.user.displayAvatarURL() });

    let sentTo = [];
    let failed = [];

    // Send test message to all configured channels
    for (const [type, channelId] of Object.entries(channels)) {
        try {
            const channel = interaction.guild.channels.cache.get(channelId);
            if (channel) {
                await channel.send({ embeds: [testEmbed] });
                sentTo.push(`${getChannelIcon(type)} ${capitalizeFirst(type)}: ${channel}`);
            } else {
                failed.push(`${getChannelIcon(type)} ${capitalizeFirst(type)}: Channel not found`);
            }
        } catch (error) {
            failed.push(`${getChannelIcon(type)} ${capitalizeFirst(type)}: Permission denied`);
        }
    }

    let resultMessage = '';
    if (sentTo.length > 0) {
        resultMessage += `✅ **Test message sent to:**\n${sentTo.join('\n')}\n\n`;
    }
    if (failed.length > 0) {
        resultMessage += `❌ **Failed to send to:**\n${failed.join('\n')}`;
    }

    await interaction.editReply({
        embeds: [PremiumUI.createInfoEmbed(
            'Logging Test Results',
            resultMessage || 'No channels configured for testing.'
        )]
    });
}

function getChannelIcon(type) {
    const icons = {
        moderation: '🔨',
        messages: '💬',
        members: '👥',
        voice: '🎵',
        server: '⚙️'
    };
    return icons[type] || '📋';
}

function capitalizeFirst(str) {
    return str.charAt(0).toUpperCase() + str.slice(1);
}