const fs = require('fs').promises;
const path = require('path');

class LogRotator {
    constructor(logDir = './logs') {
        this.logDir = logDir;
        this.maxLogSize = 10 * 1024 * 1024; // 10MB
        this.maxLogFiles = 5;
        this.cleanupInterval = 24 * 60 * 60 * 1000; // 24 hours
        
        this.startCleanupTimer();
    }

    async ensureLogDirectory() {
        try {
            await fs.mkdir(this.logDir, { recursive: true });
        } catch (error) {
            console.error('Error creating log directory:', error);
        }
    }

    async rotateLogIfNeeded(logPath) {
        try {
            const stats = await fs.stat(logPath);
            if (stats.size > this.maxLogSize) {
                await this.rotateLog(logPath);
            }
        } catch (error) {
            // File doesn't exist or other error, ignore
        }
    }

    async rotateLog(logPath) {
        const baseName = path.basename(logPath, '.log');
        const dir = path.dirname(logPath);
        
        // Move existing log files
        for (let i = this.maxLogFiles - 1; i >= 1; i--) {
            const oldFile = path.join(dir, `${baseName}.${i}.log`);
            const newFile = path.join(dir, `${baseName}.${i + 1}.log`);
            
            try {
                await fs.rename(oldFile, newFile);
            } catch (error) {
                // File doesn't exist, continue
            }
        }
        
        // Move current log to .1
        try {
            const firstRotated = path.join(dir, `${baseName}.1.log`);
            await fs.rename(logPath, firstRotated);
        } catch (error) {
            console.error('Error rotating log:', error);
        }
    }

    async cleanupOldLogs() {
        try {
            await this.ensureLogDirectory();
            const files = await fs.readdir(this.logDir);
            const now = Date.now();
            const maxAge = 7 * 24 * 60 * 60 * 1000; // 7 days
            
            for (const file of files) {
                if (file.endsWith('.log')) {
                    const filePath = path.join(this.logDir, file);
                    try {
                        const stats = await fs.stat(filePath);
                        if (now - stats.mtime.getTime() > maxAge) {
                            await fs.unlink(filePath);
                            console.log(`[LOG] Cleaned up old log file: ${file}`);
                        }
                    } catch (error) {
                        // File was deleted or error reading, continue
                    }
                }
            }
            
            // Clean up numbered log files beyond maxLogFiles
            const logGroups = {};
            for (const file of files) {
                const match = file.match(/^(.+?)(?:\.(\d+))?\.log$/);
                if (match) {
                    const [, baseName, number] = match;
                    if (!logGroups[baseName]) logGroups[baseName] = [];
                    logGroups[baseName].push({ file, number: parseInt(number) || 0 });
                }
            }
            
            for (const [baseName, logs] of Object.entries(logGroups)) {
                logs.sort((a, b) => b.number - a.number);
                const toDelete = logs.slice(this.maxLogFiles);
                
                for (const { file } of toDelete) {
                    try {
                        await fs.unlink(path.join(this.logDir, file));
                        console.log(`[LOG] Cleaned up excess log file: ${file}`);
                    } catch (error) {
                        // File was deleted, continue
                    }
                }
            }
            
        } catch (error) {
            console.error('Error during log cleanup:', error);
        }
    }

    startCleanupTimer() {
        // Initial cleanup after 1 minute
        setTimeout(() => this.cleanupOldLogs(), 60 * 1000);
        
        // Regular cleanup
        this.timer = setInterval(() => {
            this.cleanupOldLogs();
        }, this.cleanupInterval);
    }

    stopCleanupTimer() {
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }

    async writeLog(logPath, data) {
        try {
            await this.ensureLogDirectory();
            await this.rotateLogIfNeeded(logPath);
            await fs.appendFile(logPath, data, 'utf8');
        } catch (error) {
            console.error('Error writing to log:', error);
        }
    }
}

module.exports = LogRotator;