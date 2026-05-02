const { ipcMain, shell } = require('electron');
const { getLibraryFetchJS } = require('./libraryApi');

// ─── State: uses #movie_player API for timing + DOM for metadata ─────────────

// STATE_JS moved to preload.js

// ─── Queue ────────────────────────────────────────────────────────────────────

const QUEUE_JS = `
(function getYTMQueue() {
  try {
    const rows = Array.from(document.querySelectorAll('ytmusic-player-queue-item'));
    return rows.slice(0, 50).map((el, i) => {
      const titleEl  = el.querySelector('.song-title') ||
                       el.querySelector('[class*="title"]');
      const artistEl = el.querySelector('.byline') ||
                       el.querySelector('[class*="byline"]');
      const playing  = el.hasAttribute('selected') ||
                       el.getAttribute('play-button-state') === '1' ||
                       el.classList.contains('iron-selected');
                       
      // Try to get real image, bypassing lazy-loads if possible
      let imgUrl = '';
      const imgEl = el.querySelector('img');
      if (imgEl && imgEl.src && !imgEl.src.startsWith('data:')) {
         imgUrl = imgEl.src;
      }
      if (!imgUrl) {
         try {
           const d = el.data || (el.__data ? el.__data.data : null);
           if (d) {
             if (d.thumbnail && d.thumbnail.thumbnails && d.thumbnail.thumbnails.length > 0) {
               imgUrl = d.thumbnail.thumbnails[d.thumbnail.thumbnails.length - 1].url;
             } else if (d.thumbnails && d.thumbnails.length > 0) {
               imgUrl = d.thumbnails[d.thumbnails.length - 1].url;
             } else if (d.thumbnail && d.thumbnail.musicThumbnailRenderer && d.thumbnail.musicThumbnailRenderer.thumbnail && d.thumbnail.musicThumbnailRenderer.thumbnail.thumbnails) {
               const thumbs = d.thumbnail.musicThumbnailRenderer.thumbnail.thumbnails;
               imgUrl = thumbs[thumbs.length - 1].url;
             }
           }
           if (!imgUrl) {
             const shadow = el.querySelector('yt-img-shadow');
             if (shadow && shadow.loadedData) {
               imgUrl = shadow.loadedData;
             } else if (shadow && shadow.__data && shadow.__data.loadedData) {
               imgUrl = shadow.__data.loadedData;
             }
           }
         } catch(e){}
      }

      return {
        index:     i,
        title:     titleEl  ? titleEl.textContent.trim()  : 'Unknown',
        artist:    artistEl ? artistEl.textContent.trim() : '',
        thumbnail: imgUrl,
        isPlaying: playing,
      };
    });
  } catch (e) { return []; }
})()`;

// ─── Search results scraping ──────────────────────────────────────────────────

const SEARCH_RESULTS_JS = (query) => `
(function getSearchResults() {
  try {
    const url = new URL(window.location.href);
    if (!url.pathname.includes('/search')) return [];
    if (url.searchParams.get('q') !== ${JSON.stringify(query)}) return [];

    const results = [];
    const items = document.querySelectorAll(
      'ytmusic-responsive-list-item-renderer, ytmusic-two-row-item-renderer'
    );
    const seen = new Set();
    for (const item of items) {
      if (results.length >= 25) break;

      // Skip elements hidden by YTM's SPA caching
      if (item.closest('[hidden]') || item.closest('[aria-hidden="true"]') || item.closest('[style*="display: none"]')) {
        continue;
      }

      const flexCols = item.querySelectorAll('yt-formatted-string');
      const titleEl  = item.querySelector('.title-column yt-formatted-string') ||
                       (flexCols.length > 0 ? flexCols[0] : null);
      
      const subEls   = item.querySelectorAll('.secondary-flex-columns yt-formatted-string');
      let subtitle = '';
      if (subEls.length > 0) {
        subtitle = Array.from(subEls).map(e => e.textContent.trim()).join(' · ');
      } else if (flexCols.length > 1) {
        subtitle = flexCols[1].textContent.trim();
      }

      const imgEl    = item.querySelector('img');
      const title    = titleEl ? titleEl.textContent.trim() : '';
      if (!title || seen.has(title + subtitle)) continue;
      seen.add(title + subtitle);
      results.push({ title, subtitle, thumbnail: imgEl ? imgEl.src : '' });
    }
    
    return results;
  } catch (e) { return []; }
})()`;


