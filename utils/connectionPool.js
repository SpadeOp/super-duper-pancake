const { Pool, neonConfig } = require('@neondatabase/serverless');
const ws = require('ws');

class ConnectionPool {
    constructor() {
        neonConfig.webSocketConstructor = ws;
        
        this.pool = new Pool({
            connectionString: process.env.DATABASE_URL,
            max: 10, // Maximum number of connections
            idleTimeoutMillis: 30000, // Close idle connections after 30 seconds
            connectionTimeoutMillis: 2000, // Return error after 2 seconds if connection cannot be established
        });

        this.queryCount = 0;
        this.errorCount = 0;
    }

    async query(text, params) {
        const start = Date.now();
        try {
            this.queryCount++;
            const result = await this.pool.query(text, params);
            const duration = Date.now() - start;
            
            if (duration > 1000) {
                console.warn(`[DB] Slow query detected (${duration}ms): ${text.substring(0, 100)}...`);
            }
            
            return result;
        } catch (error) {
            this.errorCount++;
            console.error('[DB] Query error:', error.message);
            throw error;
        }
    }

    async transaction(callback) {
        const client = await this.pool.connect();
        try {
            await client.query('BEGIN');
            const result = await callback(client);
            await client.query('COMMIT');
            return result;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    getStats() {
        return {
            totalConnections: this.pool.totalCount,
            idleConnections: this.pool.idleCount,
            waitingClients: this.pool.waitingCount,
            queryCount: this.queryCount,
            errorCount: this.errorCount
        };
    }

    async close() {
        await this.pool.end();
    }
}

// Singleton instance
let instance = null;

module.exports = {
    getInstance() {
        if (!instance) {
            instance = new ConnectionPool();
        }
        return instance;
    },
    
    async closePool() {
        if (instance) {
            await instance.close();
            instance = null;
        }
    }
};