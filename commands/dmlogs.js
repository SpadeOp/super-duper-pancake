const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { checkPermissions } = require('../utils/permissions');
const InteractionHelper = require('../utils/interactionHelper');
const PremiumUI = require('../utils/premiumUI');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('dmlogs')
        .setDescription('🔍 View and manage DM logs sent to the bot')
        .addSubcommand(subcommand =>
            subcommand
                .setName('view')
                .setDescription('View recent DM logs')
                .addIntegerOption(option =>
                    option.setName('limit')
                        .setDescription('Number of logs to show (1-50)')
                        .setMinValue(1)
                        .setMaxValue(50))
                .addUserOption(option =>
                    option.setName('user')
                        .setDescription('Filter logs by specific user')))
        .addSubcommand(subcommand =>
            subcommand
                .setName('settings')
                .setDescription('Configure DM log notifications')
                .addBooleanOption(option =>
                    option.setName('notify')
                        .setDescription('Enable DM notifications to bot owner')
                        .setRequired(true))
                .addUserOption(option =>
                    option.setName('owner')
                        .setDescription('Set the bot owner for notifications')))
        .addSubcommand(subcommand =>
            subcommand
                .setName('clear')
                .setDescription('Clear DM logs')
                .addUserOption(option =>
                    option.setName('user')
                        .setDescription('Clear logs for specific user (leave empty to clear all)'))),

    async execute(interaction, client, database, logger) {
        // Only bot owner or server admins can use this command
        if (!checkPermissions(interaction.member, PermissionFlagsBits.Administrator)) {
            return InteractionHelper.safeReply(interaction, { 
                content: '❌ You need Administrator permission to use this command!', 
                flags: 64
            }, 'dmlogs');
        }

        await interaction.deferReply({ flags: 64 });

        // Check if defer was successful
        if (!interaction.deferred) {
            return InteractionHelper.safeReply(interaction, { 
                content: '❌ Interaction failed to defer properly', 
                flags: 64
            }, 'dmlogs');
        }

        const subcommand = interaction.options.getSubcommand();

        try {
            switch (subcommand) {
                case 'view':
                    await this.handleView(interaction, database);
                    break;
                case 'settings':
                    await this.handleSettings(interaction, database);
                    break;
                case 'clear':
                    await this.handleClear(interaction, database);
                    break;
            }
        } catch (error) {
            console.error('Error in dmlogs command:', error);
            const errorEmbed = PremiumUI.createErrorEmbed(
                'DM Logs Error',
                'Something went wrong with the DM logs command. Please try again!',
                { client: client }
            );
            await interaction.editReply({ embeds: [errorEmbed] });
        }
    },

    async handleView(interaction, database) {
        const limit = interaction.options.getInteger('limit') || 20;
        const user = interaction.options.getUser('user');
        
        const logs = database.getDMLogs(limit, user?.id);
        
        if (logs.length === 0) {
            const embed = PremiumUI.createInfoEmbed(
                'DM Logs',
                user ? `No DM logs found for ${user.tag}` : 'No DM logs found',
                { client: interaction.client }
            );
            return await interaction.editReply({ embeds: [embed] });
        }

        const embed = PremiumUI.createInfoEmbed(
            `💬 DM Conversation Logs ${user ? `- ${user.username}` : ''}`,
            `Found ${logs.length} recent message${logs.length === 1 ? '' : 's'} • Complete conversation history`,
            { client: interaction.client }
        );

        // Add log entries as fields
        for (const log of logs.slice(0, 10)) { // Show max 10 in embed
            const logTime = new Date(log.timestamp);
            const timeString = `<t:${Math.floor(logTime.getTime() / 1000)}:R>`;
            
            let content = log.content;
            if (content.length > 200) {
                content = content.substring(0, 200) + '...';
            }
            if (!content) content = '*No text content*';

            // Determine direction and format accordingly
            const isIncoming = log.direction === 'incoming';
            const directionIcon = isIncoming ? '📥' : '📤';
            const directionText = isIncoming ? 'Received from' : 'Sent to';
            
            let fieldValue = `\`\`\`${content}\`\`\``;
            fieldValue += `⏰ ${timeString}`;
            
            if (log.attachments && log.attachments.length > 0) {
                fieldValue += `\n📎 **Files:** ${log.attachments.map(att => att.name).join(', ')}`;
            }

            if (!isIncoming && log.sentBy) {
                fieldValue += `\n👤 **Staff:** ${log.sentBy}`;
                if (log.sentFrom) {
                    fieldValue += ` (${log.sentFrom})`;
                }
            }

            embed.addFields({
                name: `${directionIcon} ${log.username || log.userTag}`,
                value: fieldValue,
                inline: false
            });
        }

        if (logs.length > 10) {
            embed.setFooter({ text: `Showing 10 of ${logs.length} total` });
        }

        await interaction.editReply({ embeds: [embed] });
    },

    async handleSettings(interaction, database) {
        const notify = interaction.options.getBoolean('notify');
        const owner = interaction.options.getUser('owner');

        const settings = { notifyOwner: notify };
        if (owner) {
            settings.ownerId = owner.id;
        }

        database.setDMLogSettings(settings);

        const embed = PremiumUI.createSuccessEmbed(
            'DM Log Settings Updated',
            `DM notifications ${notify ? 'enabled' : 'disabled'}${owner ? ` for ${owner.tag}` : ''}`,
            { client: interaction.client }
        ).addFields(
            { name: '🔔 Notifications', value: notify ? 'Enabled ✅' : 'Disabled ❌', inline: true },
            { name: '👤 Owner', value: owner ? `${owner.tag} (\`${owner.id}\`)` : 'Not set', inline: true }
        );

        await interaction.editReply({ embeds: [embed] });
    },

    async handleClear(interaction, database) {
        const user = interaction.options.getUser('user');

        database.clearDMLogs(user?.id);

        const embed = PremiumUI.createSuccessEmbed(
            'DM Logs Cleared',
            user ? `Cleared all DM logs for ${user.tag}` : 'Cleared all DM logs',
            { client: interaction.client }
        ).addFields(
            { name: '🗑️ Cleared', value: user ? `User: ${user.tag}` : 'All logs', inline: true },
            { name: '⚠️ Warning', value: 'This action cannot be undone', inline: true }
        );

        await interaction.editReply({ embeds: [embed] });
    }
};