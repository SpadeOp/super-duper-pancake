const ActionCommands = require('../utils/actionCommands');

const messages = ActionCommands.getActionMessages(
    'stab',
    'Swift Stab!',
    'stabbed themselves! *dramatic*',
    '*betrayal!*',
    'stabbed {target}!'
);

module.exports = ActionCommands.createActionCommand(
    'stab',
    '✦',
    'Stab someone!',
    messages,
    '*delivers a swift stab*'
);