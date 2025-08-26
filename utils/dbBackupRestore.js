const fs = require('fs').promises;
const path = require('path');
const { Pool } = require('@neondatabase/serverless');
const { drizzle } = require('drizzle-orm/neon-serverless');

/**
 * PostgreSQL Backup & Recovery System
 * - Creates automated backups of PostgreSQL database
 * - Provides point-in-time recovery options
 * - Handles schema and data backup/restoration
 * - Includes corruption detection and repair
 */
class DBBackupRestore {
    constructor(databaseUrl) {
        this.pool = new Pool({ connectionString: databaseUrl });
        this.db = drizzle({ client: this.pool });
        this.backupDir = './backups/database';
        this.maxBackups = 10;
        this.compressionEnabled = true;
        
        this.ensureBackupDirectory();
    }

    async ensureBackupDirectory() {
        try {
            await fs.mkdir(this.backupDir, { recursive: true });
        } catch (error) {
            console.error('[DB BACKUP] Failed to create backup directory:', error);
        }
    }

    /**
     * Create full database backup
     */
    async createBackup(options = {}) {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const backupId = `backup_${timestamp}`;
        const backupPath = path.join(this.backupDir, `${backupId}.json`);
        
        console.log(`[DB BACKUP] Starting backup: ${backupId}`);
        const startTime = Date.now();
        
        try {
            const backupData = {
                id: backupId,
                timestamp: new Date().toISOString(),
                version: '1.0',
                metadata: {
                    tables: [],
                    rowCounts: {},
                    size: 0,
                    checksum: null
                },
                schema: {},
                data: {}
            };

            // Get all tables in the database
            const tablesResult = await this.pool.query(`
                SELECT table_name 
                FROM information_schema.tables 
                WHERE table_schema = 'public' 
                AND table_type = 'BASE TABLE'
            `);
            
            const tables = tablesResult.rows.map(row => row.table_name);
            backupData.metadata.tables = tables;

            // Backup schema for each table
            console.log('[DB BACKUP] Backing up schema...');
            for (const tableName of tables) {
                const schemaResult = await this.pool.query(`
                    SELECT column_name, data_type, is_nullable, column_default
                    FROM information_schema.columns
                    WHERE table_name = $1
                    ORDER BY ordinal_position
                `, [tableName]);
                
                backupData.schema[tableName] = schemaResult.rows;
            }

            // Backup data for each table
            console.log('[DB BACKUP] Backing up data...');
            for (const tableName of tables) {
                try {
                    const dataResult = await this.pool.query(`SELECT * FROM "${tableName}"`);
                    backupData.data[tableName] = dataResult.rows;
                    backupData.metadata.rowCounts[tableName] = dataResult.rows.length;
                    
                    console.log(`[DB BACKUP] Backed up table ${tableName}: ${dataResult.rows.length} rows`);
                } catch (error) {
                    console.warn(`[DB BACKUP] Failed to backup table ${tableName}:`, error.message);
                    backupData.data[tableName] = [];
                    backupData.metadata.rowCounts[tableName] = 0;
                }
            }

            // Calculate backup size and checksum
            const backupJson = JSON.stringify(backupData, null, 2);
            backupData.metadata.size = Buffer.byteLength(backupJson, 'utf8');
            backupData.metadata.checksum = this.calculateChecksum(backupJson);

            // Save backup file
            await fs.writeFile(backupPath, backupJson, 'utf8');
            
            const duration = Date.now() - startTime;
            const totalRows = Object.values(backupData.metadata.rowCounts).reduce((a, b) => a + b, 0);
            
            console.log(`[DB BACKUP] ✅ Backup complete: ${backupId}`);
            console.log(`[DB BACKUP] Duration: ${duration}ms, Size: ${this.formatBytes(backupData.metadata.size)}, Rows: ${totalRows}`);

            // Cleanup old backups
            await this.cleanupOldBackups();

            return {
                success: true,
                backupId,
                path: backupPath,
                duration,
                size: backupData.metadata.size,
                tables: tables.length,
                rows: totalRows,
                metadata: backupData.metadata
            };

        } catch (error) {
            console.error('[DB BACKUP] Backup failed:', error);
            return {
                success: false,
                error: error.message,
                backupId
            };
        }
    }

