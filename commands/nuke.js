const { SlashCommandBuilder, PermissionFlagsBits, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } = require('discord.js');
const PremiumUI = require('../utils/premiumUI');
const InteractionHelper = require('../utils/interactionHelper');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('nuke')
        .setDescription('Nuclear server destruction with password protection')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    async execute(interaction, client, database, logger) {
        // Check if command is used in a guild
        if (!interaction.guild) {
            return InteractionHelper.safeReply(interaction, {
                content: '✗ This command can only be used in servers, not in DMs.',
                flags: 64
            }, 'nuke');
        }

        // Check if member exists and has permissions
        if (!interaction.member || !interaction.member.permissions.has(PermissionFlagsBits.Administrator)) {
            return InteractionHelper.safeReply(interaction, {
                content: '❌ You need Administrator permission to use this command.',
                flags: 64
            }, 'nuke');
        }

        // Create modal for password input
        const modal = new ModalBuilder()
            .setCustomId('nuke_password_modal')
            .setTitle('! SERVER NUKE - PASSWORD REQUIRED');

        const passwordInput = new TextInputBuilder()
            .setCustomId('nuke_password')
            .setLabel('Enter the nuke password:')
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('Password required to proceed...')
            .setRequired(true)
            .setMaxLength(50);

        const confirmInput = new TextInputBuilder()
            .setCustomId('nuke_confirm')
            .setLabel('Type CONFIRM to proceed:')
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('Type CONFIRM in all caps')
            .setRequired(true)
            .setMaxLength(7);

        const reasonInput = new TextInputBuilder()
            .setCustomId('nuke_reason')
            .setLabel('Reason for nuking (optional):')
            .setStyle(TextInputStyle.Paragraph)
            .setPlaceholder('Why are you nuking this server?')
            .setRequired(false)
            .setMaxLength(500);

        const passwordRow = new ActionRowBuilder().addComponents(passwordInput);
        const confirmRow = new ActionRowBuilder().addComponents(confirmInput);
        const reasonRow = new ActionRowBuilder().addComponents(reasonInput);

        modal.addComponents(passwordRow, confirmRow, reasonRow);

        await interaction.showModal(modal);
    },

    async handleNukeModal(interaction, database, logger) {
        const password = interaction.fields.getTextInputValue('nuke_password');
        const confirm = interaction.fields.getTextInputValue('nuke_confirm');
        const reason = interaction.fields.getTextInputValue('nuke_reason') || 'No reason provided';

        // First reply to acknowledge the interaction
        await InteractionHelper.safeReply(interaction, {
            content: '⚠️ Processing nuke request...',
            flags: 64
        }, 'nuke');

        // Check password
        if (password !== 'yourmomexplodes') {
            return interaction.editReply({
                content: '✗ Invalid password. Nuke operation cancelled.',
                flags: 64
            });
        }

        // Check confirmation
        if (confirm !== 'CONFIRM') {
            return interaction.editReply({
                content: '✗ Confirmation failed. You must type CONFIRM in all caps.',
                flags: 64
            });
        }

        await interaction.editReply({
            content: '! **NUKE INITIATED** - Server destruction in progress...',
            flags: 64
        });

        try {
            const guild = interaction.guild;
            
            if (!guild) {
                return interaction.editReply({
                    content: '✗ This command can only be used in a server.',
                    flags: 64
                });
            }
            
            // Log the nuke operation
            logger.logModerationAction(guild.id, {
                action: 'server_nuke',
                moderator: interaction.user,
                reason: reason,
                timestamp: Date.now()
            });

            // Save current state before nuking
            const preNukeData = {
                guildName: guild.name,
                memberCount: guild.memberCount,
                channelCount: guild.channels.cache.size,
                roleCount: guild.roles.cache.size,
                nukedBy: interaction.user.id,
                nukedAt: Date.now(),
                reason: reason
            };

            database.updateServerConfig(guild.id, { lastNuke: preNukeData });

            // Phase 1: Delete all channels except the current one
            const channelsToDelete = guild.channels.cache.filter(ch => ch.id !== interaction.channel.id);
            let deletedChannels = 0;
            
            for (const channel of channelsToDelete.values()) {
                try {
                    await channel.delete('Server nuke operation');
                    deletedChannels++;
                } catch (error) {
                    // Continue if channel can't be deleted
                }
            }

            // Phase 2: Delete all roles except @everyone and managed roles
            const rolesToDelete = guild.roles.cache.filter(role => 
                role.id !== guild.id && !role.managed && role.editable
            );
            let deletedRoles = 0;

            for (const role of rolesToDelete.values()) {
                try {
                    await role.delete('Server nuke operation');
                    deletedRoles++;
                } catch (error) {
                    // Continue if role can't be deleted
                }
            }

            // Phase 3: Ban all members except the executor and bots
            const membersToBan = guild.members?.cache?.filter(member => 
                member.id !== interaction.user.id && 
                !member.user.bot && 
                member.bannable
            ) || new Map();
            let bannedMembers = 0;

            for (const member of membersToBan.values()) {
                try {
                    await member.ban({ reason: `Server nuke by ${interaction.user.tag}: ${reason}` });
                    bannedMembers++;
                } catch (error) {
                    // Continue if member can't be banned
                }
            }

            // Phase 4: Create aftermath channels
            try {
                const category = await guild.channels.create({
                    name: '!-POST-NUKE-!',
                    type: 4, // Category
                    reason: 'Post-nuke reconstruction'
                });

                const logChannel = await guild.channels.create({
                    name: 'nuke-log',
                    type: 0, // Text channel
                    parent: category.id,
                    topic: `Server nuked by ${interaction.user.tag} on ${new Date().toISOString()}`,
                    reason: 'Post-nuke log channel'
                });

                const generalChannel = await guild.channels.create({
                    name: 'general',
                    type: 0, // Text channel
                    parent: category.id,
                    reason: 'Post-nuke general channel'
                });

                // Send nuke completion report
                const nukeEmbed = PremiumUI.createErrorEmbed(
                    'SERVER NUKE COMPLETED',
                    `Server has been successfully nuked by ${interaction.user.tag}`
                );

                nukeEmbed.addFields(
                    { name: '※ Destruction Summary', value: `\`\`\`yaml\nChannels Deleted: ${deletedChannels}\nRoles Deleted: ${deletedRoles}\nMembers Banned: ${bannedMembers}\nExecuted By: ${interaction.user.tag}\nReason: ${reason}\n\nDate: ${new Date().toLocaleString()}\`\`\``, inline: false },
                    { name: '! Recovery Info', value: 'Use `/backup restore` if you have a recent backup, or contact server owner for manual restoration.', inline: false }
                );

                await logChannel.send({ embeds: [nukeEmbed] });

            } catch (error) {
                console.error('Error creating post-nuke channels:', error);
            }

            // Final update to original channel if it still exists
            try {
                await interaction.editReply({
                    content: `✓ **NUKE COMPLETED**\n\nChannels deleted: ${deletedChannels}\nRoles deleted: ${deletedRoles}\nMembers banned: ${bannedMembers}\n\nServer has been successfully nuked by ${interaction.user.tag}.`
                });
            } catch (error) {
                // Original channel might have been deleted
            }

        } catch (error) {
            console.error('Nuke operation error:', error);
            try {
                await interaction.editReply({
                    content: '✗ Nuke operation failed. Server may be partially destroyed.'
                });
            } catch (e) {
                // Interaction might be gone
            }
        }
    }
};