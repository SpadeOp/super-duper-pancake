const { EmbedBuilder } = require('discord.js');
const PremiumUI = require('./premiumUI');
const config = require('../config/config.json');

class GamificationSystem {
    constructor() {
        this.badges = {
            // Activity Badges
            'first_message': { emoji: '🌸', name: 'First Blossom', description: 'Sent your first message!', rarity: 'common' },
            'chatty': { emoji: '💬', name: 'Chatterbox', description: 'Sent 100 messages', rarity: 'common' },
            'social_butterfly': { emoji: '🦋', name: 'Social Butterfly', description: 'Sent 1000 messages', rarity: 'rare' },
            'legendary_speaker': { emoji: '🎤', name: 'Legendary Speaker', description: 'Sent 10000 messages', rarity: 'legendary' },
            
            // Time Badges
            'early_bird': { emoji: '🌅', name: 'Early Bird', description: 'Active before 6 AM', rarity: 'uncommon' },
            'night_owl': { emoji: '🦉', name: 'Night Owl', description: 'Active after midnight', rarity: 'uncommon' },
            'consistent': { emoji: '📅', name: 'Consistent', description: 'Active 7 days in a row', rarity: 'rare' },
            'veteran': { emoji: '⭐', name: 'Server Veteran', description: 'Member for 1 year', rarity: 'epic' },
            
            // Interaction Badges
            'emoji_lover': { emoji: '😍', name: 'Emoji Enthusiast', description: 'Used 50 different emojis', rarity: 'common' },
            'reactor': { emoji: '❤️', name: 'React Master', description: 'Added 500 reactions', rarity: 'uncommon' },
            'helpful': { emoji: '🤝', name: 'Helpful Soul', description: 'Helped 25 members', rarity: 'rare' },
            'meme_lord': { emoji: '😂', name: 'Meme Lord', description: 'Shared 100 memes', rarity: 'epic' },
            
            // Special Badges
            'supporter': { emoji: '💎', name: 'Server Supporter', description: 'Boosted the server', rarity: 'legendary' },
            'event_host': { emoji: '🎉', name: 'Event Master', description: 'Hosted 5 events', rarity: 'epic' },
            'voice_champion': { emoji: '🎵', name: 'Voice Champion', description: '100 hours in voice', rarity: 'rare' },
            'birthday_star': { emoji: '🎂', name: 'Birthday Star', description: 'Celebrated birthday here', rarity: 'special' },
            
            // Achievement Badges
            'first_boost': { emoji: '🚀', name: 'First Boost', description: 'First server booster', rarity: 'legendary' },
            'invite_champion': { emoji: '📨', name: 'Invite Champion', description: 'Invited 50 members', rarity: 'epic' },
            'quiz_master': { emoji: '🧠', name: 'Quiz Master', description: 'Won 10 trivia games', rarity: 'rare' },
            'economy_tycoon': { emoji: '💰', name: 'Economy Tycoon', description: '1M coins earned', rarity: 'legendary' }
        };

        this.rarityColors = {
            'common': '#E6E6FA',
            'uncommon': '#9370DB', 
            'rare': '#8B008B',
            'epic': '#663399',
            'legendary': '#DC143C',
            'special': '#FFD700'
        };

        this.rarityEmojis = {
            'common': '⚪',
            'uncommon': '🟢', 
            'rare': '🔵',
            'epic': '🟣',
            'legendary': '🟠',
            'special': '🌟'
        };
    }

    // Create animated badge notification
    createBadgeUnlockEmbed(userId, badgeId) {
        const badge = this.badges[badgeId];
        if (!badge) return null;

        const embed = PremiumUI.createPremiumEmbed({
            title: 'New Badge Unlocked!',
            description: `✧ Congratulations! You've earned a new achievement!`,
            color: this.rarityColors[badge.rarity]
        });

        embed.addFields(
            {
                name: `${this.rarityEmojis[badge.rarity]} ${badge.name}`,
                value: `${badge.emoji} **${badge.description}**`,
                inline: false
            },
            {
                name: `💎 Rarity`,
                value: `\`\`\`yaml\n${badge.rarity.toUpperCase()}\`\`\``,
                inline: true
            },
            {
                name: `⭐ Achievement`,
                value: `\`\`\`diff\n+ Badge Earned!\`\`\``,
                inline: true
            }
        );

        return embed;
    }

