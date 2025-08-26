const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const axios = require('axios');
const PremiumUI = require('../utils/premiumUI');
const config = require('../config/config.json');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('fun')
        .setDescription('Fun entertainment commands')
        .addSubcommand(subcommand =>
            subcommand
                .setName('meme')
                .setDescription('Get a random meme'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('joke')
                .setDescription('Get a random joke'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('coinflip')
                .setDescription('Flip a coin'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('dice')
                .setDescription('Roll a dice')
                .addIntegerOption(option =>
                    option.setName('sides')
                        .setDescription('Number of sides (default: 6)')
                        .setMinValue(2)
                        .setMaxValue(100)))
        .addSubcommand(subcommand =>
            subcommand
                .setName('cat')
                .setDescription('Get a random cat picture'))
        .addSubcommand(subcommand =>
            subcommand
                .setName('dog')
                .setDescription('Get a random dog picture')),

    async execute(interaction) {
        try {
            await interaction.deferReply();
        } catch (deferError) {
            console.error('Failed to defer interaction:', deferError);
            return;
        }

        const subcommand = interaction.options.getSubcommand();

        const handlers = {
            'meme': () => module.exports.handleMeme(interaction),
            'joke': () => module.exports.handleJoke(interaction),
            'coinflip': () => module.exports.handleCoinFlip(interaction),
            'dice': () => module.exports.handleDice(interaction),
            'cat': () => module.exports.handleCat(interaction),
            'dog': () => module.exports.handleDog(interaction)
        };

        const handler = handlers[subcommand];
        if (handler) {
            try {
                await handler();
            } catch (error) {
                console.error(`Error in fun ${subcommand}:`, error);
                const errorEmbed = PremiumUI.createErrorEmbed(
                    'Fun Command Error',
                    'Something went wrong with the fun command. Please try again!'
                );
                try {
                    await interaction.editReply({ embeds: [errorEmbed] });
                } catch (replyError) {
                    console.error('Failed to send error response:', replyError);
                }
            }
        }
    },

    async handleMeme(interaction) {
        try {
            const apis = [
                'https://meme-api.com/gimme',
                'https://meme-api.com/gimme/memes',
                'https://meme-api.com/gimme/dankmemes',
                'https://meme-api.com/gimme/funny'
            ];
            
            const randomApi = apis[Math.floor(Math.random() * apis.length)];
            const response = await axios.get(randomApi, { timeout: 5000 });
            const meme = response.data;

            if (!meme.url || !meme.title) {
                throw new Error('Invalid meme data received');
            }

            const embed = PremiumUI.createPremiumEmbed({
                title: `✧ ${meme.title}`,
                color: config.colors.primary,
                image: meme.url,
                footer: `From r/${meme.subreddit} • ♡ ${PremiumUI.formatNumber(meme.ups)} likes`
            });

            await interaction.editReply({ embeds: [embed] });

        } catch (error) {
            console.error('Error fetching meme:', error);
            const embed = PremiumUI.createErrorEmbed(
                'Meme Error',
                'Failed to fetch a meme. Please try again!'
            );
            await interaction.editReply({ embeds: [embed] });
        }
    },

    async handleJoke(interaction) {
        try {
            const response = await axios.get('https://v2.jokeapi.dev/joke/Any?blacklistFlags=nsfw,religious,political,racist,sexist,explicit&type=single', 
                { timeout: 5000 });
            
            const joke = response.data.joke;

            const embed = PremiumUI.createPremiumEmbed({
                title: '😄 Random Joke',
                description: joke,
                color: config.colors.primary
            });

            await interaction.editReply({ embeds: [embed] });

        } catch (error) {
            console.error('Error fetching joke:', error);
            const embed = PremiumUI.createErrorEmbed(
                'Joke Error',
                'Failed to fetch a joke. Please try again!'
            );
            await interaction.editReply({ embeds: [embed] });
        }
    },

    async handleCoinFlip(interaction) {
        const result = Math.random() < 0.5 ? 'Heads' : 'Tails';
        const emoji = result === 'Heads' ? '🪙' : '🎯';

        const embed = PremiumUI.createPremiumEmbed({
            title: '🪙 Coin Flip',
            description: `**${emoji} ${result}!**`,
            color: config.colors.primary
        });

        await interaction.editReply({ embeds: [embed] });
    },

    async handleDice(interaction) {
        const sides = interaction.options.getInteger('sides') || 6;
        const roll = Math.floor(Math.random() * sides) + 1;

        const embed = PremiumUI.createPremiumEmbed({
            title: '🎲 Dice Roll',
            description: `**${roll}** (1-${sides})`,
            color: config.colors.primary
        });

        await interaction.editReply({ embeds: [embed] });
    },

    async handleCat(interaction) {
        try {
            const response = await axios.get('https://api.thecatapi.com/v1/images/search', { timeout: 5000 });
            const cat = response.data[0];

            const embed = PremiumUI.createPremiumEmbed({
                title: '🐱 Random Cat',
                color: config.colors.primary,
                image: cat.url
            });

            await interaction.editReply({ embeds: [embed] });

        } catch (error) {
            console.error('Error fetching cat:', error);
            const embed = PremiumUI.createErrorEmbed(
                'Cat Error',
                'Failed to fetch a cat picture. Please try again!'
            );
            await interaction.editReply({ embeds: [embed] });
        }
    },

    async handleDog(interaction) {
        try {
            const response = await axios.get('https://api.thedogapi.com/v1/images/search', { timeout: 5000 });
            const dog = response.data[0];

            const embed = PremiumUI.createPremiumEmbed({
                title: '🐶 Random Dog',
                color: config.colors.primary,
                image: dog.url
            });

            await interaction.editReply({ embeds: [embed] });

        } catch (error) {
            console.error('Error fetching dog:', error);
            const embed = PremiumUI.createErrorEmbed(
                'Dog Error',
                'Failed to fetch a dog picture. Please try again!'
            );
            await interaction.editReply({ embeds: [embed] });
        }
    }
};