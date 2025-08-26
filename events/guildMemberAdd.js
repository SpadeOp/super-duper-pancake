const { EmbedBuilder } = require('discord.js');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    name: 'guildMemberAdd',
    execute: async (client, database, logger, autoMod, member) => {
        // Removed hardcoded webhook - servers should use configurable welcome system instead

        // Enhanced welcome system with custom embedded links
        const welcomeConfig = database.getWelcomeConfig(member.guild.id);
        
        if (welcomeConfig && welcomeConfig.enabled) {
            try {
                const welcomeChannel = await member.guild.channels.fetch(welcomeConfig.channelId);
                
                const embed = new EmbedBuilder()
                    .setColor('#8A2BE2')
                    .setTitle('🎉 Welcome!')
                    .setDescription(welcomeConfig.message
                        .replace('{user}', member.toString())
                        .replace('{server}', member.guild.name)
                        .replace('{memberCount}', member.guild.memberCount.toString()))
                    .setThumbnail(member.user.displayAvatarURL({ dynamic: true }))
                    .addFields(
                        { name: 'Member Count', value: member.guild.memberCount.toString(), inline: true },
                        { name: 'Account Created', value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`, inline: true }
                    )
                    .setTimestamp();

                // Add embedded link/image if provided
                if (welcomeConfig.embedUrl) {
                    if (welcomeConfig.embedUrl.match(/\.(jpeg|jpg|gif|png)$/)) {
                        embed.setImage(welcomeConfig.embedUrl);
                    } else {
                        embed.addFields({ name: 'Link', value: welcomeConfig.embedUrl, inline: false });
                    }
                }

                await welcomeChannel.send({ embeds: [embed] });
            } catch (error) {
                console.error('Error sending welcome message:', error);
            }
        }

        // Check for potential raid
        const isRaid = await autoMod.checkRaid(member);
        
        if (isRaid) {
            logger.logEvent('raid_detected', {
                guildId: member.guild.id,
                newMember: {
                    id: member.user.id,
                    tag: member.user.tag
                }
            });
        }

        // Auto-role assignment if configured
        const serverConfig = database.getServerConfig(member.guild.id);
        if (serverConfig.autoRole) {
            try {
                const autoRole = member.guild.roles.cache.get(serverConfig.autoRole);
                if (autoRole) {
                    await member.roles.add(autoRole, 'Auto-role on join');
                }
            } catch (error) {
                console.error('Error assigning auto-role:', error);
            }
        }

        // Log the member join
        logger.logEvent('member_join', {
            guildId: member.guild.id,
            user: {
                id: member.user.id,
                tag: member.user.tag,
                createdAt: member.user.createdTimestamp
            },
            memberCount: member.guild.memberCount
        });

        // Track invites if enabled
        const config = database.getServerConfig(member.guild.id);
        if (config.inviteTracking) {
            try {
                // Compare current invites with cached invites to find which was used
                const currentInvites = await member.guild.invites.fetch();
                const cachedInvites = client.inviteCache?.get(member.guild.id) || new Map();
                
                let usedInvite = null;
                for (const [code, invite] of currentInvites) {
                    const cachedInvite = cachedInvites.get(code);
                    if (cachedInvite && invite.uses > cachedInvite.uses) {
                        usedInvite = invite;
                        break;
                    }
                }

                if (usedInvite && usedInvite.inviter) {
                    // Update invite stats
                    const accountAge = Date.now() - member.user.createdTimestamp;
                    const suspiciousAge = 7 * 24 * 60 * 60 * 1000; // 7 days
                    const type = accountAge < suspiciousAge ? 'fake' : 'valid';
                    
                    database.updateInviteStats(member.guild.id, usedInvite.inviter.id, type);

                    // Send notification if channel is configured
                    if (config.inviteChannel) {
                        const inviteChannel = member.guild.channels.cache.get(config.inviteChannel);
                        if (inviteChannel) {
                            const inviterStats = database.getUserInviteStats(member.guild.id, usedInvite.inviter.id);
                            const statusColor = type === 'valid' ? '#2ed573' : '#8A2BE2';
                            
                            let embedDescription;
                            if (config.detailedInviteNotifications) {
                                embedDescription = `🎉 **${member.user.tag}** joined using **${usedInvite.inviter.tag}**'s invite!\n\n**Inviter Statistics:**\n• Total Invites: **${inviterStats.total}**\n• Valid Invites: **${inviterStats.valid}**\n• This Month: **${inviterStats.thisMonth}**\n• Success Rate: **${inviterStats.total > 0 ? Math.round((inviterStats.valid / inviterStats.total) * 100) : 0}%**`;
                            } else {
                                embedDescription = `${member.user.toString()} joined using an invite from ${usedInvite.inviter.toString()}`;
                            }

                            const inviteEmbed = new EmbedBuilder()
                                .setColor(statusColor)
                                .setTitle('📨 Member Joined via Invite')
                                .setDescription(embedDescription)
                                .addFields(
                                    { name: '👤 New Member', value: `${member.user.toString()}\n\`${member.user.tag}\``, inline: true },
                                    { name: '🎫 Inviter', value: `${usedInvite.inviter.toString()}\n\`${usedInvite.inviter.tag}\``, inline: true },
                                    { name: '📊 Invite Stats', value: `Uses: **${usedInvite.uses}**\nCode: \`${usedInvite.code}\`\nChannel: ${usedInvite.channel}`, inline: true },
                                    { name: '✅ Account Status', value: type === 'valid' ? '✅ **Valid Account**\n(Created 7+ days ago)' : '⚠️ **Suspicious Account**\n(Created <7 days ago)', inline: true },
                                    { name: '📈 Server Growth', value: `Members: **${member.guild.memberCount}**\nJoined: <t:${Math.floor(Date.now() / 1000)}:R>`, inline: true },
                                    { name: '🏆 Inviter Rank', value: `#${database.getUserInviteStats(member.guild.id, usedInvite.inviter.id) ? database.getInviteLeaderboard(member.guild.id, 100).findIndex(e => e.userId === usedInvite.inviter.id) + 1 : 'N/A'}`, inline: true }
                                )
                                .setThumbnail(member.user.displayAvatarURL({ dynamic: true }))
                                .setFooter({ text: `Invite: ${usedInvite.code} • Enhanced tracking system` })
                                .setTimestamp();

                            await inviteChannel.send({ embeds: [inviteEmbed] });
                        }
                    }

                    // Send enhanced DM to inviter if enabled
                    if (config.dmInviterOnUse) {
                        try {
                            const dmEmbed = PremiumUI.createPremiumDMEmbed({
                                title: `✧ Your Invite Was Used!`,
                                message: `**${member.user.tag}** just joined **${member.guild.name}** using your magical invite!`,
                                authorName: `Invite Success from ${member.guild.name}`,
                                authorIcon: member.guild.iconURL({ dynamic: true }) || member.user.displayAvatarURL({ dynamic: true }),
                                thumbnail: member.user.displayAvatarURL({ dynamic: true, size: 256 }),
                                footerText: `Delivered by Lunar Ophelia`,
                                fields: [
                                    {
                                        name: `𖹭 New Member`,
                                        value: `🌹 **${member.user.tag}**`,
                                        inline: false
                                    },
                                    {
                                        name: ` Your Stats`,
                                        value: `💎 Total: **${inviterStats.total}**\n✧ Valid: **${inviterStats.valid}**`,
                                        inline: true
                                    },
                                    {
                                        name: `🕐 Invited At`,
                                        value: `✧ <t:${Math.floor(Date.now()/1000)}:R>`,
                                        inline: true
                                    }
                                ]
                            });

                            await usedInvite.inviter.send({ embeds: [dmEmbed] });
                        } catch (error) {
                            // Silently handle DM failure
                        }
                    }
                }

                // Update invite cache
                if (!client.inviteCache) client.inviteCache = new Map();
                client.inviteCache.set(member.guild.id, currentInvites);
                
            } catch (error) {
                console.error('Error tracking invites:', error);
            }
        }

        // Track name changes if enabled
        if (config.nameTracking) {
            database.addNameChange(member.guild.id, member.user.id, member.user.username, 'username');
            if (member.nickname) {
                database.addNameChange(member.guild.id, member.user.id, member.nickname, 'nickname');
            }
        }

        // Check if account is suspicious (very new)
        const accountAge = Date.now() - member.user.createdTimestamp;
        const suspiciousAgeThreshold = 7 * 24 * 60 * 60 * 1000; // 7 days
        
        if (accountAge < suspiciousAgeThreshold && serverConfig.moderationChannel) {
            try {
                const modChannel = await member.guild.channels.fetch(serverConfig.moderationChannel);
                
                const embed = new EmbedBuilder()
                    .setColor('#8A2BE2')
                    .setTitle('⚠️ Suspicious Account Detected')
                    .setDescription(`${member.user.toString()} joined with a very new account`)
                    .addFields(
                        { name: 'Account Age', value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`, inline: true },
                        { name: 'User ID', value: member.user.id, inline: true }
                    )
                    .setTimestamp();

                await modChannel.send({ embeds: [embed] });
            } catch (error) {
                console.error('Error sending suspicious account alert:', error);
            }
        }
    }
};
