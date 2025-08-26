const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const PremiumUI = require('../utils/premiumUI');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('bumpreminder')
        .setDescription('Setup automatic bump reminders for DisBoard and other bump bots')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addSubcommand(subcommand =>
            subcommand
                .setName('setup')
                .setDescription('Setup bump reminder system')
                .addRoleOption(option =>
                    option
                        .setName('role')
                        .setDescription('Role to mention when it\'s time to bump')
                        .setRequired(true)
                )
                .addChannelOption(option =>
                    option
                        .setName('channel')
                        .setDescription('Channel where bump reminders will be sent')
                        .setRequired(true)
                )
                .addStringOption(option =>
                    option
                        .setName('message')
                        .setDescription('Custom reminder message (optional)')
                        .setRequired(false)
                )
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('disable')
                .setDescription('Disable bump reminder system')
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('status')
                .setDescription('Check bump reminder status and settings')
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('test')
                .setDescription('Test the bump reminder (sends reminder immediately)')
        ),

    async execute(interaction) {
        // Defer reply with timeout handling
        try {
            await interaction.deferReply();
        } catch (error) {
            if (error.code === 10062) {
                console.log('[BUMPREMINDER] Interaction expired during defer');
                return;
            }
            throw error;
        }
        
        const subcommand = interaction.options.getSubcommand();
        const database = interaction.client.database;
        const guildId = interaction.guild.id;

        console.log(`[BUMPREMINDER] Command executed: ${subcommand} in guild ${guildId}`);
        
        try {
            switch (subcommand) {
                case 'setup':
                    console.log(`[BUMPREMINDER] Calling handleSetup`);
                    await handleSetup(interaction, database, guildId);
                    break;
                case 'disable':
                    await handleDisable(interaction, database, guildId);
                    break;
                case 'status':
                    console.log(`[BUMPREMINDER] Calling handleStatus`);
                    await handleStatus(interaction, database, guildId);
                    break;
                case 'test':
                    await handleTest(interaction, database, guildId);
                    break;
            }
        } catch (error) {
            console.error('Error in bumpreminder command:', error);
            const embed = PremiumUI.createErrorEmbed(
                'Error',
                'Something went wrong with the bump reminder system.'
            );
            await interaction.editReply({ embeds: [embed] });
        }
    },

    // Function to handle bump detection from messageCreate
    async handleBumpDetection(message, database, client) {
        const guildId = message.guild.id;
        const serverConfig = database.getServerConfig(guildId);
        const bumpConfig = serverConfig.bumpReminder;

        // Debug: Log all messages from DisBoard or containing bump
        if (message.author.id === '302050872383242240' || message.content.toLowerCase().includes('bump')) {
            console.log(`[BUMP DEBUG] Message from ${message.author.tag} (${message.author.id}): "${message.content}"`);
            console.log(`[BUMP DEBUG] Guild: ${message.guild.name}, Config enabled: ${bumpConfig?.enabled || false}`);
        }

        // Check if bump reminders are enabled
        if (!bumpConfig || !bumpConfig.enabled) return;

        // Detect bump commands and bot responses
        const detectionResult = this.detectBumpCommand(message);
        if (!detectionResult.isBump) return;

        console.log(`[BUMP] Detected bump in ${message.guild.name} by ${message.author.tag} (type: ${detectionResult.type})`);

        let bumperUserId;

        // Handle different types of bump detections
        if (detectionResult.type === 'user_command') {
            // User issued a bump command - store their ID for when bot responds
            bumperUserId = message.author.id;
        } else if (detectionResult.type === 'bot_response') {
            // Bot responded with success - thank the last bumper if we have their ID
            if (bumpConfig.lastBumpUser) {
                await this.sendThankYouMessage(message, bumpConfig.lastBumpUser, client);
                bumperUserId = bumpConfig.lastBumpUser;
            } else {
                // No stored bumper ID, skip this response
                return;
            }
        }

        // Cancel any existing bump reminder
        if (client.bumpReminderTimeouts && client.bumpReminderTimeouts[guildId]) {
            clearTimeout(client.bumpReminderTimeouts[guildId]);
            delete client.bumpReminderTimeouts[guildId];
            console.log(`[BUMP] Cancelled existing bump reminder for ${message.guild.name}`);
        }

        // Set new bump reminder for exactly 2 hours
        if (!client.bumpReminderTimeouts) {
            client.bumpReminderTimeouts = {};
        }

        const twoHours = 2 * 60 * 60 * 1000; // 2 hours in milliseconds
        
        client.bumpReminderTimeouts[guildId] = setTimeout(async () => {
            await this.sendBumpReminder(client, guildId, bumpConfig, database);
            delete client.bumpReminderTimeouts[guildId];
        }, twoHours);

        // Update last bump time and user
        const updatedConfig = {
            ...serverConfig,
            bumpReminder: {
                ...bumpConfig,
                lastBumpTime: Date.now(),
                lastBumpUser: bumperUserId
            }
        };
        database.setServerConfig(guildId, updatedConfig);

        console.log(`[BUMP] Set bump reminder for ${message.guild.name} - will remind in 2 hours`);
    },

    // Detect bump commands from various bots
    detectBumpCommand(message) {
        const content = message.content.toLowerCase();
        const authorId = message.author.id;
        
        // Also check embed content for bots that use embeds instead of text
        let embedContent = '';
        if (message.embeds && message.embeds.length > 0) {
            const embed = message.embeds[0];
            embedContent = [
                embed.title || '',
                embed.description || '',
                embed.footer?.text || '',
                ...(embed.fields?.map(f => f.name + ' ' + f.value) || [])
            ].join(' ').toLowerCase();
        }
        
        const fullContent = (content + ' ' + embedContent).toLowerCase();
        
        console.log(`[BUMP DEBUG] Full content check: "${fullContent}"`);  // Debug logging

        // DisBoard bot detection for success responses
        if (authorId === '302050872383242240') { // DisBoard bot ID
            // First check for error/cooldown messages to exclude them
            const disboardErrorPatterns = [
                /you can bump again/i,
                /please wait/i,
                /cooldown/i,
                /too early/i,
                /minutes/i,
                /hours/i,
                /wait.*before/i,
                /try again/i,
                /⏰/,  // Clock emoji often used for cooldown
                /⏳/   // Hourglass emoji for waiting
            ];

            // If it's an error/cooldown message, don't treat as successful bump
            for (const pattern of disboardErrorPatterns) {
                if (pattern.test(fullContent)) {
                    console.log(`[BUMP] DisBoard cooldown/error detected: "${fullContent}"`);
                    return { isBump: false };
                }
            }

            // Now check for actual success patterns
            const disboardSuccessPatterns = [
                /bump done/i,
                /server bumped/i,
                /bump successful/i,
                /bumped.*successfully/i,
                /successfully bumped/i,
                /✅.*bump/i,  // Checkmark with bump
                /🔝.*bump/i,  // Up arrow with bump
                /bump.*✅/i,  // Bump with checkmark
                /bump.*🔝/i   // Bump with up arrow
            ];

            // Only return true for confirmed success messages
            for (const pattern of disboardSuccessPatterns) {
                if (pattern.test(fullContent)) {
                    console.log(`[BUMP] DisBoard success detected: "${fullContent}"`);
                    return { isBump: true, type: 'bot_response', bot: 'disboard' };
                }
            }
            
            // If it's from DisBoard but doesn't match success or error patterns, ignore it
            return { isBump: false };
        }

        // Check for user bump commands
        const bumpPatterns = [
            /^!d\s*bump$/i,     // DisBoard: !d bump
            /^\/bump$/i,        // Slash command: /bump
            /^!bump$/i,         // Standard: !bump
            /^\.bump$/i,        // Dot prefix: .bump
            /^>bump$/i,         // Greater than prefix: >bump
        ];

        // Check if message matches bump patterns
        for (const pattern of bumpPatterns) {
            if (pattern.test(content.trim())) {
                return { isBump: true, type: 'user_command' };
            }
        }

        // Check for other bump bot responses
        if (message.author.bot) {
            // First check for generic error/cooldown messages
            const genericErrorPatterns = [
                /cooldown/i,
                /wait.*minutes/i,
                /wait.*hours/i,
                /try again/i,
                /please wait/i,
                /too early/i,
                /too soon/i,
                /⏰/,
                /⏳/
            ];

            // If it's an error message, don't treat as successful bump
            for (const pattern of genericErrorPatterns) {
                if (pattern.test(content)) {
                    return { isBump: false };
                }
            }

            // Only check for success patterns if not an error
            const bumpResponsePatterns = [
                /bump.*successful/i,
                /successfully.*bumped/i,
                /server.*bumped/i,
                /thanks.*bumping/i,
                /bump.*complete/i,
                /bump.*done/i,
                /próximo bump/i, // Portuguese
                /次のバンプ/i,   // Japanese
                /下次增益/i,     // Chinese
            ];

            for (const pattern of bumpResponsePatterns) {
                if (pattern.test(content)) {
                    return { isBump: true, type: 'bot_response', bot: 'other' };
                }
            }
        }

        return { isBump: false };
    },

    // Send thank you message to user who bumped
    async sendThankYouMessage(message, bumperUserId, client) {
        try {
            const guild = message.guild;
            const bumper = await guild.members.fetch(bumperUserId).catch(() => null);
            
            if (!bumper) return;

            const thankYouEmbed = PremiumUI.createSuccessEmbed(
                '🚀 Thank You for Bumping!',
                `${bumper}, thank you for bumping the server! I'll remind you again in **2 hours**.`
            );

            thankYouEmbed.addFields(
                { name: '⏰ Next Reminder', value: 'In 2 hours', inline: true },
                { name: '🎯 Bump Again', value: 'Use `/bump` or `!d bump`', inline: true }
            );

            thankYouEmbed.setFooter({ 
                text: '✨ Bump reminders by Berlin Bot',
                iconURL: guild.iconURL({ dynamic: true }) 
            });

            await message.channel.send({ embeds: [thankYouEmbed] });
            
            console.log(`[BUMP] Sent thank you message to ${bumper.user.tag} in ${guild.name}`);
            
        } catch (error) {
            console.error('[BUMP] Error sending thank you message:', error);
        }
    },

    // Send bump reminder
    async sendBumpReminder(client, guildId, bumpConfig, database) {
        try {
            const guild = client.guilds.cache.get(guildId);
            if (!guild) return;

            const channel = guild.channels.cache.get(bumpConfig.channelId);
            if (!channel) return;

            const role = guild.roles.cache.get(bumpConfig.roleId);
            if (!role) return;

            const customMessage = bumpConfig.message || 'Time to bump the server! 🚀';

            const embed = PremiumUI.createSuccessEmbed(
                '🚀 Bump Reminder!',
                `${customMessage}\n\nIt's been 2 hours since the last bump. Time to bump again!`
            );

            embed.addFields(
                { name: '⏰ Next Reminder', value: 'In 2 hours after you bump', inline: true },
                { name: '🎯 How to Bump', value: 'Use `/bump` or `!d bump`', inline: true }
            );

            embed.setFooter({ 
                text: 'Bump reminder ♡',
                iconURL: guild.iconURL({ dynamic: true }) 
            });

            await channel.send({
                content: `<@&${bumpConfig.roleId}>`,
                embeds: [embed]
            });

            console.log(`[BUMP] Sent bump reminder to ${guild.name}`);

        } catch (error) {
            console.error(`[BUMP] Failed to send bump reminder:`, error);
        }
    }
};

