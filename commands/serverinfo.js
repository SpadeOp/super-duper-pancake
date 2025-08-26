const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('serverinfo')
        .setDescription('Get information about the server'),

    async execute(interaction) {
        const guild = interaction.guild;
        
        if (!guild) {
            return interaction.editReply({ 
                content: '❌ This command can only be used in a server!', 
                flags: 64 
            });
        }

        // Defer reply with timeout handling
        try {
            await interaction.deferReply();
        } catch (error) {
            if (error.code === 10062) {
                console.log('[SERVERINFO] Interaction expired during defer');
                return;
            }
            throw error;
        }

        // Optimized data collection with early calculations
        const [owner] = await Promise.all([
            guild.fetchOwner()
        ]);
        
        const createdDate = Math.floor(guild.createdTimestamp / 1000);
        
        // Optimized filtering with single iteration
        const channels = guild.channels.cache;
        let textChannels = 0, voiceChannels = 0, categories = 0;
        channels.forEach(channel => {
            switch (channel.type) {
                case 0: textChannels++; break;
                case 2: voiceChannels++; break;
                case 4: categories++; break;
            }
        });
        
        // Optimized member counting with single iteration
        const members = guild.members.cache;
        let humans = 0, bots = 0, online = 0;
        members.forEach(member => {
            if (member.user.bot) bots++;
            else humans++;
            if (member.presence?.status === 'online') online++;
        });
        
        // Boost info
        const boostLevel = guild.premiumTier;
        const boostCount = guild.premiumSubscriptionCount || 0;
        
        // Features
        const features = guild.features.map(feature => 
            feature.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())
        ).join(', ') || 'None';

        const embed = PremiumUI.createPremiumEmbed({
            title: `${guild.name}`,
            description: PremiumUI.createGradientDescription(`✨ A magical community of ${guild.memberCount.toLocaleString()} members`),
            color: config.colors.primary,
            thumbnail: guild.iconURL({ dynamic: true, size: 256 })
        })
            .addFields(
                { 
                    name: '👑 Server Owner', 
                    value: `\`\`\`yaml\nOwner: ${owner.user.username}\nCreated: ${new Date(guild.createdTimestamp).toLocaleDateString()}\nID: ${guild.id}\`\`\``, 
                    inline: true 
                },
                { 
                    name: '🚀 Community', 
                    value: `\`\`\`yaml\nTotal Members: ${guild.memberCount.toLocaleString()}\nHumans: ${humans.toLocaleString()}\nBots: ${bots.toLocaleString()}\nOnline: ${online.toLocaleString()}\`\`\``, 
                    inline: true 
                },
                { 
                    name: '💎 Server Boost', 
                    value: `\`\`\`yaml\nLevel: ${boostLevel > 0 ? `${boostLevel} 🔥` : 'None'}\nBoosts: ${boostCount.toLocaleString()}\nVerification: Level ${guild.verificationLevel}\`\`\``, 
                    inline: true 
                },
                { 
                    name: '📡 Channels', 
                    value: `\`\`\`yaml\nTotal: ${channels.size.toLocaleString()}\nText: ${textChannels.toLocaleString()}\nVoice: ${voiceChannels.toLocaleString()}\nCategories: ${categories.toLocaleString()}\`\`\``, 
                    inline: true 
                },
                { 
                    name: '🎨 Customization', 
                    value: `\`\`\`yaml\nRoles: ${guild.roles.cache.size.toLocaleString()}\nEmojis: ${guild.emojis.cache.size.toLocaleString()}\nStickers: ${guild.stickers.cache.size.toLocaleString()}\`\`\``, 
                    inline: true 
                },
                { 
                    name: '✨ Features', 
                    value: `\`\`\`yaml\nSpecial Features:\n${features.length > 100 ? features.substring(0, 100) + '...' : features || 'Standard Server'}\`\`\``, 
                    inline: true 
                }
            )
            .setFooter({ text: 'I\'m Berlin ♡', iconURL: guild.iconURL() })
            .setTimestamp();

        if (guild.bannerURL()) {
            embed.setImage(guild.bannerURL({ dynamic: true, size: 1024 }));
        }

        await interaction.editReply({ embeds: [embed] });
    }
};