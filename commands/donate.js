const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const InteractionHelper = require('../utils/interactionHelper');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('donate')
        .setDescription('💰 Support the developer and help keep Berlin Bot running!'),

    async execute(interaction) {
        try {
            await interaction.deferReply();

            const paypalUrl = 'https://paypal.me/GreyX1';
            
            const embed = PremiumUI.createPremiumEmbedWithBot(interaction.client, {
                title: `${config.emojis.sparkles} Support Berlin Bot ${config.emojis.sparkles}`,
                description: `**Keep the magic alive!** ${config.emojis.heart}\n\nYour support helps Berlin Bot stay online and continue bringing amazing features to your server! Every donation, no matter how small, makes a huge difference.\n\n**Why donate?**\n${config.emojis.diamond} Keep Berlin Bot running 24/7\n${config.emojis.diamond} Fund new feature development\n${config.emojis.diamond} Support server hosting costs\n${config.emojis.diamond} Show appreciation for the work\n\n**Thank you for being amazing!** ${config.emojis.premium}`,
                color: config.colors.primary,
                fields: [
                    {
                        name: `${config.emojis.money} Donation Benefits`,
                        value: `${config.emojis.arrow} Help maintain server uptime\n${config.emojis.arrow} Support ongoing development\n${config.emojis.arrow} Enable new feature creation\n${config.emojis.arrow} Keep Berlin Bot free for everyone`,
                        inline: true
                    },
                    {
                        name: `${config.emojis.crown} VIP Recognition`,
                        value: `${config.emojis.star} Eternal gratitude from the dev\n${config.emojis.star} Join the exclusive supporters club\n${config.emojis.star} Feel great about helping others\n${config.emojis.star} Make Berlin Bot even better`,
                        inline: true
                    },
                    {
                        name: `${config.emojis.magic} Secure & Easy`,
                        value: `${config.emojis.shield} PayPal secure payments\n${config.emojis.shield} No account required\n${config.emojis.shield} Instant processing\n${config.emojis.shield} 100% safe & encrypted`,
                        inline: false
                    }
                ],
                footer: {
                    text: `I'm Berlin ♡`,
                    iconURL: interaction.client.user.displayAvatarURL()
                }
            });

            const row = new ActionRowBuilder()
                .addComponents(
                    new ButtonBuilder()
                        .setLabel('💰 Donate via PayPal')
                        .setStyle(ButtonStyle.Link)
                        .setURL(paypalUrl)
                        .setEmoji('💙')
                );

            await InteractionHelper.safeEditReply(interaction, {
                embeds: [embed],
                components: [row]
            }, 'donate');

        } catch (error) {
            console.error('Error in donate command:', error);
            try {
                if (interaction.deferred && !interaction.replied) {
                    await InteractionHelper.safeEditReply(interaction, {
                        content: '❌ Something went wrong while creating the donation panel!'
                    }, 'donate');
                } else if (!interaction.replied) {
                    await InteractionHelper.safeReply(interaction, {
                        content: '❌ Something went wrong while creating the donation panel!',
                        flags: 64
                    }, 'donate');
                }
            } catch (replyError) {
                console.error('Failed to send error response in donate command');
            }
        }
    }
};