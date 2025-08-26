const ActionCommands = require('../utils/actionCommands');

const messages = ActionCommands.getActionMessages(
    'hug',
    'Warm Hug!',
    'hugged themselves! *self-love*',
    '*feels loved*',
    'hugged {target}!'
);

module.exports = ActionCommands.createActionCommand(
    'hug',
    '♡',
    'Give someone a warm hug!',
    messages,
    '*wraps in a warm embrace*'
);