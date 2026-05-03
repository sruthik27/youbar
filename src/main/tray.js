const { Tray, Menu, nativeImage, screen } = require('electron');
const path = require('path');

let tray;

function createTray(panelWin, playerWin) {
  const iconPath = path.join(__dirname, '../../assets/tray-icon.png');
  let icon;
  
  try {
    icon = nativeImage.createFromPath(iconPath);
    icon.setTemplateImage(false); // Changed to false to allow full-color icon
  } catch (e) {
    icon = nativeImage.createEmpty();
  }

  tray = new Tray(icon);
  tray.setToolTip('youbar');
  tray.setContextMenu(null);

  tray.on('click', (_event, bounds) => {
    togglePanel(panelWin, bounds);
  });

  tray.on('right-click', () => {
    const menu = Menu.buildFromTemplate([
      { 
        label: 'Show Player (Sign In)', 
        click: () => {
          playerWin.show();
          playerWin.focus();
        } 
      },
      { 
        label: 'Hide Player', 
        click: () => {
          playerWin.hide();
        } 
      },
      { type: 'separator' },
      { 
        label: 'Quit', 
        click: () => {
          const { app } = require('electron');
          app.isQuitting = true;
          app.quit();
        } 
      },
    ]);
    tray.popUpContextMenu(menu);
  });

  // Handle auto-onboarding show request
  const { ipcMain } = require('electron');
  ipcMain.on('force-show-panel', () => {
    if (panelWin && !panelWin.isVisible()) {
      togglePanel(panelWin, tray.getBounds());
    }
  });

  return tray;
}


function togglePanel(panelWin, trayBounds) {
  if (!panelWin || panelWin.isDestroyed()) return;

  if (panelWin.isVisible()) {
    panelWin.hide();
    return;
  }

  const { x, y, width, height } = trayBounds;
  const [panelWidth, panelHeight] = panelWin.getSize();
  const display = screen.getDisplayNearestPoint({ x, y });
  const workArea = display.workArea;

  let posX = Math.round(x + width / 2 - panelWidth / 2);
  let posY = Math.round(y + height + 4); 

  posX = Math.max(workArea.x, Math.min(posX, workArea.x + workArea.width - panelWidth));
  posY = Math.max(workArea.y, Math.min(posY, workArea.y + workArea.height - panelHeight));

  panelWin.setPosition(posX, posY, false);
  panelWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  panelWin.setAlwaysOnTop(true, 'pop-up-menu');
  panelWin.show();
  panelWin.focus();

  panelWin.webContents.send('panel-opened');
}

module.exports = { createTray };
