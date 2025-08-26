-- Admin Monitor Tables
CREATE TABLE IF NOT EXISTS admin_monitor_configs (
    id SERIAL PRIMARY KEY,
    guild_id VARCHAR(20) NOT NULL,
    role_id VARCHAR(20) NOT NULL,
    inactive_days INTEGER NOT NULL DEFAULT 2,
    max_warnings INTEGER NOT NULL DEFAULT 3,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(guild_id, role_id)
);

CREATE TABLE IF NOT EXISTS admin_activity_logs (
    id SERIAL PRIMARY KEY,
    guild_id VARCHAR(20) NOT NULL,
    user_id VARCHAR(20) NOT NULL,
    role_id VARCHAR(20) NOT NULL,
    last_message_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(guild_id, user_id, role_id)
);

CREATE TABLE IF NOT EXISTS admin_warnings (
    id SERIAL PRIMARY KEY,
    guild_id VARCHAR(20) NOT NULL,
    user_id VARCHAR(20) NOT NULL,
    role_id VARCHAR(20) NOT NULL,
    warning_count INTEGER NOT NULL DEFAULT 0,
    last_warning_at TIMESTAMP,
    role_removed_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(guild_id, user_id, role_id)
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_admin_monitor_configs_guild ON admin_monitor_configs(guild_id);
CREATE INDEX IF NOT EXISTS idx_admin_activity_logs_guild_user ON admin_activity_logs(guild_id, user_id);
CREATE INDEX IF NOT EXISTS idx_admin_warnings_guild_user ON admin_warnings(guild_id, user_id);
CREATE INDEX IF NOT EXISTS idx_admin_activity_last_message ON admin_activity_logs(last_message_at);