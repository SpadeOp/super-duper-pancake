const fs = require('fs').promises;
const path = require('path');

class DatabaseOptimizer {
    constructor(database) {
        this.database = database;
        this.optimizationStats = {
            lastOptimization: null,
            removedEntries: 0,
            savedSpace: 0,
            operations: []
        };
    }

    async optimizeDatabase() {
        const startTime = Date.now();
        let totalRemoved = 0;
        let totalSaved = 0;

        try {
            // Optimize warnings
            const warningsResult = await this.optimizeWarnings();
            totalRemoved += warningsResult.removed;
            totalSaved += warningsResult.spaceSaved;

            // Optimize punishments
            const punishmentsResult = await this.optimizePunishments();
            totalRemoved += punishmentsResult.removed;
            totalSaved += punishmentsResult.spaceSaved;

            // Optimize economy data
            const economyResult = await this.optimizeEconomy();
            totalRemoved += economyResult.removed;
            totalSaved += economyResult.spaceSaved;

            // Optimize leveling data
            const levelingResult = await this.optimizeLeveling();
            totalRemoved += levelingResult.removed;
            totalSaved += levelingResult.spaceSaved;


            // Clean up old reminders
            const remindersResult = await this.optimizeReminders();
            totalRemoved += remindersResult.removed;
            totalSaved += remindersResult.spaceSaved;

            // Defragment and compact data
            await this.compactDataFiles();

            const optimizationTime = Date.now() - startTime;
            
            this.optimizationStats = {
                lastOptimization: new Date().toISOString(),
                removedEntries: totalRemoved,
                savedSpace: totalSaved,
                optimizationTime,
                operations: [
                    `Warnings: ${warningsResult.removed} removed`,
                    `Punishments: ${punishmentsResult.removed} removed`,
                    `Economy: ${economyResult.removed} removed`,
                    `Leveling: ${levelingResult.removed} removed`,
                    `Reminders: ${remindersResult.removed} removed`
                ]
            };

            // Log optimization results for production monitoring
            if (totalRemoved > 0) {
                console.log(`📊 Database optimized: ${totalRemoved} entries removed, ~${Math.round(totalSaved/1024)}KB saved`);
            }

            return this.optimizationStats;

        } catch (error) {
            // Silent error handling for production
            return {
                lastOptimization: new Date().toISOString(),
                removedEntries: 0,
                savedSpace: 0,
                operations: ['Optimization failed']
            };
        }
    }

    async optimizeWarnings() {
        const originalSize = JSON.stringify(this.database.warnings).length;
        const originalCount = this.database.warnings.length;
        
        // Remove warnings older than 90 days
        const cutoffDate = Date.now() - (90 * 24 * 60 * 60 * 1000);
        this.database.warnings = this.database.warnings.filter(warning => {
            return warning.timestamp > cutoffDate;
        });

        const newSize = JSON.stringify(this.database.warnings).length;
        const removed = originalCount - this.database.warnings.length;
        
        if (removed > 0) {
            await this.database.saveJSON('warnings.json', this.database.warnings);
        }

        return {
            removed,
            spaceSaved: originalSize - newSize
        };
    }

    async optimizePunishments() {
        const originalSize = JSON.stringify(this.database.punishments).length;
        const originalCount = this.database.punishments.length;
        
        // Remove expired punishments older than 30 days
        const cutoffDate = Date.now() - (30 * 24 * 60 * 60 * 1000);
        this.database.punishments = this.database.punishments.filter(punishment => {
            if (punishment.expired && punishment.timestamp < cutoffDate) {
                return false;
            }
            return true;
        });

        const newSize = JSON.stringify(this.database.punishments).length;
        const removed = originalCount - this.database.punishments.length;
        
        if (removed > 0) {
            await this.database.saveJSON('punishments.json', this.database.punishments);
        }

        return {
            removed,
            spaceSaved: originalSize - newSize
        };
    }

    async optimizeEconomy() {
        const originalSize = JSON.stringify(this.database.economy).length;
        let removed = 0;
        
        // Remove inactive users (no activity for 180 days)
        const cutoffDate = Date.now() - (180 * 24 * 60 * 60 * 1000);
        
        for (const guildId in this.database.economy) {
            const guild = this.database.economy[guildId];
            if (guild && typeof guild === 'object') {
                for (const userId in guild) {
                    const userData = guild[userId];
                    if (userData && userData.lastDaily && userData.lastDaily < cutoffDate) {
                        // Only remove if they have less than 1000 coins (inactive users)
                        if ((userData.coins || 0) < 1000) {
                            delete guild[userId];
                            removed++;
                        }
                    }
                }
            }
        }

        const newSize = JSON.stringify(this.database.economy).length;
        
        if (removed > 0) {
            await this.database.saveJSON('economy.json', this.database.economy);
        }

        return {
            removed,
            spaceSaved: originalSize - newSize
        };
    }

