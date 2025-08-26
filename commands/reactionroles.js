const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const { checkPermissions } = require('../utils/permissions');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('reactionrole')
        .setDescription('Reaction role system commands')
        .addSubcommand(subcommand =>
            subcommand
                .setName('create')
                .setDescription('Create a reaction role message')
                .addStringOption(option =>
                    option.setName('title')
                        .setDescription('Title for the reaction role message')
                        .setRequired(true))
                .addStringOption(option =>
                    option.setName('description')
                        .setDescription('Description for the reaction role message')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('add')
                .setDescription('Add a role option to a reaction role message')
                .addStringOption(option =>
                    option.setName('message_id')
                        .setDescription('Message ID of the reaction role message')
                        .setRequired(true))
                .addRoleOption(option =>
                    option.setName('role')
                        .setDescription('Role to add')
                        .setRequired(true))
                .addStringOption(option =>
                    option.setName('emoji')
                        .setDescription('Emoji for this role')
                        .setRequired(true))
                .addStringOption(option =>
                    option.setName('description')
                        .setDescription('Description for this role option')
                        .setRequired(true)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('remove')
                .setDescription('Remove a role option from a reaction role message')
                .addStringOption(option =>
                    option.setName('message_id')
                        .setDescription('Message ID of the reaction role message')
                        .setRequired(true))
                .addRoleOption(option =>
                    option.setName('role')
                        .setDescription('Role to remove')
                        .setRequired(true))),

    async execute(interaction, client, database, logger) {
        await interaction.deferReply();
        
        const subcommand = interaction.options.getSubcommand();

        switch (subcommand) {
            case 'create':
                await this.handleCreate(interaction, database);
                break;
            case 'add':
                await this.handleAdd(interaction, database);
                break;
            case 'remove':
                await this.handleRemove(interaction, database);
                break;
        }
    },

    async handleCreate(interaction, database) {
        if (!checkPermissions(interaction.member, PermissionFlagsBits.ManageRoles)) {
            return interaction.editReply({ 
                content: '❌ You need Manage Roles permission to create reaction roles!', 
                flags: 64 
            });
        }

        const title = interaction.options.getString('title');
        const description = interaction.options.getString('description');

        const embed = new EmbedBuilder()
            .setColor(config.colors.primary)
            .setTitle(`👑 ${title}`)
            .setDescription(description)
            .addFields(
                { name: '📝 How to use', value: 'Select a role from the dropdown below!', inline: false }
            )
            .setFooter({ text: 'Click the dropdown to get your roles!' })
            .setTimestamp();

        const selectMenu = new ActionRowBuilder()
            .addComponents(
                new StringSelectMenuBuilder()
                    .setCustomId('reaction_role_select')
                    .setPlaceholder('Select your roles here! 💖')
                    .setMinValues(0)
                    .setMaxValues(1)
                    .addOptions({
                        label: 'No roles available yet',
                        description: 'Admin needs to add roles first',
                        value: 'none'
                    })
            );

        const message = await interaction.channel.send({ embeds: [embed], components: [selectMenu] });

        // Save reaction role data
        const reactionRoles = database.loadJSON('reactionroles.json', {});
        reactionRoles[message.id] = {
            guildId: interaction.guild.id,
            channelId: interaction.channel.id,
            title,
            description,
            roles: {}
        };
        database.saveJSON('reactionroles.json', reactionRoles);

        await interaction.editReply({ 
            content: `✅ Reaction role message created! Use \`/reactionrole add\` to add role options.`, 
            flags: 64 
        });
    },

    async handleAdd(interaction, database) {
        if (!checkPermissions(interaction.member, PermissionFlagsBits.ManageRoles)) {
            return interaction.editReply({ 
                content: '❌ You need Manage Roles permission to manage reaction roles!', 
                flags: 64 
            });
        }

        const messageId = interaction.options.getString('message_id');
        const role = interaction.options.getRole('role');
        const emoji = interaction.options.getString('emoji');
        const description = interaction.options.getString('description');

        const reactionRoles = database.loadJSON('reactionroles.json', {});
        const reactionRole = reactionRoles[messageId];

        if (!reactionRole) {
            return interaction.editReply({ 
                content: '❌ Reaction role message not found!', 
                flags: 64 
            });
        }

        reactionRole.roles[role.id] = {
            emoji,
            description,
            name: role.name
        };

        database.saveJSON('reactionroles.json', reactionRoles);

        // Update the message
        try {
            const channel = await interaction.client.channels.fetch(reactionRole.channelId);
            const message = await channel.messages.fetch(messageId);

            const options = Object.entries(reactionRole.roles).map(([roleId, roleData]) => ({
                label: roleData.name,
                description: roleData.description,
                value: roleId,
                emoji: roleData.emoji
            }));

            const selectMenu = new ActionRowBuilder()
                .addComponents(
                    new StringSelectMenuBuilder()
                        .setCustomId('reaction_role_select')
                        .setPlaceholder('Select your roles here! 💖')
                        .setMinValues(0)
                        .setMaxValues(Math.min(options.length, 25))
                        .addOptions(options)
                );

            await message.edit({ components: [selectMenu] });

            const embed = PremiumUI.createSuccessEmbed(
                'Role Added Successfully!',
                `Successfully added ${role.name} to reaction role message`
            );
            
            embed.addFields(
                { name: 'Role', value: role.name, inline: true },
                { name: 'Emoji', value: emoji, inline: true },
                { name: 'Description', value: description, inline: false }
            );

            await interaction.editReply({ embeds: [embed] });
        } catch (error) {
            console.error('Error updating reaction role message:', error);
            await interaction.editReply({ 
                content: '❌ Failed to update reaction role message!', 
                flags: 64 
            });
        }
    },

    async handleRemove(interaction, database) {
        if (!checkPermissions(interaction.member, PermissionFlagsBits.ManageRoles)) {
            return interaction.editReply({ 
                content: '❌ You need Manage Roles permission to manage reaction roles!', 
                flags: 64 
            });
        }

        const messageId = interaction.options.getString('message_id');
        const role = interaction.options.getRole('role');

        const reactionRoles = database.loadJSON('reactionroles.json', {});
        const reactionRole = reactionRoles[messageId];

        if (!reactionRole || !reactionRole.roles[role.id]) {
            return interaction.editReply({ 
                content: '❌ Role not found in reaction role message!', 
                flags: 64 
            });
        }

        delete reactionRole.roles[role.id];
        database.saveJSON('reactionroles.json', reactionRoles);

        // Update the message
        try {
            const channel = await interaction.client.channels.fetch(reactionRole.channelId);
            const message = await channel.messages.fetch(messageId);

            const options = Object.entries(reactionRole.roles).map(([roleId, roleData]) => ({
                label: roleData.name,
                description: roleData.description,
                value: roleId,
                emoji: roleData.emoji
            }));

            if (options.length === 0) {
                options.push({
                    label: 'No roles available',
                    description: 'Admin needs to add roles',
                    value: 'none'
                });
            }

            const selectMenu = new ActionRowBuilder()
                .addComponents(
                    new StringSelectMenuBuilder()
                        .setCustomId('reaction_role_select')
                        .setPlaceholder('Select your roles here! 💖')
                        .setMinValues(0)
                        .setMaxValues(Math.min(options.length, 25))
                        .addOptions(options)
                );

            await message.edit({ components: [selectMenu] });

            const embed = new EmbedBuilder()
                .setColor(config.colors.success)
                .setTitle('✅ Role Removed Successfully!')
                .setDescription(`${role.name} has been removed from the reaction role message!`)
                .setTimestamp();

            await interaction.editReply({ embeds: [embed] });
        } catch (error) {
            console.error('Error updating reaction role message:', error);
            await interaction.editReply({ 
                content: '❌ Failed to update reaction role message!', 
                flags: 64 
            });
        }
    },

    async handleReactionRoleSelect(interaction, database) {
        const messageId = interaction.message.id;
        const selectedRoles = interaction.values;

        const reactionRoles = database.loadJSON('reactionroles.json', {});
        const reactionRole = reactionRoles[messageId];

        if (!reactionRole) {
            return interaction.editReply({ 
                content: '❌ Reaction role data not found!', 
                flags: 64 
            });
        }

        if (selectedRoles.includes('none')) {
            return interaction.editReply({ 
                content: '❌ No roles are available yet!', 
                flags: 64 
            });
        }

        try {
            const member = interaction.member;
            const rolesToAdd = [];
            const rolesToRemove = [];

            // Check which roles to add/remove
            for (const [roleId, roleData] of Object.entries(reactionRole.roles)) {
                const hasRole = member.roles.cache.has(roleId);
                const shouldHave = selectedRoles.includes(roleId);

                if (!hasRole && shouldHave) {
                    rolesToAdd.push(roleId);
                } else if (hasRole && !shouldHave) {
                    rolesToRemove.push(roleId);
                }
            }

            // Apply role changes
            if (rolesToAdd.length > 0) {
                await member.roles.add(rolesToAdd);
            }
            if (rolesToRemove.length > 0) {
                await member.roles.remove(rolesToRemove);
            }

            const addedRoles = rolesToAdd.map(id => reactionRole.roles[id].name);
            const removedRoles = rolesToRemove.map(id => reactionRole.roles[id].name);

            let responseText = '✅ Roles updated successfully! 💖\n\n';
            if (addedRoles.length > 0) {
                responseText += `**Added:** ${addedRoles.join(', ')}\n`;
            }
            if (removedRoles.length > 0) {
                responseText += `**Removed:** ${removedRoles.join(', ')}\n`;
            }
            if (addedRoles.length === 0 && removedRoles.length === 0) {
                responseText = '✅ No changes needed! Your roles are already up to date! 💖';
            }

            await interaction.editReply({ content: responseText });
        } catch (error) {
            console.error('Error managing reaction roles:', error);
            await interaction.editReply({ 
                content: '❌ Failed to update your roles! Please try again.', 
                flags: 64 
            });
        }
    }
};