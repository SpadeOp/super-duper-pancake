const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const InteractionHelper = require('../utils/interactionHelper');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('invite')
        .setDescription('Invite me to your server or get server invite links!'),

    async execute(interaction) {
        try {
            await interaction.deferReply();

            const botInviteLink = `https://discord.com/api/oauth2/authorize?client_id=${interaction.client.user.id}&permissions=8&scope=bot%20applications.commands`;
            
            const embed = PremiumUI.createPremiumEmbedWithBot(interaction.client, {
                title: `Invite & Share Hub`,
                description: `**Spread the magic everywhere!**\n\nWant to bring me to another server? Or share this amazing community with friends? I've got you covered!\n\n**Choose your adventure below!**`,
                color: config.colors.primary,
                fields: [
                    {
                        name: `**Invite Bot**`,
                        value: `Add me to your server\nFull admin permissions included\nInstant setup & ready to use!`,
                        inline: true
                    },
                    {
                        name: `**Server Invite**`,
                        value: `Share this server with friends\nGrow your community\nSpread the love!`,
                        inline: true
                    },
                    {
                        name: `**Why Choose Me?**`,
                        value: `Premium UI & beautiful embeds\nAnime GIFs & roleplay commands\nAdvanced moderation tools\nFun games & entertainment\nConstantly growing features!`,
                        inline: false
                    }
                ]
            });

            const row = new ActionRowBuilder()
                .addComponents(
                    new ButtonBuilder()
                        .setLabel('Invite Bot')
                        .setStyle(ButtonStyle.Link)
                        .setURL(botInviteLink)
                        .setEmoji('🔗'),
                    new ButtonBuilder()
                        .setCustomId('server_invite')
                        .setLabel('Get Server Invite')
                        .setStyle(ButtonStyle.Primary)
                        .setEmoji('🎯')
                );

            await InteractionHelper.safeEditReply(interaction, {
                embeds: [embed],
                components: [row]
            }, 'invite');

        } catch (error) {
            console.error('Error in invite command:', error);
            try {
                if (interaction.deferred && !interaction.replied) {
                    await InteractionHelper.safeEditReply(interaction, {
                        content: '❌ Something went wrong while creating the invite panel!'
                    }, 'invite');
                } else if (!interaction.replied) {
                    await InteractionHelper.safeEditReply(interaction, {
                        content: '❌ Something went wrong while creating the invite panel!',
                        flags: 64
                    }, 'invite');
                }
            } catch (replyError) {
                console.error('Failed to send error response');
            }
        }
    }
};