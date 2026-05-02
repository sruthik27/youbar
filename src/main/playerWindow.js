const { BrowserWindow, session } = require('electron');
const path = require('path');

const AD_PATTERNS = [
  /googlesyndication\.com/,
  /doubleclick\.net/,
  /youtube\.com\/api\/stats\/ads/,
  /youtube\.com\/pagead/,
  /youtube\.com\/ptracking/,
  /play\.google\.com\/log/
];

function setupAdBlock(partition) {
  const ses = session.fromPartition(partition);

  // 1. Block ad network requests
  ses.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (details, callback) => {
    const url = details.url;
    const blocked = AD_PATTERNS.some(p => p.test(url));
    callback({ cancel: blocked });
  });

  // 2. Strip ad-related response headers
  ses.webRequest.onHeadersReceived((details, callback) => {
    const responseHeaders = { ...details.responseHeaders };
    // Remove headers that might enforce ad loading or tracking
    Object.keys(responseHeaders).forEach(header => {
      if (/^(x-ad-|x-google-ad|server-timing)/i.test(header)) {
        delete responseHeaders[header];
      }
    });
    callback({ cancel: false, responseHeaders });
  });
}

let playerWin;

function createPlayerWindow() {
  setupAdBlock('persist:ytmusic');

  playerWin = new BrowserWindow({
    width: 1200,
    height: 800,
    show: false,
    title: 'youbar - Player',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      partition: 'persist:ytmusic',
      preload: path.join(__dirname, 'preload.js'),
      backgroundThrottling: false // Prevents audio stuttering and lag when window is hidden
    },
  });

  playerWin.loadURL('https://music.youtube.com');


  // Inject DOM ad-blocker as fallback
  playerWin.webContents.on('dom-ready', () => {
    const adBlockJS = `
      setInterval(() => {
        // Hide standard promo elements
        const promos = document.querySelectorAll('ytmusic-mealbar-promo-renderer, ytmusic-brand-promo-renderer, .ytmusic-ad-promo-renderer, ytmusic-ad-promo-renderer');
        promos.forEach(promo => {
          if (promo.style.display !== 'none') promo.style.display = 'none';
        });
        
        const video = document.querySelector('video');
        if (!video) return;

        // More comprehensive Youtube Ad classes
        const isAdPlaying = document.querySelector('.ytp-ad-player-overlay, .ytp-ad-player-overlay-layout, .ytp-ad-image, .ytp-ad-text, [id^="visit-advertiser"], .ytp-ad-player-overlay-instream-info');
        const skipBtn = document.querySelector('.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, .videoAdUiSkipButton');

        if (isAdPlaying || skipBtn) {
          video.playbackRate = 16.0; // Play through remaining ad instantly
          video.muted = true;
          
          if (video.duration && isFinite(video.duration) && video.currentTime < video.duration - 1) {
            video.currentTime = video.duration - 0.1;
          }
        }

        if (skipBtn) {
          skipBtn.click();
        }
      }, 50); // Run at 50ms to catch it instantly
    `;
    playerWin.webContents.executeJavaScript(adBlockJS).catch(() => {});
  });

  // Crash recovery: if the heavy Youtube Music page crashes the renderer, reload it
  playerWin.webContents.on('render-process-gone', (event, details) => {
    console.error('[Player] Render process gone:', details.reason);
    playerWin.loadURL('https://music.youtube.com');
  });

  playerWin.webContents.on('console-message', (event, level, message) => {
    if (message.includes('[AdBlock]') || message.includes('[YouBar]')) {
      console.log(message);
    }
  });

  // Prevent closing, just hide (unless app is quitting)
  playerWin.on('close', (e) => {
    const { app } = require('electron');
    if (app.isQuitting) return;
    e.preventDefault();
    playerWin.hide();
  });

  return playerWin;
}

module.exports = { createPlayerWindow };
