const ActionCommands = require('../utils/actionCommands');

const messages = ActionCommands.getActionMessages(
    'cuddle',
    'Warm Cuddles!',
    'cuddled themselves!',
    '*so cozy*',
    'cuddled {target}!'
);

module.exports = ActionCommands.createActionCommand(
    'cuddle',
    '♡',
    'Cuddle with someone!',
    messages,
    '*gives the warmest cuddles*'
);