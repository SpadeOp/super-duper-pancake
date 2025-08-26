const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('memes')
        .setDescription('Auto meme posting configuration')
        .addSubcommand(subcommand =>
            subcommand
                .setName('setup')
                .setDescription('Setup auto meme posting in a channel')
                .addChannelOption(option =>
                    option.setName('channel')
                        .setDescription('Channel to post memes in')
                        .addChannelTypes(ChannelType.GuildText)
                        .setRequired(true))
                .addIntegerOption(option =>
                    option.setName('interval')
                        .setDescription('Minutes between memes (15-1440)')
                        .setMinValue(15)
                        .setMaxValue(1440)
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('stop')
                .setDescription('Stop auto meme posting')
                .addChannelOption(option =>
                    option.setName('channel')
                        .setDescription('Channel to stop memes in')
                        .addChannelTypes(ChannelType.GuildText)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('status')
                .setDescription('Check meme posting status'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('post')
                .setDescription('Post a random meme now')
                .addChannelOption(option =>
                    option.setName('channel')
                        .setDescription('Channel to post meme in')
                        .addChannelTypes(ChannelType.GuildText)))
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

    async execute(interaction, client, database, logger) {
        // Check if command is used in a guild
        if (!interaction.guild) {
            return interaction.reply({
                content: '✗ This command can only be used in servers, not in DMs.',
                flags: 64
            });
        }

        // Check if member exists and has permissions
        if (!interaction.member || !interaction.member.permissions.has(PermissionFlagsBits.ManageMessages)) {
            return interaction.reply({
                content: '✗ You need Manage Messages permission to configure memes.',
                flags: 64
            });
        }

        const subcommand = interaction.options.getSubcommand();

        switch (subcommand) {
            case 'setup':
                await this.setupMemes(interaction, database, logger, client);
                break;
            case 'stop':
                await this.stopMemes(interaction, database, logger);
                break;
            case 'status':
                await this.checkStatus(interaction, database);
                break;
            case 'post':
                await this.postMeme(interaction, database);
                break;
        }
    },

    async setupMemes(interaction, database, logger, client) {
        const channel = interaction.options.getChannel('channel');
        const interval = interaction.options.getInteger('interval');

        await interaction.deferReply();

        try {
            // Get current server config
            const serverConfig = database.getServerConfig(interaction.guild.id);
            
            if (!serverConfig.memeConfig) {
                serverConfig.memeConfig = {};
            }

            // Setup meme configuration
            serverConfig.memeConfig[channel.id] = {
                channelId: channel.id,
                channelName: channel.name,
                interval: interval * 60000, // Convert to milliseconds
                enabled: true,
                setupBy: interaction.user.id,
                setupAt: Date.now(),
                lastPosted: 0
            };

            database.updateServerConfig(interaction.guild.id, { memeConfig: serverConfig.memeConfig });

            // Start the meme posting interval
            this.startMemeInterval(client, interaction.guild.id, channel.id, interval * 60000, database);

            // Log the setup
            logger.logModerationAction(interaction.guild.id, {
                action: 'meme_setup',
                moderator: interaction.user,
                details: {
                    channel: channel.name,
                    interval: interval
                }
            });

            const embed = PremiumUI.createSuccessEmbed(
                'Meme Posting Enabled',
                `Auto memes configured for ${channel.name}`
            );

            embed.addFields(
                { name: `🛡️ Configuration`, value: `\`\`\`yaml\nChannel: ${channel.name}\nInterval: ${interval} minutes\nSetup By: ${interaction.user.tag}\nTime: ${new Date().toLocaleString()}\`\`\``, inline: false },
                { name: `✨ Commands`, value: '• Use `/memes post` to post a meme now\n• Use `/memes stop` to disable auto posting\n• Use `/memes status` to check all configurations', inline: false }
            );

            await interaction.editReply({ embeds: [embed] });

        } catch (error) {
            console.error('Meme setup error:', error);
            await interaction.editReply({
                content: '✗ Failed to setup meme posting. Check bot permissions.'
            });
        }
    },

    async stopMemes(interaction, database, logger) {
        const channel = interaction.options.getChannel('channel');

        await interaction.deferReply();

        try {
            const serverConfig = database.getServerConfig(interaction.guild.id);
            
            if (!serverConfig.memeConfig) {
                return interaction.editReply({
                    content: '✗ No meme posting is configured on this server.'
                });
            }

            if (channel) {
                // Stop specific channel
                if (!serverConfig.memeConfig[channel.id]) {
                    return interaction.editReply({
                        content: `✗ No meme posting configured for ${channel.name}.`
                    });
                }

                delete serverConfig.memeConfig[channel.id];
                database.updateServerConfig(interaction.guild.id, { memeConfig: serverConfig.memeConfig });

                // Stop the interval
                if (global.memeIntervals && global.memeIntervals[`${interaction.guild.id}_${channel.id}`]) {
                    clearInterval(global.memeIntervals[`${interaction.guild.id}_${channel.id}`]);
                    delete global.memeIntervals[`${interaction.guild.id}_${channel.id}`];
                }

                await interaction.editReply({
                    content: `✓ Stopped auto meme posting in ${channel.name}.`
                });

            } else {
                // Stop all meme posting
                const channelCount = Object.keys(serverConfig.memeConfig).length;
                
                // Clear all intervals
                if (global.memeIntervals) {
                    Object.keys(global.memeIntervals).forEach(key => {
                        if (key.startsWith(interaction.guild.id + '_')) {
                            clearInterval(global.memeIntervals[key]);
                            delete global.memeIntervals[key];
                        }
                    });
                }

                serverConfig.memeConfig = {};
                database.updateServerConfig(interaction.guild.id, { memeConfig: {} });

                await interaction.editReply({
                    content: `✓ Stopped auto meme posting in ${channelCount} channels.`
                });
            }

            // Log the action
            logger.logModerationAction(interaction.guild.id, {
                action: 'meme_stop',
                moderator: interaction.user,
                details: {
                    channel: channel?.name || 'all channels'
                }
            });

        } catch (error) {
            console.error('Meme stop error:', error);
            await interaction.editReply({
                content: '✗ Failed to stop meme posting.'
            });
        }
    },

    async checkStatus(interaction, database) {
        await interaction.deferReply();
        
        const serverConfig = await database.getServerConfig(interaction.guild.id);
        
        const embed = PremiumUI.createPremiumEmbed({
            title: `✨ Meme Posting Status`,
            description: PremiumUI.createGradientDescription('Current auto meme configurations'),
            color: config.colors.primary
        });

        if (!serverConfig.memeConfig || Object.keys(serverConfig.memeConfig).length === 0) {
            embed.addFields(
                { name: `✧ Status`, value: 'No auto meme posting configured', inline: false },
                { name: `🚀 Setup`, value: 'Use `/memes setup` to enable auto memes', inline: false }
            );
        } else {
            const configs = Object.values(serverConfig.memeConfig);
            
            embed.addFields(
                { name: `✧ Active Configurations`, value: `${configs.length} channels with auto memes`, inline: false }
            );

            configs.forEach((config, index) => {
                const channel = interaction.guild.channels.cache.get(config.channelId);
                const intervalMinutes = Math.round(config.interval / 60000);
                const lastPosted = config.lastPosted ? `<t:${Math.floor(config.lastPosted / 1000)}:R>` : 'Never';
                
                embed.addFields({
                    name: `• ${channel?.name || 'Unknown Channel'}`,
                    value: `\`\`\`yaml\nInterval: ${intervalMinutes} minutes\nLast Posted: ${lastPosted}\nSetup By: <@${config.setupBy}>\`\`\``,
                    inline: true
                });
            });
        }

        await interaction.editReply({ embeds: [embed] });
    },

    async postMeme(interaction, database) {
        const channel = interaction.options.getChannel('channel') || interaction.channel;

        // Check for interaction timeout before deferring
        if (interaction.replied || interaction.deferred) {
            return;
        }

        await interaction.deferReply();

        try {
            // Fetch fresh meme from API
            const meme = await this.fetchFreshMeme();
            
            const embed = PremiumUI.createPremiumEmbed({
                title: `✧ ${meme.title}`,
                color: config.colors.primary,
                image: meme.url,
                footer: `From r/${meme.subreddit} • ♡ ${PremiumUI.formatNumber(meme.ups)} likes`
            });

            await channel.send({ embeds: [embed] });

            // Update last posted time if this channel has auto memes
            const serverConfig = database.getServerConfig(interaction.guild.id);
            if (serverConfig.memeConfig && serverConfig.memeConfig[channel.id]) {
                serverConfig.memeConfig[channel.id].lastPosted = Date.now();
                database.updateServerConfig(interaction.guild.id, { memeConfig: serverConfig.memeConfig });
            }

            await interaction.editReply({
                content: `✓ Meme posted in ${channel.name}!`
            });

        } catch (error) {
            console.error('Post meme error:', error);
            try {
                await interaction.editReply({
                    content: '✗ Failed to post meme. Check bot permissions.'
                });
            } catch (replyError) {
                console.error('Failed to send error response:', replyError);
            }
        }
    },

    startMemeInterval(client, guildId, channelId, interval, database) {
        // Initialize global intervals object
        if (!global.memeIntervals) {
            global.memeIntervals = {};
        }

        const key = `${guildId}_${channelId}`;
        
        // Clear existing interval if any
        if (global.memeIntervals[key]) {
            clearInterval(global.memeIntervals[key]);
        }

        // Start new interval
        global.memeIntervals[key] = setInterval(async () => {
            try {
                const guild = client.guilds.cache.get(guildId);
                if (!guild) return;

                const channel = guild.channels.cache.get(channelId);
                if (!channel) return;

                // Check if meme posting is still enabled
                const serverConfig = database.getServerConfig(guildId);
                if (!serverConfig.memeConfig || !serverConfig.memeConfig[channelId] || !serverConfig.memeConfig[channelId].enabled) {
                    clearInterval(global.memeIntervals[key]);
                    delete global.memeIntervals[key];
                    return;
                }

                // Post fresh meme from API
                const meme = await this.fetchFreshMeme();
                
                const embed = PremiumUI.createPremiumEmbed({
                    title: `✧ ${meme.title}`,
                    color: config.colors.primary,
                    image: meme.url,
                    footer: `From r/${meme.subreddit} • Auto Meme`
                });

                await channel.send({ embeds: [embed] });

                // Update last posted time
                serverConfig.memeConfig[channelId].lastPosted = Date.now();
                database.updateServerConfig(guildId, { memeConfig: serverConfig.memeConfig });

            } catch (error) {
                console.error('Auto meme posting error:', error);
            }
        }, interval);
    },

    getRandomMeme() {
        const memes = [
            {
                text: "When you realize it's Monday tomorrow...",
                image: "https://i.imgflip.com/1bij.jpg"
            },
            {
                text: "Me pretending to work when the boss walks by",
                image: "https://i.imgflip.com/30b1gx.jpg"
            },
            {
                text: "That moment when you finally understand the joke",
                image: "https://i.imgflip.com/1g8my4.jpg"
            },
            {
                text: "When someone says 'just one more game'",
                image: "https://i.imgflip.com/1ur9b0.jpg"
            },
            {
                text: "Trying to explain your code to someone else",
                image: "https://i.imgflip.com/2km6x.jpg"
            },
            {
                text: "When you fix a bug and 3 more appear",
                image: "https://i.imgflip.com/1otk96.jpg"
            },
            {
                text: "Me after staying up all night gaming",
                image: "https://i.imgflip.com/3oevdk.jpg"
            },
            {
                text: "When you remember you have homework due tomorrow",
                image: "https://i.imgflip.com/23ls.jpg"
            },
            {
                text: "That feeling when your code works on the first try",
                image: "https://i.imgflip.com/2xscjb.jpg"
            },
            {
                text: "When someone asks if you've been productive today",
                image: "https://i.imgflip.com/6c8le.jpg"
            },
            {
                text: "Trying to remember what you did 5 minutes ago",
                image: "https://i.imgflip.com/wxica.jpg"
            },
            {
                text: "When you realize you've been arguing with a bot",
                image: "https://i.imgflip.com/1g7q7d.jpg"
            },
            {
                text: "Me explaining why I need 47 browser tabs open",
                image: "https://i.imgflip.com/3si4.jpg"
            },
            {
                text: "When you find the perfect meme but can't remember who to send it to",
                image: "https://i.imgflip.com/116k.jpg"
            },
            {
                text: "That moment when you're an adult and have no idea what you're doing",
                image: "https://i.imgflip.com/1ijk.jpg"
            },
            {
                text: "When someone asks how your day is going",
                image: "https://i.imgflip.com/16iyn1.jpg"
            },
            {
                text: "Me checking my bank account after buying something I don't need",
                image: "https://i.imgflip.com/1h7in3.jpg"
            },
            {
                text: "When you finally find the bug that's been haunting your code",
                image: "https://i.imgflip.com/1g8vqh.jpg"
            },
            {
                text: "My brain during an important meeting",
                image: "https://i.imgflip.com/5c7lwq.jpg"
            },
            {
                text: "When you see your code from 6 months ago",
                image: "https://i.imgflip.com/2d3al6.jpg"
            }
        ];

        return memes[Math.floor(Math.random() * memes.length)];
    },

    async fetchFreshMeme() {
        const axios = require('axios');
        
        try {
            // Try multiple subreddits for maximum variety
            const apis = [
                'https://meme-api.com/gimme',
                'https://meme-api.com/gimme/memes',
                'https://meme-api.com/gimme/dankmemes',
                'https://meme-api.com/gimme/funny',
                'https://meme-api.com/gimme/wholesomememes',
                'https://meme-api.com/gimme/me_irl',
                'https://meme-api.com/gimme/programmerhumor',
                'https://meme-api.com/gimme/animememes'
            ];
            
            const randomApi = apis[Math.floor(Math.random() * apis.length)];
            const response = await axios.get(randomApi, { timeout: 5000 });
            const meme = response.data;
            
            // Validate meme data
            if (!meme.url || !meme.title) {
                throw new Error('Invalid meme data received');
            }
            
            return meme;
        } catch (error) {
            console.error('Error fetching fresh meme from primary API:', error);
            
            // Try backup API
            try {
                const backupResponse = await axios.get('https://api.imgflip.com/get_memes', { timeout: 3000 });
                const memes = backupResponse.data.data.memes;
                const randomMeme = memes[Math.floor(Math.random() * memes.length)];
                
                return {
                    title: randomMeme.name,
                    url: randomMeme.url,
                    subreddit: 'imgflip',
                    ups: Math.floor(Math.random() * 5000) + 1000
                };
            } catch (backupError) {
                console.error('All meme APIs failed:', backupError);
                throw new Error('No meme APIs available');
            }
        }
    }
};