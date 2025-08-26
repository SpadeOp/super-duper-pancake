module.exports = {
    name: 'userUpdate',
    execute: async (client, database, logger, autoMod, oldUser, newUser) => {
        // User update events - minimal processing for bot efficiency
        // Only track significant changes that affect moderation
        if (oldUser.username !== newUser.username) {
            logger.logEvent('username_change', {
                user: {
                    id: newUser.id,
                    oldUsername: oldUser.username,
                    newUsername: newUser.username
                }
            });
        }
    }
};