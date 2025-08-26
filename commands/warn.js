const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { checkPermissions } = require('../utils/permissions');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('warn')
        .setDescription('Warn a member')
        .addUserOption(option =>
            option.setName('user')
                .setDescription('The user to warn')
                .setRequired(true))
        .addStringOption(option =>
            option.setName('reason')
                .setDescription('Reason for the warning')
                .setRequired(true)),

    async execute(interaction, client, database, logger) {
        const member = interaction.member;

        if (!checkPermissions(member, PermissionFlagsBits.ModerateMembers)) {
            return interaction.reply({ 
                content: '❌ You don\'t have permission to warn members.', 
                flags: 64 
            });
        }

        try {
            await interaction.deferReply();
        } catch (error) {
            if (error.code === 10062) {
                console.log('[WARN] Interaction expired during defer');
                return;
            }
            throw error;
        }

        const target = interaction.options.getUser('user');
        const reason = interaction.options.getString('reason');

        const warning = {
            id: Date.now().toString(),
            userId: target.id,
            guildId: interaction.guild.id,
            moderatorId: interaction.user.id,
            reason,
            timestamp: Date.now()
        };

        try {
            // Database validation
            if (!database) {
                return interaction.editReply({ 
                    content: '❌ Database not available. Please try again later.' 
                });
            }
            
            if (!database.dataLoaded) {
                return interaction.editReply({ 
                    content: '❌ Database not ready. Please try again in a moment.' 
                });
            }

            // Add warning to database first (most critical operation)
            await database.addWarning(warning);
            
            // Get user warnings and server config (non-critical, can use defaults if fail)
            const [userWarnings, serverConfig] = await Promise.allSettled([
                database.getUserWarnings(interaction.guild.id, target.id),
                database.getServerConfig(interaction.guild.id)
            ]).then(results => [
                results[0].status === 'fulfilled' ? results[0].value : [],
                results[1].status === 'fulfilled' ? results[1].value : database.getDefaultServerConfig()
            ]);
        
        // Send enhanced DM to the warned user using premium styling
        try {
            const dmEmbed = PremiumUI.createWarningDMEmbed(
                interaction.guild.name,
                reason,
                interaction.user.username,
                userWarnings.length,
                interaction.guild.iconURL({ dynamic: true }),
                client.user.displayAvatarURL({ dynamic: true, size: 256 })
            );

            await target.send({ embeds: [dmEmbed] });
        } catch (error) {
            // DM failed - user might have DMs disabled, this is expected
        }
        
        if (serverConfig.autoWarnPunishment && userWarnings.length >= serverConfig.autoWarnThreshold) {
            // Auto-timeout for multiple warnings
            try {
                const targetMember = await interaction.guild.members.fetch(target.id);
                
                if (targetMember) {
                    await targetMember.timeout(30 * 60 * 1000, `Auto-punishment: ${userWarnings.length} warnings`);
                    
                    // Send enhanced DM about auto-punishment using premium styling
                    try {
                        const timeoutEmbed = PremiumUI.createTimeoutDMEmbed(
                            interaction.guild.name,
                            `Auto-punishment: ${userWarnings.length} warnings`,
                            '30 minutes',
                            interaction.guild.iconURL({ dynamic: true }),
                            client.user.displayAvatarURL({ dynamic: true, size: 256 })
                        );

                        await target.send({ embeds: [timeoutEmbed] });
                    } catch (dmError) {
                        // DM failed - user might have DMs disabled, this is expected
                    }
                }
            } catch (error) {
                // Member doesn't exist in server (likely left) - skip auto-punishment
                if (error.code === 10007) {
                    // Unknown Member - user has left the server, warning is still recorded but no punishment
                } else {
                    console.error('Error applying auto-punishment:', error);
                }
            }
        }

        logger.logModerationAction(interaction.guild.id, {
            action: 'warn',
            moderator: interaction.user,
            target,
            reason,
            warningCount: userWarnings.length
        });

        const embed = PremiumUI.createWarningEmbed(
            'User Warned',
            `${target.tag} has received a warning`
        );

        embed.addFields(
            { 
                name: `✧ Username`, 
                value: `\`\`\`fix\n${target.tag}\`\`\``, 
                inline: true 
            },
            { 
                name: `🔢 User ID`, 
                value: `\`\`\`yaml\n${target.id}\`\`\``, 
                inline: true 
            },
            { 
                name: `⚠️ Total Warnings`, 
                value: `\`\`\`yaml\n${userWarnings.length}\`\`\``, 
                inline: true 
            },
            { 
                name: `✧ Status`, 
                value: `\`\`\`diff\n+ Warning Issued\`\`\``, 
                inline: true 
            },
            { 
                name: `📨 DM Status`, 
                value: `\`\`\`fix\n✅ Delivered\`\`\``, 
                inline: true 
            },
            { 
                name: `⏰ Applied`, 
                value: `\`\`\`yaml\n<t:${Math.floor(Date.now()/1000)}:R>\`\`\``, 
                inline: true 
            },
            { 
                name: `⭐ Reason`, 
                value: `\`\`\`${reason}\`\`\``, 
                inline: false 
            }
        );

        await interaction.editReply({ embeds: [embed] });
        } catch (error) {
            console.error('Error in warn command:', error);
            await interaction.editReply({ 
                content: '❌ An error occurred while processing the warning.' 
            });
        }
    }
};