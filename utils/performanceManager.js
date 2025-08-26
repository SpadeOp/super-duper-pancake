const { performance } = require('perf_hooks');
const os = require('os');

class PerformanceManager {
    constructor() {
        this.metrics = {
            commandExecutions: new Map(),
            memoryUsage: [],
            cpuUsage: [],
            responseTime: new Map(),
            errors: new Map()
        };
        
        this.startTime = Date.now();
        this.startMonitoring();
    }

    startMonitoring() {
        // Monitor system resources every 30 seconds
        setInterval(() => {
            this.collectSystemMetrics();
        }, 30000);

        // Clean old metrics every hour
        setInterval(() => {
            this.cleanupOldMetrics();
        }, 3600000);
    }

    collectSystemMetrics() {
        const memUsage = process.memoryUsage();
        const cpuUsage = process.cpuUsage();
        
        this.metrics.memoryUsage.push({
            timestamp: Date.now(),
            rss: memUsage.rss,
            heapUsed: memUsage.heapUsed,
            heapTotal: memUsage.heapTotal,
            external: memUsage.external
        });

        this.metrics.cpuUsage.push({
            timestamp: Date.now(),
            user: cpuUsage.user,
            system: cpuUsage.system,
            loadAvg: os.loadavg()
        });

        // Keep only last 100 measurements
        if (this.metrics.memoryUsage.length > 100) {
            this.metrics.memoryUsage = this.metrics.memoryUsage.slice(-100);
        }
        
        if (this.metrics.cpuUsage.length > 100) {
            this.metrics.cpuUsage = this.metrics.cpuUsage.slice(-100);
        }
    }

    startCommandTimer(commandName) {
        return performance.now();
    }

    endCommandTimer(commandName, startTime, success = true) {
        const endTime = performance.now();
        const duration = endTime - startTime;

        if (!this.metrics.commandExecutions.has(commandName)) {
            this.metrics.commandExecutions.set(commandName, {
                count: 0,
                totalTime: 0,
                errors: 0,
                avgTime: 0
            });
        }

        const stats = this.metrics.commandExecutions.get(commandName);
        stats.count++;
        stats.totalTime += duration;
        stats.avgTime = stats.totalTime / stats.count;
        
        if (!success) {
            stats.errors++;
        }

        // Track response times for monitoring
        if (!this.metrics.responseTime.has(commandName)) {
            this.metrics.responseTime.set(commandName, []);
        }
        
        const responseTimes = this.metrics.responseTime.get(commandName);
        responseTimes.push({ timestamp: Date.now(), duration });
        
        // Keep only last 50 response times per command
        if (responseTimes.length > 50) {
            this.metrics.responseTime.set(commandName, responseTimes.slice(-50));
        }
    }

    recordError(source, error) {
        const errorKey = `${source}:${error.name}`;
        
        if (!this.metrics.errors.has(errorKey)) {
            this.metrics.errors.set(errorKey, {
                count: 0,
                lastOccurred: Date.now(),
                message: error.message
            });
        }

        const errorStats = this.metrics.errors.get(errorKey);
        errorStats.count++;
        errorStats.lastOccurred = Date.now();
    }

    getPerformanceStats() {
        const uptime = Date.now() - this.startTime;
        const currentMemory = process.memoryUsage();
        
        return {
            uptime: uptime,
            memory: {
                current: currentMemory,
                trend: this.getMemoryTrend()
            },
            commands: {
                mostUsed: this.getMostUsedCommands(),
                slowest: this.getSlowestCommands(),
                errorProne: this.getErrorProneCommands()
            },
            system: {
                loadAvg: os.loadavg(),
                totalMemory: os.totalmem(),
                freeMemory: os.freemem(),
                cpuCount: os.cpus().length
            }
        };
    }

    getMostUsedCommands() {
        return Array.from(this.metrics.commandExecutions.entries())
            .sort((a, b) => b[1].count - a[1].count)
            .slice(0, 10)
            .map(([name, stats]) => ({ name, count: stats.count }));
    }

    getSlowestCommands() {
        return Array.from(this.metrics.commandExecutions.entries())
            .sort((a, b) => b[1].avgTime - a[1].avgTime)
            .slice(0, 10)
            .map(([name, stats]) => ({ 
                name, 
                avgTime: Math.round(stats.avgTime * 100) / 100,
                count: stats.count 
            }));
    }

    getErrorProneCommands() {
        return Array.from(this.metrics.commandExecutions.entries())
            .filter(([name, stats]) => stats.errors > 0)
            .sort((a, b) => (b[1].errors / b[1].count) - (a[1].errors / a[1].count))
            .slice(0, 10)
            .map(([name, stats]) => ({ 
                name, 
                errorRate: Math.round((stats.errors / stats.count) * 100),
                errors: stats.errors,
                total: stats.count
            }));
    }

    getMemoryTrend() {
        if (this.metrics.memoryUsage.length < 2) return 'stable';
        
        const recent = this.metrics.memoryUsage.slice(-10);
        const trend = recent[recent.length - 1].heapUsed - recent[0].heapUsed;
        
        if (trend > 10 * 1024 * 1024) return 'increasing'; // > 10MB increase
        if (trend < -10 * 1024 * 1024) return 'decreasing'; // > 10MB decrease
        return 'stable';
    }

    cleanupOldMetrics() {
        const oneHourAgo = Date.now() - 3600000;

        // Clean old response times
        for (const [command, times] of this.metrics.responseTime.entries()) {
            const filtered = times.filter(t => t.timestamp > oneHourAgo);
            this.metrics.responseTime.set(command, filtered);
        }

        // Clean old error records (keep errors from last 24 hours)
        const oneDayAgo = Date.now() - 86400000;
        for (const [errorKey, errorData] of this.metrics.errors.entries()) {
            if (errorData.lastOccurred < oneDayAgo) {
                this.metrics.errors.delete(errorKey);
            }
        }
    }

    generatePerformanceReport() {
        const stats = this.getPerformanceStats();
        const memoryUsageMB = Math.round(stats.memory.current.heapUsed / 1024 / 1024);
        const uptimeHours = Math.round(stats.uptime / 3600000 * 100) / 100;

        return {
            summary: `Bot uptime: ${uptimeHours}h | Memory: ${memoryUsageMB}MB | Trend: ${stats.memory.trend}`,
            details: stats
        };
    }
}

module.exports = PerformanceManager;