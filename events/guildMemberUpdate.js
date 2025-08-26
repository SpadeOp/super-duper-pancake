module.exports = {
    name: 'guildMemberUpdate',
    execute: async (client, database, logger, autoMod, oldMember, newMember) => {
        // Guild member update events - focus on role changes and important updates
        if (oldMember.roles.cache.size !== newMember.roles.cache.size) {
            logger.logEvent('member_role_update', {
                guildId: newMember.guild.id,
                user: {
                    id: newMember.user.id,
                    tag: newMember.user.tag
                },
                roleChange: 'role_modified'
            });
        }
    }
};