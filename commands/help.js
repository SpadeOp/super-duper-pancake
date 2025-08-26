const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const InteractionHelper = require('../utils/interactionHelper');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('help')
        .setDescription('♦ Get help with all bot commands and features'),

    async execute(interaction) {
        await module.exports.showMainHelp(interaction);
    },

    async showMainHelp(interaction) {
        // Defer reply to prevent timeout
        if (!interaction.replied && !interaction.deferred) {
            await interaction.deferReply();
        }
        
        const embed = PremiumUI.createPremiumEmbedWithBot(interaction.client, {
            title: 'Berlin Command Center',
            description: PremiumUI.createGradientDescription('Welcome to your Berlin bot experience!'),
            color: config.colors.primary
        });

        embed.addFields(
            {
                name: `🛡️ Moderation Suite`,
                value: `\`\`\`yaml\nAdvanced moderation tools\n• Warnings, bans, timeouts\n• Auto-moderation system\n• Anti-raid protection\`\`\``,
                inline: true
            },
            {
                name: `✨ Entertainment`,
                value: `\`\`\`yaml\nFun entertainment features\n• Memes and jokes\n• Random pictures\n• Coin flip & dice\`\`\``,
                inline: true
            },
            {
                name: `💰 Economy System`,
                value: `\`\`\`yaml\nFull virtual economy\n• Daily rewards, work\n• Gambling, slots, robbery\n• Leaderboards & gifts\`\`\``,
                inline: true
            },
            {
                name: `✨ Utility Tools`,
                value: `\`\`\`yaml\nServer management\n• User & server info\n• Role management\n• Custom embeds\`\`\``,
                inline: true
            },
            {
                name: `👑 Special Features`,
                value: `\`\`\`yaml\nSpecial features\n• Advanced analytics\n• Custom autoresponders\n• Crisis support hotlines\`\`\``,
                inline: true
            },
            {
                name: `✧ Quick Start`,
                value: `\`\`\`fix\n• Select categories below for detailed commands\n• All commands use modern slash syntax\n• Berlin bot support included\`\`\``,
                inline: false
            },
            {
                name: `🚀 Join Our Official Community`,
                value: `\`\`\`yaml\nDiscord Server: discord.gg/pQKSy8s3\n• Berlin bot support & updates\n• Community events & contests\n• Direct developer access\`\`\``,
                inline: false
            }
        );

        const selectMenu = new ActionRowBuilder()
            .addComponents(
                new StringSelectMenuBuilder()
                    .setCustomId('help_category')
                    .setPlaceholder(`💎 Choose a category for detailed help`)
                    .addOptions([
                        {
                            label: 'Moderation Commands',
                            description: 'Advanced server moderation tools',
                            value: 'moderation',
                            emoji: '🛡️'
                        },
                        {
                            label: 'Entertainment',
                            description: 'Fun entertainment features',
                            value: 'entertainment',
                            emoji: '🎉'
                        },
                        {
                            label: 'Economy System',
                            description: 'Virtual currency and economy',
                            value: 'economy',
                            emoji: '💰'
                        },
                        {
                            label: 'Utility Tools',
                            description: 'Server management utilities',
                            value: 'utility',
                            emoji: '✨'
                        },
                        {
                            label: 'Premium Features',
                            description: 'Exclusive premium commands',
                            value: 'premium',
                            emoji: '👑'
                        }
                    ])
            );

        await InteractionHelper.safeReply(interaction, { embeds: [embed], components: [selectMenu] }, 'help');
    },

    async showCategoryHelp(interaction, category) {
        const categoryData = this.getCategoryData(category);
        
        const embed = PremiumUI.createPremiumEmbed({
            title: `${categoryData.emoji} ${categoryData.title}`,
            description: categoryData.description,
            color: config.colors.primary
        });

        categoryData.commands.forEach(cmd => {
            embed.addFields({
                name: `⭐ /${cmd.name}`,
                value: `\`\`\`yaml\n${cmd.description}\n${cmd.usage ? `Usage: ${cmd.usage}` : ''}\`\`\``,
                inline: false
            });
        });

        await interaction.update({ embeds: [embed], components: [] });
    },

    getCategoryData(category) {
        const categories = {
            moderation: {
                emoji: '🛡️',
                title: 'Moderation Commands',
                description: PremiumUI.createGradientDescription('Powerful tools to maintain server order and safety'),
                commands: [
                    { name: 'ban', description: 'Ban a user from the server', usage: '/ban @user [reason]' },
                    { name: 'kick', description: 'Kick a user from the server', usage: '/kick @user [reason]' },
                    { name: 'timeout', description: 'Timeout a user for specified duration', usage: '/timeout @user duration' },
                    { name: 'warn', description: 'Issue a warning to a user', usage: '/warn @user reason' },
                    { name: 'clear', description: 'Delete messages in bulk', usage: '/clear amount' },
                    { name: 'lockdown', description: 'Lock/unlock channels', usage: '/lockdown [channel]' },
                    { name: 'automod', description: 'Configure auto-moderation settings' },
                    { name: 'antiraid', description: 'Configure anti-raid protection' }
                ]
            },
            entertainment: {
                emoji: '🎉',
                title: 'Entertainment Features',
                description: PremiumUI.createGradientDescription('Simple entertainment commands for your server'),
                commands: [
                    { name: 'meme', description: 'Get random memes from popular subreddits' },
                    { name: 'joke', description: 'Get random jokes to lighten the mood' },
                    { name: 'coinflip', description: 'Flip a coin for decisions' },
                    { name: 'dice', description: 'Roll dice with customizable sides' },
                    { name: 'cat', description: 'Get random cat pictures' },
                    { name: 'dog', description: 'Get random dog pictures' }
                ]
            },
            economy: {
                emoji: '$',
                title: 'Economy System',
                description: PremiumUI.createGradientDescription('Complete virtual economy with coins, gambling, and rewards'),
                commands: [
                    { name: 'economy balance', description: 'Check your coin balance', usage: '/economy balance [@user]' },
                    { name: 'economy daily', description: 'Claim your daily coin reward' },
                    { name: 'economy work', description: 'Work to earn coins' },
                    { name: 'economy gamble', description: 'Gamble coins for big rewards', usage: '/economy gamble amount' },
                    { name: 'economy slots', description: 'Play the slot machine', usage: '/economy slots bet' },
                    { name: 'economy rob', description: 'Attempt to rob another user', usage: '/economy rob @user' },
                    { name: 'economy transfer', description: 'Transfer coins to another user', usage: '/economy transfer @user amount' },
                    { name: 'economy leaderboard', description: 'View the richest users' },
                    { name: 'economy gift', description: 'Send special gifts to friends' }
                ]
            },
            utility: {
                emoji: '✧',
                title: 'Utility Commands',
                description: PremiumUI.createGradientDescription('Essential tools for server management and information'),
                commands: [
                    { name: 'userinfo', description: 'Get detailed information about a user', usage: '/userinfo [@user]' },
                    { name: 'serverinfo', description: 'Get detailed server information' },
                    { name: 'bumpreminder', description: 'Setup automatic bump reminders for DisBoard', usage: '/bumpreminder setup' },
                    { name: 'reminder', description: 'Create custom timed reminders', usage: '/reminder setup' },
                    { name: 'embed create', description: 'Create custom embeds' },
                    { name: 'roles assign', description: 'Assign roles to users' },
                    { name: 'dashboard', description: 'View server analytics dashboard' },
                    { name: 'say', description: 'Make the bot say something' },
                    { name: 'dm', description: 'Send direct messages via bot' }
                ]
            },
            premium: {
                emoji: '♔',
                title: 'Premium Features',
                description: PremiumUI.createGradientDescription('Exclusive features for enhanced server management'),
                commands: [
                    { name: 'massmod', description: 'Perform bulk moderation actions' },
                    { name: 'clone', description: 'Clone server structure and settings' },
                    { name: 'nuke', description: 'Advanced server management (admin only)' },
                    { name: 'hotlines', description: 'Crisis support hotlines for 200+ countries' },
                    { name: 'autoresponder', description: 'Create smart auto-responses' },
                    { name: 'invitetracker', description: 'Advanced invite tracking' },
                    { name: 'leveling', description: 'XP and leveling system' },
                    { name: 'tickets', description: 'Support ticket system' },
                    { name: 'starboard', description: 'Highlight popular messages' }
                ]
            }
        };

        return categories[category] || categories.moderation;
    }
};