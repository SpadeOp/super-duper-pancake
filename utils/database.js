const fs = require('fs');
const path = require('path');

class Database {
    constructor() {
        this.dataDir = './data';
        this.ensureDataDirectory();
        // Don't auto-load data in constructor - let bot.js handle it async
        this.dataLoaded = false;
    }

    ensureDataDirectory() {
        if (!fs.existsSync(this.dataDir)) {
            fs.mkdirSync(this.dataDir, { recursive: true });
        }
    }

    async loadData() {
        // Load data in parallel for better performance
        const loadTasks = [
            this.loadJSON('warnings.json', []),
            this.loadJSON('punishments.json', []),
            this.loadJSON('appeals.json', []),
            this.loadJSON('automod.json', {}),
            this.loadJSON('reminders.json', []),
            this.loadJSON('serverConfigs.json', {}),
            this.loadJSON('welcomeConfigs.json', {}),
            this.loadJSON('autoresponders.json', []),
            this.loadJSON('economy.json', {})
        ];

        const [
            warnings, punishments, appeals, automod, reminders,
            serverConfigs, welcomeConfigs, autoresponders, economy
        ] = await Promise.all(loadTasks);

        this.warnings = warnings;
        this.punishments = punishments;
        this.appeals = appeals;
        this.automod = automod;
        this.reminders = reminders;
        this.serverConfigs = serverConfigs;
        this.welcomeConfigs = welcomeConfigs;
        this.autoresponders = autoresponders;
        this.economy = economy;
        this.dataLoaded = true;
        
        console.log('📊 Database loaded successfully with performance optimizations');
    }

    validateData(data) {
        // Basic data validation
        try {
            JSON.stringify(data);
            return typeof data === 'object' && data !== null;
        } catch (error) {
            return false;
        }
    }

    async createBackup(filename) {
        try {
            const filepath = path.join(this.dataDir, filename);
            if (fs.existsSync(filepath)) {
                const timestamp = new Date().toISOString().replace(/:/g, '-');
                const backupPath = path.join(this.dataDir, 'backups', `${filename}.${timestamp}.backup`);
                
                // Ensure backup directory exists
                const backupDir = path.dirname(backupPath);
                if (!fs.existsSync(backupDir)) {
                    fs.mkdirSync(backupDir, { recursive: true });
                }
                
                // Enhanced error handling for file operations
                try {
                    await fs.promises.copyFile(filepath, backupPath);
                    return backupPath;
                } catch (copyError) {
                    console.error(`❌ Failed to copy file from ${filepath} to ${backupPath}:`, copyError);
                    throw copyError;
                }
            }
        } catch (error) {
            console.error('❌ Error creating backup:', error);
            throw error; // Re-throw to let calling functions handle if needed
        }
    }

    async restoreFromBackup(filename) {
        try {
            const filepath = path.join(this.dataDir, filename);
            const backupPath = `${filepath}.backup`;
            
            if (fs.existsSync(backupPath)) {
                await fs.promises.copyFile(backupPath, filepath);
            }
        } catch (error) {
            console.error('❌ Error restoring from backup:', error);
        }
    }

    loadJSON(filename, defaultValue) {
        const filepath = path.join(this.dataDir, filename);
        try {
            if (fs.existsSync(filepath)) {
                const data = fs.readFileSync(filepath, 'utf8');
                // Performance optimization: Validate JSON before parsing
                if (data.trim()) {
                    return JSON.parse(data);
                }
            }
        } catch (error) {
            console.error(`❌ Error loading ${filename}:`, error.message);
            // Auto-recovery: Try to load backup if available
            const backupPath = `${filepath}.backup`;
            if (fs.existsSync(backupPath)) {
                try {
                    const backupData = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
                    // Restore the main file from backup
                    this.saveJSON(filename, backupData);
                    return backupData;
                } catch (backupError) {
                    console.error(`Failed to restore from backup: ${backupError.message}`);
                }
            }
        }
        return defaultValue;
    }

    saveJSON(filename, data) {
        const filepath = path.join(this.dataDir, filename);
        try {
            // Create backup before saving
            if (fs.existsSync(filepath)) {
                const backupPath = `${filepath}.backup`;
                fs.copyFileSync(filepath, backupPath);
            }
            
            // Validate data before saving
            if (this.validateData(data)) {
                fs.writeFileSync(filepath, JSON.stringify(data, null, 2));
            } else {
                throw new Error('Data validation failed');
            }
        } catch (error) {
            console.error(`❌ Error saving ${filename}:`, error);
        }
    }

