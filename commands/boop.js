const ActionCommands = require('../utils/actionCommands');

const messages = ActionCommands.getActionMessages(
    'boop',
    'Cute Boop!',
    'booped themselves! *nose scrunches*',
    '*nose twitches*',
    'booped {target}!'
);

module.exports = ActionCommands.createActionCommand(
    'boop',
    '○',
    'Boop someone on the nose!',
    messages,
    '*boops nose cutely*'
);