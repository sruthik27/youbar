// Library API module - fetches liked songs using direct API calls
// This runs inside playerWin.webContents via executeJavaScript

function getLibraryFetchJS() {
  return `
    (function() {
      if (window.YouBarLibrary) return;

      // Helper to extract tracks from a shelf contents array
      function extractTracks(items) {
        var tracks = [];
        if (!items) return tracks;
        for (var i = 0; i < items.length; i++) {
          try {
            var renderer = items[i].musicResponsiveListItemRenderer;
            if (!renderer) continue;

            var titleRuns = renderer.flexColumns
              && renderer.flexColumns[0]
              && renderer.flexColumns[0].musicResponsiveListItemFlexColumnRenderer
              && renderer.flexColumns[0].musicResponsiveListItemFlexColumnRenderer.text
              && renderer.flexColumns[0].musicResponsiveListItemFlexColumnRenderer.text.runs;
            var title = titleRuns ? titleRuns.map(function(r) { return r.text; }).join('') : 'Unknown Title';

            var subRuns = renderer.flexColumns
              && renderer.flexColumns[1]
              && renderer.flexColumns[1].musicResponsiveListItemFlexColumnRenderer
              && renderer.flexColumns[1].musicResponsiveListItemFlexColumnRenderer.text
              && renderer.flexColumns[1].musicResponsiveListItemFlexColumnRenderer.text.runs;
            var subtitle = subRuns ? subRuns.map(function(r) { return r.text; }).join('') : '';

            var thumbnail = '';
            if (renderer.thumbnail && renderer.thumbnail.musicThumbnailRenderer
                && renderer.thumbnail.musicThumbnailRenderer.thumbnail
                && renderer.thumbnail.musicThumbnailRenderer.thumbnail.thumbnails
                && renderer.thumbnail.musicThumbnailRenderer.thumbnail.thumbnails.length > 0) {
              var th = renderer.thumbnail.musicThumbnailRenderer.thumbnail.thumbnails;
              thumbnail = th[th.length - 1].url;
            }

            var videoId = '';
            if (renderer.overlay && renderer.overlay.musicItemThumbnailOverlayRenderer
                && renderer.overlay.musicItemThumbnailOverlayRenderer.content
                && renderer.overlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer
                && renderer.overlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer.playNavigationEndpoint
                && renderer.overlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer.playNavigationEndpoint.watchEndpoint) {
              videoId = renderer.overlay.musicItemThumbnailOverlayRenderer.content.musicPlayButtonRenderer.playNavigationEndpoint.watchEndpoint.videoId || '';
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
          } catch(e) {
            console.error('[YouBar] Error parsing track:', e.message);
          }
        }
        return tracks;
      }

      // Robust recursive search for a shelf renderer (musicPlaylistShelfRenderer or musicShelfRenderer)
      function findShelf(obj) {
        if (!obj || typeof obj !== 'object') return null;
        if (obj.musicPlaylistShelfRenderer) return obj.musicPlaylistShelfRenderer;
        if (obj.musicShelfRenderer) return obj.musicShelfRenderer;
        
        for (var key in obj) {
          if (obj.hasOwnProperty(key)) {
            var result = findShelf(obj[key]);
            if (result) return result;
          }
        }
        return null;
      }

      function findContinuation(shelf) {
          // Format 1: Legacy shelf.continuations[] array
          if (shelf.continuations) {
              for (var i = 0; i < shelf.continuations.length; i++) {
                  if (shelf.continuations[i].nextContinuationData) {
                      return shelf.continuations[i].nextContinuationData.continuation;
                  }
              }
          }
          // Format 2: continuationItemRenderer embedded as last item in shelf.contents[]
          if (shelf.contents && shelf.contents.length > 0) {
              var lastItem = shelf.contents[shelf.contents.length - 1];
              if (lastItem.continuationItemRenderer) {
                  var ep = lastItem.continuationItemRenderer.continuationEndpoint;
                  if (ep && ep.continuationCommand && ep.continuationCommand.token) {
                      return ep.continuationCommand.token;
                  }
              }
          }
          return null;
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

      async function getCredentials() {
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
          return { apiKey, visitorData, context, authHeader };
      }

      async function fetchLibraryRequest(browseId, creds) {
        console.log('[YouBar] Fetching browseId:', browseId);
        var resp = await fetch('/youtubei/v1/browse?key=' + creds.apiKey + '&prettyPrint=false', {
            method: 'POST',
            credentials: 'include',
            headers: { 
                'Content-Type': 'application/json', 
                'X-Goog-Visitor-Id': creds.visitorData,
                'Authorization': creds.authHeader,
                'X-Origin': 'https://music.youtube.com'
            },
            body: JSON.stringify({
                context: creds.context,
                browseId: browseId
            })
        });
        if (!resp.ok) {
            console.error('[YouBar] API error for', browseId, ':', resp.status);
            return { tracks: [], continuation: null };
        }
        var data = await resp.json();
        var shelf = findShelf(data);
        if (!shelf) {
            console.warn('[YouBar] No shelf found for', browseId);
            return { tracks: [], continuation: null };
        }
        return {
            tracks: extractTracks(shelf.contents),
            continuation: findContinuation(shelf)
        };
      }

      window.YouBarLibrary = {
          async fetchFirstPage() {
              try {
                  console.log('[YouBar] Starting library fetcher v2...');
                  var creds = await getCredentials();
                  
                  if (!creds.apiKey) {
                      console.error('[YouBar] Fatal: Could not find API Key');
                      return { tracks: [], continuation: null };
                  }

                  // Try VLLM (Liked Music Playlist) first
                  var result = await fetchLibraryRequest('VLLM', creds);
                  
                  // Fallback to FEmusic_liked_videos (Library Songs) if VLLM is empty
                  if (result.tracks.length === 0) {
                      console.log('[YouBar] VLLM returned 0 tracks, trying FEmusic_liked_videos fallback...');
                      result = await fetchLibraryRequest('FEmusic_liked_videos', creds);
                  }

                  console.log('[YouBar] Initial page complete:', result.tracks.length, 'tracks found. Continuation:', !!result.continuation);
                  return result;
              } catch(e) {
                  console.error('[YouBar] Error fetching first page:', e.message);
                  return { tracks: [], continuation: null };
              }
          },

          async fetchNextPage(continuation) {
              if (!continuation) return { tracks: [], continuation: null };
              
              try {
                  var creds = await getCredentials();
                  if (!creds.apiKey) return { tracks: [], continuation: null };

                  console.log('[YouBar] Fetching next page using continuation...');
                  var contResp = await fetch('/youtubei/v1/browse?key=' + creds.apiKey + '&prettyPrint=false', {
                      method: 'POST',
                      credentials: 'include',
                      headers: { 
                          'Content-Type': 'application/json', 
                          'X-Goog-Visitor-Id': creds.visitorData,
                          'Authorization': creds.authHeader,
                          'X-Origin': 'https://music.youtube.com'
                      },
                      body: JSON.stringify({
                          context: creds.context,
                          continuation: continuation
                      })
                  });
                  var contData = await contResp.json();
                  
                  var items = null;
                  
                  // Format 1 (current): onResponseReceivedActions -> appendContinuationItemsAction
                  if (contData.onResponseReceivedActions) {
                      for (var i = 0; i < contData.onResponseReceivedActions.length; i++) {
                          var action = contData.onResponseReceivedActions[i];
                          if (action.appendContinuationItemsAction && action.appendContinuationItemsAction.continuationItems) {
                              items = action.appendContinuationItemsAction.continuationItems;
                              break;
                          }
                      }
                  }
                  
                  // Format 2 (legacy): continuationContents
                  if (!items && contData.continuationContents) {
                      var contShelf = contData.continuationContents.musicPlaylistShelfContinuation 
                          || contData.continuationContents.musicShelfContinuation;
                      if (contShelf && contShelf.contents) {
                          items = contShelf.contents;
                      }
                  }
                  
                  // Format 3 (fallback): findShelf
                  if (!items) {
                      var shelf = findShelf(contData);
                      if (shelf && shelf.contents) {
                          items = shelf.contents;
                      }
                  }
                  
                  if (items && items.length > 0) {
                      var newTracks = extractTracks(items);
                      // Check for continuation token in last item
                      var nextContinuation = null;
                      var lastItem = items[items.length - 1];
                      if (lastItem && lastItem.continuationItemRenderer) {
                          var ep = lastItem.continuationItemRenderer.continuationEndpoint;
                          if (ep && ep.continuationCommand && ep.continuationCommand.token) {
                              nextContinuation = ep.continuationCommand.token;
                          }
                      }
                      console.log('[YouBar] Fetched page:', newTracks.length, 'tracks. More:', !!nextContinuation);
                      return { tracks: newTracks, continuation: nextContinuation };
                  } else {
                      console.log('[YouBar] No more tracks in continuation response');
                      return { tracks: [], continuation: null };
                  }
              } catch(e) {
                  console.error('[YouBar] Pagination error:', e.message);
                  return { tracks: [], continuation: null };
              }
          }
      };
    })();
  `;
}

module.exports = { getLibraryFetchJS };
