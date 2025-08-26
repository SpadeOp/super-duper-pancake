const axios = require('axios');

class TenorAPI {
    constructor() {
        this.apiKey = process.env.TENOR_API_KEY;
        this.baseURL = 'https://tenor.googleapis.com/v2';
        this.limit = 20; // Number of GIFs to fetch
    }

    /**
     * Search for GIFs on Tenor
     * @param {string} searchTerm - The search query
     * @returns {Promise<string|null>} - Random GIF URL or null if failed
     */
    async getRandomGif(searchTerm) {
        try {
            if (!this.apiKey) {
                // Use fallback GIF when API key is not available
                return this.getFallbackGif(searchTerm);
            }

            const response = await axios.get(`${this.baseURL}/search`, {
                params: {
                    key: this.apiKey,
                    q: `anime ${searchTerm}`, // Adding 'anime' to get anime-style GIFs
                    limit: this.limit,
                    media_filter: 'gif',
                    contentfilter: 'medium', // Family-friendly content
                    random: true
                }
            });

            if (response.data && response.data.results && response.data.results.length > 0) {
                const randomIndex = Math.floor(Math.random() * response.data.results.length);
                const gif = response.data.results[randomIndex];
                
                // Return the GIF URL (using the gif format)
                return gif.media_formats.gif.url;
            } else {
                return null;
            }
        } catch (error) {
            console.error('Error fetching GIF from Tenor:', error.message);
            return null;
        }
    }

    /**
     * Get fallback GIF URLs for when Tenor API fails
     * @param {string} action - The action type
     * @returns {string} - Fallback GIF URL
     */
    getFallbackGif(action) {
        const fallbackGifs = {
            bite: 'https://media.tenor.com/qx0jZF8lF7IAAAAM/anime-bite.gif',
            kiss: 'https://media.tenor.com/gUiu1zyxfzYAAAAM/anime-kiss.gif',
            cuddle: 'https://media.tenor.com/K7XK0xt2dE8AAAAM/anime-cuddle.gif',
            lick: 'https://media.tenor.com/yUIaX2wYoF4AAAAM/anime-lick.gif',
            punch: 'https://media.tenor.com/xqGWjIlvdPIAAAAM/anime-punch.gif',
            slap: 'https://media.tenor.com/7VhJdz3qF_YAAAAM/anime-slap.gif',
            stab: 'https://media.tenor.com/rBh_Z8vGoVMAAAAM/anime-stab.gif',
            stare: 'https://media.tenor.com/pJjwBgF9HGYAAAAM/anime-stare.gif'
        };
        
        return fallbackGifs[action] || 'https://media.tenor.com/yBCYZPIJZFcAAAAM/anime.gif';
    }

    /**
     * Get a GIF for a specific action, with fallback
     * @param {string} action - The action type (bite, kiss, cuddle, etc.)
     * @returns {Promise<string>} - GIF URL
     */
    async getActionGif(action) {
        const gif = await this.getRandomGif(action);
        return gif || this.getFallbackGif(action);
    }
}

module.exports = new TenorAPI();