async function handleSetup(interaction, database, guildId) {
    const role = interaction.options.getRole('role');
    const channel = interaction.options.getChannel('channel');
    const customMessage = interaction.options.getString('message');

    // Save bump reminder configuration
    const serverConfig = database.getServerConfig(guildId);
    const updatedConfig = {
        ...serverConfig,
        bumpReminder: {
            enabled: true,
            roleId: role.id,
            channelId: channel.id,
            message: customMessage || 'Time to bump the server! 🚀',
            setupAt: Date.now()
        }
    };

    database.setServerConfig(guildId, updatedConfig);
    
    console.log(`[BUMP SETUP] Configuration saved for guild ${guildId}:`, JSON.stringify(updatedConfig.bumpReminder, null, 2));

    const embed = PremiumUI.createSuccessEmbed(
        '✅ Bump Reminder Setup Complete!',
        'Your bump reminder system is now active and ready to detect bumps!'
    );

    embed.addFields(
        { name: '🎯 Target Role', value: `${role}`, inline: true },
        { name: '📍 Reminder Channel', value: `${channel}`, inline: true },
        { name: '💬 Custom Message', value: customMessage || 'Default message', inline: false },
        { name: '🔍 Detection', value: 'Automatically detects `/bump`, `!d bump`, and other bump commands', inline: false },
        { name: '⏰ Timing', value: 'Reminds exactly 2 hours after each successful bump', inline: false }
    );

    embed.setFooter({ 
        text: 'Auto bump tracking ♡',
        iconURL: interaction.guild.iconURL({ dynamic: true })
    });

    await interaction.editReply({ embeds: [embed] });
}

