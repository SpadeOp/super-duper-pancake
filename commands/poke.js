const ActionCommands = require('../utils/actionCommands');

const messages = ActionCommands.getActionMessages(
    'poke',
    'Playful Poke!',
    'poked themselves! *weird*',
    '*giggles*',
    'poked {target}!'
);

module.exports = ActionCommands.createActionCommand(
    'poke',
    '✧',
    'Poke someone playfully!',
    messages,
    '*pokes gently*'
);