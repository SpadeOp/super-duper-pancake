const ActionCommands = require('../utils/actionCommands');

const messages = ActionCommands.getActionMessages(
    'bite',
    'Playful Bite!',
    'bit themselves!',
    '*nom nom*',
    'bit {target}!'
);

module.exports = ActionCommands.createActionCommand(
    'bite',
    '⊹',
    'Give someone a playful bite!',
    messages,
    '*gives a cute little bite*'
);