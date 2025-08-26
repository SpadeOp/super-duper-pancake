const { EmbedBuilder } = require('discord.js');
const config = require('../config/config.json');

class PremiumUI {
    static createPremiumEmbed(options = {}) {
        const embed = new EmbedBuilder()
            .setColor(options.color || config.colors.primary)
            .setTimestamp();

        if (options.title) {
            embed.setTitle(`✧ ${options.title}`);
        }

        if (options.description) {
            embed.setDescription(options.description);
        }

        if (options.footer) {
            // Handle footer as object or string
            if (typeof options.footer === 'object' && options.footer.text) {
                embed.setFooter({ 
                    text: `✧ ${options.footer.text}`,
                    iconURL: options.footer.iconURL || options.footerIcon
                });
            } else {
                embed.setFooter({ 
                    text: `✧ ${String(options.footer)}`,
                    iconURL: options.footerIcon
                });
            }
        } else {
            embed.setFooter({ 
                text: `♔ Berlin`,
                iconURL: null
            });
        }

        // Use bot's current avatar and banner
        if (options.thumbnail !== null && options.client) {
            embed.setThumbnail(options.thumbnail || options.client.user.displayAvatarURL({ dynamic: true, size: 256 }));
        }

        if (options.image !== null) {
            // Use the specific banner URL
            embed.setImage(options.image || 'https://media.discordapp.net/attachments/1403297017006002236/1409561357153468576/2ec5225db04780709746f0c255123960.gif?ex=68add3cf&is=68ac824f&hm=77d14ee9ccbefdc5890e65d5ec868cfd198907fb3f3e75f15493a073681d16be&=&width=625&height=293');
        }

        if (options.author) {
            embed.setAuthor({
                name: options.author.name,
                iconURL: options.author.iconURL,
                url: options.author.url
            });
        }

        return embed;
    }

    static createSuccessEmbed(title, description, options = {}) {
        return this.createPremiumEmbed({
            title: `✓ ${title}`,
            description: `✧ ${description}`,
            color: config.colors.success,
            client: options.client,
            ...options
        });
    }

    static createErrorEmbed(title, description, options = {}) {
        return this.createPremiumEmbed({
            title: `✗ ${title}`,
            description: `${description}`,
            color: config.colors.error,
            client: options.client,
            ...options
        });
    }

    static createInfoEmbed(title, description, options = {}) {
        return this.createPremiumEmbed({
            title: `${title}`,
            description: `${description}`,
            color: config.colors.info,
            client: options.client,
            ...options
        });
    }

    static createWarningEmbed(title, description, options = {}) {
        return this.createPremiumEmbed({
            title: `! ${title}`,
            description: `${description}`,
            color: config.colors.warning,
            client: options.client,
            ...options
        });
    }

    static createStatsEmbed(title, stats, options = {}) {
        const embed = this.createPremiumEmbed({
            title: `✦ ${title}`,
            color: config.colors.primary,
            ...options
        });

        // Add stats as fields with premium formatting
        Object.entries(stats).forEach(([key, value]) => {
            embed.addFields({
                name: `✦ ${key}`,
                value: `\`\`\`fix\n${value}\`\`\``,
                inline: true
            });
        });

        return embed;
    }

    static createListEmbed(title, items, options = {}) {
        const embed = this.createPremiumEmbed({
            title: `✿ ${title}`,
            color: config.colors.primary,
            ...options
        });

        if (items && items.length > 0) {
            const description = items.map((item, index) => {
                const emoji = '❀';
                return `${emoji} **${index + 1}.** ${item}`;
            }).join('\n');
            
            embed.setDescription(description);
        }

        return embed;
    }


    static formatNumber(num) {
        if (num >= 1000000) {
            return `${(num / 1000000).toFixed(1)}M`;
        } else if (num >= 1000) {
            return `${(num / 1000).toFixed(1)}K`;
        }
        return num.toString();
    }

    static createCodeBlock(content, language = '') {
        return `\`\`\`${language}\n${content}\n\`\`\``;
    }