    async optimizeLeveling() {
        const levelingData = this.database.loadJSON('leveling.json', {});
        const originalSize = JSON.stringify(levelingData).length;
        let removed = 0;
        
        // Remove inactive users (no messages for 90 days)
        const cutoffDate = Date.now() - (90 * 24 * 60 * 60 * 1000);
        
        for (const guildId in levelingData) {
            const guild = levelingData[guildId];
            if (guild && typeof guild === 'object') {
                for (const userId in guild) {
                    const userData = guild[userId];
                    if (userData && userData.lastMessage && userData.lastMessage < cutoffDate) {
                        // Only remove if they have very low XP (less than 100)
                        if ((userData.xp || 0) < 100) {
                            delete guild[userId];
                            removed++;
                        }
                    }
                }
                
                // Remove empty guild objects
                if (Object.keys(guild).length === 0) {
                    delete levelingData[guildId];
                }
            }
        }

        const newSize = JSON.stringify(levelingData).length;
        
        if (removed > 0) {
            this.database.saveJSON('leveling.json', levelingData);
        }

        return {
            removed,
            spaceSaved: originalSize - newSize
        };
    }


    async optimizeReminders() {
        const originalSize = JSON.stringify(this.database.reminders).length;
        const originalCount = this.database.reminders.length;
        
        // Remove completed reminders older than 24 hours
        const cutoffDate = Date.now() - (24 * 60 * 60 * 1000);
        this.database.reminders = this.database.reminders.filter(reminder => {
            if (reminder.completed && reminder.timestamp < cutoffDate) {
                return false;
            }
            // Also remove very old reminders (90+ days)
            if (reminder.timestamp < Date.now() - (90 * 24 * 60 * 60 * 1000)) {
                return false;
            }
            return true;
        });

        const newSize = JSON.stringify(this.database.reminders).length;
        const removed = originalCount - this.database.reminders.length;
        
        if (removed > 0) {
            await this.database.saveJSON('reminders.json', this.database.reminders);
        }

        return {
            removed,
            spaceSaved: originalSize - newSize
        };
    }

    async compactDataFiles() {
        // Rewrite all data files with minimal JSON formatting
        const files = [
            'warnings.json',
            'punishments.json',
            'economy.json',
            'leveling.json',
            'reminders.json',
            'automod.json',
            'serverConfigs.json'
        ];

        for (const file of files) {
            try {
                const filepath = path.join(this.database.dataDir, file);
                const exists = await fs.access(filepath).then(() => true).catch(() => false);
                
                if (exists) {
                    const data = JSON.parse(await fs.readFile(filepath, 'utf8'));
                    // Rewrite with compact formatting
                    await fs.writeFile(filepath, JSON.stringify(data));
                }
            } catch (error) {
                console.error(`Error compacting ${file}:`, error.message);
            }
        }
    }

    async analyzeDatabase() {
        const analysis = {
            totalSize: 0,
            fileCount: 0,
            largestFiles: [],
            recordCounts: {},
            recommendations: []
        };

        try {
            const files = await fs.readdir(this.database.dataDir);
            
            for (const file of files) {
                if (file.endsWith('.json')) {
                    const filepath = path.join(this.database.dataDir, file);
                    const stats = await fs.stat(filepath);
                    const content = await fs.readFile(filepath, 'utf8');
                    
                    analysis.totalSize += stats.size;
                    analysis.fileCount++;
                    analysis.largestFiles.push({
                        name: file,
                        size: stats.size,
                        records: this.countRecords(JSON.parse(content))
                    });
                }
            }

            // Sort by size (largest first)
            analysis.largestFiles.sort((a, b) => b.size - a.size);
            
            // Generate recommendations
            analysis.recommendations = this.generateRecommendations(analysis);
            
            return analysis;

        } catch (error) {
            console.error('Error analyzing database:', error);
            return analysis;
        }
    }

    countRecords(data) {
        if (Array.isArray(data)) {
            return data.length;
        }
        if (typeof data === 'object' && data !== null) {
            return Object.keys(data).length;
        }
        return 0;
    }

    generateRecommendations(analysis) {
        const recommendations = [];
        
        // Check for large files
        analysis.largestFiles.forEach(file => {
            if (file.size > 1024 * 1024) { // 1MB
                recommendations.push(`⚠️ ${file.name} is quite large (${Math.round(file.size/1024)}KB) - consider optimization`);
            }
        });

        // Check total database size
        if (analysis.totalSize > 10 * 1024 * 1024) { // 10MB
            recommendations.push(`📊 Database is ${Math.round(analysis.totalSize/1024/1024)}MB - regular optimization recommended`);
        }

        // Check for specific optimizations
        const warningsFile = analysis.largestFiles.find(f => f.name === 'warnings.json');
        if (warningsFile && warningsFile.records > 1000) {
            recommendations.push(`🧹 ${warningsFile.records} warnings stored - old entries can be cleaned up`);
        }

        if (recommendations.length === 0) {
            recommendations.push('✅ Database is well optimized');
        }

        return recommendations;
    }

    getOptimizationStats() {
        return this.optimizationStats;
    }

    // Schedule automatic optimization
    scheduleOptimization(client) {
        // Run optimization every 24 hours
        setInterval(async () => {
            try {
                await this.optimizeDatabase();
            } catch (error) {
                console.error('Scheduled optimization failed:', error);
                if (client.logger) {
                    client.logger.logError(error, { context: 'scheduled_database_optimization' });
                }
            }
        }, 24 * 60 * 60 * 1000); // 24 hours
    }
}

module.exports = DatabaseOptimizer;