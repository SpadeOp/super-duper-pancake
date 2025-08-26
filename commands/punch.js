const ActionCommands = require('../utils/actionCommands');

const messages = ActionCommands.getActionMessages(
    'punch',
    'Powerful Punch!',
    'punched themselves! *self-damage*',
    '*ouch!*',
    'punched {target}!'
);

module.exports = ActionCommands.createActionCommand(
    'punch',
    '✦',
    'Punch someone!',
    messages,
    '*delivers a strong punch*'
);