'use strict';

// ── DOM refs ──────────────────────────────────────────────────────────────────
const $  = id => document.getElementById(id);
const $$ = sel => document.querySelectorAll(sel);

// Track info
const trackTitle    = $('trackTitle');
const trackArtist   = $('trackArtist');
const albumArt      = $('albumArt');
const artHolder     = $('artHolder');
const heroBlock     = $('heroBlock');

// Progress
const scrubber      = $('scrubber');
const progressFill  = $('progressFill');
const progressThumb = $('progressThumb');
const currentTimeEl = $('currentTime');
const totalTimeEl   = $('totalTime');

// Volume
const volSlider     = $('volSlider');
const volFill       = $('volFill');
const volThumb      = $('volThumb');
const volLabel      = $('volLabel');
const muteBtn       = $('muteBtn');
const volIcon       = $('volIcon');
const muteIcon      = $('muteIcon');

// Controls
const playBtn       = $('playBtn');
const playIcon      = $('playIcon');
const pauseIcon     = $('pauseIcon');
const nextBtn       = $('nextBtn');
const prevBtn       = $('prevBtn');
const shuffleBtn    = $('shuffleBtn');
const repeatBtn     = $('repeatBtn');
const repeatBadge   = $('repeatBadge');
const likeBtn       = $('likeBtn');

// Search
const searchInput   = $('searchInput');
const searchSpinner = $('searchSpinner');
const searchClear   = $('searchClear');
const searchList    = $('searchList');
const searchSuggest = $('searchSuggest');
const searchEmpty   = $('searchEmpty');
const searchEmptyBody = $('searchEmptyBody');

// Queue
const queueList     = $('queueList');
const queueEmpty    = $('queueEmpty');
const queueTitle    = $('queueTitle');
const refreshQueue  = $('refreshQueue');

// Library
const libraryList   = $('libraryList');
const libraryEmpty  = $('libraryEmpty');
const likedTitle    = $('likedTitle');
const refreshLib    = $('refreshLibrary');

// Tabs & views
const tabsRow       = $('tabsRow');
const viewNow       = $('viewNow');
const viewQueue     = $('viewQueue');
const viewLiked     = $('viewLiked');
const viewSearch    = $('viewSearch');
const viewSignIn    = $('viewSignIn');
const signInBtn     = $('signInBtn');
const checkStatusBtn = $('checkStatusBtn');

// Tint
const panelTint        = $('panelTint');
const panelEl          = $('panel');

const VIEW_ELS = {
  now:    viewNow,
  queue:  viewQueue,
  liked:  viewLiked,
  search: viewSearch,
};

// ── State ─────────────────────────────────────────────────────────────────────
let lastVolume  = 80;
let isMuted     = false;
let searchTimer = null;
let activeTab   = 'now';       // 'now' | 'queue' | 'liked' | 'search'
let isSignedIn  = true;
let lastReportedTitle = '';

// ── Helpers ───────────────────────────────────────────────────────────────────
function setProgress(pct) {
  const p = Math.max(0, Math.min(100, pct || 0));
  progressFill.style.width = `${p}%`;
  progressThumb.style.left = `${p}%`;
}

function setVolume(val) {
  const v = Math.max(0, Math.min(100, val || 0));
  volFill.style.width  = `${v}%`;
  volThumb.style.left  = `${v}%`;
  volLabel.textContent = Math.round(v);
}

function setAlbumArt(src) {
  if (src && src.startsWith('http')) {
    if (albumArt.src !== src) {
      albumArt.src = src;
      albumArt.onload = () => { albumArt.style.display = 'block'; };
      albumArt.onerror = () => { albumArt.style.display = 'none'; };
      // Separate CORS-enabled image for tint extraction (failure-tolerant).
      const tintImg = new Image();
      tintImg.crossOrigin = 'anonymous';
      tintImg.onload  = () => updatePanelTint(tintImg);
      tintImg.onerror = () => {};
      tintImg.src = src;
    } else if (albumArt.complete && albumArt.naturalWidth > 0) {
      albumArt.style.display = 'block';
    }
  } else {
    albumArt.style.display = 'none';
    resetPanelTint();
  }
}

function setPlaying(playing) {
  playIcon.style.display  = playing ? 'none'  : 'block';
  pauseIcon.style.display = playing ? 'block' : 'none';
}

