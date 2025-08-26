const fs = require('fs');
const { Collection, REST, Routes } = require('discord.js');
const AsyncQueue = require('../utils/asyncQueue');

class CommandHandler {
    constructor(client) {
        this.client = client;
        this.client.commands = new Collection();
        this.client.cooldowns = new Collection();
        this.commandQueue = new AsyncQueue(10); // Process up to 10 commands concurrently
        this.loadCommands();
    }

    async loadCommands() {
        const commandFiles = fs.readdirSync('./commands').filter(file => file.endsWith('.js'));
        const commands = [];
        
        console.log(`[COMMANDS] Loading ${commandFiles.length} commands...`);
        
        // Performance optimization: Load commands in parallel with better error handling
        const commandPromises = commandFiles.map(async (file) => {
            try {
                // Clear require cache for hot reloading in development
                const commandPath = `../commands/${file}`;
                delete require.cache[require.resolve(commandPath)];
                
                const command = require(commandPath);
                if (command.data && command.execute) {
                    this.client.commands.set(command.data.name, command);
                    
                    // Add cooldown collection for this command if specified
                    if (command.cooldown) {
                        this.client.cooldowns.set(command.data.name, new Collection());
                    }
                    
                    return command.data.toJSON();
                } else {
                    console.warn(`⚠️ Command ${file} is missing required properties`);
                    return null;
                }
            } catch (error) {
                console.error(`❌ Failed to load command ${file}:`, error.message);
                return null;
            }
        });

        const loadedCommands = await Promise.all(commandPromises);
        const validCommands = loadedCommands.filter(cmd => cmd !== null);
        commands.push(...validCommands);

        console.log(`[COMMANDS] Successfully loaded ${validCommands.length} commands`);

        // Register slash commands with Discord
        await this.registerCommands(commands);
    }

    async registerCommands(commands) {
        const token = process.env.BOT_TOKEN;
        const clientId = '1403403081231765625';

        if (!token) {
            console.error('❌ BOT_TOKEN environment variable is not set!');
            return;
        }

        const rest = new REST({ version: '10' }).setToken(token);

        try {
            console.log(`[COMMANDS] Registering ${commands.length} slash commands...`);

            const data = await rest.put(
                Routes.applicationCommands(clientId),
                { body: commands }
            );

            console.log(`[COMMANDS] Successfully registered ${data.length} slash commands`);
        } catch (error) {
            console.error('[COMMANDS] Error registering commands:', error);
        }
    }

    async reloadCommand(commandName) {
        const command = this.client.commands.get(commandName);
        if (!command) return false;

        delete require.cache[require.resolve(`../commands/${commandName}.js`)];
        
        try {
            const newCommand = require(`../commands/${commandName}.js`);
            this.client.commands.set(newCommand.data.name, newCommand);
            
            // Update cooldown collection if needed
            if (newCommand.cooldown && !this.client.cooldowns.has(commandName)) {
                this.client.cooldowns.set(commandName, new Collection());
            }
            
            console.log(`[COMMANDS] Reloaded command: ${commandName}`);
            return true;
        } catch (error) {
            console.error(`[COMMANDS] Error reloading command ${commandName}:`, error);
            return false;
        }
    }

    // Handle command execution with concurrency and cooldowns
    async executeCommand(interaction) {
        const command = this.client.commands.get(interaction.commandName);
        if (!command) return;

        // Check cooldowns
        if (!this.checkCooldown(interaction, command)) {
            return;
        }

        // Add to performance metrics
        if (this.client.performance) {
            this.client.performance.incrementCommand();
        }

        // Execute command through async queue for concurrency control
        return this.commandQueue.add(async () => {
            const startTime = Date.now();
            
            try {
                // Add timeout protection for long-running commands
                const timeoutPromise = new Promise((_, reject) => {
                    setTimeout(() => reject(new Error('Command execution timeout')), 14000); // 14 seconds max
                });

                await Promise.race([
                    command.execute(interaction, this.client, this.client.database, this.client.logger),
                    timeoutPromise
                ]);

            } catch (error) {
                const executionTime = Date.now() - startTime;
                console.error(`[COMMANDS] Error executing ${interaction.commandName} (${executionTime}ms):`, error.message || error);
                
                if (this.client.performance) {
                    this.client.performance.incrementError();
                }

                // Skip error handling for expired or already acknowledged interactions
                if (error.code === 10062) {
                    console.log(`[COMMANDS] Command ${interaction.commandName} interaction expired after ${executionTime}ms`);
                    return;
                }
                
                if (error.code === 40060) {
                    console.log(`[COMMANDS] Command ${interaction.commandName} interaction already acknowledged after ${executionTime}ms`);
                    return;
                }

                // Try to reply with error if interaction hasn't been replied to
                try {
                    const errorMessage = error.message === 'Command execution timeout' 
                        ? '⏱️ Command timed out. Please try again later.'
                        : '❌ There was an error executing this command!';
                        
                    if (interaction.replied) {
                        // Do nothing if already replied
                        return;
                    } else if (interaction.deferred) {
                        await interaction.editReply({ content: errorMessage });
                    } else {
                        await interaction.reply({ content: errorMessage, ephemeral: true });
                    }
                } catch (replyError) {
                    if (replyError.code !== 10062 && replyError.code !== 40060) {
                        console.error('[COMMANDS] Error sending error reply:', replyError.message);
                    }
                }
            }
        });
    }

    checkCooldown(interaction, command) {
        if (!command.cooldown) return true;

        const cooldowns = this.client.cooldowns.get(command.data.name);
        const now = Date.now();
        const cooldownAmount = command.cooldown * 1000;

        if (cooldowns.has(interaction.user.id)) {
            const expirationTime = cooldowns.get(interaction.user.id) + cooldownAmount;

            if (now < expirationTime) {
                const timeLeft = (expirationTime - now) / 1000;
                interaction.reply({
                    content: `Please wait ${timeLeft.toFixed(1)} more second(s) before using this command again.`,
                    ephemeral: true
                }).catch(() => {}); // Ignore reply errors
                return false;
            }
        }

        cooldowns.set(interaction.user.id, now);
        
        // Clean up expired cooldowns
        setTimeout(() => cooldowns.delete(interaction.user.id), cooldownAmount);
        
        return true;
    }
}

module.exports = CommandHandler;