async function handleDisable(interaction, database, guildId) {
    const serverConfig = database.getServerConfig(guildId);
    
    if (!serverConfig.bumpReminder || !serverConfig.bumpReminder.enabled) {
        const embed = PremiumUI.createErrorEmbed(
            'Not Enabled',
            'Bump reminder system is not currently enabled.'
        );
        return interaction.editReply({ embeds: [embed] });
    }

    // Cancel any pending reminder
    if (interaction.client.bumpReminderTimeouts && interaction.client.bumpReminderTimeouts[guildId]) {
        clearTimeout(interaction.client.bumpReminderTimeouts[guildId]);
        delete interaction.client.bumpReminderTimeouts[guildId];
    }

    const updatedConfig = {
        ...serverConfig,
        bumpReminder: {
            ...serverConfig.bumpReminder,
            enabled: false,
            disabledAt: Date.now()
        }
    };

    database.setServerConfig(guildId, updatedConfig);

    const embed = PremiumUI.createSuccessEmbed(
        '✅ Bump Reminders Disabled',
        'The bump reminder system has been disabled. You can re-enable it anytime with `/bumpreminder setup`.'
    );

    await interaction.editReply({ embeds: [embed] });
}

async function handleStatus(interaction, database, guildId) {
    const serverConfig = database.getServerConfig(guildId);
    const bumpConfig = serverConfig.bumpReminder;
    
    console.log(`[BUMP STATUS] Checking status for guild ${guildId}:`, JSON.stringify(bumpConfig, null, 2));

    const embed = PremiumUI.createInfoEmbed(
        '📊 Bump Reminder Status',
        'Current configuration and status of your bump reminder system'
    );

    if (!bumpConfig || !bumpConfig.enabled) {
        embed.setDescription('❌ Bump reminder system is **disabled**.\n\nUse `/bumpreminder setup` to enable it.');
        return interaction.editReply({ embeds: [embed] });
    }

    const role = interaction.guild.roles.cache.get(bumpConfig.roleId);
    const channel = interaction.guild.channels.cache.get(bumpConfig.channelId);

    embed.addFields(
        { name: '🟢 Status', value: 'Enabled and Active', inline: true },
        { name: '🎯 Target Role', value: role ? `${role}` : 'Role Deleted', inline: true },
        { name: '📍 Channel', value: channel ? `${channel}` : 'Channel Deleted', inline: true },
        { name: '💬 Message', value: bumpConfig.message || 'Default message', inline: false }
    );

    if (bumpConfig.lastBumpTime) {
        const lastBump = new Date(bumpConfig.lastBumpTime);
        const timeSinceLastBump = Date.now() - bumpConfig.lastBumpTime;
        const hoursAgo = Math.floor(timeSinceLastBump / (1000 * 60 * 60));
        const minutesAgo = Math.floor((timeSinceLastBump % (1000 * 60 * 60)) / (1000 * 60));

        const lastBumpUser = interaction.guild.members.cache.get(bumpConfig.lastBumpUser);
        
        embed.addFields(
            { name: '🕒 Last Bump', value: `${hoursAgo}h ${minutesAgo}m ago`, inline: true },
            { name: '👤 Last Bumper', value: lastBumpUser ? `${lastBumpUser.user.username}` : 'Unknown', inline: true },
            { name: '⏰ Next Reminder', value: timeSinceLastBump >= 7200000 ? 'Ready to remind!' : `In ${2 - hoursAgo}h ${60 - minutesAgo}m`, inline: true }
        );
    } else {
        embed.addFields(
            { name: '🔍 Waiting', value: 'Waiting for first bump detection', inline: false }
        );
    }

    await interaction.editReply({ embeds: [embed] });
}