    static createInlineCode(content) {
        return `\`${content}\``;
    }

    static addPremiumField(embed, name, value, inline = false) {
        embed.addFields({
            name: `✧ ${name}`,
            value: typeof value === 'string' ? value : `\`\`\`json\n${JSON.stringify(value, null, 2)}\n\`\`\``,
            inline
        });
        return embed;
    }

    static createGradientDescription(text) {
        return `❅ **${text}** ✧`;
    }

    static createPremiumButton(style, customId, label, emoji = null) {
        const button = {
            type: 2,
            style: style,
            custom_id: customId,
            label: `${emoji || '✧'} ${label}`
        };
        return button;
    }

    static createPremiumSelectMenu(customId, placeholder, options) {
        return {
            type: 3,
            custom_id: customId,
            placeholder: `${placeholder}`,
            options: options.map(option => ({
                ...option,
                label: `${option.label}`,
                emoji: option.emoji || { name: '♡' }
            }))
        };
    }
    // Create progress bar for achievements
    static createProgressBar(current, max, length = 20) {
        const percentage = Math.min(current / max, 1);
        const filled = Math.floor(percentage * length);
        const empty = length - filled;
        
        const fillChar = '█';
        const emptyChar = '░';
        
        return `${fillChar.repeat(filled)}${emptyChar.repeat(empty)} ${Math.floor(percentage * 100)}%`;
    }

    // Enhanced helper to create premium embeds with bot avatar and consistent styling
    static createPremiumEmbedWithBot(client, options = {}) {
        const botAvatar = client?.user?.displayAvatarURL({ dynamic: true, size: 256 });
        
        return this.createPremiumEmbed({
            ...options,
            client: client,
            thumbnail: options.thumbnail || botAvatar
        });
    }

    static createSuccessEmbedWithBot(client, title, description, options = {}) {
        return this.createPremiumEmbedWithBot(client, {
            title: `✓ ${title}`,
            description: `✧ ${description}`,
            color: config.colors.success,
            ...options
        });
    }

    static createErrorEmbedWithBot(client, title, description, options = {}) {
        return this.createPremiumEmbedWithBot(client, {
            title: `✗ ${title}`,
            description: `✗ ${description}`,
            color: config.colors.error,
            ...options
        });
    }

    static createInfoEmbedWithBot(client, title, description, options = {}) {
        return this.createPremiumEmbedWithBot(client, {
            title: `· ${title}`,
            description: `◆ ${description}`,
            color: config.colors.info,
            ...options
        });
    }

    // Enhanced DM styling functions to match /dm command
    static createPremiumDMEmbed(options = {}) {
        const embed = this.createPremiumEmbed({
            title: options.title,
            description: this.createGradientDescription(options.message),
            color: config.colors.primary,
            thumbnail: options.thumbnail,
            image: 'https://media.discordapp.net/attachments/1403297017006002236/1409561357153468576/2ec5225db04780709746f0c255123960.gif?ex=68add3cf&is=68ac824f&hm=77d14ee9ccbefdc5890e65d5ec868cfd198907fb3f3e75f15493a073681d16be&=&width=625&height=293',
            author: {
                name: `${options.authorName}`,
                iconURL: options.authorIcon
            },
            footer: `✧ ${options.footerText}`
        });

        if (options.fields && Array.isArray(options.fields)) {
            embed.addFields(...options.fields);
        }

        return embed;
    }

    static createWarningDMEmbed(serverName, reason, moderatorName, totalWarnings, serverIcon, botAvatar) {
        return this.createPremiumDMEmbed({
            title: `! Warning from ${serverName}`,
            message: `You have received a warning from our moderation team`,
            authorName: `Warning from ${serverName}`,
            authorIcon: serverIcon || botAvatar,
            thumbnail: botAvatar,
            footerText: `Delivered by ${moderatorName}`,
            fields: [
                {
                    name: `𖹭 Reason`,
                    value: `✿ **${reason}**`,
                    inline: false
                },
                {
                    name: ` Total Warnings`,
                    value: `✦ **${totalWarnings}**`,
                    inline: true
                },
                {
                    name: `Delivered`,
                    value: `✧ <t:${Math.floor(Date.now()/1000)}:R>`,
                    inline: true
                }
            ]
        });
    }