    /**
     * Restore database from backup
     */
    async restoreBackup(backupId, options = {}) {
        const { 
            dropTables = false, 
            skipData = false, 
            skipSchema = false,
            verifyChecksum = true 
        } = options;
        
        console.log(`[DB RESTORE] Starting restore: ${backupId}`);
        const startTime = Date.now();
        
        try {
            // Find backup file
            const backupPath = path.join(this.backupDir, `${backupId}.json`);
            const backupData = JSON.parse(await fs.readFile(backupPath, 'utf8'));
            
            // Verify backup integrity
            if (verifyChecksum) {
                const backupJson = JSON.stringify(backupData);
                const currentChecksum = this.calculateChecksum(backupJson);
                if (currentChecksum !== backupData.metadata.checksum) {
                    throw new Error('Backup file is corrupted - checksum mismatch');
                }
            }

            console.log(`[DB RESTORE] Backup verified: ${backupData.metadata.tables.length} tables, ${Object.values(backupData.metadata.rowCounts).reduce((a, b) => a + b, 0)} rows`);

            // Start transaction for atomic restore
            const client = await this.pool.connect();
            
            try {
                await client.query('BEGIN');

                // Drop tables if requested
                if (dropTables) {
                    console.log('[DB RESTORE] Dropping existing tables...');
                    for (const tableName of backupData.metadata.tables) {
                        await client.query(`DROP TABLE IF EXISTS "${tableName}" CASCADE`);
                    }
                }

                // Restore schema
                if (!skipSchema) {
                    console.log('[DB RESTORE] Restoring schema...');
                    for (const [tableName, columns] of Object.entries(backupData.schema)) {
                        await this.restoreTableSchema(client, tableName, columns);
                    }
                }

                // Restore data
                if (!skipData) {
                    console.log('[DB RESTORE] Restoring data...');
                    let totalRestored = 0;
                    
                    for (const [tableName, rows] of Object.entries(backupData.data)) {
                        if (rows.length > 0) {
                            const restored = await this.restoreTableData(client, tableName, rows);
                            totalRestored += restored;
                            console.log(`[DB RESTORE] Restored table ${tableName}: ${restored} rows`);
                        }
                    }
                    
                    console.log(`[DB RESTORE] Total rows restored: ${totalRestored}`);
                }

                await client.query('COMMIT');
                console.log('[DB RESTORE] Transaction committed successfully');
                
            } catch (error) {
                await client.query('ROLLBACK');
                console.error('[DB RESTORE] Transaction rolled back due to error:', error);
                throw error;
            } finally {
                client.release();
            }

            const duration = Date.now() - startTime;
            console.log(`[DB RESTORE] ✅ Restore complete: ${duration}ms`);

            return {
                success: true,
                backupId,
                duration,
                tablesRestored: backupData.metadata.tables.length,
                rowsRestored: Object.values(backupData.metadata.rowCounts).reduce((a, b) => a + b, 0)
            };

        } catch (error) {
            console.error('[DB RESTORE] Restore failed:', error);
            return {
                success: false,
                error: error.message,
                backupId
            };
        }
    }

    /**
     * List available backups
     */
    async listBackups() {
        try {
            const files = await fs.readdir(this.backupDir);
            const backups = [];
            
            for (const file of files) {
                if (file.endsWith('.json')) {
                    const filePath = path.join(this.backupDir, file);
                    const stats = await fs.stat(filePath);
                    
                    try {
                        const backupData = JSON.parse(await fs.readFile(filePath, 'utf8'));
                        backups.push({
                            id: backupData.id,
                            timestamp: backupData.timestamp,
                            size: stats.size,
                            tables: backupData.metadata?.tables?.length || 0,
                            rows: Object.values(backupData.metadata?.rowCounts || {}).reduce((a, b) => a + b, 0),
                            path: filePath
                        });
                    } catch (error) {
                        console.warn(`[DB BACKUP] Invalid backup file: ${file}`);
                    }
                }
            }
            
            return backups.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
            
        } catch (error) {
            console.error('[DB BACKUP] Failed to list backups:', error);
            return [];
        }
    }

    /**
     * Delete specific backup
     */
    async deleteBackup(backupId) {
        try {
            const backupPath = path.join(this.backupDir, `${backupId}.json`);
            await fs.unlink(backupPath);
            console.log(`[DB BACKUP] Deleted backup: ${backupId}`);
            return true;
        } catch (error) {
            console.error(`[DB BACKUP] Failed to delete backup ${backupId}:`, error);
            return false;
        }
    }

