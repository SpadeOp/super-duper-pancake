const ActionCommands = require('../utils/actionCommands');

const messages = ActionCommands.getActionMessages(
    'tackle',
    'Surprise Tackle!',
    'tackled themselves! *falls over*',
    '*gets knocked down*',
    'tackled {target}!'
);

module.exports = ActionCommands.createActionCommand(
    'tackle',
    '✦',
    'Tackle someone playfully!',
    messages,
    '*surprise tackle attack*'
);