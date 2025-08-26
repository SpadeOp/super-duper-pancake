const ActionCommands = require('../utils/actionCommands');

const messages = ActionCommands.getActionMessages(
    'tickle',
    'Tickle Attack!',
    'tickled themselves! *weird flex*',
    '*laughs uncontrollably*',
    'tickled {target}!'
);

module.exports = ActionCommands.createActionCommand(
    'tickle',
    '⊹',
    'Tickle someone until they laugh!',
    messages,
    '*tickles mercilessly*'
);