// ─── Control JS generation ────────────────────────────────────────────────────

function makeControlJS(action, value) {
  const safe = JSON.stringify(value ?? null);

  switch (action) {
    case 'play-pause':
      return `(function() {
        var p = document.querySelector('#movie_player');
        if (p && typeof p.getPlayerState === 'function') {
          if (p.getPlayerState() === 1) p.pauseVideo();
          else p.playVideo();
        }
      })()`;

    case 'next':
      return `document.querySelector('.next-button')?.click()`;

    case 'prev':
      return `document.querySelector('.previous-button')?.click()`;

    case 'seek':
      return `(function() {
        var p = document.querySelector('#movie_player');
        if (p && typeof p.getDuration === 'function') {
          var dur = p.getDuration();
          if (dur > 0) p.seekTo(dur * (${safe} / 100), true);
        }
      })()`;

    case 'volume':
      return `(function() {
        var p = document.querySelector('#movie_player');
        if (p && typeof p.setVolume === 'function') p.setVolume(${safe});
      })()`;

    case 'like':
      // Targeted selector: click exactly the LIKE button, avoiding DISLIKE
      return `(function() {
        var btn = document.querySelector('ytmusic-player-bar #button-shape-like button');
        if (btn) btn.click();
      })()`;

    case 'shuffle':
      return `(function() {
        var btn = document.querySelector('ytmusic-player-bar [aria-label*="Shuffle"], ytmusic-player-bar [aria-label*="shuffle"]');
        if (btn) btn.click();
      })()`;

    case 'repeat':
      return `(function() {
        var btn = document.querySelector('ytmusic-player-bar [aria-label*="Repeat"], ytmusic-player-bar [aria-label*="repeat"]');
        if (btn) btn.click();
      })()`;

    default:
      return '';
  }
}

// ─── Click search result at index ─────────────────────────────────────────────

function makeClickSearchResultJS(index) {
  return `(function() {
    var items = document.querySelectorAll(
      'ytmusic-responsive-list-item-renderer, ytmusic-two-row-item-renderer'
    );
    var item = items[${JSON.stringify(index)}];
    if (item) {
      // Find the most clickable part (play button or link)
      var clickTarget = item.querySelector('#play-button') ||
                        item.querySelector('ytmusic-play-button-renderer') ||
                        item.querySelector('a') ||
                        item;
      clickTarget.click();
    }
  })()`;
}

// ─── Click queue item at index ────────────────────────────────────────────────

function makeClickQueueItemJS(index) {
  return `(function() {
    var items = document.querySelectorAll('ytmusic-player-queue-item');
    var item = items[${JSON.stringify(index)}];
    if (item) {
      // Find the play button icon to explicitly trigger the song selection
      var clickTarget = item.querySelector('ytmusic-play-button-renderer') ||
                        item.querySelector('.thumbnail') || 
                        item.querySelector('#play-button') || 
                        item;
      // Synthesize a full mouse click sequence in case simple .click() is blocked
      var event = new MouseEvent('click', { bubbles: true, cancelable: true, view: window });
      clickTarget.dispatchEvent(event);
      item.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window }));
    }
  })()`;
}


// ─── Polling timer ────────────────────────────────────────────────────────────
let currentSearchResults = [];
let currentLibrary = [];
let hasShownOnboarding = false;
let latestState = null;

function handleIncomingState(playerWin, panelWin, state) {
  if (!state) return;
  latestState = state;
  
  if (!state.isSignedIn && !hasShownOnboarding) {
    hasShownOnboarding = true;
    ipcMain.emit('force-show-panel');
  }

  if (panelWin && !panelWin.isDestroyed() && panelWin.isVisible()) {
    panelWin.webContents.send('player-state-update', state);
  }
}

