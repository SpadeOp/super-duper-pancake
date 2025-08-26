const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { checkPermissions } = require('../utils/permissions');
const InteractionHelper = require('../utils/interactionHelper');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('nickname')
        .setDescription('Manage server nicknames')
        .addSubcommand(subcommand =>
            subcommand
                .setName('set')
                .setDescription('Set a user\'s server nickname')
                .addUserOption(option =>
                    option.setName('user')
                        .setDescription('The user to nickname')
                        .setRequired(true))
                .addStringOption(option =>
                    option.setName('nickname')
                        .setDescription('The new nickname (leave empty to reset)')
                        .setMaxLength(32)
                        .setRequired(false)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('reset')
                .setDescription('Reset a user\'s server nickname')
                .addUserOption(option =>
                    option.setName('user')
                        .setDescription('The user to reset nickname for')
                        .setRequired(true))),

    async execute(interaction, client, database, logger) {
        const member = interaction.member;

        if (!checkPermissions(member, PermissionFlagsBits.ManageNicknames)) {
            return InteractionHelper.safeReply(interaction, { 
                content: '❌ You don\'t have permission to manage nicknames.', 
                flags: 64
            }, 'nickname');
        }

        if (!await InteractionHelper.safeDefer(interaction, {}, 'nickname')) {
            return; // Interaction expired
        }

        const subcommand = interaction.options.getSubcommand();
        const target = interaction.options.getUser('user');

        try {
            const targetMember = await interaction.guild.members.fetch(target.id);
            let newNickname = null;
            let actionText = 'reset';

            if (subcommand === 'set') {
                newNickname = interaction.options.getString('nickname');
                actionText = newNickname ? 'set' : 'reset';
            }

            const oldNickname = targetMember.nickname || targetMember.user.username;
            
            await targetMember.setNickname(newNickname, `Nickname ${actionText} by ${interaction.user.tag}`);
            
            logger.logModerationAction(interaction.guild.id, {
                action: 'nickname_change',
                moderator: interaction.user,
                target,
                reason: `Nickname ${actionText}: ${oldNickname} → ${newNickname || target.username}`
            });

            const embed = new EmbedBuilder()
                .setColor(config.colors.primary)
                .setTitle(`✧ Nickname Updated`)
                .addFields(
                    { name: 'User', value: `${target.tag} (${target.id})`, inline: true },
                    { name: 'Old Nickname', value: oldNickname, inline: true },
                    { name: 'New Nickname', value: newNickname || target.username, inline: true },
                    { name: 'Changed by', value: interaction.user.tag, inline: false }
                )
                .setTimestamp();

            await interaction.editReply({ embeds: [embed] });
        } catch (error) {
            console.error('Error changing nickname:', error);
            
            let errorMessage = '❌ Failed to change nickname.';
            if (error.code === 50013) {
                errorMessage = '❌ I don\'t have permission to change this user\'s nickname. They may have higher roles than me.';
            }
            
            await interaction.editReply({ 
                content: errorMessage, 
                flags: 64
            });
        }
    }
};