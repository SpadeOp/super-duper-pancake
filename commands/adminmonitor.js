const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { getInstance } = require('../utils/connectionPool');
const PremiumUI = require('../utils/premiumUI');

const pool = getInstance();

module.exports = {
    data: new SlashCommandBuilder()
        .setName('adminmonitor')
        .setDescription('Configure admin activity monitoring system')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addSubcommand(subcommand =>
            subcommand
                .setName('add')
                .setDescription('Add a role to admin monitoring')
                .addRoleOption(option =>
                    option.setName('role')
                        .setDescription('The admin role to monitor')
                        .setRequired(true))
                .addIntegerOption(option =>
                    option.setName('days')
                        .setDescription('Days of inactivity before warning (default: 2)')
                        .setMinValue(1)
                        .setMaxValue(30)
                        .setRequired(false))
                .addIntegerOption(option =>
                    option.setName('warnings')
                        .setDescription('Maximum warnings before role removal (default: 3)')
                        .setMinValue(1)
                        .setMaxValue(10)
                        .setRequired(false)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('remove')
                .setDescription('Remove a role from admin monitoring')
                .addRoleOption(option =>
                    option.setName('role')
                        .setDescription('The role to stop monitoring')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('list')
                .setDescription('List all monitored admin roles'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('reset')
                .setDescription('Reset warnings for a user')
                .addUserOption(option =>
                    option.setName('user')
                        .setDescription('The user to reset warnings for')
                        .setRequired(true))
                .addRoleOption(option =>
                    option.setName('role')
                        .setDescription('The specific role to reset warnings for')
                        .setRequired(false))),

    async execute(interaction) {
        await interaction.deferReply();

        const subcommand = interaction.options.getSubcommand();
        const guildId = interaction.guild.id;

        try {
            switch (subcommand) {
                case 'add':
                    await this.handleAdd(interaction, guildId);
                    break;
                case 'remove':
                    await this.handleRemove(interaction, guildId);
                    break;
                case 'list':
                    await this.handleList(interaction, guildId);
                    break;
                case 'reset':
                    await this.handleReset(interaction, guildId);
                    break;
            }
        } catch (error) {
            console.error('Admin Monitor Error:', error);
            const errorEmbed = PremiumUI.createErrorEmbed(
                'Command Failed',
                'An error occurred while processing your request. Please try again.',
                { client: interaction.client }
            );
            await interaction.editReply({ embeds: [errorEmbed] });
        }
    },

    async handleAdd(interaction, guildId) {
        const role = interaction.options.getRole('role');
        const inactiveDays = interaction.options.getInteger('days') || 2;
        const maxWarnings = interaction.options.getInteger('warnings') || 3;

        // Check if role has admin permissions
        if (!role.permissions.has(PermissionFlagsBits.Administrator)) {
            const errorEmbed = PremiumUI.createErrorEmbed(
                'Invalid Role',
                'The selected role must have Administrator permissions to be monitored.',
                { client: interaction.client }
            );
            return await interaction.editReply({ embeds: [errorEmbed] });
        }

        // Check if bot's role is higher than the target role
        const botMember = interaction.guild.members.cache.get(interaction.client.user.id);
        if (botMember.roles.highest.position <= role.position) {
            const errorEmbed = PremiumUI.createErrorEmbed(
                'Insufficient Permissions',
                'My role must be higher than the role you want to monitor in order to remove it when needed.',
                { client: interaction.client }
            );
            return await interaction.editReply({ embeds: [errorEmbed] });
        }

        // Check if role is already being monitored
        const existingConfig = await pool.query(
            'SELECT * FROM admin_monitor_configs WHERE guild_id = $1 AND role_id = $2',
            [guildId, role.id]
        );

        if (existingConfig.rows.length > 0) {
            // Update existing configuration
            await pool.query(
                'UPDATE admin_monitor_configs SET inactive_days = $1, max_warnings = $2, is_active = true, updated_at = NOW() WHERE guild_id = $3 AND role_id = $4',
                [inactiveDays, maxWarnings, guildId, role.id]
            );

            const successEmbed = PremiumUI.createSuccessEmbed(
                'Monitoring Updated',
                `Successfully updated monitoring for ${role}\n\n` +
                `**Configuration:**\n` +
                `• Inactive Days: ${inactiveDays}\n` +
                `• Max Warnings: ${maxWarnings}\n` +
                `• Status: Active`,
                { client: interaction.client }
            );
            return await interaction.editReply({ embeds: [successEmbed] });
        }

        // Create new monitoring configuration
        await pool.query(
            'INSERT INTO admin_monitor_configs (guild_id, role_id, inactive_days, max_warnings, is_active) VALUES ($1, $2, $3, $4, true)',
            [guildId, role.id, inactiveDays, maxWarnings]
        );

        // Initialize activity tracking for current role members
        const roleMembers = role.members;
        const now = new Date();

        for (const [memberId, member] of roleMembers) {
            if (!member.user.bot) {
                await pool.query(
                    'INSERT INTO admin_activity_logs (guild_id, user_id, role_id, last_message_at) VALUES ($1, $2, $3, $4) ON CONFLICT (guild_id, user_id, role_id) DO NOTHING',
                    [guildId, memberId, role.id, now]
                );
            }
        }

        const successEmbed = PremiumUI.createSuccessEmbed(
            'Monitoring Added',
            `Successfully added monitoring for ${role}\n\n` +
            `**Configuration:**\n` +
            `• Inactive Days: ${inactiveDays}\n` +
            `• Max Warnings: ${maxWarnings}\n` +
            `• Tracked Members: ${roleMembers.size}\n` +
            `• Status: Active`,
            { client: interaction.client }
        );

        await interaction.editReply({ embeds: [successEmbed] });
    },

    async handleRemove(interaction, guildId) {
        const role = interaction.options.getRole('role');

        // Check if role is being monitored
        const existingConfig = await pool.query(
            'SELECT * FROM admin_monitor_configs WHERE guild_id = $1 AND role_id = $2',
            [guildId, role.id]
        );

        if (existingConfig.rows.length === 0) {
            const errorEmbed = PremiumUI.createErrorEmbed(
                'Role Not Monitored',
                `${role} is not currently being monitored.`,
                { client: interaction.client }
            );
            return await interaction.editReply({ embeds: [errorEmbed] });
        }

        // Deactivate monitoring (keep data for potential reactivation)
        await pool.query(
            'UPDATE admin_monitor_configs SET is_active = false, updated_at = NOW() WHERE guild_id = $1 AND role_id = $2',
            [guildId, role.id]
        );

        const successEmbed = PremiumUI.createSuccessEmbed(
            'Monitoring Removed',
            `Successfully stopped monitoring ${role}\n\n` +
            `**Note:** Historical data has been preserved. You can reactivate monitoring by adding the role again.`,
            { client: interaction.client }
        );

        await interaction.editReply({ embeds: [successEmbed] });
    },

    async handleList(interaction, guildId) {
        const configs = await pool.query(
            'SELECT * FROM admin_monitor_configs WHERE guild_id = $1 AND is_active = true',
            [guildId]
        );

        if (configs.rows.length === 0) {
            const infoEmbed = PremiumUI.createInfoEmbed(
                'No Monitored Roles',
                'No admin roles are currently being monitored.\n\nUse `/adminmonitor add` to start monitoring a role.',
                { client: interaction.client }
            );
            return await interaction.editReply({ embeds: [infoEmbed] });
        }

        let description = '';
        for (const config of configs.rows) {
            const role = interaction.guild.roles.cache.get(config.role_id);
            const roleName = role ? role.toString() : `Deleted Role (${config.role_id})`;
            
            // Get member count for this role
            const memberCount = role ? role.members.size : 0;
            
            // Get warning count for this role
            const warningCount = await pool.query(
                'SELECT COUNT(*) FROM admin_warnings WHERE guild_id = $1 AND role_id = $2',
                [guildId, config.role_id]
            );

            description += `**${roleName}**\n`;
            description += `• Inactive Days: ${config.inactive_days}\n`;
            description += `• Max Warnings: ${config.max_warnings}\n`;
            description += `• Members: ${memberCount}\n`;
            description += `• Active Warnings: ${warningCount.rows[0].count}\n\n`;
        }

        const listEmbed = PremiumUI.createInfoEmbed(
            'Monitored Admin Roles',
            description.trim(),
            { client: interaction.client }
        );

        await interaction.editReply({ embeds: [listEmbed] });
    },

    async handleReset(interaction, guildId) {
        const user = interaction.options.getUser('user');
        const role = interaction.options.getRole('role');

        let query = 'SELECT * FROM admin_warnings WHERE guild_id = $1 AND user_id = $2';
        let params = [guildId, user.id];

        if (role) {
            query += ' AND role_id = $3';
            params.push(role.id);
        }

        // Get current warnings before reset
        const currentWarnings = await pool.query(query, params);

        if (currentWarnings.rows.length === 0) {
            const infoEmbed = PremiumUI.createInfoEmbed(
                'No Warnings Found',
                `${user} has no warnings${role ? ` for ${role}` : ''} to reset.`,
                { client: interaction.client }
            );
            return await interaction.editReply({ embeds: [infoEmbed] });
        }

        // Reset warnings
        let updateQuery = 'UPDATE admin_warnings SET warning_count = 0, last_warning_at = NULL, updated_at = NOW() WHERE guild_id = $1 AND user_id = $2';
        let updateParams = [guildId, user.id];

        if (role) {
            updateQuery += ' AND role_id = $3';
            updateParams.push(role.id);
        }

        await pool.query(updateQuery, updateParams);

        const successEmbed = PremiumUI.createSuccessEmbed(
            'Warnings Reset',
            `Successfully reset warnings for ${user}${role ? ` for role ${role}` : ''}\n\n` +
            `**Previous Warning Count:** ${currentWarnings.rows.reduce((total, w) => total + w.warning_count, 0)}`,
            { client: interaction.client }
        );

        await interaction.editReply({ embeds: [successEmbed] });
    }
};