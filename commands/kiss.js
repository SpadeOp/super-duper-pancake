const ActionCommands = require('../utils/actionCommands');

const messages = ActionCommands.getActionMessages(
    'kiss',
    'Sweet Kiss!',
    'kissed themselves in the mirror!',
    '*blushes*',
    'kissed {target}!'
);

module.exports = ActionCommands.createActionCommand(
    'kiss',
    '♡',
    'Give someone a kiss!',
    messages,
    '*gives a loving kiss*'
);