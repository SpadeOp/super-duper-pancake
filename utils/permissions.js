const { PermissionFlagsBits } = require('discord.js');

function checkPermissions(member, permission) {
    if (!member) return false;
    
    // Handle both GuildMember and User objects - enhanced check
    try {
        if (member.permissions) {
            if (typeof member.permissions.has === 'function') {
                return member.permissions.has(permission);
            }
            // Check for bitfield permissions
            if (typeof member.permissions === 'string' || typeof member.permissions === 'number') {
                const { PermissionsBitField } = require('discord.js');
                const permissionsBitField = new PermissionsBitField(member.permissions);
                return permissionsBitField.has(permission);
            }
        }
        
        // If member.permissions doesn't exist, try member.roles for role-based checks
        if (member.roles && member.roles.cache) {
            return member.roles.cache.some(role => {
                if (!role.permissions) return false;
                if (typeof role.permissions.has === 'function') {
                    return role.permissions.has(permission);
                }
                // Handle bitfield permissions for roles
                if (typeof role.permissions === 'string' || typeof role.permissions === 'number') {
                    const { PermissionsBitField } = require('discord.js');
                    const permissionsBitField = new PermissionsBitField(role.permissions);
                    return permissionsBitField.has(permission);
                }
                return false;
            });
        }
        
        return false;
    } catch (error) {
        console.error('Error checking permissions:', error);
        return false;
    }
}

function hasModeratorRole(member) {
    if (!member || !member.roles) return false;
    
    const modRoles = ['moderator', 'mod', 'staff', 'admin', 'administrator'];
    return member.roles.cache.some(role => 
        modRoles.includes(role.name.toLowerCase()) ||
        role.permissions.has(PermissionFlagsBits.ModerateMembers)
    );
}

function hasAdminRole(member) {
    if (!member || !member.roles) return false;
    
    const hasPerms = member.permissions && typeof member.permissions.has === 'function' && 
                     member.permissions.has(PermissionFlagsBits.Administrator);
    const isOwner = member.id === member.guild?.ownerId;
    
    return hasPerms || isOwner;
}

function canModerate(moderator, target) {
    if (!moderator || !target) return false;
    
    // Cannot moderate the guild owner
    if (target.id === target.guild.ownerId) return false;
    
    // Guild owner can moderate anyone
    if (moderator.id === moderator.guild.ownerId) return true;
    
    // Check role hierarchy
    const modHighestRole = moderator.roles.highest;
    const targetHighestRole = target.roles.highest;
    
    return modHighestRole.position > targetHighestRole.position;
}

function getRequiredPermissions(action) {
    const permissionMap = {
        'ban': PermissionFlagsBits.BanMembers,
        'kick': PermissionFlagsBits.KickMembers,
        'timeout': PermissionFlagsBits.ModerateMembers,
        'warn': PermissionFlagsBits.ModerateMembers,
        'mute': PermissionFlagsBits.ModerateMembers,
        'manage_roles': PermissionFlagsBits.ManageRoles,
        'manage_nicknames': PermissionFlagsBits.ManageNicknames,
        'manage_messages': PermissionFlagsBits.ManageMessages,
        'manage_channels': PermissionFlagsBits.ManageChannels,
        'view_audit_log': PermissionFlagsBits.ViewAuditLog
    };
    
    return permissionMap[action] || null;
}

function checkBotPermissions(guild, action) {
    const botMember = guild.members.me;
    const requiredPermission = getRequiredPermissions(action);
    
    if (!requiredPermission) return true;
    
    return botMember.permissions.has(requiredPermission);
}

function formatPermissions(permissions) {
    const permissionNames = {
        [PermissionFlagsBits.Administrator]: 'Administrator',
        [PermissionFlagsBits.ManageGuild]: 'Manage Server',
        [PermissionFlagsBits.ManageRoles]: 'Manage Roles',
        [PermissionFlagsBits.ManageChannels]: 'Manage Channels',
        [PermissionFlagsBits.KickMembers]: 'Kick Members',
        [PermissionFlagsBits.BanMembers]: 'Ban Members',
        [PermissionFlagsBits.ModerateMembers]: 'Moderate Members',
        [PermissionFlagsBits.ManageMessages]: 'Manage Messages',
        [PermissionFlagsBits.ManageNicknames]: 'Manage Nicknames',
        [PermissionFlagsBits.ViewAuditLog]: 'View Audit Log'
    };
    
    return Object.entries(permissionNames)
        .filter(([flag]) => permissions.has(BigInt(flag)))
        .map(([, name]) => name);
}

module.exports = {
    checkPermissions,
    hasModeratorRole,
    hasAdminRole,
    canModerate,
    getRequiredPermissions,
    checkBotPermissions,
    formatPermissions
};
