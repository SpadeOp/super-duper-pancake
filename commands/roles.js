const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { checkPermissions } = require('../utils/permissions');
const InteractionHelper = require('../utils/interactionHelper');
const PremiumUI = require('../utils/premiumUI');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('role')
        .setDescription('Role management commands')
        .addSubcommand(subcommand =>
            subcommand
                .setName('add')
                .setDescription('Add a role to a user')
                .addUserOption(option =>
                    option.setName('user')
                        .setDescription('User to add role to')
                        .setRequired(true))
                .addRoleOption(option =>
                    option.setName('role')
                        .setDescription('Role to add')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('remove')
                .setDescription('Remove a role from a user')
                .addUserOption(option =>
                    option.setName('user')
                        .setDescription('User to remove role from')
                        .setRequired(true))
                .addRoleOption(option =>
                    option.setName('role')
                        .setDescription('Role to remove')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('create')
                .setDescription('Create a new role')
                .addStringOption(option =>
                    option.setName('name')
                        .setDescription('Role name')
                        .setRequired(true))
                .addStringOption(option =>
                    option.setName('color')
                        .setDescription('Role color (hex code like #8A2BE2)'))
                .addBooleanOption(option =>
                    option.setName('mentionable')
                        .setDescription('Whether the role can be mentioned'))
                .addBooleanOption(option =>
                    option.setName('hoist')
                        .setDescription('Whether to display role separately')))
        .addSubcommand(subcommand =>
            subcommand
                .setName('delete')
                .setDescription('Delete a role')
                .addRoleOption(option =>
                    option.setName('role')
                        .setDescription('Role to delete')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('info')
                .setDescription('Get information about a role')
                .addRoleOption(option =>
                    option.setName('role')
                        .setDescription('Role to get info about')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('list')
                .setDescription('List all roles in the server')),

    async execute(interaction, client, database, logger) {
        if (!await InteractionHelper.safeDefer(interaction, {}, 'roles')) {
            return;
        }
        
        const subcommand = interaction.options.getSubcommand();
        
        const handlers = {
            'add': () => this.handleAddRole(interaction, logger),
            'remove': () => this.handleRemoveRole(interaction, logger),
            'create': () => this.handleCreateRole(interaction, logger),
            'delete': () => this.handleDeleteRole(interaction, logger),
            'info': () => this.handleRoleInfo(interaction),
            'list': () => this.handleListRoles(interaction)
        };

        const handler = handlers[subcommand];
        if (handler) {
            try {
                await handler();
            } catch (error) {
                console.error(`Error in role ${subcommand}:`, error);
                const errorEmbed = PremiumUI.createErrorEmbed(
                    'Role Management Error',
                    'Something went wrong with role management. Please try again!'
                );
                await InteractionHelper.safeEditReply(interaction, { embeds: [errorEmbed] }, 'roles');
            }
        }
    },

    async handleAddRole(interaction, logger) {
        if (!checkPermissions(interaction.member, PermissionFlagsBits.ManageRoles)) {
            return InteractionHelper.safeEditReply(interaction, { 
                content: '❌ You need Manage Roles permission to use this command!' 
            }, 'roles');
        }

        const user = interaction.options.getUser('user');
        const role = interaction.options.getRole('role');
        
        try {
            const member = await interaction.guild.members.fetch(user.id).catch(error => {
                if (error.code === 10007) {
                    throw new Error('USER_NOT_IN_SERVER');
                }
                throw error;
            });
            await member.roles.add(role);
            
            logger.logModerationAction(interaction.guild.id, {
                action: 'role_add',
                moderator: interaction.user,
                target: user,
                role: role
            });

            const embed = PremiumUI.createSuccessEmbed(
                'Role Assignment Complete',
                `✧ ${user.tag} has been granted the ${role} role!`
            ).addFields(
                { name: '👤 **User**', value: `${user.tag}\n\`${user.id}\``, inline: true },
                { name: '♔ **Role**', value: `${role.name}\n\`${role.id}\``, inline: true },
                { name: '✨ **Status**', value: `Successfully assigned\nActive immediately`, inline: true }
            );

            await InteractionHelper.safeEditReply(interaction, { embeds: [embed] }, 'roles');
        } catch (error) {
            console.error('Error adding role:', error);
            
            let errorMessage = '❌ Failed to add role. Check bot permissions and role hierarchy.';
            if (error.message === 'USER_NOT_IN_SERVER') {
                errorMessage = '❌ This user is not in the server anymore!';
            }
            
            await InteractionHelper.safeEditReply(interaction, { 
                content: errorMessage 
            }, 'roles');
        }
    },

    async handleRemoveRole(interaction, logger) {
        if (!checkPermissions(interaction.member, PermissionFlagsBits.ManageRoles)) {
            return InteractionHelper.safeEditReply(interaction, { 
                content: '❌ You need Manage Roles permission to use this command!' 
            }, 'roles');
        }

        const user = interaction.options.getUser('user');
        const role = interaction.options.getRole('role');
        
        try {
            const member = await interaction.guild.members.fetch(user.id).catch(error => {
                if (error.code === 10007) {
                    throw new Error('USER_NOT_IN_SERVER');
                }
                throw error;
            });
            await member.roles.remove(role);
            
            logger.logModerationAction(interaction.guild.id, {
                action: 'role_remove',
                moderator: interaction.user,
                target: user,
                role: role
            });

            const embed = PremiumUI.createSuccessEmbed(
                'Role Removal Complete',
                `✧ ${role} has been removed from ${user.tag}`
            ).addFields(
                { name: '👤 **User**', value: `${user.tag}\n\`${user.id}\``, inline: true },
                { name: '♔ **Role**', value: `${role.name}\n\`${role.id}\``, inline: true },
                { name: '✨ **Status**', value: `Successfully removed\nChanges applied`, inline: true }
            );

            await InteractionHelper.safeEditReply(interaction, { embeds: [embed] }, 'roles');
        } catch (error) {
            console.error('Error removing role:', error);
            
            let errorMessage = '❌ Failed to remove role. Check bot permissions and role hierarchy.';
            if (error.message === 'USER_NOT_IN_SERVER') {
                errorMessage = '❌ This user is not in the server anymore!';
            }
            
            await InteractionHelper.safeEditReply(interaction, { 
                content: errorMessage 
            }, 'roles');
        }
    },

    async handleCreateRole(interaction, logger) {
        if (!checkPermissions(interaction.member, PermissionFlagsBits.ManageRoles)) {
            return InteractionHelper.safeEditReply(interaction, { 
                content: '❌ You need Manage Roles permission to use this command!' 
            }, 'roles');
        }

        const name = interaction.options.getString('name');
        const color = interaction.options.getString('color') || config.colors.primary;
        const mentionable = interaction.options.getBoolean('mentionable') || false;
        const hoist = interaction.options.getBoolean('hoist') || false;
        
        try {
            const role = await interaction.guild.roles.create({
                name: name,
                color: color,
                mentionable: mentionable,
                hoist: hoist,
                reason: `Role created by ${interaction.user.tag}`
            });
            
            logger.logModerationAction(interaction.guild.id, {
                action: 'role_create',
                moderator: interaction.user,
                role: role,
                details: { name, color, mentionable, hoist }
            });

            const embed = PremiumUI.createSuccessEmbed(
                'Role Created Successfully',
                `✧ The ${role} role has been created!`
            ).addFields(
                { name: '♔ **Role Name**', value: `${role.name}\n\`${role.id}\``, inline: true },
                { name: '🎨 **Color**', value: color, inline: true },
                { name: '✨ **Settings**', value: `Mentionable: ${mentionable ? 'Yes' : 'No'}\nHoisted: ${hoist ? 'Yes' : 'No'}`, inline: true }
            );

            await InteractionHelper.safeEditReply(interaction, { embeds: [embed] }, 'roles');
        } catch (error) {
            console.error('Error creating role:', error);
            await InteractionHelper.safeEditReply(interaction, { 
                content: '❌ Failed to create role. Check bot permissions and role limits.' 
            }, 'roles');
        }
    },

    async handleDeleteRole(interaction, logger) {
        if (!checkPermissions(interaction.member, PermissionFlagsBits.ManageRoles)) {
            return InteractionHelper.safeEditReply(interaction, { 
                content: '❌ You need Manage Roles permission to use this command!' 
            }, 'roles');
        }

        const role = interaction.options.getRole('role');
        
        if (role.id === interaction.guild.id) {
            return InteractionHelper.safeEditReply(interaction, { 
                content: '❌ Cannot delete the @everyone role!' 
            }, 'roles');
        }
        
        if (!role.editable) {
            return InteractionHelper.safeEditReply(interaction, { 
                content: '❌ I cannot delete this role due to role hierarchy!' 
            }, 'roles');
        }
        
        try {
            const roleName = role.name;
            await role.delete(`Role deleted by ${interaction.user.tag}`);
            
            logger.logModerationAction(interaction.guild.id, {
                action: 'role_delete',
                moderator: interaction.user,
                details: { roleName, roleId: role.id }
            });

            const embed = PremiumUI.createSuccessEmbed(
                'Role Deleted Successfully',
                `✧ The "${roleName}" role has been deleted.`
            );

            await InteractionHelper.safeEditReply(interaction, { embeds: [embed] }, 'roles');
        } catch (error) {
            console.error('Error deleting role:', error);
            await InteractionHelper.safeEditReply(interaction, { 
                content: '❌ Failed to delete role. Check bot permissions and role hierarchy.' 
            }, 'roles');
        }
    },

    async handleRoleInfo(interaction) {
        const role = interaction.options.getRole('role');
        
        const embed = PremiumUI.createInfoEmbed(
            `Role Information: ${role.name}`,
            `Detailed information about the ${role} role`
        ).addFields(
            { name: '♔ **Role ID**', value: `\`${role.id}\``, inline: true },
            { name: '🎨 **Color**', value: role.hexColor || 'Default', inline: true },
            { name: '📅 **Created**', value: `<t:${Math.floor(role.createdTimestamp / 1000)}:F>`, inline: true },
            { name: '👥 **Members**', value: `${role.members.size} members`, inline: true },
            { name: '📍 **Position**', value: `${role.position}`, inline: true },
            { name: '⚙️ **Settings**', value: `Mentionable: ${role.mentionable ? 'Yes' : 'No'}\nHoisted: ${role.hoist ? 'Yes' : 'No'}`, inline: true }
        );

        await InteractionHelper.safeEditReply(interaction, { embeds: [embed] }, 'roles');
    },

    async handleListRoles(interaction) {
        const roles = interaction.guild.roles.cache
            .filter(role => role.id !== interaction.guild.id)
            .sort((a, b) => b.position - a.position)
            .first(20);
        
        const embed = PremiumUI.createInfoEmbed(
            `Server Roles (${interaction.guild.roles.cache.size - 1})`,
            'List of roles in this server'
        );

        if (roles.length > 0) {
            const roleList = roles.map(role => 
                `${role} - ${role.members.size} members`
            ).join('\n');
            
            embed.addFields(
                { name: '♔ **Roles**', value: roleList.substring(0, 1024), inline: false }
            );
        } else {
            embed.addFields(
                { name: '♔ **Roles**', value: 'No roles found.', inline: false }
            );
        }

        await InteractionHelper.safeEditReply(interaction, { embeds: [embed] }, 'roles');
    }
};