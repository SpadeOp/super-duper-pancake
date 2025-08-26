const fs = require('fs');
const path = require('path');

class EventHandler {
    constructor(client, database, logger, autoMod) {
        this.client = client;
        this.database = database;
        this.logger = logger;
        this.autoMod = autoMod;
        this.loadEvents();
    }

    loadEvents() {
        const eventFiles = fs.readdirSync('./events').filter(file => file.endsWith('.js'));

        for (const file of eventFiles) {
            const event = require(`../events/${file}`);
            // Use the event's name property instead of filename
            const eventName = event.name || path.parse(file).name;
            
            if (event.once) {
                this.client.once(eventName, (...args) => 
                    event.execute(this.client, this.database, this.logger, this.autoMod, ...args)
                );
            } else {
                this.client.on(eventName, (...args) => 
                    event.execute(this.client, this.database, this.logger, this.autoMod, ...args)
                );
            }
        }
    }
}

module.exports = EventHandler;