function escHtml(str) {
  return (str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ── Dynamic panel tint from album art ────────────────────────────────────────
const tintCanvas = document.createElement('canvas');
tintCanvas.width = 16;
tintCanvas.height = 16;
const tintCtx = tintCanvas.getContext('2d', { willReadFrequently: true });

function updatePanelTint(img) {
  try {
    tintCtx.drawImage(img, 0, 0, 16, 16);
    const data = tintCtx.getImageData(0, 0, 16, 16).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
    }
    r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n);
    panelEl.style.setProperty('--tint-top', `rgba(${r}, ${g}, ${b}, 0.55)`);
    panelEl.style.setProperty('--tint-mid', `rgba(${Math.round(r * 0.7)}, ${Math.round(g * 0.7)}, ${Math.round(b * 0.7)}, 0.40)`);
  } catch (e) {
    // CORS or other — fall back silently
  }
}
function resetPanelTint() {
  panelEl.style.setProperty('--tint-top', 'rgba(60, 50, 70, 0.55)');
  panelEl.style.setProperty('--tint-mid', 'rgba(40, 30, 50, 0.40)');
}

// ── Tab & view switching ─────────────────────────────────────────────────────
function switchTab(tab) {
  if (!VIEW_ELS[tab]) return;
  activeTab = tab;

  // Update tab button states
  $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === tab));

  // Update view visibility
  Object.values(VIEW_ELS).forEach(v => v.classList.remove('active'));
  viewSignIn.classList.remove('active');
  VIEW_ELS[tab].classList.add('active');

  if (tab === 'queue')  loadQueue();
  if (tab === 'liked')  loadLibrary();
  if (tab === 'search') setTimeout(() => searchInput.focus(), 80);
}

$$('.tab').forEach(t => {
  t.addEventListener('click', () => switchTab(t.dataset.view));
});

// ── State receiver ───────────────────────────────────────────────────────────
window.ytm.onState(state => {
  if (!state) return;

  if (state.title && state.title !== lastReportedTitle) {
    lastReportedTitle = state.title;
    if (viewQueue.classList.contains('active') || queueList.children.length > 1) {
      window.ytm.requestQueue();
    }
  }

  trackTitle.textContent  = state.title  || 'Not Playing';
  trackArtist.textContent = state.artist || 'Select a song to start';
  setAlbumArt(state.albumArt || '');

  currentTimeEl.textContent = state.currentTime || '0:00';
  totalTimeEl.textContent   = state.totalTime   || '0:00';

  if (!scrubber.matches(':active')) {
    setProgress(state.progress || 0);
    scrubber.value = state.progress || 0;
  }

  if (!volSlider.matches(':active') && !isMuted) {
    const v = state.volume ?? 80;
    volSlider.value = v;
    setVolume(v);
    lastVolume = v;
  }

  setPlaying(!!state.isPlaying);

  // Like
  likeBtn.classList.toggle('active', !!state.liked);

  // Shuffle
  shuffleBtn.classList.toggle('active', !!state.shuffled);

  // Repeat
  const rm = state.repeatMode || 'none';
  repeatBtn.classList.toggle('active', rm !== 'none');
  repeatBtn.classList.toggle('repeat-one', rm === 'one');
  repeatBtn.title = rm === 'one' ? 'Repeat: One' : rm === 'all' ? 'Repeat: All' : 'Repeat';

  // Auth
  const wasSignedIn = isSignedIn;
  isSignedIn = state.isSignedIn ?? true;
  if (!isSignedIn) {
    Object.values(VIEW_ELS).forEach(v => v.classList.remove('active'));
    viewSignIn.classList.add('active');
    tabsRow.style.display = 'none';
  } else if (wasSignedIn === false && isSignedIn) {
    tabsRow.style.display = '';
    switchTab('now');
  }
});

// ── Transport ────────────────────────────────────────────────────────────────
playBtn.addEventListener('click',    () => window.ytm.control('play-pause'));
nextBtn.addEventListener('click',    () => window.ytm.control('next'));
prevBtn.addEventListener('click',    () => window.ytm.control('prev'));
shuffleBtn.addEventListener('click', () => window.ytm.control('shuffle'));
repeatBtn.addEventListener('click',  () => window.ytm.control('repeat'));
likeBtn.addEventListener('click',    () => window.ytm.control('like'));
signInBtn.addEventListener('click',  () => window.ytm.openUrl('https://music.youtube.com'));
checkStatusBtn.addEventListener('click', () => {
  checkStatusBtn.textContent = 'Checking…';
  window.ytm.requestState();
  setTimeout(() => { checkStatusBtn.textContent = 'Re-check status'; }, 2000);
});

// ── Scrubber ─────────────────────────────────────────────────────────────────
scrubber.addEventListener('input', () => setProgress(parseFloat(scrubber.value)));
scrubber.addEventListener('change', () => window.ytm.control('seek', parseFloat(scrubber.value)));

