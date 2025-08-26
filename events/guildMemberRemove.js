module.exports = {
    name: 'guildMemberRemove',
    execute: async (client, database, logger, autoMod, member) => {
        // Track invite stats when someone leaves
        const config = database.getServerConfig(member.guild.id);
        if (config.inviteTracking) {
            try {
                // Find who invited this user by checking their join data
                const inviteData = database.loadJSON('invites.json', {});
                if (inviteData[member.guild.id]) {
                    // Update "left" count for all inviters (we don't track individual invitees)
                    // This is a simplified approach - in a production bot you'd want to track who invited whom
                    for (const userId in inviteData[member.guild.id]) {
                        if (inviteData[member.guild.id][userId].total > 0) {
                            database.updateInviteStats(member.guild.id, userId, 'left');
                            break; // Only update once, as we don't know the exact inviter
                        }
                    }
                }

                // Send notification if channel is configured
                if (config.inviteChannel) {
                    const inviteChannel = member.guild.channels.cache.get(config.inviteChannel);
                    if (inviteChannel) {
                        const { EmbedBuilder } = require('discord.js');
                        const leaveEmbed = new EmbedBuilder()
                            .setColor('#8A2BE2')
                            .setTitle('📤 Member Left Server')
                            .setDescription(`${member.user.tag} has left the server`)
                            .addFields(
                                { name: '👤 User', value: member.user.tag, inline: true },
                                { name: '📅 Joined', value: member.joinedAt ? `<t:${Math.floor(member.joinedAt.getTime() / 1000)}:R>` : 'Unknown', inline: true },
                                { name: '👥 Member Count', value: member.guild.memberCount.toString(), inline: true }
                            )
                            .setTimestamp();

                        await inviteChannel.send({ embeds: [leaveEmbed] });
                    }
                }
            } catch (error) {
                console.error('Error tracking member leave:', error);
            }
        }

        // Log the member leave
        logger.logEvent('member_leave', {
            guildId: member.guild.id,
            user: {
                id: member.user.id,
                tag: member.user.tag,
                joinedAt: member.joinedAt
            },
            memberCount: member.guild.memberCount
        });
    }
};