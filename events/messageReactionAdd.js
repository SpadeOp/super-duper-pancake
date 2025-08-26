module.exports = {
    name: 'messageReactionAdd',
    execute: async (client, database, logger, autoMod, reaction, user) => {
        // Handle starboard reactions
        const starboardCommand = client.commands.get('starboard');
        if (starboardCommand) {
            await starboardCommand.handleStarReaction(reaction, user, database, client);
        }
    }
};