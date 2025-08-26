const ActionCommands = require('../utils/actionCommands');

const messages = ActionCommands.getActionMessages(
    'lick',
    'Playful Lick!',
    'licked themselves! *weird*',
    '*giggles*',
    'licked {target}!'
);

module.exports = ActionCommands.createActionCommand(
    'lick',
    '⟡',
    'Give someone a lick!',
    messages,
    '*gives a silly lick*'
);