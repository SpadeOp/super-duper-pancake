module.exports = {
    name: 'messageCreate',
    once: false,
    async execute(client, database, logger, autoMod, message) {
        try {
            // Ignore DMs
            if (!message.guild) return;

            // Handle bump detection for both users and bots (like DisBoard)
            if (client.commands && client.commands.has('bumpreminder')) {
                const bumpCommand = client.commands.get('bumpreminder');
                if (bumpCommand && typeof bumpCommand.handleBumpDetection === 'function') {
                    // Non-blocking bump detection for all messages (user commands and bot responses)
                    setImmediate(() => {
                        bumpCommand.handleBumpDetection(message, database, client);
                    });
                }
            }

            // Ignore bot messages for other processing
            if (message.author.bot) return;

            // Performance tracking
            if (client.performance) {
                client.performance.incrementMessage();
            }

            // Optimize guild and member fetching
            const optimizer = client.messageOptimizer;
            const guild = optimizer ? await optimizer.getGuildSafely(message.guild.id) : message.guild;
            if (!guild) return;

            const member = optimizer ? await optimizer.getMemberSafely(guild, message.author.id) : message.member;
            if (!member) return;

            // Update admin activity tracking (optimized)
            if (client.adminMonitor) {
                // Non-blocking call with error handling
                client.adminMonitor.updateActivity(message.guild.id, message.author.id, message.createdAt)
                    .catch(error => {
                        console.error('[MESSAGE] Error updating admin activity:', error);
                    });
            }

            // Existing auto-moderation logic (optimized)
            if (autoMod && typeof autoMod.checkMessage === 'function') {
                // Non-blocking call for auto-moderation
                autoMod.checkMessage(message).catch(error => {
                    console.error('[MESSAGE] Error in auto-moderation:', error);
                });
            }

            // Level system processing (optimized)
            if (client.commands && client.commands.has('level')) {
                const levelCommand = client.commands.get('level');
                if (levelCommand && typeof levelCommand.processMessage === 'function') {
                    // Non-blocking XP processing
                    setImmediate(() => {
                        levelCommand.processMessage(database, message);
                    });
                }
            }


        } catch (error) {
            console.error('Error in messageCreate event:', error);
            logger?.logError(error, {
                event: 'messageCreate',
                userId: message.author?.id,
                guildId: message.guild?.id,
                channelId: message.channel?.id
            });
        }
    }
};