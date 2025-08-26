const { SlashCommandBuilder } = require('discord.js');
const PremiumUI = require('./premiumUI');
const config = require('../config/config.json');
const tenorApi = require('./tenorApi');

class ActionCommands {
    /**
     * Creates a standardized action command
     * @param {string} actionName - The action name (e.g., 'bite', 'kiss', 'slap')
     * @param {string} emoji - The emoji for the action
     * @param {string} description - Command description
     * @param {Object} messages - Object containing different message variations
     * @param {string} flavorText - The flavor text for the embed description
     */
    static createActionCommand(actionName, emoji, description, messages, flavorText) {
        return {
            data: new SlashCommandBuilder()
                .setName(actionName)
                .setDescription(`${emoji} ${description}`)
                .addUserOption(option =>
                    option.setName('user')
                        .setDescription(`Who to ${actionName}`)
                        .setRequired(true)),

            async execute(interaction, client, database, logger) {
                if (interaction.replied || interaction.deferred) return;

                const targetUser = interaction.options.getUser('user');
                const author = interaction.user;
                
                // Get random GIF from Tenor API
                const randomGif = await tenorApi.getActionGif(actionName);
                
                // Create action text
                let actionText;
                if (targetUser.id === author.id) {
                    actionText = messages.self.replace('{author}', author.displayName);
                } else if (targetUser.bot && targetUser.id === client.user.id) {
                    actionText = messages.bot.replace('{author}', author.displayName);
                } else {
                    actionText = messages.user
                        .replace('{author}', author.displayName)
                        .replace('{target}', targetUser.displayName);
                }

                const embed = PremiumUI.createPremiumEmbedWithBot(client, {
                    title: `✧ ${messages.title} ${emoji}`,
                    description: `✿ ${actionText}\n𖹭 ${flavorText}`,
                    color: config.colors.primary,
                    image: randomGif
                });

                await interaction.reply({ embeds: [embed] });
            }
        };
    }

    /**
     * Common action messages template
     */
    static getActionMessages(actionName, title, selfMessage, botMessage, userMessage) {
        return {
            title,
            self: `**{author}** ${selfMessage} ✧`,
            bot: `**{author}** ${actionName}d **Berlin**! ${botMessage}`,
            user: `**{author}** ${actionName}d **{target}**!`
        };
    }
}

module.exports = ActionCommands;