// ── Volume ───────────────────────────────────────────────────────────────────
volSlider.addEventListener('input', () => {
  const v = parseFloat(volSlider.value);
  setVolume(v);
  if (v > 0) {
    isMuted = false;
    lastVolume = v;
    volIcon.style.display = 'block';
    muteIcon.style.display = 'none';
  } else {
    volIcon.style.display = 'none';
    muteIcon.style.display = 'block';
  }
  window.ytm.control('volume', v);
});

muteBtn.addEventListener('click', () => {
  isMuted = !isMuted;
  const newVol = isMuted ? 0 : lastVolume;
  volSlider.value = newVol;
  setVolume(newVol);
  volIcon.style.display = isMuted ? 'none' : 'block';
  muteIcon.style.display = isMuted ? 'block' : 'none';
  window.ytm.control('volume', newVol);
});

// ══════════════════════════════════════════════════════════════════════════════
// ── SEARCH ───────────────────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════

function doSearch(q) {
  const trimmed = q.trim();
  if (!trimmed) {
    searchSuggest.style.display = '';
    searchEmpty.style.display = 'none';
    clearSearchResults();
    searchSpinner.style.display = 'none';
    searchClear.style.display = 'none';
    return;
  }
  searchSuggest.style.display = 'none';
  searchClear.style.display = '';
  searchSpinner.style.display = 'block';
  showShimmer();
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => window.ytm.search(trimmed), 700);
}

searchInput.addEventListener('input', () => doSearch(searchInput.value));
searchInput.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    searchInput.value = '';
    doSearch('');
    searchInput.blur();
  }
});
searchClear.addEventListener('click', () => {
  searchInput.value = '';
  doSearch('');
  searchInput.focus();
});

$$('.chip').forEach(c => {
  c.addEventListener('click', () => {
    searchInput.value = c.dataset.q;
    searchInput.focus();
    doSearch(c.dataset.q);
  });
});

function clearSearchResults() {
  Array.from(searchList.children).forEach(c => {
    if (c !== searchSuggest && c !== searchEmpty) c.remove();
  });
}

function showShimmer() {
  clearSearchResults();
  for (let i = 0; i < 4; i++) {
    const row = document.createElement('div');
    row.className = 'shimmer-row';
    row.innerHTML = `
      <div class="shimmer-thumb"></div>
      <div class="shimmer-lines">
        <div class="shimmer-line long"></div>
        <div class="shimmer-line short"></div>
      </div>`;
    searchList.appendChild(row);
  }
}

