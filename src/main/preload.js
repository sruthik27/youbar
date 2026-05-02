const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('YouBarAPI', {
  sendVisualizerData: (bars) => ipcRenderer.send('visualizer-data', bars),
  sendPlayerState: (state) => ipcRenderer.send('ytm-player-state', state)
});

const INJECTED_JS = `
// Directly override fetch and XMLHttpRequest on the window object
const originalFetch = window.fetch;
window.fetch = async function(...args) {
  const url = args[0] instanceof Request ? args[0].url : args[0];
  
  const response = await originalFetch.apply(this, args);
  
  // Intercept player API endpoints
  if (typeof url === 'string' && url.includes('/youtubei/v1/player')) {
    const clonedResponse = response.clone();
    const json = await clonedResponse.json().catch(() => null);
    
    if (json) {
      let modified = false;
      if (json.adPlacements) { 
        console.log('[AdBlock] Blocked adPlacements in player response');
        delete json.adPlacements; 
        modified = true; 
      }
      if (json.playerAds) { 
        console.log('[AdBlock] Blocked playerAds in player response');
        delete json.playerAds; 
        modified = true; 
      }
      if (json.playbackTracking && json.playbackTracking.pageadViewthroughconversionCommand) {
        console.log('[AdBlock] Blocked playbackTracking in player response');
        delete json.playbackTracking.pageadViewthroughconversionCommand;
        modified = true;
      }
      if (modified) {
        return new Response(JSON.stringify(json), {
          status: response.status,
          statusText: response.statusText,
          headers: response.headers
        });
      }
    }
  }
  
  // Intercept next API endpoint
  if (typeof url === 'string' && url.includes('/youtubei/v1/next')) {
    const clonedResponse = response.clone();
    const json = await clonedResponse.json().catch(() => null);
    if (json && json.contents && json.contents.singleColumnMusicWatchNextResultsRenderer) {
      let modified = false;
        if (json.adPlacements) { 
        console.log('[AdBlock] Blocked adPlacements in next response');
        delete json.adPlacements; 
        modified = true; 
        }
        if (json.playerAds) { 
        console.log('[AdBlock] Blocked playerAds in next response');
        delete json.playerAds; 
        modified = true; 
        }
        if (modified) {
          return new Response(JSON.stringify(json), {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers
          });
        }
    }
  }
  
  // Block stats/ads completely
  if (typeof url === 'string' && url.includes('/api/stats/ads')) {
    console.log('[AdBlock] Blocked /api/stats/ads fetch');
    return new Response("", { status: 200 }); // fake success for ad tracking
  }

  return response;
};

// Also override XMLHttpRequest just in case
const originalXHR = window.XMLHttpRequest;
window.XMLHttpRequest = function() {
  const xhr = new originalXHR();
  const originalOpen = xhr.open;
  let reqUrl = '';
  xhr.open = function(method, url, ...rest) {
    reqUrl = url;
    if (typeof url === 'string' && url.includes('/api/stats/ads')) {
      console.log('[AdBlock] Blocked /api/stats/ads XHR');
    }
    return originalOpen.call(this, method, url, ...rest);
  };
  
  const originalSend = xhr.send;
  xhr.send = function(...rest) {
      if (typeof reqUrl === 'string' && reqUrl.includes('/api/stats/ads')) {
        // Mock a success response for XHR to prevent errors
        Object.defineProperty(this, 'readyState', { value: 4 });
        Object.defineProperty(this, 'status', { value: 200 });
        Object.defineProperty(this, 'responseText', { value: '' });
        if (this.onreadystatechange) this.onreadystatechange();
        if (this.onload) this.onload();
        return;
      }
      return originalSend.apply(this, rest);
  };
  return xhr;
};

console.log('[AdBlock] Interceptors loaded synchronously in main world.');

// ── Audio Quality Enhancer (Web Audio API) ──
window.addEventListener('DOMContentLoaded', () => {
  let audioContext = null;
  let sourceNode = null;
  let analyser = null;
  let currentVideoEl = null;

  const initAudio = (videoEl) => {
    if (currentVideoEl === videoEl && audioContext) return;

    try {
      if (!audioContext) {
        console.log('[YouBar] Creating AudioContext...');
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
      }

      if (sourceNode) {
        try { sourceNode.disconnect(); } catch(e) {}
      }

      console.log('[YouBar] Connecting <video> to AudioContext...');
      sourceNode = audioContext.createMediaElementSource(videoEl);
      currentVideoEl = videoEl;

      const bassBoost = audioContext.createBiquadFilter();
      bassBoost.type = 'lowshelf';
      bassBoost.frequency.value = 150; 
      bassBoost.gain.value = 4;

      const compressor = audioContext.createDynamicsCompressor();
      compressor.threshold.value = -24;
      compressor.knee.value = 30;
      compressor.ratio.value = 12;

      analyser = audioContext.createAnalyser();
      analyser.fftSize = 256; 
      analyser.smoothingTimeConstant = 0.8;

      sourceNode.connect(bassBoost);
      bassBoost.connect(compressor);
      compressor.connect(audioContext.destination);
      compressor.connect(analyser);

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);
      const BARS = 32;

      const sendLoop = () => {
        if (!audioContext || audioContext.state === 'closed') return;
        if (audioContext.state === 'suspended') audioContext.resume();

        if (audioContext.state === 'running' && currentVideoEl && !currentVideoEl.paused) {
          analyser.getByteFrequencyData(dataArray);
          const step = Math.floor(bufferLength / BARS);
          const bars = new Array(BARS);
          for (let i = 0; i < BARS; i++) {
            let sum = 0;
            for (let j = 0; j < step; j++) {
              sum += dataArray[i * step + j];
            }
            bars[i] = Math.round(sum / step);
          }
          if (window.YouBarAPI) window.YouBarAPI.sendVisualizerData(bars);
        } else {
          if (window.YouBarAPI) window.YouBarAPI.sendVisualizerData(new Array(BARS).fill(0));
        }
      };

      setInterval(sendLoop, 33);
      console.log('[YouBar] Audio Quality Enhancer Ready.');

    } catch (err) {
      console.warn('[YouBar] Audio initialization notice (usually already connected):', err.message);
    }
  };

  setInterval(() => {
    const video = document.querySelector('video');
    if (video && video !== currentVideoEl) {
      initAudio(video);
    }
  }, 2000);
});
`; // End of INJECTED_JS
// Inject into the main world safely bypassing Trusted Types
const { webFrame } = require('electron');
webFrame.executeJavaScript(INJECTED_JS).catch(console.error);

