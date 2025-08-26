# Discord Moderation Bot

## Overview
This project is a comprehensive Discord moderation bot built with Discord.js v14, designed to provide advanced server management capabilities. It offers a full suite of moderation tools, entertainment features, an economy system, and automated server management functions. The bot aims to provide a robust, premium-styled experience with a focus on stable performance, comprehensive error handling, and efficient resource management. It uses a hybrid data persistence model combining file-based JSON storage with a PostgreSQL database for critical features, presenting a purple-themed UI throughout.

## User Preferences
Preferred communication style: Simple, everyday language.
UI Theme: Purple premium styling (#8A2BE2) with elegant animations and professional embeds.

## Recent Changes
### August 26, 2025 - Command System Optimization & Error Fixes
- ✅ Removed duplicate `/log` commands (consolidated from 52 to 51 total commands)
- ✅ Fixed Discord.js deprecation warning by updating ready event to clientReady
- ✅ **Fixed interaction timeout errors** by adding proper error handling to commands:
  - Updated `bumpreminder`, `serverinfo`, `userinfo`, `audit`, `economy`, `statistics` commands
  - Added error.code === 10062 handling for expired interactions
  - Prevents "Unknown interaction" errors that were appearing in logs
- ✅ **Fixed "Unknown Message" error in clone restore functionality**:
  - Updated `InteractionHelper` to handle error code 10008 (Unknown Message)
  - Replaced unsafe `interaction.editReply()` calls with `InteractionHelper.safeEditReply()`
  - Fixed issue where clone restore would fail when clearing channels deleted the interaction reply
  - Updated lock/unlock commands to use safe interaction handling
- ✅ **Updated all deprecation warnings**:
  - Replaced `ephemeral: true` with `flags: 64` across all commands for Discord.js v14+ compatibility
  - Fixed deprecation warnings in 15+ command files
- ✅ Improved command loading and registration system
- ✅ Commands now work properly without showing false errors in logs
- ⚠️ Redis cache warning persists (fallback cache operational)

## System Architecture
### Core Architecture
- **Bot Framework**: Discord.js v14 with gateway intents for guilds, members, messages, and moderation.
- **Command System**: Slash command architecture with subcommand support.
- **Data Persistence**: Hybrid model utilizing a PostgreSQL database for critical features like admin monitoring and file-based JSON for other data (warnings, economy, configs).
- **Performance Management**: Built-in system for monitoring, advanced caching (multi-tier with TTLs), connection pooling, async operations, command queuing, and automated self-optimization.
- **Event-Driven Design**: Separate handlers for commands, events, and auto-moderation.

### Database Design
- **Primary Storage**: PostgreSQL database for admin monitoring configurations, activity logs, and warning tracking, optimized with indexing, composite indexes, and specific field selection.
- **Secondary Storage**: JSON files in the `/data` directory for features like warnings, punishments, economy, leveling, server configs, user stats, AFK status, appeals, and reminders.
- **Backup System**: Server backup and restoration functionality preserving channels, roles, and configurations.

### UI/UX Framework
- **Premium UI System**: Custom `PremiumUI` utility enforcing a consistent purple color scheme (#8A2BE2, #9370DB, #B19CD9).
- **Embed Styling**: Professional, clean, and elegant embeds across all commands, featuring animated GIF banners and premium thumbnails.
- **Interactive Components**: Utilizes buttons, select menus, and modals for enhanced user interaction.

### Command Categories
- **Moderation**: Includes commands for banning, kicking, warning, timing out, clearing messages, and role management.
- **Admin Monitoring**: Comprehensive system for tracking admin activity with inactivity detection, strike system, and automatic role removal.
- **Auto-Moderation**: Anti-spam, anti-link, bad word filtering, and caps detection.
- **Fun & Games**: Rock-paper-scissors, riddles, memes, and action commands.
- **Economy**: Balance, daily rewards, work system, transfers, and leaderboards.
- **Utility**: Server info, user info, statistics, AFK system, polls, giveaways, and smart bump reminders.
- **Advanced Features**: Server backup/restore, temporary channels, and a smart reminder system.

### Security & Permissions
- **Permission Checking**: Centralized validation system for Discord permissions.
- **Role Hierarchy**: Enforcement of proper role hierarchy for moderation actions.
- **Audit Logging**: Comprehensive logging of all moderation actions.
- **Rate Limiting**: Command cooldowns and spam prevention mechanisms.

### Automation Features
- **Scheduled Tasks**: Cron-based reminder system and automated meme posting.
- **Smart Bump Detection**: Automatic detection of DisBoard and other bump bots with precise 2-hour reminders.
- **Admin Activity Monitoring**: Automated tracking of admin message activity with inactivity checks and warnings.
- **Auto-Moderation**: Real-time message filtering and automated punishments.
- **Temporary Channels**: Auto-deletion of empty temporary voice/text channels.
- **AFK Detection**: Automatic AFK status management with mention notifications.

## External Dependencies
### Core Dependencies
- **discord.js**: ^14.21.0 - Main Discord API wrapper.
- **@neondatabase/serverless**: ^0.11.0 - PostgreSQL database connector.
- **drizzle-orm**: ^0.38.0 - Type-safe ORM for database operations.
- **node-cron**: ^4.2.1 - Scheduled task management.
- **axios**: ^1.11.0 - HTTP client for external API calls.
- **express**: ^5.1.0 - Web server framework for health checks.
- **ws**: ^8.18.0 - WebSocket client for database connections.

### Deployment Platform
- **Railway.app**: Primary deployment platform utilizing Nixpacks builder.
- **PostgreSQL Database**: Integrated PostgreSQL database for admin monitoring.
- **Environment Variables**: Essential configuration managed via environment variables (BOT_TOKEN, CLIENT_ID, DATABASE_URL).

### External APIs
- **Meme APIs**: For fetching random memes.
- **Discord API**: Full utilization of Discord's REST and Gateway APIs.
- **Image/GIF APIs**: For action commands and entertainment features.