    // Create user profile with badges
    createProfileEmbed(user, userStats, userBadges) {
        const embed = PremiumUI.createPremiumEmbed({
            title: `${user.username}'s Profile`,
            description: PremiumUI.createGradientDescription('Member achievements and statistics'),
            color: config.colors.primary,
            thumbnail: user.displayAvatarURL({ dynamic: true })
        });

        // Activity Stats
        const activityStats = {
            'Messages': PremiumUI.formatNumber(userStats.messages || 0),
            'Reactions': PremiumUI.formatNumber(userStats.reactions || 0),
            'Voice Hours': `${Math.floor((userStats.voiceTime || 0) / 3600000)}h`,
            'Days Active': userStats.activeDays || 0
        };

        Object.entries(activityStats).forEach(([key, value]) => {
            embed.addFields({
                name: `⭐ ${key}`,
                value: `\`\`\`fix\n${value}\`\`\``,
                inline: true
            });
        });

        // Display badges
        if (userBadges && userBadges.length > 0) {
            const badgeDisplay = userBadges.map(badgeId => {
                const badge = this.badges[badgeId];
                return badge ? `${badge.emoji} ${badge.name}` : '';
            }).filter(Boolean).join('\n') || 'No badges yet';

            embed.addFields({
                name: `👑 Badge Collection (${userBadges.length})`,
                value: badgeDisplay.length > 1024 ? badgeDisplay.substring(0, 1021) + '...' : badgeDisplay,
                inline: false
            });
        }

        return embed;
    }

    // Check for badge achievements
    checkBadgeAchievements(userId, guildId, stats, database) {
        const achievements = [];
        const userBadges = database.getUserBadges(guildId, userId) || [];

        // Message-based badges
        if (stats.messages >= 1 && !userBadges.includes('first_message')) {
            achievements.push('first_message');
        }
        if (stats.messages >= 100 && !userBadges.includes('chatty')) {
            achievements.push('chatty');
        }
        if (stats.messages >= 1000 && !userBadges.includes('social_butterfly')) {
            achievements.push('social_butterfly');
        }
        if (stats.messages >= 10000 && !userBadges.includes('legendary_speaker')) {
            achievements.push('legendary_speaker');
        }

        // Time-based badges
        const hour = new Date().getHours();
        if (hour < 6 && !userBadges.includes('early_bird')) {
            achievements.push('early_bird');
        }
        if (hour >= 0 && hour < 3 && !userBadges.includes('night_owl')) {
            achievements.push('night_owl');
        }

        // Reaction badges
        if (stats.reactions >= 500 && !userBadges.includes('reactor')) {
            achievements.push('reactor');
        }

        return achievements;
    }

    // Create leaderboard with gamification
    createLeaderboardEmbed(topUsers, category = 'messages') {
        const embed = PremiumUI.createPremiumEmbed({
            title: `👑 Server Leaderboard`,
            description: PremiumUI.createGradientDescription(`Top performers in ${category}`),
            color: config.colors.primary
        });

        const medals = ['🥇', '🥈', '🥉'];
        
        topUsers.forEach((user, index) => {
            const medal = index < 3 ? medals[index] : `${index + 1}.`;
            const badge = index === 0 ? '👑' : index < 3 ? '⭐' : '♡';
            
            embed.addFields({
                name: `${medal} ${user.username}`,
                value: `${badge} **${PremiumUI.formatNumber(user[category])}** ${category}`,
                inline: true
            });
        });

        return embed;
    }

    // Create progress bar for next achievement
    createProgressEmbed(userId, stats) {
        const embed = PremiumUI.createPremiumEmbed({
            title: 'Achievement Progress',
            description: PremiumUI.createGradientDescription('Your journey to the next milestone'),
            color: config.colors.primary
        });

        // Calculate progress for various achievements
        const progressBars = [];

        // Message progress
        const messageTargets = [100, 1000, 10000];
        for (const target of messageTargets) {
            if (stats.messages < target) {
                const progress = PremiumUI.createProgressBar(stats.messages, target, 15);
                progressBars.push({
                    name: `✧ Messages to ${PremiumUI.formatNumber(target)}`,
                    value: `${progress}\n\`${stats.messages}/${target}\``
                });
                break;
            }
        }

        // Reaction progress
        if (stats.reactions < 500) {
            const progress = PremiumUI.createProgressBar(stats.reactions, 500, 15);
            progressBars.push({
                name: `♡ Reactions to 500`,
                value: `${progress}\n\`${stats.reactions}/500\``
            });
        }

        progressBars.forEach(bar => {
            embed.addFields({
                name: bar.name,
                value: bar.value,
                inline: false
            });
        });

        return embed;
    }
}

module.exports = GamificationSystem;