async function handleTest(interaction, database, guildId) {
    const serverConfig = database.getServerConfig(guildId);
    const bumpConfig = serverConfig.bumpReminder;

    if (!bumpConfig || !bumpConfig.enabled) {
        const embed = PremiumUI.createErrorEmbed(
            'Not Enabled',
            'Bump reminder system must be enabled first. Use `/bumpreminder setup`.'
        );
        return interaction.editReply({ embeds: [embed] });
    }

    const channel = interaction.guild.channels.cache.get(bumpConfig.channelId);
    const role = interaction.guild.roles.cache.get(bumpConfig.roleId);

    if (!channel || !role) {
        const embed = PremiumUI.createErrorEmbed(
            'Configuration Error',
            'The configured channel or role no longer exists. Please run setup again.'
        );
        return interaction.editReply({ embeds: [embed] });
    }

    // Send test reminder
    const embed = PremiumUI.createSuccessEmbed(
        '🧪 Test Bump Reminder!',
        `${bumpConfig.message}\n\n**This is a test reminder - ignore if you recently bumped!**`
    );

    embed.addFields(
        { name: '⏰ Normal Timing', value: 'Reminders normally come 2 hours after bumps', inline: true },
        { name: '🎯 Detection', value: 'Automatically detects bump commands', inline: true }
    );

    embed.setFooter({ 
        text: '🧪 This is a test message from the bump reminder system',
        iconURL: interaction.guild.iconURL({ dynamic: true }) 
    });

    await channel.send({
        content: `<@&${bumpConfig.roleId}>`,
        embeds: [embed]
    });

    const confirmEmbed = PremiumUI.createSuccessEmbed(
        '✅ Test Sent!',
        `Test bump reminder sent to ${channel}. Check that channel to see how the reminder looks.`
    );

    await interaction.editReply({ embeds: [confirmEmbed] });
}