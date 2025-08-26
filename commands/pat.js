const ActionCommands = require('../utils/actionCommands');

const messages = ActionCommands.getActionMessages(
    'pat',
    'Gentle Pat!',
    'patted themselves! *self-comfort*',
    '*purrs*',
    'patted {target}!'
);

module.exports = ActionCommands.createActionCommand(
    'pat',
    '♡',
    'Give someone a gentle pat!',
    messages,
    '*pats head gently*'
);