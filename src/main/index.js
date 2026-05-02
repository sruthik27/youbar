const { app } = require('electron');
const { createTray } = require('./tray');
const { createPlayerWindow } = require('./playerWindow');
const { createPanelWindow } = require('./panelWindow');
const { registerIPC } = require('./ipc');
const { registerShortcuts, unregisterShortcuts } = require('./shortcuts');

// ── Single-instance guard ─────────────────────────────────────────────────────
// Prevents duplicate tray icons if app is launched a second time
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

if (app.dock) app.dock.hide();
app.setName('youbar');

let tray, playerWin, panelWin;

app.whenReady().then(() => {
  playerWin = createPlayerWindow();
  panelWin  = createPanelWindow();
  
  // Pass BOTH windows to tray so it can toggle them
  tray = createTray(panelWin, playerWin);

  registerIPC(playerWin, panelWin);
  registerShortcuts(playerWin);

});

app.on('before-quit', () => {
  app.isQuitting = true;
});

app.on('will-quit', () => {
  unregisterShortcuts();
});

app.on('window-all-closed', (e) => {
  e.preventDefault();
});
