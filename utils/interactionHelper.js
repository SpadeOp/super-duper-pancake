/**
 * Utility functions for safe interaction handling
 * Prevents "Interaction has already been acknowledged" errors
 */

class InteractionHelper {
    /**
     * Safely reply to an interaction, handling already acknowledged cases
     * @param {Interaction} interaction - Discord interaction object
     * @param {Object} options - Reply options
     * @param {String} commandName - Command name for logging
     */
    static async safeReply(interaction, options, commandName = 'unknown') {
        try {
            if (interaction.replied) {
                console.log(`[INTERACTION] ${commandName}: Interaction already replied, using followUp`);
                return await interaction.followUp(options);
            } else if (interaction.deferred) {
                console.log(`[INTERACTION] ${commandName}: Interaction deferred, using editReply`);
                return await interaction.editReply(options);
            } else {
                return await interaction.reply(options);
            }
        } catch (error) {
            if (error.code === 10062) {
                console.log(`[INTERACTION] ${commandName}: Interaction expired (${error.code})`);
                return null;
            } else if (error.code === 10008) {
                console.log(`[INTERACTION] ${commandName}: Unknown message - interaction reply deleted (${error.code})`);
                return null;
            } else if (error.code === 40060) {
                console.error(`[INTERACTION] ${commandName}: Double reply detected! This command needs fixing.`);
                console.error(`[INTERACTION] ${commandName}: State - replied: ${interaction.replied}, deferred: ${interaction.deferred}`);
                // Try fallback to followUp if possible
                try {
                    return await interaction.followUp(options);
                } catch (followUpError) {
                    console.error(`[INTERACTION] ${commandName}: FollowUp also failed:`, followUpError.message);
                    return null;
                }
            } else {
                console.error(`[INTERACTION] ${commandName}: Unexpected error:`, error.message);
                throw error;
            }
        }
    }

    /**
     * Safely edit an interaction reply
     * @param {Interaction} interaction - Discord interaction object  
     * @param {Object} options - Edit options
     * @param {String} commandName - Command name for logging
     */
    static async safeEditReply(interaction, options, commandName = 'unknown') {
        try {
            if (!interaction.deferred && !interaction.replied) {
                console.log(`[INTERACTION] ${commandName}: Not deferred/replied yet, using reply instead`);
                return await interaction.reply(options);
            } else {
                return await interaction.editReply(options);
            }
        } catch (error) {
            if (error.code === 10062) {
                console.log(`[INTERACTION] ${commandName}: Interaction expired during edit (${error.code})`);
                return null;
            } else if (error.code === 10008) {
                console.log(`[INTERACTION] ${commandName}: Unknown message - interaction reply deleted during edit (${error.code})`);
                return null;
            } else if (error.code === 40060) {
                console.error(`[INTERACTION] ${commandName}: Edit reply failed - interaction state issue`);
                console.error(`[INTERACTION] ${commandName}: State - replied: ${interaction.replied}, deferred: ${interaction.deferred}`);
                return null;
            } else {
                console.error(`[INTERACTION] ${commandName}: Edit reply error:`, error.message);
                throw error;
            }
        }
    }

    /**
     * Safely defer an interaction reply
     * @param {Interaction} interaction - Discord interaction object
     * @param {Object} options - Defer options
     * @param {String} commandName - Command name for logging
     */
    static async safeDefer(interaction, options = {}, commandName = 'unknown') {
        try {
            if (interaction.replied || interaction.deferred) {
                console.log(`[INTERACTION] ${commandName}: Already replied/deferred, skipping defer`);
                return true;
            }
            await interaction.deferReply(options);
            return true;
        } catch (error) {
            if (error.code === 10062) {
                console.log(`[INTERACTION] ${commandName}: Interaction expired during defer (${error.code})`);
                return false;
            } else if (error.code === 40060) {
                console.log(`[INTERACTION] ${commandName}: Already acknowledged during defer`);
                return true; // Continue processing since it was acknowledged
            } else {
                console.error(`[INTERACTION] ${commandName}: Defer error:`, error.message);
                throw error;
            }
        }
    }

    /**
     * Get interaction state for debugging
     * @param {Interaction} interaction - Discord interaction object
     */
    static getState(interaction) {
        return {
            replied: interaction.replied,
            deferred: interaction.deferred,
            commandName: interaction.commandName || 'unknown'
        };
    }
}

module.exports = InteractionHelper;