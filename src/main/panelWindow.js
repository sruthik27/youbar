const { BrowserWindow } = require('electron');
const path = require('path');

let panelWin;

function createPanelWindow() {
  panelWin = new BrowserWindow({
    width: 360,
    height: 330,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: true,
    type: 'panel',
    transparent: true,          // Required for rounded corners/vibrancy
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, '../panel/preload.js'),
    },
    // macOS only: gives a frosted glass effect
    vibrancy: 'popover',
    visualEffectState: 'active',
    backgroundColor: '#00000000', // Transparent so vibrancy shows through
  });

  panelWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  panelWin.setAlwaysOnTop(true, 'pop-up-menu');

  panelWin.loadFile(path.join(__dirname, '../panel/index.html'))
    .then(() => console.log('[Panel] index.html loaded'))
    .catch(err => console.error('[Panel] failed to load:', err));

  // Crash recovery: if the macOS vibrancy/GUI process crashes the render frame, reload it
  panelWin.webContents.on('render-process-gone', (event, details) => {
    console.error('[Panel] Render process gone:', details.reason);
    panelWin.reload();
  });

  // panelWin.webContents.openDevTools({ mode: 'detach' });

  panelWin.on('blur', () => {
    if (!panelWin.isDestroyed()) panelWin.hide();
  });

  panelWin.on('close', (e) => {
    const { app } = require('electron');
    if (app.isQuitting) return;
    e.preventDefault();
    panelWin.hide();
  });

  return panelWin;
}

module.exports = { createPanelWindow };
