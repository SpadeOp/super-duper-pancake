const { pgTable, serial, text, timestamp, integer, boolean, varchar } = require('drizzle-orm/pg-core');
const { relations } = require('drizzle-orm');

// Admin Monitoring Tables
const adminMonitorConfigs = pgTable('admin_monitor_configs', {
  id: serial('id').primaryKey(),
  guildId: varchar('guild_id', { length: 20 }).notNull(),
  roleId: varchar('role_id', { length: 20 }).notNull(),
  inactiveDays: integer('inactive_days').notNull().default(2),
  maxWarnings: integer('max_warnings').notNull().default(3),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow()
});

const adminActivityLogs = pgTable('admin_activity_logs', {
  id: serial('id').primaryKey(),
  guildId: varchar('guild_id', { length: 20 }).notNull(),
  userId: varchar('user_id', { length: 20 }).notNull(),
  roleId: varchar('role_id', { length: 20 }).notNull(),
  lastMessageAt: timestamp('last_message_at').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow()
});

const adminWarnings = pgTable('admin_warnings', {
  id: serial('id').primaryKey(),
  guildId: varchar('guild_id', { length: 20 }).notNull(),
  userId: varchar('user_id', { length: 20 }).notNull(),
  roleId: varchar('role_id', { length: 20 }).notNull(),
  warningCount: integer('warning_count').notNull().default(0),
  lastWarningAt: timestamp('last_warning_at'),
  roleRemovedAt: timestamp('role_removed_at'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow()
});

// Relations
const adminMonitorConfigsRelations = relations(adminMonitorConfigs, ({ many }) => ({
  activityLogs: many(adminActivityLogs),
  warnings: many(adminWarnings)
}));

const adminActivityLogsRelations = relations(adminActivityLogs, ({ one }) => ({
  config: one(adminMonitorConfigs, {
    fields: [adminActivityLogs.guildId, adminActivityLogs.roleId],
    references: [adminMonitorConfigs.guildId, adminMonitorConfigs.roleId]
  })
}));

const adminWarningsRelations = relations(adminWarnings, ({ one }) => ({
  config: one(adminMonitorConfigs, {
    fields: [adminWarnings.guildId, adminWarnings.roleId],
    references: [adminMonitorConfigs.guildId, adminMonitorConfigs.roleId]
  })
}));

module.exports = {
  adminMonitorConfigs,
  adminActivityLogs,
  adminWarnings,
  adminMonitorConfigsRelations,
  adminActivityLogsRelations,
  adminWarningsRelations
};