    static createTimeoutDMEmbed(serverName, reason, duration, serverIcon, botAvatar) {
        return this.createPremiumDMEmbed({
            title: `! Auto-Punishment Applied`,
            message: `You have been timed out due to multiple warnings`,
            authorName: `Timeout from ${serverName}`,
            authorIcon: serverIcon || botAvatar,
            thumbnail: botAvatar,
            footerText: `Berlin Auto-Moderation`,
            fields: [
                {
                    name: `𖹭 Duration`,
                    value: `✦ **${duration}**`,
                    inline: true
                },
                {
                    name: `Applied`,
                    value: `✧ <t:${Math.floor(Date.now()/1000)}:R>`,
                    inline: true
                }
            ]
        });
    }

    static createPremiumTextDM(serverName, message, senderName, type = 'message') {
        const titleMap = {
            'warning': `Warning from ${serverName}`,
            'timeout': `Auto-Punishment Notice from ${serverName}`,
            'message': `Message from ${serverName}`
        };

        return [
            `✧ ═══════════════════════════════`,
            `**${titleMap[type] || titleMap['message']}**`,
            `✧ ═══════════════════════════════`,
            '',
            `${message}`,
            '',
            `${'-'.repeat(35)}`,
            `*Delivered by **${senderName}***`,
            `${new Date().toLocaleString()}`
        ].join('\n');
    }

    // Additional enhanced DM functions for various bot scenarios
    static createBanDMEmbed(serverName, reason, moderatorName, serverIcon, botAvatar) {
        return this.createPremiumDMEmbed({
            title: `✗ Ban Notification from ${serverName}`,
            message: `You have been banned from the server`,
            authorName: `Ban from ${serverName}`,
            authorIcon: serverIcon || botAvatar,
            thumbnail: botAvatar,
            footerText: `Action taken by ${moderatorName}`,
            fields: [
                {
                    name: `𖹭 Reason`,
                    value: `✿ **${reason}**`,
                    inline: false
                },
                {
                    name: `Applied`,
                    value: `✧ <t:${Math.floor(Date.now()/1000)}:R>`,
                    inline: true
                }
            ]
        });
    }

    static createKickDMEmbed(serverName, reason, moderatorName, serverIcon, botAvatar) {
        return this.createPremiumDMEmbed({
            title: `! Kick Notification from ${serverName}`,
            message: `You have been removed from the server`,
            authorName: `Kick from ${serverName}`,
            authorIcon: serverIcon || botAvatar,
            thumbnail: botAvatar,
            footerText: `Action taken by ${moderatorName}`,
            fields: [
                {
                    name: `𖹭 Reason`,
                    value: `✿ **${reason}**`,
                    inline: false
                },
                {
                    name: `Applied`,
                    value: `✧ <t:${Math.floor(Date.now()/1000)}:R>`,
                    inline: true
                }
            ]
        });
    }

    static createWelcomeDMEmbed(serverName, welcomeMessage, serverIcon, botAvatar) {
        return this.createPremiumDMEmbed({
            title: `✧ Welcome to ${serverName}!`,
            message: welcomeMessage || `Welcome to our magical community!`,
            authorName: `Welcome from ${serverName}`,
            authorIcon: serverIcon || botAvatar,
            thumbnail: botAvatar,
            footerText: `Welcome message by Berlin`,
            fields: [
                {
                    name: `𖹭 Server`,
                    value: `✿ **${serverName}**`,
                    inline: true
                },
                {
                    name: `Joined`,
                    value: `✧ <t:${Math.floor(Date.now()/1000)}:R>`,
                    inline: true
                }
            ]
        });
    }
}

module.exports = PremiumUI;