// ─── IPC Registration ─────────────────────────────────────────────────────────
function registerIPC(playerWin, panelWin) {
  // Listen for state from renderer
  ipcMain.on('ytm-player-state', (_event, state) => {
    handleIncomingState(playerWin, panelWin, state);
  });

  // ── Visualizer data relay (player → panel) ──
  ipcMain.on('visualizer-data', (_event, bars) => {
    if (panelWin && !panelWin.isDestroyed() && panelWin.isVisible()) {
      panelWin.webContents.send('visualizer-data', bars);
    }
  });


  ipcMain.on('ytm-request-state', async () => {
    if (latestState && panelWin && !panelWin.isDestroyed()) {
      panelWin.webContents.send('player-state-update', latestState);
    }
  });

  ipcMain.on('ytm-control', async (_event, action, value) => {
    try {
      const js = makeControlJS(action, value);
      if (js) await playerWin.webContents.executeJavaScript(js);
    } catch (e) {
      console.error('[IPC] control error:', action, e.message);
    }
  });

  ipcMain.on('ytm-request-queue', async () => {
    try {
      const items = await playerWin.webContents.executeJavaScript(QUEUE_JS);
      panelWin.webContents.send('queue-update', items || []);
    } catch (_) {
      panelWin.webContents.send('queue-update', []);
    }
  });

  ipcMain.on('ytm-play-queue-item', async (_event, index) => {
    try {
      await playerWin.webContents.executeJavaScript(makeClickQueueItemJS(index));
      setTimeout(() => {
        playerWin.webContents.executeJavaScript(QUEUE_JS).then(items => {
          panelWin.webContents.send('queue-update', items || []);
        });
      }, 500);
    } catch (_) {}
  });

  ipcMain.on('ytm-search', async (_event, query) => {
    try {
      const q = encodeURIComponent(query);
      const js = `
        (async function() {
            function extractTracks(items) {
                var tracks = [];
                if (!items || !Array.isArray(items)) return tracks;
                for (var i = 0; i < items.length; i++) {
                    try {
                        var renderer = items[i].musicResponsiveListItemRenderer || items[i].musicTwoRowItemRenderer;
                        if (!renderer) continue;
                        
                        var titleRuns = null;
                        if (renderer.title && renderer.title.runs) {
                            titleRuns = renderer.title.runs;
                        } else if (renderer.flexColumns && renderer.flexColumns[0] && renderer.flexColumns[0].musicResponsiveListItemFlexColumnRenderer && renderer.flexColumns[0].musicResponsiveListItemFlexColumnRenderer.text && renderer.flexColumns[0].musicResponsiveListItemFlexColumnRenderer.text.runs) {
                            titleRuns = renderer.flexColumns[0].musicResponsiveListItemFlexColumnRenderer.text.runs;
                        }
                        var title = titleRuns ? titleRuns.map(function(r) { return r.text; }).join('') : '';

                        var subRuns = null;
                        if (renderer.subtitle && renderer.subtitle.runs) {
                            subRuns = renderer.subtitle.runs;
                        } else if (renderer.flexColumns && renderer.flexColumns[1] && renderer.flexColumns[1].musicResponsiveListItemFlexColumnRenderer && renderer.flexColumns[1].musicResponsiveListItemFlexColumnRenderer.text && renderer.flexColumns[1].musicResponsiveListItemFlexColumnRenderer.text.runs) {
                            subRuns = renderer.flexColumns[1].musicResponsiveListItemFlexColumnRenderer.text.runs;
                        }
                        var subtitle = subRuns ? subRuns.map(function(r) { return r.text; }).join('') : '';

                        var thumbnail = '';
                        if (renderer.thumbnailRenderer && renderer.thumbnailRenderer.musicThumbnailRenderer && renderer.thumbnailRenderer.musicThumbnailRenderer.thumbnail && renderer.thumbnailRenderer.musicThumbnailRenderer.thumbnail.thumbnails) {
                             var th = renderer.thumbnailRenderer.musicThumbnailRenderer.thumbnail.thumbnails;
                             if (th.length > 0) thumbnail = th[th.length - 1].url;
                        } else if (renderer.thumbnail && renderer.thumbnail.musicThumbnailRenderer && renderer.thumbnail.musicThumbnailRenderer.thumbnail && renderer.thumbnail.musicThumbnailRenderer.thumbnail.thumbnails) {
                             var th = renderer.thumbnail.musicThumbnailRenderer.thumbnail.thumbnails;
                             if (th.length > 0) thumbnail = th[th.length - 1].url;
                        }

                        var videoId = '';
                        if (renderer.overlay && renderer.overlay.musicItemThumbnailOverlayRenderer && renderer.overlay.musicItemThumbnailOverlayRenderer.content && renderer.overlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer && renderer.overlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer.playNavigationEndpoint && renderer.overlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer.playNavigationEndpoint.watchEndpoint) {
                             videoId = renderer.overlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer.playNavigationEndpoint.watchEndpoint.videoId || '';
                        } else if (renderer.navigationEndpoint && renderer.navigationEndpoint.watchEndpoint) {
                             videoId = renderer.navigationEndpoint.watchEndpoint.videoId || '';
                        }
                        
                        if (!videoId && titleRuns) {
                            for (var j = 0; j < titleRuns.length; j++) {
                                if (titleRuns[j].navigationEndpoint && titleRuns[j].navigationEndpoint.watchEndpoint) {
                                    videoId = titleRuns[j].navigationEndpoint.watchEndpoint.videoId;
                                    break;
                                }
                            }
                        }

                        var url = videoId ? 'https://music.youtube.com/watch?v=' + videoId : '';
                        if (title && url) {
                            tracks.push({ title: title, subtitle: subtitle, thumbnail: thumbnail, url: url });
                        }
                    } catch(e) {}
                }
                return tracks;
            }

            function findAllItemArrays(obj, out) {
                if (!obj || typeof obj !== 'object') return;
                if (Array.isArray(obj)) {
                    if (obj.length > 0 && (obj[0].musicResponsiveListItemRenderer || obj[0].musicTwoRowItemRenderer)) {
                        out.push(obj);
                    } else {
                        for (var i = 0; i < obj.length; i++) findAllItemArrays(obj[i], out);
                    }
                } else {
                    for (var key in obj) {
                        if (obj.hasOwnProperty(key)) findAllItemArrays(obj[key], out);
                    }
                }
            }

            async function getSapisidHash() {
                const match = document.cookie.match(/SAPISID=([^;]+)/);
                if (!match) return '';
                const sapisid = match[1];
                const timestamp = Math.floor(Date.now() / 1000);
                const msg = timestamp + ' ' + sapisid + ' https://music.youtube.com';
                const msgBuffer = new TextEncoder().encode(msg);
                const hashBuffer = await crypto.subtle.digest('SHA-1', msgBuffer);
                const hashArray = Array.from(new Uint8Array(hashBuffer));
                const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
                return 'SAPISIDHASH ' + timestamp + '_' + hashHex;
            }

            try {
                var apiKey = '';
                var clientVersion = '1.20250101.01.00';
                var visitorData = '';
                var context = null;

                if (window.ytcfg) {
                    var cfg = window.ytcfg.data || window.ytcfg;
                    apiKey = window.ytcfg.get ? window.ytcfg.get('INNERTUBE_API_KEY') : (cfg.INNERTUBE_API_KEY || '');
                    clientVersion = window.ytcfg.get ? window.ytcfg.get('INNERTUBE_CLIENT_VERSION') : (cfg.INNERTUBE_CLIENT_VERSION || clientVersion);
                    visitorData = window.ytcfg.get ? window.ytcfg.get('VISITOR_DATA') : (cfg.VISITOR_DATA || '');
                    context = window.ytcfg.get ? window.ytcfg.get('INNERTUBE_CONTEXT') : (cfg.INNERTUBE_CONTEXT || null);
                }

                if (!apiKey) {
                    var match = document.documentElement.innerHTML.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
                    if (match) apiKey = match[1];
                }

                if (!context) {
                    context = { client: { clientName: 'WEB_REMIX', clientVersion: clientVersion, hl: 'en', gl: 'US' } };
                }
                
                var authHeader = await getSapisidHash();

                var resp = await fetch('/youtubei/v1/search?key=' + apiKey + '&prettyPrint=false', {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 
                        'Content-Type': 'application/json', 
                        'X-Goog-Visitor-Id': visitorData,
                        'Authorization': authHeader,
                        'X-Origin': 'https://music.youtube.com'
                    },
                    body: JSON.stringify({
                        context: context,
                        query: decodeURIComponent('${q}')
                    })
                });

                if (!resp.ok) return [];

                var data = await resp.json();
                var arrays = [];
                findAllItemArrays(data, arrays);
                
                var allTracks = [];
                for (var arr of arrays) {
                    allTracks = allTracks.concat(extractTracks(arr));
                }
                
                var seenUrls = new Set();
                var uniqueTracks = [];
                for (var t of allTracks) {
                    if (!seenUrls.has(t.url)) {
                        seenUrls.add(t.url);
                        uniqueTracks.push(t);
                    }
                }
                
                return uniqueTracks.slice(0, 25);
            } catch(e) {
                console.error('[YouBar] Error in search API:', e);
                return [];
            }
        })();
      `;
        const results = await playerWin.webContents.executeJavaScript(js);
        
        // Cache results so we can click them correctly
        currentSearchResults = results || []; 
        panelWin.webContents.send('search-results', currentSearchResults);
      } catch (e) {
        panelWin.webContents.send('search-results', []);
      }
    });

    ipcMain.on('ytm-play-search-result', async (_event, index) => {
      try {
        const item = currentSearchResults[index];
        if (!item || !item.url) return;
        
        console.log('[Queue] Playing search result (using native YTM queue)');
        
        // Use SPA navigation instead of hard reload
        const playPath = item.url.replace('https://music.youtube.com', '');
        await playerWin.webContents.executeJavaScript(`
          (function() {
            var a = document.createElement('a');
            a.href = ${JSON.stringify(playPath)};
            document.body.appendChild(a);
            a.click();
            a.remove();
          })();
        `);
      } catch (_) {}
    });

    // ── Library: API-based fetch using ytInitialData + continuation tokens ──
    ipcMain.on('ytm-request-library', async () => {
      try {
        await playerWin.webContents.executeJavaScript(getLibraryFetchJS());
        const result = await playerWin.webContents.executeJavaScript('window.YouBarLibrary.fetchFirstPage()');
        
        currentLibrary = (result.tracks || []).map((t, idx) => ({ ...t, index: idx }));
        console.log('[IPC] Library returned', currentLibrary.length, 'tracks');
        
        panelWin.webContents.send('library-update', { tracks: currentLibrary, continuation: result.continuation });
      } catch (e) {
        console.error('[IPC] Library error:', e.message);
        panelWin.webContents.send('library-update', { tracks: [], continuation: null });
      }
    });

    ipcMain.on('ytm-request-library-page', async (_event, continuation) => {
      try {
        const safeCont = JSON.stringify(continuation);
        const result = await playerWin.webContents.executeJavaScript(`window.YouBarLibrary.fetchNextPage(${safeCont})`);
        
        const startIdx = currentLibrary.length;
        const newTracks = (result.tracks || []).map((t, idx) => ({ ...t, index: startIdx + idx }));
        currentLibrary = currentLibrary.concat(newTracks);
        
        console.log('[IPC] Library page returned', newTracks.length, 'tracks. Total:', currentLibrary.length);
        panelWin.webContents.send('library-page-update', { tracks: newTracks, continuation: result.continuation });
      } catch (e) {
        console.error('[IPC] Library pagination error:', e.message);
        panelWin.webContents.send('library-page-update', { tracks: [], continuation: null });
      }
    });

    ipcMain.on('ytm-play-library-item', async (_event, index) => {
      try {
        const item = currentLibrary[index];
        if (!item || !item.url) return;
        
        console.log('[Queue] Playing library item index', index, ':', item.title);
        
        // Append &list=LM to natively use Liked Songs as the active queue
        let playPath = item.url.replace('https://music.youtube.com', '');
        if (!playPath.includes('list=')) {
          playPath += playPath.includes('?') ? '&list=LM' : '?list=LM';
        }
        
        // Use SPA navigation instead of hard reload
        await playerWin.webContents.executeJavaScript(`
          (function() {
            var a = document.createElement('a');
            a.href = ${JSON.stringify(playPath)};
            document.body.appendChild(a);
            a.click();
            a.remove();
          })();
        `);
      } catch (_) {}
    });

    ipcMain.on('open-url', (_event, url) => {
      shell.openExternal(url);
    });

    ipcMain.on('show-player', () => {
      playerWin.show();
      playerWin.focus();
    });
  }

  module.exports = { registerIPC, makeControlJS };
