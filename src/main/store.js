const Store = require('electron-store');

const store = new Store({
  defaults: {
    volume: 80,
    panelX: null,
    panelY: null,
    lastQuery: '',
  },
});

module.exports = store;
