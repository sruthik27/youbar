const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ytm', {
  // ── Player controls ──
  control: (action, value) => ipcRenderer.send('ytm-control', action, value),

  // ── State updates (pushed by polling in main) ──
  onState: (cb) => ipcRenderer.on('player-state-update', (_e, s) => cb(s)),

  // ── Panel lifecycle ──
  onOpen: (cb) => ipcRenderer.on('panel-opened', () => cb()),
  requestState: () => ipcRenderer.send('ytm-request-state'),

  // ── Queue ──
  requestQueue: () => ipcRenderer.send('ytm-request-queue'),
  onQueue: (cb) => ipcRenderer.on('queue-update', (_e, items) => cb(items)),
  playQueueItem: (index) => ipcRenderer.send('ytm-play-queue-item', index),

  // ── Search ──
  search: (query) => ipcRenderer.send('ytm-search', query),
  onSearchResults: (cb) => ipcRenderer.on('search-results', (_e, results) => cb(results)),
  playSearchResult: (index) => ipcRenderer.send('ytm-play-search-result', index),

  // ── Library ──
  requestLibrary: () => ipcRenderer.send('ytm-request-library'),
  requestLibraryPage: (continuation) => ipcRenderer.send('ytm-request-library-page', continuation),
  onLibrary: (cb) => ipcRenderer.on('library-update', (_e, data) => cb(data)),
  onLibraryPageUpdate: (cb) => ipcRenderer.on('library-page-update', (_e, data) => cb(data)),
  playLibraryItem: (index) => ipcRenderer.send('ytm-play-library-item', index),

  // ── Visualizer ──
  onVisualizerData: (cb) => ipcRenderer.on('visualizer-data', (_e, bars) => cb(bars)),

  // ── Open in browser ──
  openUrl: (url) => ipcRenderer.send('open-url', url),

  // ── Show player window (for sign-in) ──
  showPlayer: () => ipcRenderer.send('show-player'),
});
