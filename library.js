// library.js — Personal Video Library (Saved Videos, Playlists, Watched Tracking, Notes & Sync)

import { db, auth } from './firebase-config.js';
import {
  collection,
  getDocs,
  doc,
  getDoc,
  setDoc,
  query,
  orderBy
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  STORAGE_KEYS,
  SEED_VIDEOS,
  escapeHtml,
  safeUrl,
  readJsonStore,
  writeJsonStore,
  getLocalUid,
  parseVideoUrl,
  inferVideoTaxonomy,
  createPosterSvgUri,
  resolveVideoThumbnail,
  compressThumbImage,
  fetchVideoOEmbedMetadata,
  attachSafeFallbackImg,
  encodeShareablePlaylistPayload
} from './video-utils.js';

const DEFAULT_PLAYLIST = 'Watch Later';

function normalizeLibraryItem(raw, fallbackSavedAt = null) {
  if (!raw || !raw.id) return null;
  return {
    id: String(raw.id),
    url: safeUrl(raw.url || '') || '',
    title: String(raw.title || 'Saved Study Video').trim(),
    creator: String(raw.creator || 'Creator').trim(),
    suggestedBy: String(raw.suggestedBy || 'Student').trim(),
    category: String(raw.category || 'rise_suggested'),
    semester: String(raw.semester || 'all'),
    topic: String(raw.topic || 'Study'),
    desc: String(raw.desc || ''),
    customThumbUrl: safeUrl(raw.customThumbUrl || ''),
    customThumbBase64: String(raw.customThumbBase64 || ''),
    createdAt: raw.createdAt || new Date().toISOString(),
    savedAt: raw.savedAt || fallbackSavedAt || new Date().toISOString(),
    playlist: String(raw.playlist || DEFAULT_PLAYLIST),
    watched: Boolean(raw.watched),
    personalNote: String(raw.personalNote || '')
  };
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    let currentUser = null;
    let userProfile = {
      uid: getLocalUid(),
      name: localStorage.getItem('studentName') || 'RISE Scholar'
    };

    let catalogMap = new Map();
    let savedItems = [];
    let activePlayerId = null;
    let customThumbBase64 = '';

    // Filter state
    let statusFilter = 'all'; // 'all' | 'unwatched' | 'watched'
    let playlistFilter = 'all';
    let categoryFilter = 'all';
    let semesterFilter = 'all';
    let sortMode = 'recent';
    let searchQuery = '';
    let viewMode = 'grid';

    // DOM Elements
    const libraryGrid = document.getElementById('libraryGrid');
    const emptyState = document.getElementById('libraryEmptyState');
    const addModal = document.getElementById('libAddModalOverlay');
    const playerModal = document.getElementById('libPlayerModalOverlay');
    const formAdd = document.getElementById('formLibAddVideo');

    function showToast(msg) {
      const el = document.getElementById('svToast');
      if (!el) return;
      el.textContent = msg;
      el.classList.remove('hidden');
      clearTimeout(showToast._t);
      showToast._t = setTimeout(() => el.classList.add('hidden'), 3200);
    }

    // Theme parity with suggestions.html
    const themeBtn = document.getElementById('btnThemeToggle');
    function applyTheme(t) {
      const dark = t === 'dark';
      document.body.classList.toggle('sv-dark', dark);
      if (themeBtn) themeBtn.textContent = dark ? '☀️' : '🌙';
    }
    applyTheme(localStorage.getItem(STORAGE_KEYS.THEME) || 'light');
    themeBtn?.addEventListener('click', () => {
      const next = document.body.classList.contains('sv-dark') ? 'light' : 'dark';
      localStorage.setItem(STORAGE_KEYS.THEME, next);
      applyTheme(next);
    });

    function buildLocalCatalog() {
      catalogMap = new Map();
      SEED_VIDEOS.forEach(v => catalogMap.set(v.id, v));
      const cached = readJsonStore(STORAGE_KEYS.VIDEOS, []);
      cached.forEach(v => { if (v?.id) catalogMap.set(v.id, v); });
    }

    function hydrateLibraryFromStorage(remoteSavedItems = []) {
      buildLocalCatalog();
      const storedItems = readJsonStore(STORAGE_KEYS.SAVED_ITEMS, []);
      const storedIds = new Set(readJsonStore(STORAGE_KEYS.SAVED, []));
      const mergedMap = new Map();

      // 1. Existing rich library items from localStorage
      storedItems.forEach(item => {
        const norm = normalizeLibraryItem(item);
        if (norm) {
          mergedMap.set(norm.id, norm);
          if (norm.url) catalogMap.set(norm.id, { ...(catalogMap.get(norm.id) || {}), ...norm });
        }
      });

      // 2. Remote Firestore savedVideos (merge metadata & missing entries)
      if (Array.isArray(remoteSavedItems)) {
        remoteSavedItems.forEach(item => {
          const norm = normalizeLibraryItem(item);
          if (!norm) return;
          if (!mergedMap.has(norm.id)) {
            mergedMap.set(norm.id, norm);
          } else {
            const cur = mergedMap.get(norm.id);
            mergedMap.set(norm.id, {
              ...norm,
              ...cur,
              watched: Boolean(cur.watched || norm.watched),
              personalNote: cur.personalNote || norm.personalNote || '',
              playlist: cur.playlist || norm.playlist || DEFAULT_PLAYLIST
            });
          }
          storedIds.add(norm.id);
        });
      }

      // 3. Any IDs saved in suggestions.html (STORAGE_KEYS.SAVED) not yet expanded in SAVED_ITEMS
      storedIds.forEach(id => {
        if (!mergedMap.has(id)) {
          const found = catalogMap.get(id);
          if (found) {
            mergedMap.set(id, normalizeLibraryItem(found));
          }
        }
      });

      savedItems = Array.from(mergedMap.values());
      writeJsonStore(STORAGE_KEYS.SAVED_ITEMS, savedItems);
      writeJsonStore(STORAGE_KEYS.SAVED, savedItems.map(x => x.id));
    }

    async function persistLibrary(syncCloud = true) {
      writeJsonStore(STORAGE_KEYS.SAVED_ITEMS, savedItems);
      writeJsonStore(STORAGE_KEYS.SAVED, savedItems.map(x => x.id));
      if (syncCloud && currentUser) {
        try {
          const cloudPayload = savedItems.map(item => {
            const copy = { ...item };
            // Avoid writing oversized inline images to user document
            if (copy.customThumbBase64 && copy.customThumbBase64.length > 65000) {
              copy.customThumbBase64 = '';
            }
            return copy;
          });
          await setDoc(doc(db, 'users', currentUser.uid), {
            savedVideos: cloudPayload
          }, { merge: true });
        } catch (err) {
          console.warn('Could not sync savedVideos to profile:', err);
        }
      }
    }

    function updateHeroStats() {
      const total = savedItems.length;
      const watched = savedItems.filter(v => v.watched).length;
      const unwatched = total - watched;
      const activePlaylists = new Set(savedItems.map(v => v.playlist || DEFAULT_PLAYLIST)).size;

      const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
      set('statLibTotal', total);
      set('statLibUnwatched', unwatched);
      set('statLibWatched', watched);
      set('statLibPlaylists', activePlaylists);
      set('countTabAll', total);
      set('countTabUnwatched', unwatched);
      set('countTabWatched', watched);
    }

    function getFilteredSortedItems() {
      const filtered = savedItems.filter(v => {
        if (statusFilter === 'watched' && !v.watched) return false;
        if (statusFilter === 'unwatched' && v.watched) return false;
        if (playlistFilter !== 'all' && (v.playlist || DEFAULT_PLAYLIST) !== playlistFilter) return false;
        if (categoryFilter !== 'all' && v.category !== categoryFilter) return false;
        if (semesterFilter !== 'all' && String(v.semester) !== semesterFilter && String(v.semester) !== 'all') return false;
        if (searchQuery) {
          const hay = `${v.title} ${v.creator} ${v.topic} ${v.playlist} ${v.personalNote} ${v.desc} Sem ${v.semester}`.toLowerCase();
          if (!hay.includes(searchQuery)) return false;
        }
        return true;
      });

      if (sortMode === 'title_az') {
        filtered.sort((a, b) => a.title.localeCompare(b.title));
      } else if (sortMode === 'unwatched_first') {
        filtered.sort((a, b) => Number(Boolean(a.watched)) - Number(Boolean(b.watched)) || new Date(b.savedAt) - new Date(a.savedAt));
      } else {
        filtered.sort((a, b) => new Date(b.savedAt || 0) - new Date(a.savedAt || 0));
      }
      return filtered;
    }

    function renderCardHtml(v) {
      const parsed = parseVideoUrl(v.url);
      const thumbUrl = resolveVideoThumbnail(v);
      const fallbackPoster = createPosterSvgUri({ title: v.title, creator: v.creator, topic: v.topic, platform: parsed.platform });
      const semChip = v.semester && v.semester !== 'all' ? `Sem ${escapeHtml(v.semester)}` : 'All Sem';
      const playlistName = v.playlist || DEFAULT_PLAYLIST;

      return `
        <article class="sv-video-card lib-card ${v.watched ? 'is-watched' : ''}" data-lib-id="${escapeHtml(v.id)}">
          <div class="sv-thumb-wrap" data-play-lib="${escapeHtml(v.id)}" title="Watch ${escapeHtml(v.title)}">
            <img src="${escapeHtml(thumbUrl)}" alt="${escapeHtml(v.title)} thumbnail" loading="lazy" data-fallback-src="${escapeHtml(fallbackPoster)}">
            <span class="sv-play-badge">▶</span>
            <span class="sv-thumb-corner">${escapeHtml(parsed.platform)}</span>
            <span class="sv-thumb-sem-chip">${semChip}</span>
            <span class="sv-thumb-topic-chip">${escapeHtml(v.topic || 'Video')}</span>
            ${v.watched ? '<span class="lib-watched-badge">✓ Watched</span>' : ''}
          </div>

          <div class="sv-card-body">
            <span class="lib-pl-badge-chip">📁 ${escapeHtml(playlistName)}</span>
            <h3 class="sv-card-title" data-play-lib="${escapeHtml(v.id)}">${escapeHtml(v.title)}</h3>
            <div class="sv-card-meta">${escapeHtml(v.creator)} · Saved ${new Date(v.savedAt || Date.now()).toLocaleDateString()}</div>
            ${v.personalNote
              ? `<div class="lib-note-snippet">📝 ${escapeHtml(v.personalNote)}</div>`
              : `<p class="sv-card-desc">${escapeHtml(v.desc || 'Saved for quick revision & playback.')}</p>`}

            <div class="lib-card-actions-bar">
              <div class="lib-quick-acts">
                <button type="button" class="lib-card-btn ${v.watched ? 'is-done' : ''}" data-toggle-watched="${escapeHtml(v.id)}">${v.watched ? '✓ Watched' : '○ Mark Watched'}</button>
                <button type="button" class="lib-card-btn is-remove" data-remove-lib="${escapeHtml(v.id)}" title="Remove from Library">🗑</button>
              </div>
              <button type="button" class="sv-card-watch-btn" data-play-lib="${escapeHtml(v.id)}">Watch ▶</button>
            </div>
          </div>
        </article>
      `;
    }

    function renderPlaylistPillsAndSelects() {
      const defaults = ['Watch Later', 'Exam Prep', 'DSA & Coding', 'Favorites'];
      const icons = { 'Watch Later': '⏱', 'Exam Prep': '📝', 'DSA & Coding': '💻', 'Favorites': '⭐' };
      const allPlNames = [...defaults];
      savedItems.forEach(item => {
        const pl = item.playlist || DEFAULT_PLAYLIST;
        if (!allPlNames.includes(pl)) allPlNames.push(pl);
      });

      const pillsHost = document.getElementById('libPlaylistPills');
      if (pillsHost) {
        const plButtons = [
          `<button type="button" class="lib-pl-pill ${playlistFilter === 'all' ? 'active' : ''}" data-playlist="all">📁 All Playlists (${savedItems.length})</button>`,
          ...allPlNames.map(name => {
            const count = savedItems.filter(v => (v.playlist || DEFAULT_PLAYLIST) === name).length;
            const ico = icons[name] || '🗂️';
            return `<button type="button" class="lib-pl-pill ${playlistFilter === name ? 'active' : ''}" data-playlist="${escapeHtml(name)}">${ico} ${escapeHtml(name)}${count > 0 ? ` (${count})` : ''}</button>`;
          })
        ];
        pillsHost.innerHTML = plButtons.join('');
        pillsHost.querySelectorAll('.lib-pl-pill').forEach(btn => {
          btn.addEventListener('click', () => {
            playlistFilter = btn.dataset.playlist || 'all';
            renderLibrary();
          });
        });
      }

      ['libPlayerPlaylistSelect', 'inputLibPlaylist'].forEach(selId => {
        const sel = document.getElementById(selId);
        if (!sel) return;
        const curVal = sel.value;
        sel.innerHTML = allPlNames.map(name => `<option value="${escapeHtml(name)}">${icons[name] || '🗂️'} ${escapeHtml(name)}</option>`).join('');
        if (allPlNames.includes(curVal)) sel.value = curVal;
      });
    }

    function renderLibrary() {
      updateHeroStats();
      renderPlaylistPillsAndSelects();
      if (!libraryGrid || !emptyState) return;

      libraryGrid.classList.toggle('is-list-view', viewMode === 'list');
      const items = getFilteredSortedItems();

      if (items.length === 0) {
        libraryGrid.innerHTML = '';
        libraryGrid.classList.add('hidden');
        emptyState.classList.remove('hidden');

        const hasFilters = savedItems.length > 0;
        document.getElementById('libraryEmptyTitle').textContent = hasFilters
          ? 'No Saved Videos Match This Filter'
          : 'Your Video Library is Empty';
        document.getElementById('libraryEmptyDesc').innerHTML = hasFilters
          ? 'Try switching playlists, clearing search text, or checking your Watched / To Watch tab.'
          : 'Save any video from Community Suggestions by clicking <strong>🔖 Save</strong>, or paste your own study link right here.';
        document.getElementById('btnResetLibFilters')?.classList.toggle('hidden', !hasFilters);
        return;
      }

      libraryGrid.classList.remove('hidden');
      emptyState.classList.add('hidden');
      libraryGrid.innerHTML = items.map(renderCardHtml).join('');
      attachSafeFallbackImg(libraryGrid);

      libraryGrid.querySelectorAll('[data-play-lib]').forEach(el => {
        el.addEventListener('click', () => openLibPlayer(el.dataset.playLib));
      });
      libraryGrid.querySelectorAll('[data-toggle-watched]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleWatched(btn.dataset.toggleWatched);
        });
      });
      libraryGrid.querySelectorAll('[data-remove-lib]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          removeFromLibrary(btn.dataset.removeLib);
        });
      });
    }

    function toggleWatched(vidId) {
      const item = savedItems.find(x => x.id === vidId);
      if (!item) return;
      item.watched = !item.watched;
      persistLibrary(true);
      renderLibrary();
      if (activePlayerId === vidId) syncPlayerControls(item);
      showToast(item.watched ? '✓ Marked as Watched!' : 'Marked as To Watch.');
    }

    function removeFromLibrary(vidId) {
      const item = savedItems.find(x => x.id === vidId);
      if (!item) return;
      savedItems = savedItems.filter(x => x.id !== vidId);
      persistLibrary(true);
      if (activePlayerId === vidId) closeModals();
      renderLibrary();
      showToast(`Removed "${item.title}" from Library.`);
    }

    function syncPlayerControls(item) {
      const watchBtn = document.getElementById('btnLibPlayerWatched');
      if (watchBtn) {
        watchBtn.classList.toggle('is-active', Boolean(item.watched));
        watchBtn.textContent = item.watched ? '✓ Watched (Undo)' : '○ Mark Watched';
      }
      const plSelect = document.getElementById('libPlayerPlaylistSelect');
      if (plSelect) {
        const targetPl = item.playlist || DEFAULT_PLAYLIST;
        if (!Array.from(plSelect.options).some(o => o.value === targetPl)) {
          const opt = document.createElement('option');
          opt.value = targetPl;
          opt.textContent = `🗂️ ${targetPl}`;
          plSelect.appendChild(opt);
        }
        plSelect.value = targetPl;
      }
      const noteInp = document.getElementById('libPlayerNoteInput');
      if (noteInp) noteInp.value = item.personalNote || '';
    }

    function openLibPlayer(vidId) {
      const item = savedItems.find(x => x.id === vidId);
      if (!item) return;
      activePlayerId = vidId;
      const parsed = parseVideoUrl(item.url);
      const thumbUrl = resolveVideoThumbnail(item);
      const fallbackPoster = createPosterSvgUri({ title: item.title, creator: item.creator, topic: item.topic, platform: parsed.platform });

      document.getElementById('libPlayerBadges').innerHTML = `
        <span class="sv-row-badge sv-badge-tech">${escapeHtml(parsed.platform)}</span>
        <span class="sv-row-badge sv-badge-rise">${escapeHtml(item.topic || 'Study')}</span>
        ${item.semester && item.semester !== 'all' ? `<span class="sv-row-badge sv-badge-sem">Sem ${escapeHtml(item.semester)}</span>` : ''}
      `;
      document.getElementById('libPlayerTitle').textContent = item.title;
      document.getElementById('libPlayerMeta').textContent = `${item.creator} · Playlist: ${item.playlist || DEFAULT_PLAYLIST}`;
      document.getElementById('libPlayerDesc').textContent = item.desc || 'Watch & save notes inside your personal library.';

      const stage = document.getElementById('libPlayerStageHost');
      if (stage) {
        if (parsed.embedUrl) {
          stage.innerHTML = `<iframe src="${escapeHtml(parsed.embedUrl)}" title="${escapeHtml(item.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
        } else {
          const img = document.createElement('img');
          img.src = thumbUrl;
          img.alt = item.title;
          img.addEventListener('error', () => { img.src = fallbackPoster; }, { once: true });
          stage.innerHTML = '';
          stage.appendChild(img);
        }
      }

      const extBtn = document.getElementById('btnLibPlayerExternal');
      if (extBtn) {
        const cleanExt = safeUrl(item.url);
        if (cleanExt) {
          extBtn.href = cleanExt;
          extBtn.classList.remove('hidden');
        } else {
          extBtn.removeAttribute('href');
          extBtn.classList.add('hidden');
        }
      }

      document.getElementById('libPlayerPlaylistSelect').onchange = (e) => {
        item.playlist = e.target.value || DEFAULT_PLAYLIST;
        document.getElementById('libPlayerMeta').textContent = `${item.creator} · Playlist: ${item.playlist}`;
        persistLibrary(true);
        renderLibrary();
        showToast(`Moved to "${item.playlist}"`);
      };

      document.getElementById('btnLibSaveNote').onclick = () => {
        item.personalNote = document.getElementById('libPlayerNoteInput')?.value.trim() || '';
        persistLibrary(true);
        renderLibrary();
        showToast('✓ Study note saved!');
      };

      document.getElementById('btnLibPlayerWatched').onclick = () => toggleWatched(item.id);
      document.getElementById('btnLibPlayerRemove').onclick = () => removeFromLibrary(item.id);
      document.getElementById('btnLibPlayerShare').onclick = () => {
        const shareUrl = `${window.location.origin}/suggestions.html?video=${encodeURIComponent(item.id)}`;
        navigator.clipboard?.writeText(shareUrl)
          .then(() => showToast('✓ Video link copied!'))
          .catch(() => window.prompt('Share video link:', shareUrl));
      };

      syncPlayerControls(item);
      playerModal?.classList.add('active');
    }

    // Filters & View Toggles
    document.querySelectorAll('.lib-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        statusFilter = btn.dataset.status || 'all';
        document.querySelectorAll('.lib-tab-btn').forEach(b => b.classList.toggle('active', b === btn));
        renderLibrary();
      });
    });

    document.getElementById('btnShareLibPlaylist')?.addEventListener('click', () => {
      const targetList = playlistFilter === 'all'
        ? savedItems
        : savedItems.filter(v => (v.playlist || DEFAULT_PLAYLIST) === playlistFilter);
      if (targetList.length === 0) {
        showToast('No saved videos in this playlist to share yet.');
        return;
      }
      const plName = playlistFilter === 'all' ? `${userProfile.name}'s RISE Study Pack` : playlistFilter;
      const encoded = encodeShareablePlaylistPayload(plName, targetList);
      const shareUrl = `${window.location.origin}/suggestions.html?import_playlist=${encodeURIComponent(encoded)}`;
      navigator.clipboard?.writeText(shareUrl)
        .then(() => showToast(`🔗 Shareable playlist link copied for "${plName}" (${targetList.length} videos)!`))
        .catch(() => window.prompt('Share Playlist Link:', shareUrl));
    });

    document.getElementById('libSearchInput')?.addEventListener('input', (e) => {
      searchQuery = e.target.value.trim().toLowerCase();
      renderLibrary();
    });
    document.getElementById('libFilterCategory')?.addEventListener('change', (e) => {
      categoryFilter = e.target.value || 'all';
      renderLibrary();
    });
    document.getElementById('libFilterSemester')?.addEventListener('change', (e) => {
      semesterFilter = e.target.value || 'all';
      renderLibrary();
    });
    document.getElementById('libSortSelect')?.addEventListener('change', (e) => {
      sortMode = e.target.value || 'recent';
      renderLibrary();
    });

    document.getElementById('btnViewGrid')?.addEventListener('click', () => {
      viewMode = 'grid';
      document.getElementById('btnViewGrid')?.classList.add('active');
      document.getElementById('btnViewList')?.classList.remove('active');
      renderLibrary();
    });
    document.getElementById('btnViewList')?.addEventListener('click', () => {
      viewMode = 'list';
      document.getElementById('btnViewList')?.classList.add('active');
      document.getElementById('btnViewGrid')?.classList.remove('active');
      renderLibrary();
    });

    document.getElementById('btnResetLibFilters')?.addEventListener('click', () => {
      statusFilter = 'all';
      playlistFilter = 'all';
      categoryFilter = 'all';
      semesterFilter = 'all';
      searchQuery = '';
      const sInp = document.getElementById('libSearchInput');
      if (sInp) sInp.value = '';
      document.getElementById('libFilterCategory').value = 'all';
      document.getElementById('libFilterSemester').value = 'all';
      document.querySelectorAll('.lib-tab-btn').forEach(b => b.classList.toggle('active', b.dataset.status === 'all'));
      document.querySelectorAll('#libPlaylistPills .lib-pl-pill').forEach(b => b.classList.toggle('active', b.dataset.playlist === 'all'));
      renderLibrary();
    });

    // Modals & Add-to-Library Auto-Detection
    function closeModals() {
      addModal?.classList.remove('active');
      if (playerModal) {
        playerModal.classList.remove('active');
        const stage = document.getElementById('libPlayerStageHost');
        if (stage) stage.innerHTML = '';
      }
      activePlayerId = null;
    }

    [addModal, playerModal].forEach(ov => {
      ov?.addEventListener('click', (e) => { if (e.target === ov) closeModals(); });
    });
    document.getElementById('btnCloseLibAdd')?.addEventListener('click', closeModals);
    document.getElementById('btnCancelLibAdd')?.addEventListener('click', closeModals);
    document.getElementById('btnCloseLibPlayer')?.addEventListener('click', closeModals);

    let detectSeq = 0;
    let detectTimer = null;
    let lastCanonical = '';

    function refreshAddPreview() {
      const urlVal = document.getElementById('inputLibUrl')?.value || '';
      const titleVal = document.getElementById('inputLibTitle')?.value.trim() || 'Video Title Preview';
      const creatorVal = document.getElementById('inputLibCreator')?.value.trim() || 'Channel';
      const topicVal = document.getElementById('inputLibTopic')?.value || 'Topic';
      const customUrl = document.getElementById('inputLibThumbUrl')?.value || '';

      const parsed = parseVideoUrl(urlVal);
      const badge = document.getElementById('libDetectedBadge');
      if (badge && !badge.textContent.includes('Auto-Detected') && !badge.textContent.includes('Detecting')) {
        badge.textContent = parsed.valid ? `✓ ${parsed.platform}` : (urlVal.trim() ? 'Check URL' : 'Paste URL');
      }

      const img = document.getElementById('libThumbPreviewImg');
      const fb = createPosterSvgUri({ title: titleVal, creator: creatorVal, topic: topicVal, platform: parsed.platform });
      const resolved = resolveVideoThumbnail({
        url: urlVal,
        title: titleVal,
        creator: creatorVal,
        topic: topicVal,
        customThumbBase64,
        customThumbUrl: customUrl
      });
      if (img) {
        img.onerror = () => { img.src = fb; };
        img.src = resolved;
      }
      document.getElementById('libPreviewCorner').textContent = parsed.platform;
      document.getElementById('libPreviewTitle').textContent = titleVal;
      document.getElementById('libPreviewMeta').textContent = `${creatorVal} · ${topicVal}`;
    }

    async function runAddAutoDetect(force = false) {
      const urlVal = document.getElementById('inputLibUrl')?.value.trim() || '';
      const parsed = parseVideoUrl(urlVal);
      const badge = document.getElementById('libDetectedBadge');
      const hint = document.getElementById('libDetectHint');
      const retry = document.getElementById('btnLibRetryDetect');

      if (!parsed.valid) {
        lastCanonical = '';
        retry?.classList.add('hidden');
        if (hint) hint.textContent = 'Paste a YouTube or Vimeo link — Title, Channel, Topic & Thumbnail auto-fill.';
        return;
      }
      retry?.classList.remove('hidden');
      const key = parsed.videoId ? `${parsed.platform}:${parsed.videoId}` : safeUrl(urlVal);
      if (!force && key === lastCanonical) return;
      lastCanonical = key;

      const seq = ++detectSeq;
      if (badge) badge.textContent = `⏳ Detecting ${parsed.platform}...`;
      const meta = await fetchVideoOEmbedMetadata(urlVal);
      if (seq !== detectSeq) return;

      if (meta && (meta.title || meta.creator)) {
        const tEl = document.getElementById('inputLibTitle');
        const cEl = document.getElementById('inputLibCreator');
        if (tEl && meta.title && (force || !tEl.value.trim() || tEl.dataset.autoFilled === '1')) {
          tEl.value = meta.title;
          tEl.dataset.autoFilled = '1';
          document.getElementById('tagLibAutoTitle')?.classList.remove('hidden');
        }
        if (cEl && meta.creator && (force || !cEl.value.trim() || cEl.dataset.autoFilled === '1')) {
          cEl.value = meta.creator;
          cEl.dataset.autoFilled = '1';
          document.getElementById('tagLibAutoCreator')?.classList.remove('hidden');
        }
        const tax = inferVideoTaxonomy({ title: meta.title, creator: meta.creator, url: urlVal });
        if (tax.topic) {
          document.getElementById('inputLibTopic').value = tax.topic;
          document.getElementById('tagLibAutoTopic')?.classList.remove('hidden');
        }
        if (tax.semester) document.getElementById('inputLibSemester').value = tax.semester;
        if (tax.suggestedCategory) document.getElementById('inputLibCategory').value = tax.suggestedCategory;
        if (badge) badge.textContent = `✓ ${parsed.platform} · Auto-Detected`;
        if (hint) hint.textContent = `✓ Auto-detected "${meta.title}" by ${meta.creator || parsed.platform}.`;
        refreshAddPreview();
      } else {
        if (badge) badge.textContent = `✓ ${parsed.platform}`;
      }
    }

    function openAddModal() {
      lastCanonical = '';
      ['tagLibAutoTitle', 'tagLibAutoCreator', 'tagLibAutoTopic', 'btnLibRetryDetect'].forEach(id => {
        document.getElementById(id)?.classList.add('hidden');
      });
      refreshAddPreview();
      addModal?.classList.add('active');
    }

    document.getElementById('btnLibAddVideo')?.addEventListener('click', openAddModal);
    document.getElementById('btnEmptyAddVideo')?.addEventListener('click', openAddModal);

    document.getElementById('inputLibUrl')?.addEventListener('input', () => {
      refreshAddPreview();
      clearTimeout(detectTimer);
      detectTimer = setTimeout(() => runAddAutoDetect(false), 320);
    });
    document.getElementById('inputLibUrl')?.addEventListener('paste', () => {
      clearTimeout(detectTimer);
      detectTimer = setTimeout(() => runAddAutoDetect(true), 80);
    });
    document.getElementById('btnLibRetryDetect')?.addEventListener('click', () => runAddAutoDetect(true));

    ['inputLibTitle', 'inputLibCreator', 'inputLibTopic', 'inputLibThumbUrl'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', (ev) => {
        if (ev.isTrusted && ev.target.dataset) ev.target.dataset.autoFilled = '0';
        refreshAddPreview();
      });
      document.getElementById(id)?.addEventListener('change', refreshAddPreview);
    });

    document.getElementById('inputLibThumbFile')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        customThumbBase64 = await compressThumbImage(file);
        document.getElementById('btnResetLibThumb')?.classList.remove('hidden');
        refreshAddPreview();
      } catch {
        showToast('Could not read thumbnail image.');
      }
    });
    document.getElementById('btnResetLibThumb')?.addEventListener('click', () => {
      customThumbBase64 = '';
      const inp = document.getElementById('inputLibThumbFile');
      if (inp) inp.value = '';
      document.getElementById('btnResetLibThumb')?.classList.add('hidden');
      refreshAddPreview();
    });

    formAdd?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const rawUrl = document.getElementById('inputLibUrl').value.trim();
      const parsed = parseVideoUrl(rawUrl);
      if (!parsed.valid) {
        showToast('Please enter a valid video URL (https://youtube.com/... or https://...).');
        return;
      }

      const item = normalizeLibraryItem({
        id: 'lib_vid_' + Date.now(),
        url: safeUrl(rawUrl),
        title: document.getElementById('inputLibTitle').value.trim(),
        creator: document.getElementById('inputLibCreator').value.trim(),
        suggestedBy: userProfile.name,
        category: document.getElementById('inputLibCategory').value || 'rise_suggested',
        semester: document.getElementById('inputLibSemester').value || 'all',
        topic: document.getElementById('inputLibTopic').value || 'Study',
        desc: '',
        customThumbUrl: safeUrl(document.getElementById('inputLibThumbUrl').value),
        customThumbBase64: customThumbBase64 || '',
        createdAt: new Date().toISOString(),
        savedAt: new Date().toISOString(),
        playlist: document.getElementById('inputLibPlaylist').value || DEFAULT_PLAYLIST,
        watched: false,
        personalNote: document.getElementById('inputLibNote').value.trim()
      });

      savedItems.unshift(item);
      await persistLibrary(true);
      formAdd.reset();
      customThumbBase64 = '';
      document.getElementById('btnResetLibThumb')?.classList.add('hidden');
      closeModals();
      renderLibrary();
      showToast(`✓ Saved "${item.title}" to ${item.playlist}!`);
    });

    // Hydrate from local storage immediately
    hydrateLibraryFromStorage([]);
    renderLibrary();

    // Also pull Firestore suggested_videos so any remote saved IDs missing local cache resolve cleanly
    getDocs(query(collection(db, 'suggested_videos'), orderBy('createdAt', 'desc')))
      .then((snap) => {
        const storedIds = new Set(readJsonStore(STORAGE_KEYS.SAVED, []));
        let updated = false;
        snap.forEach(d => {
          const data = { id: d.id, ...d.data() };
          catalogMap.set(d.id, data);
          if (storedIds.has(d.id) && !savedItems.some(x => x.id === d.id)) {
            const norm = normalizeLibraryItem(data);
            if (norm) {
              savedItems.push(norm);
              updated = true;
            }
          }
        });
        if (updated) {
          persistLibrary(false);
          renderLibrary();
        }
      })
      .catch(() => {});

    // Zero-blink Auth Sync & User Saved Videos Sync
    onAuthStateChanged(auth, async (user) => {
      currentUser = user;
      if (user) {
        localStorage.setItem('rise_is_logged_in', '1');
        userProfile.uid = user.uid;
        try {
          const uSnap = await getDoc(doc(db, 'users', user.uid));
          if (uSnap.exists()) {
            const d = uSnap.data();
            userProfile.name = d.name || user.displayName || userProfile.name;
            localStorage.setItem('studentName', userProfile.name);
            if (Array.isArray(d.savedVideos) && d.savedVideos.length > 0) {
              hydrateLibraryFromStorage(d.savedVideos);
              renderLibrary();
            }
          }
        } catch {}
      } else {
        localStorage.removeItem('rise_is_logged_in');
      }
    });
  });
}
