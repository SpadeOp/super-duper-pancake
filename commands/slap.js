const ActionCommands = require('../utils/actionCommands');

const messages = ActionCommands.getActionMessages(
    'slap',
    'Sharp Slap!',
    'slapped themselves! *ouch*',
    '*gasps*',
    'slapped {target}!'
);

module.exports = ActionCommands.createActionCommand(
    'slap',
    '✧',
    'Slap someone!',
    messages,
    '*delivers a stinging slap*'
);