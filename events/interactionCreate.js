const { InteractionType } = require('discord.js');

module.exports = {
    once: false,
    
    async execute(client, database, logger, autoMod, interaction) {
        try {
            // Handle slash commands
            if (interaction.type === InteractionType.ApplicationCommand) {
                await this.handleSlashCommand(interaction, client, database, logger);
            }
            
            // Handle button interactions
            else if (interaction.type === InteractionType.MessageComponent) {
                await this.handleButtonInteraction(interaction, client, database, logger);
            }
            
            // Handle modal submissions
            else if (interaction.type === InteractionType.ModalSubmit) {
                await this.handleModalSubmission(interaction, client, database, logger);
            }
            
        } catch (error) {
            console.error('Interaction error:', error);
            
            // Don't log or try to respond to expired interactions
            if (error.code === 10062) {
                console.log(`[INTERACTION] Interaction expired for command: ${interaction.commandName || 'unknown'}`);
                return;
            }
            
            // Don't log already acknowledged interactions
            if (error.code === 40060) {
                console.log(`[INTERACTION] Interaction already acknowledged for command: ${interaction.commandName || 'unknown'}`);
                return;
            }
            
            logger.logError(error, { 
                interactionType: interaction.type,
                commandName: interaction.commandName || 'unknown',
                userId: interaction.user?.id 
            });
            
            // Enhanced error handling with timeout check
            if (!interaction.replied && !interaction.deferred) {
                try {
                    await interaction.reply({
                        content: '✗ An error occurred while processing your request.',
                        ephemeral: true
                    });
                } catch (replyError) {
                    if (replyError.code !== 10062 && replyError.code !== 40060) {
                        console.error('Failed to send error response:', replyError.message);
                    }
                }
            }
        }
    },
    
    async handleSlashCommand(interaction, client, database, logger) {
        // Use optimized command handler if available
        if (client.commandHandler) {
            await client.commandHandler.executeCommand(interaction);
            return;
        }
        
        // Fallback to original execution (backwards compatibility)
        const command = client.commands.get(interaction.commandName);
        
        if (!command) {
            if (!interaction.replied && !interaction.deferred) {
                return interaction.reply({
                    content: '✗ Command not found.',
                    flags: 64
                });
            }
            return;
        }

        // Performance monitoring
        if (client.performance) {
            client.performance.incrementCommand();
        }
        
        try {
            // Execute command
            await command.execute(interaction, client, database, logger);
            
            // Log successful command execution
            logger.logCommand({
                command: interaction.commandName,
                user: interaction.user,
                channel: interaction.channel,
                guild: interaction.guild?.name || 'DM',
                success: true
            });
            
        } catch (error) {
            // Skip logging for expired interactions
            if (error.code === 10062) {
                console.log(`[CMD] Command ${interaction.commandName} interaction expired`);
                return;
            }
            
            if (error.code === 40060) {
                console.log(`[CMD] Command ${interaction.commandName} interaction already acknowledged`);
                return;
            }
            
            console.error(`[CMD ERROR] Command execution error (${interaction.commandName}):`, error);
            
            if (client.performance) {
                client.performance.incrementError();
            }
            
            // Log failed command execution
            logger.logCommand({
                command: interaction.commandName,
                user: interaction.user,
                channel: interaction.channel,
                guild: interaction.guild?.name || 'DM',
                success: false,
                error: error.message
            });
            
            // Handle error response with proper timeout handling
            if (!interaction.replied && !interaction.deferred) {
                try {
                    await interaction.reply({
                        content: '✗ Command execution failed. Please try again.',
                        ephemeral: true
                    });
                } catch (replyError) {
                    if (replyError.code !== 10062 && replyError.code !== 40060) {
                        console.error('Failed to send command error response:', replyError.message);
                    }
                }
            } else if (interaction.deferred && !interaction.replied) {
                try {
                    await interaction.editReply({
                        content: '✗ Command execution failed. Please try again.'
                    });
                } catch (editError) {
                    if (editError.code !== 10062 && editError.code !== 40060) {
                        console.error('Failed to edit reply for error:', editError.message);
                    }
                }
            }
        }
    },
    
    async handleButtonInteraction(interaction, client, database, logger) {
        const customId = interaction.customId;
        
        try {
            // Poll voting
            if (customId.startsWith('poll_')) {
                await this.handlePollVoting(interaction, database);
            }
            
            // Giveaway entries
            else if (customId === 'giveaway_enter') {
                await this.handleGiveawayEntry(interaction, database);
            }
            
            // Help menu
            else if (customId === 'help_category') {
                await this.handleHelpCategory(interaction);
            }
            
            // Ticket system removed as requested
            
            // Economy buttons
            else if (customId.startsWith('economy_')) {
                await this.handleEconomyButtons(interaction, database);
            }
            
            // Server invite button
            else if (customId === 'server_invite') {
                await this.handleServerInvite(interaction);
            }
            
            else {
                if (!interaction.replied && !interaction.deferred) {
                    await interaction.reply({
                        content: '✗ Unknown button interaction.',
                        flags: 64
                    });
                }
            }
        } catch (error) {
            // Skip logging for expired or already acknowledged interactions
            if (error.code === 10062) {
                console.log(`[BUTTON] Button interaction expired: ${customId}`);
                return;
            }
            
            if (error.code === 40060) {
                console.log(`[BUTTON] Button interaction already acknowledged: ${customId}`);
                return;
            }
            
            console.error(`[BUTTON] Button interaction error (${customId}):`, error);
            
            if (!interaction.replied && !interaction.deferred) {
                try {
                    await interaction.reply({
                        content: '✗ Error processing button.',
                        ephemeral: true
                    });
                } catch (replyError) {
                    if (replyError.code !== 10062 && replyError.code !== 40060) {
                        console.error('Failed to send button error response:', replyError.message);
                    }
                }
            }
        }
    },
    

    
    async handlePollVoting(interaction, database) {
        const [, action, optionIndex] = interaction.customId.split('_');
        const messageId = interaction.message.id;
        
        const serverConfig = database.getServerConfig(interaction.guild.id);
        const polls = serverConfig.polls || [];
        const poll = polls.find(p => p.messageId === messageId && p.active);
        
        if (!poll) {
            return interaction.reply({
                content: '✗ Poll not found or has ended.',
                flags: 64
            });
        }
        
        const userId = interaction.user.id;
        
        if (action === 'vote') {
            const optionNum = parseInt(optionIndex);
            
            // Check if user already voted
            if (!poll.multipleChoice && poll.voters[userId]) {
                return interaction.reply({
                    content: '✗ You have already voted in this poll.',
                    flags: 64
                });
            }
            
            // Check role requirement
            if (poll.requiredRoleId) {
                const hasRole = interaction.member.roles.cache.has(poll.requiredRoleId);
                if (!hasRole) {
                    return interaction.reply({
                        content: '✗ You don\'t have the required role to vote in this poll.',
                        flags: 64
                    });
                }
            }
            
            // Remove previous vote if not multiple choice
            if (!poll.multipleChoice && poll.voters[userId] !== undefined) {
                const previousVote = poll.voters[userId];
                poll.votes[previousVote]--;
            }
            
            // Add new vote
            poll.votes[optionNum]++;
            poll.voters[userId] = optionNum;
            
            // Update database
            const pollIndex = polls.findIndex(p => p.messageId === messageId);
            polls[pollIndex] = poll;
            database.updateServerConfig(interaction.guild.id, { polls });
            
            await interaction.reply({
                content: `✅ Vote recorded for option: **${poll.options[optionNum]}**`,
                flags: 64
            });
        }
        
        else if (action === 'results') {
            const totalVotes = poll.votes.reduce((sum, count) => sum + count, 0);
            let resultsText = '';
            
            poll.options.forEach((option, index) => {
                const votes = poll.votes[index];
                const percentage = totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0;
                const bar = '█'.repeat(Math.round(percentage / 10)) + '░'.repeat(10 - Math.round(percentage / 10));
                resultsText += `**${option}**\n${bar} ${votes} votes (${percentage}%)\n\n`;
            });
            
            await interaction.reply({
                content: `📊 **Current Results:**\n\n${resultsText}**Total Votes:** ${totalVotes}`,
                flags: 64
            });
        }
    },
    
    async handleGiveawayEntry(interaction, database) {
        const messageId = interaction.message.id;
        const serverConfig = database.getServerConfig(interaction.guild.id);
        const giveaways = serverConfig.giveaways || [];
        const giveaway = giveaways.find(g => g.messageId === messageId && !g.ended);
        
        if (!giveaway) {
            return interaction.reply({
                content: '✗ This giveaway has ended or doesn\'t exist.',
                flags: 64
            });
        }
        
        const userId = interaction.user.id;
        
        // Check if already entered
        if (giveaway.entries.find(entry => entry.id === userId)) {
            return interaction.reply({
                content: '✗ You have already entered this giveaway.',
                flags: 64
            });
        }
        
        // Check role requirement
        if (giveaway.requiredRoleId) {
            const hasRole = interaction.member.roles.cache.has(giveaway.requiredRoleId);
            if (!hasRole) {
                return interaction.reply({
                    content: '✗ You don\'t have the required role to enter this giveaway.',
                    flags: 64
                });
            }
        }
        
        // Add entry
        giveaway.entries.push({
            id: userId,
            tag: interaction.user.tag,
            joinedAt: Date.now()
        });
        
        // Update database
        const giveawayIndex = giveaways.findIndex(g => g.messageId === messageId);
        giveaways[giveawayIndex] = giveaway;
        database.updateServerConfig(interaction.guild.id, { giveaways });
        
        await interaction.reply({
            content: `🎉 You've entered the giveaway for **${giveaway.prize}**!\n\nTotal entries: ${giveaway.entries.length}`,
            flags: 64
        });
    },
    
    async handleHelpCategory(interaction) {
        const selectedCategory = interaction.values[0];
        const helpCommand = interaction.client.commands.get('help');
        
        if (helpCommand) {
            await helpCommand.showCategoryHelp(interaction, selectedCategory);
        } else {
            await interaction.reply({
                content: '✗ Help command not found.',
                flags: 64
            });
        }
    },
    

    
    async handleEconomyButtons(interaction, database) {
        // Placeholder for economy system interactions
        await interaction.reply({
            content: '💰 Economy system interaction received. Full implementation coming soon!',
            flags: 64
        });
    },
    
    async handleServerInvite(interaction) {
        
        try {
            const PremiumUI = require('../utils/premiumUI');
            const config = require('../config/config.json');
            const { PermissionFlagsBits } = require('discord.js');
            
            // Check if user has permission to create invites
            if (!interaction.member.permissions.has(PermissionFlagsBits.CreateInstantInvite)) {
                return await interaction.reply({
                    content: `✗ You don't have permission to create server invites! You need the **Create Instant Invite** permission.`,
                    flags: 64
                });
            }


            // Try to create an invite to the current channel
            let inviteUrl = null;
            let channelUsed = null;
            
            try {
                const invite = await interaction.channel.createInvite({
                    maxAge: 0, // Never expires
                    maxUses: 0, // Unlimited uses
                    unique: false,
                    reason: `Server invite created by ${interaction.user.tag}`
                });
                inviteUrl = invite.url;
                channelUsed = interaction.channel.name;
            } catch (error) {
                
                // If we can't create invite in current channel, try to find another channel
                const guild = interaction.guild;
                const textChannels = guild.channels.cache.filter(ch => 
                    ch.type === 0 && 
                    ch.permissionsFor(guild.members.me).has(PermissionFlagsBits.CreateInstantInvite)
                );
                
                
                if (textChannels.size > 0) {
                    try {
                        const firstChannel = textChannels.first();
                        const invite = await firstChannel.createInvite({
                            maxAge: 0,
                            maxUses: 0,
                            unique: false,
                            reason: `Server invite created by ${interaction.user.tag}`
                        });
                        inviteUrl = invite.url;
                        channelUsed = firstChannel.name;
                    } catch (fallbackError) {
                        console.error('Failed to create server invite in fallback channel:', fallbackError);
                    }
                }
            }

            if (!inviteUrl) {
                return await interaction.reply({
                    content: `✗ I couldn't create a server invite! Please make sure I have the **Create Instant Invite** permission in at least one channel.`,
                    flags: 64
                });
            }

            const { EmbedBuilder } = require('discord.js');
            
            const embed = new EmbedBuilder()
                .setTitle(`Server Invite Generated`)
                .setDescription(`**Share ${interaction.guild.name} with your friends**\n\nCopy the permanent invite link below and share it anywhere you'd like.`)
                .setColor(0xFF69B4)
                .addFields(
                    {
                        name: '**Invite Link**',
                        value: `\`\`\`${inviteUrl}\`\`\`\n*Click to select and copy*`,
                        inline: false
                    },
                    {
                        name: '**Details**',
                        value: `• Never expires\n• Unlimited uses\n• Permanent access\n• Created via #${channelUsed}`,
                        inline: true
                    },
                    {
                        name: '**Server Info**',
                        value: `• ${interaction.guild.memberCount.toLocaleString()} members\n• ${interaction.guild.channels.cache.size} channels\n• ${interaction.guild.roles.cache.size} roles`,
                        inline: true
                    }
                )
                .setThumbnail(interaction.client.user.displayAvatarURL({ dynamic: true, size: 512 }))
                .setImage('https://media.discordapp.net/attachments/1403297017006002236/1409561357153468576/2ec5225db04780709746f0c255123960.gif?ex=68add3cf&is=68ac824f&hm=77d14ee9ccbefdc5890e65d5ec868cfd198907fb3f3e75f15493a073681d16be&=&width=625&height=293')
                .setFooter({ text: `Berlin` })
                .setTimestamp();

            if (interaction.deferred && !interaction.replied) {
                await interaction.editReply({ embeds: [embed] });
            } else if (!interaction.replied) {
                await interaction.reply({ embeds: [embed] });
            }

        } catch (error) {
            console.error('Error in handleServerInvite:', error);
            try {
                if (interaction.deferred && !interaction.replied) {
                    await interaction.editReply({
                        content: `✗ Something went wrong while creating the server invite! Error: ${error.message}`
                    });
                } else if (!interaction.replied) {
                    await interaction.reply({
                        content: `✗ Something went wrong while creating the server invite! Error: ${error.message}`,
                        flags: 64
                    });
                }
            } catch (replyError) {
                console.error('Failed to send error reply:', replyError);
            }
        }
    },
    
    async handleModalSubmission(interaction, client, database, logger) {
        const modalId = interaction.customId;
        
        // Handle nuke password modal
        if (modalId === 'nuke_password_modal') {
            const nukeCommand = client.commands.get('nuke');
            if (nukeCommand) {
                await nukeCommand.handleNukeModal(interaction, database, logger);
            }
        }
        
        // Handle clone server modal
        else if (modalId === 'clone_restore_modal') {
            const cloneCommand = client.commands.get('clone');
            if (cloneCommand) {
                await cloneCommand.handleCloneRestoreModal(interaction, database, logger);
            }
        }
        
        else {
            await interaction.reply({
                content: '✗ Unknown modal submission.',
                flags: 64
            });
        }
    }
};