// ── State Polling (Runs directly in preload context) ──
function getYTMState() {
  try {
    const qs = s => document.querySelector(s);
    const bar = qs('ytmusic-player-bar');

    const video = qs('video');
    const p = qs('#movie_player');
    let ct = 0, dur = 0, progress = 0, isPlaying = false, vol = 50;

    if (video) {
      ct = video.currentTime || 0;
      dur = video.duration || 0;
      vol = video.volume * 100;
      if (p && typeof p.getVolume === 'function') {
        vol = p.getVolume();
      }
      progress = dur > 0 ? (ct / dur) * 100 : 0;
      isPlaying = !video.paused && !video.ended;
    } else if (p && typeof p.getCurrentTime === 'function') {
      ct  = p.getCurrentTime() || 0;
      dur = p.getDuration()    || 0;
      vol = typeof p.getVolume === 'function' ? p.getVolume() : 50;
      progress = dur > 0 ? (ct / dur) * 100 : 0;
      const ps = p.getPlayerState();
      isPlaying = ps === 1;
    }

    if (!isPlaying && navigator.mediaSession && navigator.mediaSession.playbackState === 'playing') {
      isPlaying = true;
    }

    function fmtTime(sec) {
      if (!sec || !isFinite(sec) || sec < 0) return '0:00';
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      const s = Math.floor(sec % 60);
      if (h > 0) return h + ':' + String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0');
      return m + ':' + String(s).padStart(2,'0');
    }

    let titleStr = '', artistStr = '', albumArtStr = '';
    if (navigator.mediaSession && navigator.mediaSession.metadata) {
       const md = navigator.mediaSession.metadata;
       if (md.title) titleStr = md.title;
       if (md.artist) artistStr = md.artist;
       if (md.artwork && md.artwork.length > 0) {
         albumArtStr = md.artwork[md.artwork.length - 1].src;
       }
    }

    if (bar) {
      if (!titleStr || !artistStr || !albumArtStr || albumArtStr.startsWith('data:')) {
        const titleEl  = bar.querySelector('.title') || qs('yt-formatted-string.title');
        const artistEl = bar.querySelector('.subtitle .complex-string') ||
                         bar.querySelector('.subtitle');
        const imgEl    = bar.querySelector('#song-image img') ||
                         qs('#thumbnail img') ||
                         bar.querySelector('img');
        
        if (!titleStr && titleEl) titleStr = titleEl.textContent.trim();
        if (!artistStr && artistEl) artistStr = artistEl.textContent.trim();
        if ((!albumArtStr || albumArtStr.startsWith('data:')) && imgEl && imgEl.src && !imgEl.src.startsWith('data:')) {
          albumArtStr = imgEl.src;
        }
      }
    }

    if (!titleStr) {
      const docTitle = document.title || '';
      if (docTitle && docTitle !== 'YouTube Music') {
        const parts = docTitle.replace(/ - YouTube Music$/, '').split(' - ');
        if (parts.length > 0) titleStr = parts[0];
        if (parts.length > 1 && !artistStr) artistStr = parts[1];
      }
    }

    let liked = false;
    let shuffled = false;
    let repeatMode = 'none';

    if (bar) {
      const likeBtn = bar.querySelector('#button-shape-like button') || bar.querySelector('[aria-label="Like"], [aria-label="like"]');
      liked = likeBtn ? likeBtn.getAttribute('aria-pressed') === 'true' : false;

      const shuffleBtn = bar.querySelector('[aria-label*="Shuffle"], [aria-label*="shuffle"]');
      if (shuffleBtn) {
        const lbl = (shuffleBtn.getAttribute('aria-label') || '').toLowerCase();
        shuffled = lbl.includes('on') || shuffleBtn.getAttribute('aria-pressed') === 'true';
      }

      const repeatBtn = bar.querySelector('[aria-label*="Repeat"], [aria-label*="repeat"]');
      if (repeatBtn) {
        const lbl = (repeatBtn.getAttribute('aria-label') || '').toLowerCase();
        if (lbl.includes('one'))       repeatMode = 'one';
        else if (lbl.includes('all') || lbl.includes('on')) repeatMode = 'all';
        else                           repeatMode = 'none';
      }
    }

    return {
      title:       titleStr,
      artist:      artistStr,
      albumArt:    albumArtStr,
      currentTime: fmtTime(ct),
      totalTime:   fmtTime(dur),
      progress,
      volume:      vol,
      isPlaying,
      liked,
      shuffled,
      repeatMode,
      isSignedIn:  document.cookie.includes('SAPISID=')
    };
  } catch (e) {
    return null;
  }
}

// Poll state and send via IPC directly from preload context
setInterval(() => {
  const state = getYTMState();
  if (state) {
    ipcRenderer.send('ytm-player-state', state);
  }
}, 500);
