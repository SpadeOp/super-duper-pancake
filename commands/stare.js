const ActionCommands = require('../utils/actionCommands');

const messages = ActionCommands.getActionMessages(
    'stare',
    'Intense Stare!',
    'stared into the void! *existential*',
    '*nervous*',
    'stared intensely at {target}!'
);

module.exports = ActionCommands.createActionCommand(
    'stare',
    '○',
    'Stare at someone intensely!',
    messages,
    '*gives an intense stare*'
);