window.ytm.onSearchResults(results => {
  searchSpinner.style.display = 'none';
  clearSearchResults();

  if (!results || results.length === 0) {
    searchEmptyBody.textContent = `Nothing matches “${searchInput.value.trim()}”.`;
    searchEmpty.style.display = '';
    return;
  }

  searchEmpty.style.display = 'none';

  const hdr = document.createElement('div');
  hdr.className = 'section-label';
  hdr.textContent = `${results.length} result${results.length === 1 ? '' : 's'}`;
  searchList.appendChild(hdr);

  results.forEach((item, idx) => {
    const row = makeListRow(item.title, item.subtitle, item.thumbnail, false);
    row.addEventListener('click', () => {
      window.ytm.playSearchResult(idx);
      setTimeout(() => switchTab('now'), 600);
    });
    searchList.appendChild(row);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ── QUEUE ────────────────────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════

function loadQueue() {
  queueEmpty.style.display = 'none';
  // Don't clear instantly — let the IPC update replace; show subtle loading title
  queueTitle.textContent = 'Up Next';
  window.ytm.requestQueue();
}

function clearQueueList() {
  Array.from(queueList.children).forEach(c => {
    if (c !== queueEmpty) c.remove();
  });
}

window.ytm.onQueue(items => {
  clearQueueList();

  if (!items || items.length === 0) {
    queueEmpty.style.display = '';
    queueTitle.textContent = 'Up Next';
    return;
  }
  queueEmpty.style.display = 'none';

  const playingIdx = items.findIndex(i => i.isPlaying);
  const upcoming = playingIdx >= 0 ? items.slice(playingIdx + 1) : items;
  queueTitle.textContent = `Up Next · ${upcoming.length}`;

  // Currently playing pinned at top
  if (playingIdx >= 0) {
    const nowLabel = document.createElement('div');
    nowLabel.className = 'section-label';
    nowLabel.textContent = 'Now';
    queueList.appendChild(nowLabel);

    const cur = items[playingIdx];
    const curRow = makeListRow(cur.title, cur.artist, cur.thumbnail, true);
    queueList.appendChild(curRow);

    if (upcoming.length > 0) {
      const nextLabel = document.createElement('div');
      nextLabel.className = 'section-label next';
      nextLabel.textContent = 'Next';
      queueList.appendChild(nextLabel);
    }
  }

  upcoming.forEach(item => {
    const row = makeListRow(item.title, item.artist, item.thumbnail, false);
    row.addEventListener('click', () => {
      window.ytm.playQueueItem(item.index);
      // Optimistic UI
      Array.from(queueList.children).forEach(c => {
        if (c.classList && c.classList.contains('q-item')) c.classList.remove('playing');
      });
      row.classList.add('playing');
    });
    queueList.appendChild(row);
  });
});

refreshQueue.addEventListener('click', loadQueue);

// ══════════════════════════════════════════════════════════════════════════════
// ── LIBRARY (Liked Songs) ────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════

let libraryLoaded = false;
let libraryContinuation = null;
let isLoadingLibraryPage = false;
let totalLibraryTracks = 0;

function loadLibrary() {
  // Show skeleton on first load only — keep current rows on subsequent opens
  if (!libraryLoaded) {
    const emptyTitleEl = libraryEmpty.querySelector('.empty-title');
    if (emptyTitleEl) emptyTitleEl.textContent = 'Loading liked songs…';
    libraryEmpty.style.display = '';
    Array.from(libraryList.children).forEach(c => { if (c !== libraryEmpty) c.remove(); });
  }
  likedTitle.textContent = 'Liked Songs';
  libraryContinuation = null;
  isLoadingLibraryPage = true;
  totalLibraryTracks = 0;
  window.ytm.requestLibrary();
}

function appendLibraryTracks(tracks) {
  tracks.forEach(item => {
    const row = makeListRow(item.title, item.subtitle, item.thumbnail, false);
    row.addEventListener('click', () => {
      window.ytm.playLibraryItem(item.index);
      setTimeout(() => switchTab('now'), 1500);
    });
    libraryList.appendChild(row);
  });
}

window.ytm.onLibrary(data => {
  const tracks = data.tracks || [];
  libraryContinuation = data.continuation;
  isLoadingLibraryPage = false;

  Array.from(libraryList.children).forEach(c => {
    if (c !== libraryEmpty) c.remove();
  });

  if (!tracks || tracks.length === 0) {
    const emptyTitleEl = libraryEmpty.querySelector('.empty-title');
    if (emptyTitleEl) emptyTitleEl.textContent = 'No liked songs';
    libraryEmpty.style.display = '';
    return;
  }
  libraryEmpty.style.display = 'none';
  libraryLoaded = true;
  totalLibraryTracks = tracks.length;
  likedTitle.textContent = `Liked Songs · ${totalLibraryTracks}${libraryContinuation ? '+' : ''}`;
  appendLibraryTracks(tracks);
});

window.ytm.onLibraryPageUpdate(data => {
  const tracks = data.tracks || [];
  libraryContinuation = data.continuation;
  isLoadingLibraryPage = false;
  if (tracks.length > 0) {
    totalLibraryTracks += tracks.length;
    likedTitle.textContent = `Liked Songs · ${totalLibraryTracks}${libraryContinuation ? '+' : ''}`;
    appendLibraryTracks(tracks);
  }
});

libraryList.addEventListener('scroll', () => {
  if (isLoadingLibraryPage || !libraryContinuation) return;
  if (libraryList.scrollTop + libraryList.clientHeight >= libraryList.scrollHeight - 150) {
    isLoadingLibraryPage = true;
    window.ytm.requestLibraryPage(libraryContinuation);
  }
});

refreshLib.addEventListener('click', loadLibrary);

// ══════════════════════════════════════════════════════════════════════════════
// ── Shared list row builder ──────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════

function makeListRow(title, subtitle, thumbnail, isPlaying) {
  const row = document.createElement('div');
  row.className = 'q-item' + (isPlaying ? ' playing' : '');

  const thumb = document.createElement('div');
  thumb.className = 'q-thumb';
  if (thumbnail) {
    const img = document.createElement('img');
    img.src = thumbnail;
    img.alt = '';
    img.loading = 'lazy';
    thumb.appendChild(img);
  }
  if (isPlaying) {
    const dot = document.createElement('div');
    dot.className = 'q-playing-dot';
    thumb.appendChild(dot);
  }

  const info = document.createElement('div');
  info.className = 'q-info';
  info.innerHTML = `
    <div class="q-title">${escHtml(title)}</div>
    <div class="q-artist">${escHtml(subtitle)}</div>
  `;

  row.appendChild(thumb);
  row.appendChild(info);
  return row;
}

// ── Lifecycle ────────────────────────────────────────────────────────────────
window.ytm.onOpen(() => {
  window.ytm.requestState();
  searchInput.value = '';
});

window.ytm.requestState();
