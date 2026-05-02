const { globalShortcut } = require('electron');
const { makeControlJS } = require('./ipc');

function registerShortcuts(playerWin) {
  const exec = (action, value) => {
    const js = makeControlJS(action, value);
    if (js) {
      playerWin.webContents.executeJavaScript(js).catch(() => {});
    }
  };

  // Media keys — intercepted system-wide
  globalShortcut.register('MediaPlayPause', () => exec('play-pause'));
  globalShortcut.register('MediaNextTrack',  () => exec('next'));
  globalShortcut.register('MediaPreviousTrack',  () => exec('prev'));

  // Optional: Global shortcut to toggle the panel
  // globalShortcut.register('Alt+Shift+P', () => { ... });
}

function unregisterShortcuts() {
  globalShortcut.unregisterAll();
}

module.exports = { registerShortcuts, unregisterShortcuts };