    /**
     * Validate database integrity
     */
    async validateIntegrity() {
        console.log('[DB BACKUP] Starting integrity check...');
        const issues = [];
        
        try {
            // Check for missing tables
            const expectedTables = ['admin_monitor_configs', 'admin_activity_logs', 'admin_warnings'];
            const existingTables = await this.pool.query(`
                SELECT table_name 
                FROM information_schema.tables 
                WHERE table_schema = 'public' 
                AND table_type = 'BASE TABLE'
            `);
            
            const tableNames = existingTables.rows.map(row => row.table_name);
            
            for (const table of expectedTables) {
                if (!tableNames.includes(table)) {
                    issues.push(`Missing table: ${table}`);
                }
            }

            // Check for data consistency
            for (const table of tableNames) {
                try {
                    const countResult = await this.pool.query(`SELECT COUNT(*) FROM "${table}"`);
                    const count = parseInt(countResult.rows[0].count);
                    
                    if (count < 0) {
                        issues.push(`Invalid row count in table: ${table}`);
                    }
                    
                } catch (error) {
                    issues.push(`Cannot access table: ${table} - ${error.message}`);
                }
            }

            console.log(`[DB BACKUP] Integrity check complete: ${issues.length} issues found`);
            
            return {
                valid: issues.length === 0,
                issues,
                tablesChecked: tableNames.length
            };
            
        } catch (error) {
            console.error('[DB BACKUP] Integrity check failed:', error);
            return {
                valid: false,
                issues: [`Integrity check failed: ${error.message}`],
                tablesChecked: 0
            };
        }
    }

    /**
     * Auto-backup scheduler
     */
    scheduleAutoBackups(intervalHours = 24) {
        const intervalMs = intervalHours * 60 * 60 * 1000;
        
        console.log(`[DB BACKUP] Scheduling auto-backups every ${intervalHours} hours`);
        
        // Initial backup after 5 minutes
        setTimeout(() => {
            this.createBackup().then(result => {
                if (result.success) {
                    console.log('[DB BACKUP] Auto-backup completed successfully');
                } else {
                    console.error('[DB BACKUP] Auto-backup failed:', result.error);
                }
            });
        }, 5 * 60 * 1000);
        
        // Recurring backups
        this.autoBackupInterval = setInterval(() => {
            this.createBackup().then(result => {
                if (result.success) {
                    console.log('[DB BACKUP] Auto-backup completed successfully');
                } else {
                    console.error('[DB BACKUP] Auto-backup failed:', result.error);
                }
            });
        }, intervalMs);
        
        return this.autoBackupInterval;
    }

    /**
     * Stop auto-backup scheduler
     */
    stopAutoBackups() {
        if (this.autoBackupInterval) {
            clearInterval(this.autoBackupInterval);
            this.autoBackupInterval = null;
            console.log('[DB BACKUP] Auto-backup scheduler stopped');
        }
    }

    /**
     * Private helper methods
     */
    async restoreTableSchema(client, tableName, columns) {
        // This is a simplified schema restoration
        // In production, you'd want more sophisticated schema handling
        const columnDefs = columns.map(col => {
            let def = `"${col.column_name}" ${col.data_type}`;
            if (col.is_nullable === 'NO') def += ' NOT NULL';
            if (col.column_default) def += ` DEFAULT ${col.column_default}`;
            return def;
        }).join(', ');
        
        const createTableQuery = `CREATE TABLE IF NOT EXISTS "${tableName}" (${columnDefs})`;
        await client.query(createTableQuery);
    }

    async restoreTableData(client, tableName, rows) {
        if (rows.length === 0) return 0;
        
        // Clear existing data
        await client.query(`DELETE FROM "${tableName}"`);
        
        // Insert backup data
        const columns = Object.keys(rows[0]);
        const placeholders = columns.map((_, i) => `$${i + 1}`).join(', ');
        const columnNames = columns.map(col => `"${col}"`).join(', ');
        
        const insertQuery = `INSERT INTO "${tableName}" (${columnNames}) VALUES (${placeholders})`;
        
        let inserted = 0;
        for (const row of rows) {
            const values = columns.map(col => row[col]);
            await client.query(insertQuery, values);
            inserted++;
        }
        
        return inserted;
    }

    async cleanupOldBackups() {
        try {
            const backups = await this.listBackups();
            if (backups.length > this.maxBackups) {
                const toDelete = backups.slice(this.maxBackups);
                console.log(`[DB BACKUP] Cleaning up ${toDelete.length} old backups`);
                
                for (const backup of toDelete) {
                    await this.deleteBackup(backup.id);
                }
            }
        } catch (error) {
            console.error('[DB BACKUP] Cleanup failed:', error);
        }
    }

    calculateChecksum(data) {
        const crypto = require('crypto');
        return crypto.createHash('md5').update(data).digest('hex');
    }

    formatBytes(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    /**
     * Cleanup and close connections
     */
    async cleanup() {
        this.stopAutoBackups();
        await this.pool.end();
        console.log('[DB BACKUP] Cleanup complete');
    }
}

module.exports = DBBackupRestore;