    // Warning methods
    addWarning(warning) {
        try {
            this.warnings.push(warning);
            this.saveJSON('warnings.json', this.warnings);
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }

    removeWarning(warningId) {
        try {
            const index = this.warnings.findIndex(w => w.id === warningId);
            if (index !== -1) {
                this.warnings.splice(index, 1);
                this.saveJSON('warnings.json', this.warnings);
                return Promise.resolve(true);
            }
            return Promise.resolve(false);
        } catch (error) {
            return Promise.reject(error);
        }
    }

    // Punishment methods
    async addPunishment(punishment) {
        try {
            this.punishments.push(punishment);
            await this.saveJSON('punishments.json', this.punishments);
        } catch (error) {
            console.error('Error adding punishment:', error);
            throw error;
        }
    }

    async expirePunishment(punishmentId) {
        try {
            const punishment = this.punishments.find(p => p.id === punishmentId);
            if (punishment) {
                punishment.expired = true;
                await this.saveJSON('punishments.json', this.punishments);
            }
        } catch (error) {
            console.error('Error expiring punishment:', error);
            throw error;
        }
    }

    getAllPunishments() {
        return this.punishments;
    }

    getUserPunishments(guildId, userId) {
        try {
            return Promise.resolve(this.punishments.filter(p => p.guildId === guildId && p.userId === userId));
        } catch (error) {
            return Promise.reject(error);
        }
    }

    // Appeal methods
    addAppeal(appeal) {
        try {
            this.appeals.push(appeal);
            this.saveJSON('appeals.json', this.appeals);
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }

    updateAppealStatus(appealId, status) {
        try {
            const appeal = this.appeals.find(a => a.id === appealId);
            if (appeal) {
                appeal.status = status;
                this.saveJSON('appeals.json', this.appeals);
                return Promise.resolve(true);
            }
            return Promise.resolve(false);
        } catch (error) {
            return Promise.reject(error);
        }
    }

    getGuildAppeals(guildId) {
        return this.appeals.filter(a => a.guildId === guildId);
    }

    // Auto-moderation methods
    getAutoModConfig(guildId) {
        return this.automod[guildId] || this.getDefaultAutoModConfig();
    }

    setAutoModConfig(guildId, config) {
        try {
            this.automod[guildId] = config;
            this.saveJSON('automod.json', this.automod);
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }

    getDefaultAutoModConfig() {
        return {
            enabled: false,
            antiSpam: true,
            profanityFilter: true,
            antiCaps: true,
            antiMention: true,
            antiLink: true,
            raidThreshold: 5,
            actions: {
                spam: 'timeout',
                profanity: 'warn',
                excessive_caps: 'warn',
                mention_spam: 'warn',
                link_spam: 'timeout'
            }
        };
    }

    // Server configuration methods
    getServerConfig(guildId) {
        try {
            return this.serverConfigs[guildId] || this.getDefaultServerConfig();
        } catch (error) {
            console.error('Error getting server config:', error);
            return this.getDefaultServerConfig();
        }
    }

    setServerConfig(guildId, config) {
        try {
            const currentConfig = this.serverConfigs[guildId] || this.getDefaultServerConfig();
            this.serverConfigs[guildId] = { ...currentConfig, ...config };
            this.saveJSON('serverConfigs.json', this.serverConfigs);
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }

    updateServerConfig(guildId, config) {
        try {
            this.serverConfigs[guildId] = config;
            this.saveJSON('serverConfigs.json', this.serverConfigs);
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }

    // New methods for enhanced features
    getGuildWarnings(guildId) {
        try {
            return Promise.resolve(this.warnings.filter(w => w.guildId === guildId));
        } catch (error) {
            return Promise.reject(error);
        }
    }

    getGuildPunishments(guildId) {
        try {
            return Promise.resolve(this.punishments.filter(p => p.guildId === guildId));
        } catch (error) {
            return Promise.reject(error);
        }
    }

    getUserWarnings(guildId, userId) {
        try {
            return Promise.resolve(this.warnings.filter(w => w.guildId === guildId && w.userId === userId));
        } catch (error) {
            return Promise.reject(error);
        }
    }

    getUserPunishments(guildId, userId) {
        try {
            return Promise.resolve(this.punishments.filter(p => p.guildId === guildId && p.userId === userId));
        } catch (error) {
            return Promise.reject(error);
        }
    }


    // Autoresponder methods
    addAutoresponder(arData) {
        try {
            if (!this.autoresponders) {
                this.autoresponders = this.loadJSON('autoresponders.json', []);
            }
            this.autoresponders.push(arData);
            this.saveJSON('autoresponders.json', this.autoresponders);
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }

    getAutoresponder(guildId, trigger) {
        if (!this.autoresponders) {
            this.autoresponders = this.loadJSON('autoresponders.json', []);
        }
        return this.autoresponders.find(ar => ar.guildId === guildId && ar.trigger === trigger);
    }

    getGuildAutoresponders(guildId) {
        if (!this.autoresponders) {
            this.autoresponders = this.loadJSON('autoresponders.json', []);
        }
        return this.autoresponders.filter(ar => ar.guildId === guildId);
    }

    updateAutoresponder(arData) {
        try {
            if (!this.autoresponders) {
                this.autoresponders = this.loadJSON('autoresponders.json', []);
            }
            const index = this.autoresponders.findIndex(ar => ar.guildId === arData.guildId && ar.trigger === arData.trigger);
            if (index !== -1) {
                this.autoresponders[index] = arData;
                this.saveJSON('autoresponders.json', this.autoresponders);
                return Promise.resolve(true);
            }
            return Promise.resolve(false);
        } catch (error) {
            return Promise.reject(error);
        }
    }

    removeAutoresponder(guildId, trigger) {
        try {
            if (!this.autoresponders) {
                this.autoresponders = this.loadJSON('autoresponders.json', []);
            }
            const index = this.autoresponders.findIndex(ar => ar.guildId === guildId && ar.trigger === trigger);
            if (index !== -1) {
                this.autoresponders.splice(index, 1);
                this.saveJSON('autoresponders.json', this.autoresponders);
                return Promise.resolve(true);
            }
            return Promise.resolve(false);
        } catch (error) {
            return Promise.reject(error);
        }
    }

    // Economy methods
    getUserBalance(guildId, userId) {
        if (!this.economy[guildId]) {
            this.economy[guildId] = {};
        }
        if (!this.economy[guildId][userId]) {
            this.economy[guildId][userId] = { coins: 0, bank: 0, lastDaily: 0, lastWork: 0 };
        }
        return this.economy[guildId][userId];
    }

    addCoins(guildId, userId, amount) {
        try {
            const balance = this.getUserBalance(guildId, userId);
            balance.coins += amount;
            this.saveJSON('economy.json', this.economy);
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }

    removeCoins(guildId, userId, amount) {
        try {
            const balance = this.getUserBalance(guildId, userId);
            balance.coins = Math.max(0, balance.coins - amount);
            this.saveJSON('economy.json', this.economy);
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }

    hasClaimedDaily(guildId, userId) {
        const balance = this.getUserBalance(guildId, userId);
        const now = Date.now();
        return balance.lastDaily && (now - balance.lastDaily) < 24 * 60 * 60 * 1000;
    }

    setDailyClaimed(guildId, userId) {
        try {
            const balance = this.getUserBalance(guildId, userId);
            balance.lastDaily = Date.now();
            this.saveJSON('economy.json', this.economy);
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }

    getNextDailyTime(guildId, userId) {
        const balance = this.getUserBalance(guildId, userId);
        return balance.lastDaily + (24 * 60 * 60 * 1000);
    }

    getLastWorkTime(guildId, userId) {
        const balance = this.getUserBalance(guildId, userId);
        return balance.lastWork || 0;
    }

    setLastWorkTime(guildId, userId, time) {
        const balance = this.getUserBalance(guildId, userId);
        balance.lastWork = time;
        this.saveJSON('economy.json', this.economy);
    }

    getCoinLeaderboard(guildId, limit = 10) {
        if (!this.economy[guildId]) return [];
        
        return Object.entries(this.economy[guildId])
            .map(([userId, data]) => ({
                userId,
                totalWealth: data.coins + data.bank
            }))
            .sort((a, b) => b.totalWealth - a.totalWealth)
            .slice(0, limit);
    }

    addPurchase(guildId, userId, item, price) {
        const balance = this.getUserBalance(guildId, userId);
        if (!balance.purchases) balance.purchases = [];
        balance.purchases.push({ item, price, timestamp: Date.now() });
        this.saveJSON('economy.json', this.economy);
    }

    // Welcome config methods
    setWelcomeConfig(config) {
        this.welcomeConfigs[config.guildId] = config;
        this.saveJSON('welcomeConfigs.json', this.welcomeConfigs);
    }

    getWelcomeConfig(guildId) {
        return this.welcomeConfigs[guildId];
    }

    getDefaultServerConfig() {
        return {
            moderationChannel: null,
            welcomeChannel: null,
            welcomeMessage: 'Welcome to the server!',
            autoWarnPunishment: true,
            autoWarnThreshold: 3,
            logChannel: null,
            levelingEnabled: true,
            levelingChannel: null,
            levelingCooldown: 60000,
            xpBoost: null
        };
    }

    // Reminder methods
    addReminder(reminder) {
        this.reminders.push(reminder);
        this.saveJSON('reminders.json', this.reminders);
    }

    removeReminder(reminderId) {
        const index = this.reminders.findIndex(r => r.id === reminderId);
        if (index !== -1) {
            this.reminders.splice(index, 1);
            this.saveJSON('reminders.json', this.reminders);
            return true;
        }
        return false;
    }

    getUserReminders(userId) {
        return this.reminders.filter(r => r.userId === userId);
    }

    // Backup and restore methods
    createBackup(guildId) {
        const backup = {
            warnings: this.warnings.filter(w => w.guildId === guildId),
            punishments: this.punishments.filter(p => p.guildId === guildId),
            appeals: this.appeals.filter(a => a.guildId === guildId),
            automod: this.automod[guildId],
            config: this.serverConfigs[guildId],
            timestamp: Date.now()
        };

        const backupPath = path.join(this.dataDir, `backup_${guildId}_${Date.now()}.json`);
        this.saveJSON(`backup_${guildId}_${Date.now()}.json`, backup);
        
        return backupPath;
    }

    restoreBackup(guildId, backupPath) {
        try {
            const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
            
            // Remove existing data for the guild
            this.warnings = this.warnings.filter(w => w.guildId !== guildId);
            this.punishments = this.punishments.filter(p => p.guildId !== guildId);
            this.appeals = this.appeals.filter(a => a.guildId !== guildId);
            
            // Restore data
            this.warnings.push(...backup.warnings);
            this.punishments.push(...backup.punishments);
            this.appeals.push(...backup.appeals);
            
            if (backup.automod) {
                this.automod[guildId] = backup.automod;
            }
            
            if (backup.config) {
                this.serverConfigs[guildId] = backup.config;
            }
            
            // Save restored data
            this.saveJSON('warnings.json', this.warnings);
            this.saveJSON('punishments.json', this.punishments);
            this.saveJSON('appeals.json', this.appeals);
            this.saveJSON('automod.json', this.automod);
            this.saveJSON('serverConfigs.json', this.serverConfigs);
            
            return true;
        } catch (error) {
            console.error('Error restoring backup:', error);
            return false;
        }
    }

    // Welcome system methods
    setWelcomeConfig(config) {
        this.welcomeConfigs[config.guildId] = config;
        this.saveJSON('welcomeConfigs.json', this.welcomeConfigs);
    }

    getWelcomeConfig(guildId) {
        return this.welcomeConfigs[guildId] || null;
    }

    disableWelcome(guildId) {
        if (this.welcomeConfigs[guildId]) {
            this.welcomeConfigs[guildId].enabled = false;
            this.saveJSON('welcomeConfigs.json', this.welcomeConfigs);
        }
    }

    // Invite tracking methods
    getUserInviteStats(guildId, userId) {
        const inviteData = this.loadJSON('invites.json', {});
        if (!inviteData[guildId]) inviteData[guildId] = {};
        if (!inviteData[guildId][userId]) {
            inviteData[guildId][userId] = {
                total: 0,
                valid: 0,
                left: 0,
                fake: 0,
                thisMonth: 0,
                lastReset: Date.now()
            };
        }
        return inviteData[guildId][userId];
    }

    updateInviteStats(guildId, userId, type) {
        const inviteData = this.loadJSON('invites.json', {});
        if (!inviteData[guildId]) inviteData[guildId] = {};
        if (!inviteData[guildId][userId]) {
            inviteData[guildId][userId] = {
                total: 0,
                valid: 0,
                left: 0,
                fake: 0,
                thisMonth: 0,
                lastReset: Date.now()
            };
        }

        const userStats = inviteData[guildId][userId];
        const now = Date.now();
        const oneMonth = 30 * 24 * 60 * 60 * 1000;

        // Reset monthly stats if needed
        if (now - userStats.lastReset > oneMonth) {
            userStats.thisMonth = 0;
            userStats.lastReset = now;
        }

        userStats.total++;
        userStats.thisMonth++;

        switch (type) {
            case 'valid':
                userStats.valid++;
                break;
            case 'left':
                userStats.left++;
                break;
            case 'fake':
                userStats.fake++;
                break;
        }

        this.saveJSON('invites.json', inviteData);
        return userStats;
    }

    getInviteLeaderboard(guildId, limit = 10) {
        const inviteData = this.loadJSON('invites.json', {});
        if (!inviteData[guildId]) return [];

        return Object.entries(inviteData[guildId])
            .map(([userId, stats]) => ({ userId, ...stats }))
            .sort((a, b) => b.total - a.total)
            .slice(0, limit);
    }

    resetUserInviteStats(guildId, userId) {
        const inviteData = this.loadJSON('invites.json', {});
        if (inviteData[guildId] && inviteData[guildId][userId]) {
            delete inviteData[guildId][userId];
            this.saveJSON('invites.json', inviteData);
            return true;
        }
        return false;
    }

    // Meme drops methods
    setMemeDropConfig(guildId, channelId, config) {
        const memeData = this.loadJSON('memedrops.json', {});
        if (!memeData[guildId]) memeData[guildId] = {};
        memeData[guildId][channelId] = config;
        this.saveJSON('memedrops.json', memeData);
    }

    getMemeDropConfig(guildId, channelId) {
        const memeData = this.loadJSON('memedrops.json', {});
        if (!memeData[guildId]) return null;
        return memeData[guildId][channelId] || null;
    }

    getMemeDropConfigs(guildId) {
        const memeData = this.loadJSON('memedrops.json', {});
        if (!memeData[guildId]) return [];
        return Object.values(memeData[guildId]);
    }

    removeMemeDropConfig(guildId, channelId) {
        try {
            const memeData = this.loadJSON('memedrops.json', {});
            if (memeData[guildId] && memeData[guildId][channelId]) {
                delete memeData[guildId][channelId];
                this.saveJSON('memedrops.json', memeData);
                return Promise.resolve(true);
            }
            return Promise.resolve(false);
        } catch (error) {
            return Promise.reject(error);
        }
    }

    // Confession system methods
    setConfessionConfig(guildId, config) {
        try {
            const confessionData = this.loadJSON('confessions.json', {});
            if (!confessionData.configs) confessionData.configs = {};
            confessionData.configs[guildId] = config;
            this.saveJSON('confessions.json', confessionData);
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }

    getConfessionConfig(guildId) {
        const confessionData = this.loadJSON('confessions.json', {});
        if (!confessionData.configs) return null;
        return confessionData.configs[guildId] || null;
    }

    addConfession(confession) {
        try {
            const confessionData = this.loadJSON('confessions.json', {});
            if (!confessionData.confessions) confessionData.confessions = [];
            confessionData.confessions.push(confession);
            this.saveJSON('confessions.json', confessionData);
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }

    getConfessionStats(guildId) {
        const confessionData = this.loadJSON('confessions.json', {});
        if (!confessionData.confessions) return null;

        const guildConfessions = confessionData.confessions.filter(c => c.guildId === guildId);
        const now = Date.now();
        const oneMonth = 30 * 24 * 60 * 60 * 1000;

        return {
            total: guildConfessions.length,
            approved: guildConfessions.filter(c => c.status === 'approved').length,
            rejected: guildConfessions.filter(c => c.status === 'rejected').length,
            pending: guildConfessions.filter(c => c.status === 'pending').length,
            bannedUsers: this.getConfessionBannedUsers(guildId).length,
            thisMonth: guildConfessions.filter(c => now - c.submittedAt < oneMonth).length
        };
    }

    incrementConfessionCount(guildId) {
        const config = this.getConfessionConfig(guildId);
        if (!config) return 1;
        config.totalConfessions = (config.totalConfessions || 0) + 1;
        this.setConfessionConfig(guildId, config);
        return config.totalConfessions;
    }

    banUserFromConfessions(guildId, banData) {
        try {
            const confessionData = this.loadJSON('confessions.json', {});
            if (!confessionData.bans) confessionData.bans = {};
            if (!confessionData.bans[guildId]) confessionData.bans[guildId] = [];
            confessionData.bans[guildId].push(banData);
            this.saveJSON('confessions.json', confessionData);
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }

    isUserBannedFromConfessions(guildId, userId) {
        const confessionData = this.loadJSON('confessions.json', {});
        if (!confessionData.bans || !confessionData.bans[guildId]) return false;
        return confessionData.bans[guildId].some(ban => ban.userId === userId);
    }

    getConfessionBannedUsers(guildId) {
        const confessionData = this.loadJSON('confessions.json', {});
        if (!confessionData.bans || !confessionData.bans[guildId]) return [];
        return confessionData.bans[guildId];
    }

    // AFK system methods
    setUserAFK(guildId, userId, afkData) {
        try {
            const afkDatabase = this.loadJSON('afk.json', {});
            if (!afkDatabase[guildId]) afkDatabase[guildId] = {};
            afkDatabase[guildId][userId] = afkData;
            this.saveJSON('afk.json', afkDatabase);
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }

    getUserAFK(guildId, userId) {
        const afkDatabase = this.loadJSON('afk.json', {});
        if (!afkDatabase[guildId]) return null;
        return afkDatabase[guildId][userId] || null;
    }

    removeUserAFK(guildId, userId) {
        try {
            const afkDatabase = this.loadJSON('afk.json', {});
            if (afkDatabase[guildId] && afkDatabase[guildId][userId]) {
                delete afkDatabase[guildId][userId];
                this.saveJSON('afk.json', afkDatabase);
                return Promise.resolve(true);
            }
            return Promise.resolve(false);
        } catch (error) {
            return Promise.reject(error);
        }
    }

    getAllAFKUsers(guildId) {
        const afkDatabase = this.loadJSON('afk.json', {});
        if (!afkDatabase[guildId]) return [];
        return Object.values(afkDatabase[guildId]);
    }

    cleanupOldAFK(maxAge = 7 * 24 * 60 * 60 * 1000) { // 7 days default
        const afkDatabase = this.loadJSON('afk.json', {});
        const now = Date.now();
        let cleanedCount = 0;

        for (const guildId in afkDatabase) {
            for (const userId in afkDatabase[guildId]) {
                const afkData = afkDatabase[guildId][userId];
                if (now - afkData.timestamp > maxAge) {
                    delete afkDatabase[guildId][userId];
                    cleanedCount++;
                }
            }
        }

        if (cleanedCount > 0) {
            this.saveJSON('afk.json', afkDatabase);
            console.log(`✨ Cleaned up ${cleanedCount} old AFK entries`);
        }

        return cleanedCount;
    }
    // Gamification and Badges System
    getUserBadges(guildId, userId) {
        const badgeData = this.readData('badges') || {};
        return badgeData[guildId]?.[userId] || [];
    }

    grantBadge(guildId, userId, badgeId) {
        try {
            const badgeData = this.readData('badges') || {};
            if (!badgeData[guildId]) badgeData[guildId] = {};
            if (!badgeData[guildId][userId]) badgeData[guildId][userId] = [];
            
            if (!badgeData[guildId][userId].includes(badgeId)) {
                badgeData[guildId][userId].push(badgeId);
                this.saveJSON('badges.json', badgeData);
            }
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }

    getUserMessageCount(guildId, userId) {
        const statsData = this.readData('userStats') || {};
        return statsData[guildId]?.[userId]?.messages || 0;
    }

    getUserReactionCount(guildId, userId) {
        const statsData = this.readData('userStats') || {};
        return statsData[guildId]?.[userId]?.reactions || 0;
    }

    getUserVoiceTime(guildId, userId) {
        const statsData = this.readData('userStats') || {};
        return statsData[guildId]?.[userId]?.voiceTime || 0;
    }

    getUserActiveDays(guildId, userId) {
        const statsData = this.readData('userStats') || {};
        return statsData[guildId]?.[userId]?.activeDays || 0;
    }

    incrementUserStat(guildId, userId, stat, amount = 1) {
        try {
            const statsData = this.readData('userStats') || {};
            if (!statsData[guildId]) statsData[guildId] = {};
            if (!statsData[guildId][userId]) statsData[guildId][userId] = {};
            
            statsData[guildId][userId][stat] = (statsData[guildId][userId][stat] || 0) + amount;
            this.saveJSON('userStats.json', statsData);
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }

    getTopUsers(guildId, category, limit = 10) {
        const statsData = this.readData('userStats') || {};
        if (!statsData[guildId]) return [];

        return Object.entries(statsData[guildId])
            .map(([userId, stats]) => ({ userId, username: `User${userId.slice(-4)}`, ...stats }))
            .sort((a, b) => (b[category] || 0) - (a[category] || 0))
            .slice(0, limit);
    }

    // Alert System
    getRecentAlerts(guildId, hours = 24) {
        const alertData = this.readData('alerts') || {};
        const cutoff = Date.now() - (hours * 60 * 60 * 1000);
        
        return (alertData[guildId] || []).filter(alert => alert.timestamp > cutoff);
    }

    addAlert(guildId, alertType, details) {
        const alertData = this.readData('alerts') || {};
        if (!alertData[guildId]) alertData[guildId] = [];
        
        alertData[guildId].push({
            type: alertType,
            details,
            timestamp: Date.now()
        });

        // Keep only last 100 alerts per guild
        if (alertData[guildId].length > 100) {
            alertData[guildId] = alertData[guildId].slice(-100);
        }

        this.saveJSON('alerts.json', alertData);
    }

    getAlertConfig(guildId) {
        const configData = this.readData('alertConfigs') || {};
        return configData[guildId] || {};
    }

    setAlertConfig(guildId, config) {
        try {
            const configData = this.readData('alertConfigs') || {};
            configData[guildId] = config;
            this.saveJSON('alertConfigs.json', configData);
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }

    // Helper method for consistent data reading
    readData(filename) {
        try {
            const filePath = path.join(this.dataDir, `${filename}.json`);
            if (fs.existsSync(filePath)) {
                return JSON.parse(fs.readFileSync(filePath, 'utf8'));
            }
        } catch (error) {
            console.error(`Error reading ${filename}:`, error);
        }
        return {};
    }

    // DM Logging System
    logDM(dmLog) {
        try {
            const dmLogs = this.loadJSON('dmlogs.json', { logs: [], settings: { notifyOwner: false, ownerId: null } });
            dmLogs.logs.push(dmLog);
            
            // Keep only last 1000 DM logs to prevent file bloat
            if (dmLogs.logs.length > 1000) {
                dmLogs.logs = dmLogs.logs.slice(-1000);
            }
            
            this.saveJSON('dmlogs.json', dmLogs);
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }

    getDMLogs(limit = 50, userId = null) {
        const dmLogs = this.loadJSON('dmlogs.json', { logs: [], settings: { notifyOwner: false, ownerId: null } });
        let logs = dmLogs.logs;
        
        if (userId) {
            logs = logs.filter(log => log.userId === userId);
        }
        
        return logs.slice(-limit).reverse(); // Get latest first
    }

    getDMLogSettings() {
        const dmLogs = this.loadJSON('dmlogs.json', { logs: [], settings: { notifyOwner: false, ownerId: null } });
        return dmLogs.settings;
    }

    setDMLogSettings(settings) {
        try {
            const dmLogs = this.loadJSON('dmlogs.json', { logs: [], settings: { notifyOwner: false, ownerId: null } });
            dmLogs.settings = { ...dmLogs.settings, ...settings };
            this.saveJSON('dmlogs.json', dmLogs);
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }

    clearDMLogs(userId = null) {
        try {
            const dmLogs = this.loadJSON('dmlogs.json', { logs: [], settings: { notifyOwner: false, ownerId: null } });
            
            if (userId) {
                dmLogs.logs = dmLogs.logs.filter(log => log.userId !== userId);
            } else {
                dmLogs.logs = [];
            }
            
            this.saveJSON('dmlogs.json', dmLogs);
            return Promise.resolve();
        } catch (error) {
            return Promise.reject(error);
        }
    }
}

module.exports = Database;
