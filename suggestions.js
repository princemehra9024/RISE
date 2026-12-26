// suggestions.js — Community Suggestions (RISE Picks, Tech Videos, Semester Videos)
// 3 left-to-right scrollable rows, semester filter button, uploadable links & visible thumbnails

import { db, auth } from './firebase-config.js';
import {
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  doc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  setDoc,
  arrayUnion,
  arrayRemove
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  STORAGE_KEYS,
  SEED_VIDEOS,
  SEED_PLAYLISTS,
  getEntityLikes,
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
  encodeShareablePlaylistPayload,
  decodeShareablePlaylistPayload
} from './video-utils.js';

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    let currentUser = null;
    let userProfile = {
      uid: getLocalUid(),
      name: localStorage.getItem('studentName') || 'RISE Scholar',
      semester: String(localStorage.getItem('studentSemester') || '1')
    };

    let allVideos = [];
    let allPlaylists = [];
    let videoRankMap = new Map();
    let remoteLoaded = false;
    let remoteVideos = [];
    let remotePlaylists = [];
    let savedIds = new Set(readJsonStore(STORAGE_KEYS.SAVED, []));
    let localLikesSet = new Set(readJsonStore(STORAGE_KEYS.LIKED, []));
    let localLikedPlaylistsSet = new Set(readJsonStore(STORAGE_KEYS.LIKED_PLAYLISTS, []));
    let localLikeCountsMap = readJsonStore('rise_video_like_counts_v1', {});

    let searchQuery = '';
    let savedOnlyFilter = false;
    let likedOnlyFilter = false;
    let sortMode = 'top_rated'; // 'top_rated' (highest likes first) | 'newest'
    let queueTabMode = 'playlists'; // 'playlists' (All Playlists shown in boxed panel) | 'top_rated'
    let selectedQueuePlaylistId = null;
    let selectedSemester = 'all';
    let selectedTechTopic = 'all';
    let activeTrackTab = 'all';
    let isGridLayout = false;
    let uploadedCustomThumbBase64 = '';
    let activePlayerVideoId = null;
    let spotlightVideoId = null;
    let spotlightPlayingInline = false;

    // Playlist builder & theater state
    let pickedPlaylistVideoIds = new Set();
    let activeTheaterPlaylist = null;
    let activeTheaterEpIdx = 0;

    // Elements
    const trackPlaylists = document.getElementById('trackPlaylists');
    const trackRise = document.getElementById('trackRiseSuggested');
    const trackTech = document.getElementById('trackTechVideos');
    const trackSem = document.getElementById('trackSemesterVideos');
    const uploadModal = document.getElementById('uploadVideoModalOverlay');
    const createPlaylistModal = document.getElementById('createPlaylistModalOverlay');
    const playerModal = document.getElementById('videoPlayerModalOverlay');
    const playlistModal = document.getElementById('playlistPlayerModalOverlay');
    const formUpload = document.getElementById('formUploadVideo');
    const formCreatePlaylist = document.getElementById('formCreatePlaylist');
    const cloudBanner = document.getElementById('svCloudRulesBanner');

    function showToast(msg) {
      const el = document.getElementById('svToast');
      if (!el) return;
      el.textContent = msg;
      el.classList.remove('hidden');
      clearTimeout(showToast._t);
      showToast._t = setTimeout(() => el.classList.add('hidden'), 3400);
    }

    // Theme Toggle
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

    // Friendly Cloud Sync Banner (no developer rule snippets exposed)
    let bannerDismissed = false;
    function showRulesBannerIfNeeded(err) {
      if (bannerDismissed || !err) return;
      const msgEl = document.getElementById('svSyncNoticeText');
      if (msgEl) {
        msgEl.textContent = currentUser
          ? "Couldn't sync community videos right now. Changes are saved safely on this device."
          : 'Sign in with your campus account to sync videos across devices — saved on this device for now.';
      }
      cloudBanner?.classList.remove('hidden');
    }
    document.getElementById('btnDismissVideoBanner')?.addEventListener('click', () => {
      bannerDismissed = true;
      cloudBanner?.classList.add('hidden');
    });
    document.getElementById('btnRetryVideoSync')?.addEventListener('click', async () => {
      const btn = document.getElementById('btnRetryVideoSync');
      if (btn) { btn.disabled = true; btn.textContent = 'Retrying...'; }
      try {
        const [vSnap, pSnap] = await Promise.all([
          getDocs(query(collection(db, 'suggested_videos'), orderBy('createdAt', 'desc'))),
          getDocs(query(collection(db, 'suggested_playlists'), orderBy('createdAt', 'desc')))
        ]);
        remoteLoaded = true;
        remoteVideos = [];
        vSnap.forEach(d => remoteVideos.push({ id: d.id, ...d.data() }));
        remotePlaylists = [];
        pSnap.forEach(d => remotePlaylists.push({ id: d.id, ...d.data() }));
        cloudBanner?.classList.add('hidden');
        mergeVideos();
        mergePlaylists();
        showToast('✓ Community videos synced!');
      } catch (err) {
        showRulesBannerIfNeeded(err);
        showToast('Cloud sync still unavailable — keeping local saves.');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Retry Sync'; }
      }
    });

    function activeUid() {
      return currentUser?.uid || userProfile.uid;
    }

    // Left-to-Right Horizontal Row Arrows
    document.querySelectorAll('[data-scroll-row]').forEach(btn => {
      btn.addEventListener('click', () => {
        const track = document.getElementById(btn.dataset.scrollRow);
        if (!track) return;
        const dir = Number(btn.dataset.dir) || 1;
        track.scrollBy({ left: dir * 640, behavior: 'smooth' });
      });
    });

    // Semester Filter Button & Pills in Row 3
    const semSelectEl = document.getElementById('semFilterSelect');
    const applySemesterFilter = (semVal) => {
      selectedSemester = String(semVal || 'all');
      if (semSelectEl) semSelectEl.value = selectedSemester;
      document.querySelectorAll('#semFilterPills .sv-sem-pill').forEach(p => {
        p.classList.toggle('active', p.dataset.sem === selectedSemester);
      });
      renderAllRows();
    };

    document.getElementById('btnApplySemFilter')?.addEventListener('click', () => {
      applySemesterFilter(semSelectEl?.value || 'all');
    });
    semSelectEl?.addEventListener('change', () => applySemesterFilter(semSelectEl.value));
    document.querySelectorAll('#semFilterPills .sv-sem-pill').forEach(pill => {
      pill.addEventListener('click', () => applySemesterFilter(pill.dataset.sem));
    });

    // Search, Liked, Saved & Sort Controls
    function syncFilterChips() {
      document.getElementById('btnFilterAllVideos')?.classList.toggle('active', !savedOnlyFilter && !likedOnlyFilter);
      document.getElementById('btnFilterSavedVideos')?.classList.toggle('active', savedOnlyFilter);
      document.getElementById('btnFilterLikedVideos')?.classList.toggle('active', likedOnlyFilter);
    }

    document.getElementById('svSearchInput')?.addEventListener('input', (e) => {
      searchQuery = e.target.value.trim().toLowerCase();
      renderAllRows();
    });
    document.getElementById('btnFilterAllVideos')?.addEventListener('click', () => {
      savedOnlyFilter = false;
      likedOnlyFilter = false;
      syncFilterChips();
      renderAllRows();
    });
    document.getElementById('btnFilterLikedVideos')?.addEventListener('click', () => {
      likedOnlyFilter = !likedOnlyFilter;
      savedOnlyFilter = false;
      syncFilterChips();
      renderAllRows();
    });
    document.getElementById('btnFilterSavedVideos')?.addEventListener('click', () => {
      savedOnlyFilter = !savedOnlyFilter;
      likedOnlyFilter = false;
      syncFilterChips();
      renderAllRows();
    });
    document.getElementById('svSortSelect')?.addEventListener('change', (e) => {
      sortMode = e.target.value || 'top_rated';
      mergeVideos();
      mergePlaylists();
    });

    // Right-Side Panel Tabs (All Playlists <-> Top Rated by Likes)
    document.getElementById('btnQueueTabPlaylists')?.addEventListener('click', () => {
      queueTabMode = 'playlists';
      document.getElementById('btnQueueTabPlaylists')?.classList.add('active');
      document.getElementById('btnQueueTabTopRated')?.classList.remove('active');
      renderSpotlightQueue();
    });
    document.getElementById('btnQueueTabTopRated')?.addEventListener('click', () => {
      queueTabMode = 'top_rated';
      selectedQueuePlaylistId = null;
      document.getElementById('btnQueueTabTopRated')?.classList.add('active');
      document.getElementById('btnQueueTabPlaylists')?.classList.remove('active');
      renderSpotlightQueue();
    });
    document.getElementById('btnQueueBackToPlaylists')?.addEventListener('click', () => {
      selectedQueuePlaylistId = null;
      renderSpotlightQueue();
    });

    // Modal Controls
    function closeModals() {
      uploadModal?.classList.remove('active');
      createPlaylistModal?.classList.remove('active');
      if (playerModal) {
        playerModal.classList.remove('active');
        const host = document.getElementById('playerStageHost');
        if (host) host.innerHTML = ''; // stop active video playback cleanly
      }
      if (playlistModal) {
        playlistModal.classList.remove('active');
        const plHost = document.getElementById('plStageHost');
        if (plHost) plHost.innerHTML = '';
      }
    }

    [uploadModal, createPlaylistModal, playerModal, playlistModal].forEach(ov => {
      ov?.addEventListener('click', (e) => { if (e.target === ov) closeModals(); });
    });
    document.getElementById('btnCloseUploadVideo')?.addEventListener('click', closeModals);
    document.getElementById('btnCancelUploadVideo')?.addEventListener('click', closeModals);
    document.getElementById('btnCloseCreatePlaylist')?.addEventListener('click', closeModals);
    document.getElementById('btnCancelCreatePlaylist')?.addEventListener('click', closeModals);
    document.getElementById('btnClosePlayerModal')?.addEventListener('click', closeModals);
    document.getElementById('btnClosePlaylistModal')?.addEventListener('click', closeModals);

    // Track Tabs, Grid Layout Mode & Tech Topic Filter
    document.querySelectorAll('#svTrackTabs .sv-track-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        activeTrackTab = tab.dataset.trackTab || 'all';
        document.querySelectorAll('#svTrackTabs .sv-track-tab').forEach(b => b.classList.toggle('active', b === tab));
        const map = {
          sectionPlaylists: activeTrackTab === 'all' || activeTrackTab === 'playlists',
          sectionRise: activeTrackTab === 'all' || activeTrackTab === 'rise',
          sectionTech: activeTrackTab === 'all' || activeTrackTab === 'tech',
          sectionSem: activeTrackTab === 'all' || activeTrackTab === 'semester'
        };
        Object.entries(map).forEach(([id, show]) => {
          document.getElementById(id)?.classList.toggle('hidden', !show);
        });
      });
    });

    document.getElementById('btnToggleLayoutMode')?.addEventListener('click', () => {
      isGridLayout = !isGridLayout;
      const btn = document.getElementById('btnToggleLayoutMode');
      if (btn) {
        btn.classList.toggle('active', isGridLayout);
        btn.textContent = isGridLayout ? '⇄ Carousel View' : '⊞ Grid Layout';
      }
      [trackPlaylists, trackRise, trackTech, trackSem].forEach(el => {
        el?.classList.toggle('is-grid-mode', isGridLayout);
      });
    });

    document.querySelectorAll('#techTopicPills [data-tech-topic]').forEach(pill => {
      pill.addEventListener('click', () => {
        selectedTechTopic = pill.dataset.techTopic || 'all';
        document.querySelectorAll('#techTopicPills [data-tech-topic]').forEach(p => p.classList.toggle('active', p === pill));
        renderAllRows();
      });
    });

    // ===== AUTO-DETECT VIDEO TITLE, CHANNEL, TOPIC & THUMBNAIL FROM URL =====
    let detectSeq = 0;
    let detectDebounceTimer = null;
    let lastFetchedCanonical = '';
    let userLockedRowCategory = false;

    function setAutoTag(id, visible) {
      document.getElementById(id)?.classList.toggle('hidden', !visible);
    }

    async function runVideoMetadataDetection(force = false) {
      const urlVal = document.getElementById('inputVideoUrl')?.value.trim() || '';
      const parsed = parseVideoUrl(urlVal);
      const badgeEl = document.getElementById('detectedPlatformBadge');
      const hintEl = document.getElementById('videoDetectHint');
      const retryBtn = document.getElementById('btnRetryAutoDetect');

      if (!parsed.valid) {
        lastFetchedCanonical = '';
        retryBtn?.classList.add('hidden');
        if (hintEl) hintEl.textContent = 'Paste a YouTube or Vimeo link — Title, Channel Name, Topic & Thumbnail auto-fill automatically.';
        return;
      }

      retryBtn?.classList.remove('hidden');
      const canonicalKey = parsed.videoId ? `${parsed.platform}:${parsed.videoId}` : safeUrl(urlVal);
      if (!force && canonicalKey === lastFetchedCanonical) return;
      lastFetchedCanonical = canonicalKey;

      const seq = ++detectSeq;
      if (badgeEl) badgeEl.textContent = `⏳ Detecting ${parsed.platform}...`;
      if (hintEl) hintEl.textContent = 'Fetching real video title, channel name & topic automatically...';

      const meta = await fetchVideoOEmbedMetadata(urlVal);
      if (seq !== detectSeq) return;

      if (meta && (meta.title || meta.creator)) {
        const titleEl = document.getElementById('inputVideoTitle');
        const creatorEl = document.getElementById('inputVideoCreator');
        const descEl = document.getElementById('inputVideoDesc');

        if (titleEl && meta.title && (force || !titleEl.value.trim() || titleEl.dataset.autoFilled === '1')) {
          titleEl.value = meta.title;
          titleEl.dataset.autoFilled = '1';
          setAutoTag('tagAutoTitle', true);
        }
        if (creatorEl && meta.creator && (force || !creatorEl.value.trim() || creatorEl.dataset.autoFilled === '1')) {
          creatorEl.value = meta.creator;
          creatorEl.dataset.autoFilled = '1';
          setAutoTag('tagAutoCreator', true);
        }

        const taxonomy = inferVideoTaxonomy({ title: meta.title, creator: meta.creator, url: urlVal });
        if (taxonomy.topic) {
          document.getElementById('inputVideoTopic').value = taxonomy.topic;
          setAutoTag('tagAutoTopic', true);
        }
        if (taxonomy.semester) {
          document.getElementById('inputVideoSemester').value = taxonomy.semester;
        }
        if (!userLockedRowCategory && taxonomy.suggestedCategory) {
          document.getElementById('inputVideoCategory').value = taxonomy.suggestedCategory;
        }
        if (descEl && !descEl.value.trim() && meta.creator) {
          descEl.value = `${parsed.platform} lecture by ${meta.creator}.`;
        }
        if (meta.thumbnailUrl && !document.getElementById('inputCustomThumbUrl').value.trim() && !parsed.autoThumb) {
          document.getElementById('inputCustomThumbUrl').value = meta.thumbnailUrl;
        }

        if (badgeEl) badgeEl.textContent = `✓ ${parsed.platform} · Auto-Detected`;
        if (hintEl) hintEl.textContent = `✓ Detected "${meta.title}" by ${meta.creator || parsed.platform}. Review fields and click Publish!`;
        refreshUploadPreview();
      } else {
        if (badgeEl) badgeEl.textContent = `✓ ${parsed.platform}`;
        if (hintEl) hintEl.textContent = 'Link recognized & thumbnail ready. Enter or edit the Video Title & Channel below.';
      }
    }

    // ===== LIVE VISIBLE THUMBNAIL PREVIEW IN UPLOAD MODAL =====
    function refreshUploadPreview() {
      const urlVal = document.getElementById('inputVideoUrl')?.value || '';
      const titleVal = document.getElementById('inputVideoTitle')?.value.trim() || 'Video Title Preview';
      const creatorVal = document.getElementById('inputVideoCreator')?.value.trim() || 'Channel';
      const topicVal = document.getElementById('inputVideoTopic')?.value || 'Topic';
      const customThumbUrl = document.getElementById('inputCustomThumbUrl')?.value || '';

      const parsed = parseVideoUrl(urlVal);
      const badgeEl = document.getElementById('detectedPlatformBadge');
      if (badgeEl && !badgeEl.textContent.includes('Auto-Detected') && !badgeEl.textContent.includes('Detecting')) {
        badgeEl.textContent = parsed.valid ? `✓ ${parsed.platform}` : (urlVal.trim() ? 'Check URL' : 'Paste URL');
      }

      const previewImg = document.getElementById('uploadThumbPreviewImg');
      const fallbackPoster = createPosterSvgUri({ title: titleVal, creator: creatorVal, topic: topicVal, platform: parsed.platform });
      const resolved = resolveVideoThumbnail({
        url: urlVal,
        title: titleVal,
        creator: creatorVal,
        topic: topicVal,
        customThumbBase64: uploadedCustomThumbBase64,
        customThumbUrl
      });

      if (previewImg) {
        previewImg.onerror = () => { previewImg.src = fallbackPoster; };
        previewImg.src = resolved;
      }

      document.getElementById('previewCornerTag').textContent = parsed.platform;
      document.getElementById('previewThumbTitle').textContent = titleVal;
      document.getElementById('previewThumbMeta').textContent = `${creatorVal} · ${topicVal}`;
    }

    function openUploadModal(presetCategory = null) {
      userLockedRowCategory = Boolean(presetCategory);
      lastFetchedCanonical = '';
      setAutoTag('tagAutoTitle', false);
      setAutoTag('tagAutoCreator', false);
      setAutoTag('tagAutoTopic', false);

      const catEl = document.getElementById('inputVideoCategory');
      const semEl = document.getElementById('inputVideoSemester');
      const suggEl = document.getElementById('inputSuggestedBy');
      const targetCat = presetCategory || 'rise_suggested';
      if (catEl) catEl.value = targetCat;
      if (semEl) semEl.value = targetCat === 'semester_videos' && selectedSemester !== 'all' ? selectedSemester : 'all';
      if (suggEl && !suggEl.value.trim()) suggEl.value = userProfile.name || '';
      refreshUploadPreview();
      uploadModal?.classList.add('active');
    }

    document.getElementById('btnHeroUploadVideo')?.addEventListener('click', () => openUploadModal(null));
    document.querySelectorAll('[data-add-cat]').forEach(btn => {
      btn.addEventListener('click', () => openUploadModal(btn.dataset.addCat));
    });

    document.getElementById('inputVideoCategory')?.addEventListener('change', () => {
      userLockedRowCategory = true;
    });

    document.getElementById('inputVideoUrl')?.addEventListener('input', () => {
      refreshUploadPreview();
      clearTimeout(detectDebounceTimer);
      detectDebounceTimer = setTimeout(() => runVideoMetadataDetection(false), 320);
    });
    document.getElementById('inputVideoUrl')?.addEventListener('paste', () => {
      clearTimeout(detectDebounceTimer);
      detectDebounceTimer = setTimeout(() => runVideoMetadataDetection(true), 80);
    });
    document.getElementById('btnRetryAutoDetect')?.addEventListener('click', () => runVideoMetadataDetection(true));

    ['inputVideoTitle', 'inputVideoCreator', 'inputVideoTopic', 'inputCustomThumbUrl'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', (ev) => {
        if (ev.isTrusted && ev.target.dataset) ev.target.dataset.autoFilled = '0';
        refreshUploadPreview();
      });
      document.getElementById(id)?.addEventListener('change', refreshUploadPreview);
    });

    document.getElementById('inputCustomThumbFile')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        uploadedCustomThumbBase64 = await compressThumbImage(file);
        document.getElementById('btnResetThumbPreview')?.classList.remove('hidden');
        refreshUploadPreview();
      } catch {
        showToast('Could not read thumbnail image.');
      }
    });

    document.getElementById('btnResetThumbPreview')?.addEventListener('click', () => {
      uploadedCustomThumbBase64 = '';
      const inp = document.getElementById('inputCustomThumbFile');
      if (inp) inp.value = '';
      document.getElementById('btnResetThumbPreview')?.classList.add('hidden');
      refreshUploadPreview();
    });

    // Submit New Suggested Video
    formUpload?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('btnPublishVideo');
      if (btn && btn.disabled) return;
      const rawUrl = document.getElementById('inputVideoUrl').value.trim();
      const parsed = parseVideoUrl(rawUrl);
      if (!parsed.valid) {
        showToast('Please enter a valid video URL (https://youtube.com/... or https://...).');
        return;
      }

      if (btn) { btn.disabled = true; btn.textContent = 'Publishing Video...'; }

      const newVideo = {
        url: safeUrl(rawUrl),
        title: document.getElementById('inputVideoTitle').value.trim(),
        creator: document.getElementById('inputVideoCreator').value.trim(),
        suggestedBy: document.getElementById('inputSuggestedBy').value.trim() || userProfile.name,
        category: document.getElementById('inputVideoCategory').value || 'rise_suggested',
        semester: document.getElementById('inputVideoSemester').value || 'all',
        topic: document.getElementById('inputVideoTopic').value || 'Study',
        desc: document.getElementById('inputVideoDesc').value.trim(),
        customThumbUrl: safeUrl(document.getElementById('inputCustomThumbUrl').value),
        customThumbBase64: uploadedCustomThumbBase64 || '',
        creatorUid: activeUid(),
        likedBy: [],
        likesCount: 0,
        createdAt: new Date().toISOString()
      };

      let createdId = 'local_vid_' + Date.now();
      let synced = false;
      try {
        const ref = await addDoc(collection(db, 'suggested_videos'), newVideo);
        createdId = ref.id;
        synced = true;
      } catch (err) {
        console.warn('Firestore suggested_videos fallback:', err);
        showRulesBannerIfNeeded(err);
      }

      const cached = readJsonStore(STORAGE_KEYS.VIDEOS, []);
      writeJsonStore(STORAGE_KEYS.VIDEOS, [{ id: createdId, ...newVideo, _localOwner: true }, ...cached]);

      mergeVideos();

      if (btn) { btn.disabled = false; btn.textContent = 'Publish Video Suggestion ✦'; }
      formUpload.reset();
      lastFetchedCanonical = '';
      ['inputVideoTitle', 'inputVideoCreator'].forEach(fid => {
        const fel = document.getElementById(fid);
        if (fel) fel.dataset.autoFilled = '0';
      });
      setAutoTag('tagAutoTitle', false);
      setAutoTag('tagAutoCreator', false);
      setAutoTag('tagAutoTopic', false);
      document.getElementById('btnRetryAutoDetect')?.classList.add('hidden');
      uploadedCustomThumbBase64 = '';
      document.getElementById('btnResetThumbPreview')?.classList.add('hidden');
      closeModals();
      showToast(synced ? '✓ Video added & visible across campus!' : '✓ Video saved on this device.');
    });

    // ===== RENDER HORIZONTAL CARDS WITH VISIBLE THUMBNAILS =====
    function effectiveLikesCount(v, kind = 'video') {
      const base = getEntityLikes(v);
      const key = `${kind}:${v.id}`;
      if (typeof localLikeCountsMap[key] === 'number') {
        return Math.max(base, localLikeCountsMap[key]);
      }
      return base;
    }

    function isVideoLikedByMe(v) {
      const uid = activeUid();
      return localLikesSet.has(v.id) || (Array.isArray(v.likedBy) && v.likedBy.includes(uid));
    }

    function renderCardHtml(v) {
      const parsed = parseVideoUrl(v.url);
      const thumbUrl = resolveVideoThumbnail(v);
      const fallbackPoster = createPosterSvgUri({ title: v.title, creator: v.creator, topic: v.topic, platform: parsed.platform });
      const semChip = v.semester && v.semester !== 'all' ? `Sem ${escapeHtml(v.semester)}` : 'All Sem';
      const isSaved = savedIds.has(v.id);
      const isLiked = isVideoLikedByMe(v);
      const likeNum = effectiveLikesCount(v, 'video');
      const rank = videoRankMap.get(v.id);
      const rankChip = rank && rank <= 3
        ? `<span class="sv-top-rank-chip">${rank === 1 ? '🔥 #1 Top Rated' : (rank === 2 ? '🏆 #2 Top Liked' : '⭐ #3 Top Liked')}</span>`
        : '';

      return `
        <article class="sv-video-card" data-vid-card="${escapeHtml(v.id)}">
          <div class="sv-thumb-wrap" data-play-vid="${escapeHtml(v.id)}" title="Watch ${escapeHtml(v.title)}">
            <img src="${escapeHtml(thumbUrl)}" alt="${escapeHtml(v.title)} thumbnail" loading="lazy" data-fallback-src="${escapeHtml(fallbackPoster)}">
            <span class="sv-play-badge">▶</span>
            <span class="sv-thumb-corner">${escapeHtml(parsed.platform)}</span>
            <span class="sv-thumb-sem-chip">${semChip}</span>
            <span class="sv-thumb-topic-chip">${escapeHtml(v.topic || 'Video')}</span>
            ${rankChip}
          </div>

          <div class="sv-card-body">
            <h3 class="sv-card-title" data-play-vid="${escapeHtml(v.id)}">${escapeHtml(v.title)}</h3>
            <div class="sv-card-meta">${escapeHtml(v.creator)} · by ${escapeHtml(v.suggestedBy || 'Student')}</div>
            <p class="sv-card-desc">${escapeHtml(v.desc || 'Shared campus study video suggestion.')}</p>

            <div class="sv-card-footer">
              <div class="sv-card-acts">
                <button type="button" class="sv-card-act ${isLiked ? 'is-active' : ''}" data-like-vid="${escapeHtml(v.id)}">👍 ${likeNum}</button>
                <button type="button" class="sv-card-act ${isSaved ? 'is-active' : ''}" data-save-vid="${escapeHtml(v.id)}">${isSaved ? '🔖 Saved' : '🔖 Save'}</button>
              </div>
              <button type="button" class="sv-card-watch-btn" data-play-vid="${escapeHtml(v.id)}">Watch ▶</button>
            </div>
          </div>
        </article>
      `;
    }

    function filterMatchesCommon(v) {
      if (savedOnlyFilter && !savedIds.has(v.id)) return false;
      if (likedOnlyFilter && !isVideoLikedByMe(v)) return false;
      if (searchQuery) {
        const hay = `${v.title} ${v.creator} ${v.topic} ${v.suggestedBy} ${v.desc} Sem ${v.semester}`.toLowerCase();
        if (!hay.includes(searchQuery)) return false;
      }
      return true;
    }

    function renderTrack(hostEl, videos, emptyMsg) {
      if (!hostEl) return;
      if (videos.length === 0) {
        hostEl.innerHTML = `<div class="sv-empty-track">${emptyMsg}</div>`;
        return;
      }
      hostEl.innerHTML = videos.map(renderCardHtml).join('');
      attachSafeFallbackImg(hostEl);

      hostEl.querySelectorAll('[data-play-vid]').forEach(el => {
        el.addEventListener('click', () => openVideoPlayer(el.dataset.playVid));
      });
      hostEl.querySelectorAll('[data-like-vid]').forEach(btn => {
        btn.addEventListener('click', (e) => { e.stopPropagation(); toggleLikeVideo(btn.dataset.likeVid); });
      });
      hostEl.querySelectorAll('[data-save-vid]').forEach(btn => {
        btn.addEventListener('click', (e) => { e.stopPropagation(); toggleSaveVideo(btn.dataset.saveVid); });
      });
    }

    function updateStats() {
      const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
      set('statTotalVideos', allVideos.length);
      set('statTotalPlaylists', allPlaylists.length);
      set('statRisePicks', allVideos.filter(v => v.category === 'rise_suggested').length);
      set('statTechVideos', allVideos.filter(v => v.category === 'tech_videos').length);
      set('statSavedVideos', savedIds.size);
      set('libLinkCount', savedIds.size);
      set('queuePlCount', allPlaylists.length);
      const myLikedCount = allVideos.filter(isVideoLikedByMe).length;
      set('likedFilterCount', myLikedCount);
    }

    // ===== SPOTLIGHT CAMPUS STAGE & ALL PLAYLISTS / TOP RATED QUEUE =====
    function renderSpotlight(videoId = null) {
      const target = (videoId && allVideos.find(v => v.id === videoId))
        || (spotlightVideoId && allVideos.find(v => v.id === spotlightVideoId))
        || allVideos[0];
      if (!target) return;

      if (spotlightVideoId !== target.id) {
        spotlightVideoId = target.id;
        spotlightPlayingInline = false;
      }

      const parsed = parseVideoUrl(target.url);
      const thumbUrl = resolveVideoThumbnail(target);
      const fallbackPoster = createPosterSvgUri({ title: target.title, creator: target.creator, topic: target.topic, platform: parsed.platform });
      const semBadge = target.semester && target.semester !== 'all' ? `<span class="sv-row-badge sv-badge-sem">Sem ${escapeHtml(target.semester)}</span>` : '';
      const rank = videoRankMap.get(target.id);
      const likes = effectiveLikesCount(target, 'video');

      const badgesHost = document.getElementById('spotlightBadges');
      if (badgesHost) {
        badgesHost.innerHTML = `
          <span class="sv-row-badge sv-badge-rise">${rank ? `#${rank} HIGHEST RATED · ${likes} LIKES` : 'SPOTLIGHT STUDIO'}</span>
          <span class="sv-row-badge sv-badge-tech">${escapeHtml(parsed.platform)}</span>
          ${semBadge}
        `;
      }
      document.getElementById('spotlightTitle').textContent = target.title;
      document.getElementById('spotlightMeta').textContent = `${target.creator} · ${target.topic || 'Study'} · Suggested by ${target.suggestedBy || 'RISE'}`;
      document.getElementById('spotlightDesc').textContent = target.desc || 'Watch inline right inside the RISE Campus Studio stage or open full Theater view.';

      const stage = document.getElementById('spotlightStageHost');
      if (stage) {
        if (spotlightPlayingInline && parsed.embedUrl) {
          stage.innerHTML = `<iframe src="${escapeHtml(parsed.embedUrl)}" title="${escapeHtml(target.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
        } else {
          stage.innerHTML = `
            <img src="${escapeHtml(thumbUrl)}" alt="${escapeHtml(target.title)}" data-fallback-src="${escapeHtml(fallbackPoster)}">
            <span class="sv-play-badge">▶</span>
            <span class="sv-thumb-topic-chip">${escapeHtml(target.topic || 'Study')}</span>
          `;
          attachSafeFallbackImg(stage);
          stage.onclick = () => {
            if (parsed.embedUrl) {
              spotlightPlayingInline = true;
              renderSpotlight(target.id);
            } else {
              openVideoPlayer(target.id);
            }
          };
        }
      }

      const inlineBtn = document.getElementById('btnSpotlightPlayInline');
      if (inlineBtn) {
        inlineBtn.textContent = spotlightPlayingInline ? '⛶ Expand Theater' : '▶ Play Inside Stage';
        inlineBtn.onclick = () => {
          if (!spotlightPlayingInline && parsed.embedUrl) {
            spotlightPlayingInline = true;
            renderSpotlight(target.id);
          } else {
            openVideoPlayer(target.id);
          }
        };
      }

      const spotLikeBtn = document.getElementById('btnSpotlightLike');
      if (spotLikeBtn) {
        const liked = isVideoLikedByMe(target);
        spotLikeBtn.classList.toggle('is-active', liked);
        spotLikeBtn.textContent = `👍 ${likes}`;
        spotLikeBtn.onclick = () => toggleLikeVideo(target.id);
      }

      document.getElementById('btnSpotlightTheater').onclick = () => openVideoPlayer(target.id);
      document.getElementById('btnSpotlightShare').onclick = () => copyVideoShareLink(target.id);

      const saveBtn = document.getElementById('btnSpotlightSave');
      if (saveBtn) {
        const isSaved = savedIds.has(target.id);
        saveBtn.classList.toggle('is-active', isSaved);
        saveBtn.textContent = isSaved ? '🔖 Saved' : '🔖 Save';
        saveBtn.onclick = () => toggleSaveVideo(target.id);
      }

      renderSpotlightQueue();
    }

    function renderSpotlightQueue() {
      const host = document.getElementById('spotlightQueueHost');
      const titleEl = document.getElementById('spotlightQueueTitle');
      const backBar = document.getElementById('queuePlaylistBackBar');
      const topActionBtn = document.getElementById('btnOpenActiveQueuePlaylist');
      if (!host) return;

      if (topActionBtn) {
        topActionBtn.onclick = () => openCreatePlaylistModal();
      }

      // MODE 1: All Playlists view (default!) or expanded Playlist episodes
      if (queueTabMode === 'playlists') {
        const selectedPl = selectedQueuePlaylistId ? allPlaylists.find(p => p.id === selectedQueuePlaylistId) : null;

        if (selectedPl) {
          const eps = resolvePlaylistVideos(selectedPl);
          if (titleEl) titleEl.textContent = `🗂️ ${selectedPl.title}`;
          backBar?.classList.remove('hidden');
          const theaterBtn = document.getElementById('btnQueueOpenPlaylistTheater');
          if (theaterBtn) theaterBtn.onclick = () => openPlaylistModal(selectedPl.id);

          host.innerHTML = eps.map((v, i) => {
            const thumbUrl = resolveVideoThumbnail(v);
            const fb = createPosterSvgUri({ title: v.title, creator: v.creator, topic: v.topic });
            const active = v.id === spotlightVideoId;
            const likes = effectiveLikesCount(v, 'video');
            const liked = isVideoLikedByMe(v);
            return `
              <div class="sv-queue-item ${active ? 'is-active' : ''}" data-queue-vid="${escapeHtml(v.id)}">
                <div class="sv-queue-thumb">
                  <img src="${escapeHtml(thumbUrl)}" alt="${escapeHtml(v.title)}" loading="lazy" data-fallback-src="${escapeHtml(fb)}">
                  <span class="sv-queue-rank-badge">#${i + 1}</span>
                </div>
                <div class="sv-queue-info">
                  <strong>${escapeHtml(v.title)}</strong>
                  <span>${escapeHtml(v.creator)} · ${escapeHtml(v.topic || 'Study')}</span>
                  <div class="sv-queue-row-acts">
                    <button type="button" class="sv-queue-like-pill ${liked ? 'is-active' : ''}" data-q-like-vid="${escapeHtml(v.id)}">👍 ${likes}</button>
                  </div>
                </div>
              </div>
            `;
          }).join('');
          attachSafeFallbackImg(host);

          host.querySelectorAll('[data-queue-vid]').forEach(el => {
            el.addEventListener('click', () => {
              spotlightPlayingInline = true;
              renderSpotlight(el.dataset.queueVid);
            });
          });
          host.querySelectorAll('[data-q-like-vid]').forEach(btn => {
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              toggleLikeVideo(btn.dataset.qLikeVid);
            });
          });
          return;
        }

        // Show ALL Playlists cleanly right inside the box
        backBar?.classList.add('hidden');
        if (titleEl) titleEl.textContent = `🗂️ All Study Playlists (${allPlaylists.length})`;
        if (allPlaylists.length === 0) {
          host.innerHTML = '<div class="sv-empty-track">No playlists yet. Click "＋ New Playlist" to create one!</div>';
          return;
        }

        host.innerHTML = allPlaylists.map((pl, idx) => {
          const eps = resolvePlaylistVideos(pl);
          const lead = eps[0];
          const cover = lead ? resolveVideoThumbnail(lead) : createPosterSvgUri({ title: pl.title, creator: pl.creator, topic: pl.topic, platform: 'Playlist' });
          const fb = createPosterSvgUri({ title: pl.title, creator: pl.creator, topic: pl.topic, platform: 'Playlist' });
          const plLikes = effectiveLikesCount(pl, 'playlist');
          const plLiked = localLikedPlaylistsSet.has(pl.id);
          return `
            <div class="sv-queue-item" data-q-open-pl="${escapeHtml(pl.id)}">
              <div class="sv-queue-thumb">
                <img src="${escapeHtml(cover)}" alt="${escapeHtml(pl.title)}" loading="lazy" data-fallback-src="${escapeHtml(fb)}">
                <span class="sv-queue-rank-badge">#${idx + 1}</span>
              </div>
              <div class="sv-queue-info">
                <strong>${escapeHtml(pl.title)}</strong>
                <span>${eps.length} Lesson${eps.length === 1 ? '' : 's'} · ${escapeHtml(pl.topic || 'Study')}</span>
                <div class="sv-queue-row-acts">
                  <button type="button" class="sv-queue-like-pill ${plLiked ? 'is-active' : ''}" data-q-like-pl="${escapeHtml(pl.id)}">👍 ${plLikes}</button>
                  <button type="button" class="sv-queue-share-pill" data-q-share-pl="${escapeHtml(pl.id)}">🔗 Share</button>
                </div>
              </div>
            </div>
          `;
        }).join('');
        attachSafeFallbackImg(host);

        host.querySelectorAll('[data-q-open-pl]').forEach(row => {
          row.addEventListener('click', () => {
            selectedQueuePlaylistId = row.dataset.qOpenPl;
            const pl = allPlaylists.find(x => x.id === selectedQueuePlaylistId);
            const eps = pl ? resolvePlaylistVideos(pl) : [];
            if (eps[0]) {
              spotlightPlayingInline = true;
              renderSpotlight(eps[0].id);
            } else {
              renderSpotlightQueue();
            }
          });
        });
        host.querySelectorAll('[data-q-like-pl]').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleLikePlaylist(btn.dataset.qLikePl);
          });
        });
        host.querySelectorAll('[data-q-share-pl]').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const pl = allPlaylists.find(x => x.id === btn.dataset.qSharePl);
            if (pl) copyPlaylistShareUrl(pl);
          });
        });
        return;
      }

      // MODE 2: Top Rated (Sorted strictly by Highest Likes)
      backBar?.classList.add('hidden');
      if (titleEl) titleEl.textContent = '🔥 Highest Rated by Likes';
      const rankedVideos = [...allVideos]
        .sort((a, b) => effectiveLikesCount(b, 'video') - effectiveLikesCount(a, 'video') || new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
        .slice(0, 8);

      host.innerHTML = rankedVideos.map((v, idx) => {
        const thumbUrl = resolveVideoThumbnail(v);
        const fb = createPosterSvgUri({ title: v.title, creator: v.creator, topic: v.topic });
        const active = v.id === spotlightVideoId;
        const likes = effectiveLikesCount(v, 'video');
        const liked = isVideoLikedByMe(v);
        return `
          <div class="sv-queue-item ${active ? 'is-active' : ''}" data-queue-vid="${escapeHtml(v.id)}">
            <div class="sv-queue-thumb">
              <img src="${escapeHtml(thumbUrl)}" alt="${escapeHtml(v.title)}" loading="lazy" data-fallback-src="${escapeHtml(fb)}">
              <span class="sv-queue-rank-badge">#${idx + 1}</span>
            </div>
            <div class="sv-queue-info">
              <strong>${escapeHtml(v.title)}</strong>
              <span>${escapeHtml(v.creator)} · ${escapeHtml(v.topic || 'Study')}</span>
              <div class="sv-queue-row-acts">
                <button type="button" class="sv-queue-like-pill ${liked ? 'is-active' : ''}" data-q-like-vid="${escapeHtml(v.id)}">👍 ${likes} Likes</button>
              </div>
            </div>
          </div>
        `;
      }).join('');
      attachSafeFallbackImg(host);

      host.querySelectorAll('[data-queue-vid]').forEach(el => {
        el.addEventListener('click', () => {
          spotlightPlayingInline = true;
          renderSpotlight(el.dataset.queueVid);
        });
      });
      host.querySelectorAll('[data-q-like-vid]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleLikeVideo(btn.dataset.qLikeVid);
        });
      });
    }

    // ===== SHAREABLE PLAYLISTS RENDER & BUILDER =====
    function resolvePlaylistVideos(pl) {
      const map = new Map(allVideos.map(v => [v.id, v]));
      const fromIds = Array.isArray(pl.videoIds) ? pl.videoIds.map(id => map.get(id)).filter(Boolean) : [];
      const fromInline = Array.isArray(pl.inlineVideos) ? pl.inlineVideos : [];
      const combined = [...fromIds];
      fromInline.forEach(iv => {
        if (iv?.url && !combined.some(x => x.id === iv.id)) combined.push(iv);
      });
      return combined;
    }

    function buildPlaylistShareUrl(pl) {
      if (pl.isImported || String(pl.id || '').startsWith('local_pl_') || pl._localOwner) {
        const eps = resolvePlaylistVideos(pl);
        const encoded = encodeShareablePlaylistPayload(pl.title, eps);
        return `${window.location.origin}${window.location.pathname}?import_playlist=${encodeURIComponent(encoded)}`;
      }
      return `${window.location.origin}${window.location.pathname}?playlist=${encodeURIComponent(pl.id)}`;
    }

    function copyPlaylistShareUrl(pl) {
      const url = buildPlaylistShareUrl(pl);
      navigator.clipboard?.writeText(url)
        .then(() => showToast(`🔗 Shareable playlist link copied for "${pl.title}"!`))
        .catch(() => window.prompt('Share Playlist Link:', url));
    }

    async function saveEntirePlaylistToLibrary(pl) {
      const vids = resolvePlaylistVideos(pl);
      if (vids.length === 0) return;
      let items = readJsonStore(STORAGE_KEYS.SAVED_ITEMS, []);
      if (!Array.isArray(items)) items = [];

      vids.forEach(v => {
        savedIds.add(v.id);
        const existing = items.find(x => x.id === v.id);
        if (existing) {
          existing.playlist = pl.title;
        } else {
          items.unshift({
            id: v.id,
            url: safeUrl(v.url || '') || '',
            title: v.title || 'Playlist Lesson',
            creator: v.creator || 'Creator',
            suggestedBy: pl.creator || v.suggestedBy || 'Playlist',
            category: v.category || 'rise_suggested',
            semester: String(pl.semester || v.semester || 'all'),
            topic: v.topic || pl.topic || 'Study',
            desc: v.desc || '',
            customThumbUrl: safeUrl(v.customThumbUrl || ''),
            customThumbBase64: v.customThumbBase64 || '',
            createdAt: v.createdAt || new Date().toISOString(),
            savedAt: new Date().toISOString(),
            playlist: pl.title,
            watched: false,
            personalNote: ''
          });
        }
      });

      writeJsonStore(STORAGE_KEYS.SAVED, Array.from(savedIds));
      writeJsonStore(STORAGE_KEYS.SAVED_ITEMS, items);
      if (currentUser) {
        try {
          const cloudPayload = items.map(item => {
            const copy = { ...item };
            if (copy.customThumbBase64 && copy.customThumbBase64.length > 65000) copy.customThumbBase64 = '';
            return copy;
          });
          await setDoc(doc(db, 'users', currentUser.uid), { savedVideos: cloudPayload }, { merge: true });
        } catch {}
      }
      renderAllRows();
      showToast(`🔖 Saved all ${vids.length} lessons into "${pl.title}" in My Library!`);
    }

    function renderPlaylistsTrack() {
      if (!trackPlaylists) return;
      const list = allPlaylists.filter(pl => {
        if (searchQuery) {
          const hay = `${pl.title} ${pl.creator} ${pl.topic} ${pl.desc} Sem ${pl.semester}`.toLowerCase();
          if (!hay.includes(searchQuery)) return false;
        }
        return true;
      });

      document.getElementById('countRowPlaylists').textContent = String(list.length);
      if (list.length === 0) {
        trackPlaylists.innerHTML = '<div class="sv-empty-track">No playlists match your search. Click "+ Create Shareable Playlist" to make one!</div>';
        return;
      }

      trackPlaylists.innerHTML = list.map(pl => {
        const eps = resolvePlaylistVideos(pl);
        const lead = eps[0];
        const coverThumb = lead ? resolveVideoThumbnail(lead) : createPosterSvgUri({ title: pl.title, creator: pl.creator, topic: pl.topic, platform: 'Playlist' });
        const fb = createPosterSvgUri({ title: pl.title, creator: pl.creator, topic: pl.topic, platform: 'Playlist' });
        const semBadge = pl.semester && pl.semester !== 'all' ? `Sem ${escapeHtml(pl.semester)}` : 'All Sem';
        const plLikes = effectiveLikesCount(pl, 'playlist');
        const plLiked = localLikedPlaylistsSet.has(pl.id);
        return `
          <article class="sv-playlist-card" data-pl-card="${escapeHtml(pl.id)}">
            <div class="sv-thumb-wrap" data-open-pl="${escapeHtml(pl.id)}" title="Open ${escapeHtml(pl.title)}">
              <img src="${escapeHtml(coverThumb)}" alt="${escapeHtml(pl.title)}" loading="lazy" data-fallback-src="${escapeHtml(fb)}">
              <span class="sv-play-badge">▶</span>
              <span class="sv-thumb-corner">PLAYLIST</span>
              <span class="sv-thumb-sem-chip">${semBadge}</span>
              <span class="sv-pl-lesson-pill">📚 ${eps.length} Lesson${eps.length === 1 ? '' : 's'}</span>
            </div>
            <div class="sv-card-body">
              <h3 class="sv-card-title" data-open-pl="${escapeHtml(pl.id)}">${escapeHtml(pl.title)}</h3>
              <div class="sv-card-meta">${escapeHtml(pl.creator || 'RISE Peer')} · ${escapeHtml(pl.topic || 'Study Pack')}</div>
              <p class="sv-card-desc">${escapeHtml(pl.desc || 'Structured study video sequence ready to share.')}</p>
              <div class="sv-card-footer">
                <div class="sv-card-acts">
                  <button type="button" class="sv-card-act ${plLiked ? 'is-active' : ''}" data-like-pl="${escapeHtml(pl.id)}">👍 ${plLikes}</button>
                  <button type="button" class="sv-card-act" data-share-pl="${escapeHtml(pl.id)}">🔗 Share</button>
                  <button type="button" class="sv-card-act" data-save-pl="${escapeHtml(pl.id)}">🔖 Save</button>
                </div>
                <button type="button" class="sv-card-watch-btn" data-open-pl="${escapeHtml(pl.id)}">Open ▶</button>
              </div>
            </div>
          </article>
        `;
      }).join('');

      attachSafeFallbackImg(trackPlaylists);
      trackPlaylists.querySelectorAll('[data-open-pl]').forEach(el => {
        el.addEventListener('click', () => openPlaylistModal(el.dataset.openPl));
      });
      trackPlaylists.querySelectorAll('[data-like-pl]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleLikePlaylist(btn.dataset.likePl);
        });
      });
      trackPlaylists.querySelectorAll('[data-share-pl]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const pl = allPlaylists.find(x => x.id === btn.dataset.sharePl);
          if (pl) copyPlaylistShareUrl(pl);
        });
      });
      trackPlaylists.querySelectorAll('[data-save-pl]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const pl = allPlaylists.find(x => x.id === btn.dataset.savePl);
          if (pl) saveEntirePlaylistToLibrary(pl);
        });
      });
    }

    function openPlaylistModal(playlistObjOrId, initialEpIdx = 0) {
      const pl = typeof playlistObjOrId === 'string'
        ? allPlaylists.find(x => x.id === playlistObjOrId)
        : playlistObjOrId;
      if (!pl) return;

      const eps = resolvePlaylistVideos(pl);
      if (eps.length === 0) {
        showToast('Playlist has no playable links yet.');
        return;
      }

      activeTheaterPlaylist = { pl, eps };
      activeTheaterEpIdx = Math.max(0, Math.min(initialEpIdx, eps.length - 1));

      const semTag = pl.semester && pl.semester !== 'all' ? `<span class="sv-row-badge sv-badge-sem">Sem ${escapeHtml(pl.semester)}</span>` : '';
      document.getElementById('plTheaterBadges').innerHTML = `
        <span class="sv-row-badge sv-badge-pl">SHAREABLE PLAYLIST</span>
        <span class="sv-row-badge sv-badge-tech">${escapeHtml(pl.topic || 'Study')}</span>
        ${semTag}
      `;
      document.getElementById('plTheaterTitle').textContent = pl.title;
      document.getElementById('plTheaterMeta').textContent = `Curated by ${pl.creator || 'RISE'} · ${eps.length} Lessons`;
      document.getElementById('plTheaterDesc').textContent = pl.desc || 'Step-by-step campus playlist.';

      const delBtn = document.getElementById('btnPlDelete');
      const isOwner = !pl.isSeed && !pl.isImported && (pl.creatorUid === activeUid() || Boolean(pl._localOwner));
      if (delBtn) {
        delBtn.classList.toggle('hidden', !isOwner);
        delBtn.onclick = async () => {
          if (!confirm(`Delete playlist "${pl.title}"?`)) return;
          try { await deleteDoc(doc(db, 'suggested_playlists', pl.id)); } catch {}
          const cached = readJsonStore(STORAGE_KEYS.PLAYLISTS, []);
          writeJsonStore(STORAGE_KEYS.PLAYLISTS, cached.filter(x => x.id !== pl.id));
          remotePlaylists = remotePlaylists.filter(x => x.id !== pl.id);
          closeModals();
          mergePlaylists();
          showToast('Playlist deleted.');
        };
      }

      const plLikeBtn = document.getElementById('btnPlLike');
      if (plLikeBtn) {
        const liked = localLikedPlaylistsSet.has(pl.id);
        const likes = effectiveLikesCount(pl, 'playlist');
        plLikeBtn.classList.toggle('is-active', liked);
        plLikeBtn.innerHTML = `👍 Helpful Playlist (<span id="plTheaterLikes">${likes}</span>)`;
        plLikeBtn.onclick = () => toggleLikePlaylist(pl.id);
      }

      document.getElementById('btnPlShareUrl').onclick = () => copyPlaylistShareUrl(pl);
      document.getElementById('btnPlSaveAllLibrary').onclick = () => saveEntirePlaylistToLibrary(pl);
      document.getElementById('btnPlPrevEp').onclick = () => {
        if (activeTheaterEpIdx > 0) loadTheaterEpisode(activeTheaterEpIdx - 1);
      };
      document.getElementById('btnPlNextEp').onclick = () => {
        if (activeTheaterEpIdx < eps.length - 1) loadTheaterEpisode(activeTheaterEpIdx + 1);
      };

      loadTheaterEpisode(activeTheaterEpIdx);
      playlistModal?.classList.add('active');
    }

    function loadTheaterEpisode(idx) {
      if (!activeTheaterPlaylist) return;
      const { eps } = activeTheaterPlaylist;
      activeTheaterEpIdx = idx;
      const ep = eps[idx];
      if (!ep) return;

      const parsed = parseVideoUrl(ep.url);
      const stage = document.getElementById('plStageHost');
      if (stage) {
        if (parsed.embedUrl) {
          stage.innerHTML = `<iframe src="${escapeHtml(parsed.embedUrl)}" title="${escapeHtml(ep.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
        } else {
          const thumb = resolveVideoThumbnail(ep);
          const fb = createPosterSvgUri({ title: ep.title, creator: ep.creator, topic: ep.topic, platform: parsed.platform });
          stage.innerHTML = `<img src="${escapeHtml(thumb)}" alt="${escapeHtml(ep.title)}" data-fallback-src="${escapeHtml(fb)}">`;
          attachSafeFallbackImg(stage);
        }
      }

      document.getElementById('plNowEpTitle').textContent = `Lesson ${idx + 1}: ${ep.title}`;
      document.getElementById('plNowEpCreator').textContent = `${ep.creator || 'Creator'} · ${parsed.platform}`;
      document.getElementById('plQueueFraction').textContent = `${idx + 1} / ${eps.length}`;
      document.getElementById('btnPlPrevEp').disabled = idx === 0;
      document.getElementById('btnPlNextEp').disabled = idx >= eps.length - 1;

      const qHost = document.getElementById('plTheaterEpisodesHost');
      if (qHost) {
        qHost.innerHTML = eps.map((item, i) => {
          const thumb = resolveVideoThumbnail(item);
          const fb = createPosterSvgUri({ title: item.title, creator: item.creator, topic: item.topic });
          return `
            <button type="button" class="sv-pl-ep-item ${i === idx ? 'is-current' : ''}" data-ep-idx="${i}">
              <span class="sv-pl-ep-num">${i + 1}</span>
              <img src="${escapeHtml(thumb)}" alt="${escapeHtml(item.title)}" loading="lazy" data-fallback-src="${escapeHtml(fb)}">
              <div class="sv-pl-ep-meta">
                <strong>${escapeHtml(item.title)}</strong>
                <span>${escapeHtml(item.creator || 'Creator')}</span>
              </div>
            </button>
          `;
        }).join('');
        attachSafeFallbackImg(qHost);
        qHost.querySelectorAll('[data-ep-idx]').forEach(btn => {
          btn.addEventListener('click', () => loadTheaterEpisode(Number(btn.dataset.epIdx)));
        });
      }
    }

    // Playlist Builder Picker & Submission
    function renderPlaylistPicker() {
      const host = document.getElementById('playlistVideoPicker');
      if (!host) return;
      const q = (document.getElementById('inputPlPickerSearch')?.value || '').trim().toLowerCase();
      const filtered = allVideos.filter(v => {
        if (!q) return true;
        return `${v.title} ${v.creator} ${v.topic}`.toLowerCase().includes(q);
      });
      document.getElementById('plPickedCount').textContent = String(pickedPlaylistVideoIds.size);

      host.innerHTML = filtered.map(v => {
        const picked = pickedPlaylistVideoIds.has(v.id);
        const thumb = resolveVideoThumbnail(v);
        const fb = createPosterSvgUri({ title: v.title, creator: v.creator, topic: v.topic });
        return `
          <label class="sv-pl-pick-item ${picked ? 'is-picked' : ''}">
            <input type="checkbox" value="${escapeHtml(v.id)}" ${picked ? 'checked' : ''}>
            <img src="${escapeHtml(thumb)}" alt="${escapeHtml(v.title)}" loading="lazy" data-fallback-src="${escapeHtml(fb)}">
            <div class="sv-pl-pick-info">
              <strong>${escapeHtml(v.title)}</strong>
              <span>${escapeHtml(v.creator)} · ${escapeHtml(v.topic || 'Study')}</span>
            </div>
          </label>
        `;
      }).join('');
      attachSafeFallbackImg(host);
      host.querySelectorAll('input[type="checkbox"]').forEach(cb => {
        cb.addEventListener('change', () => {
          if (cb.checked) pickedPlaylistVideoIds.add(cb.value);
          else pickedPlaylistVideoIds.delete(cb.value);
          cb.closest('.sv-pl-pick-item')?.classList.toggle('is-picked', cb.checked);
          document.getElementById('plPickedCount').textContent = String(pickedPlaylistVideoIds.size);
        });
      });
    }

    function openCreatePlaylistModal() {
      const crEl = document.getElementById('inputPlaylistCreator');
      if (crEl && !crEl.value.trim()) crEl.value = userProfile.name || '';
      renderPlaylistPicker();
      createPlaylistModal?.classList.add('active');
    }

    document.getElementById('btnHeroCreatePlaylist')?.addEventListener('click', openCreatePlaylistModal);
    document.getElementById('btnRowCreatePlaylist')?.addEventListener('click', openCreatePlaylistModal);
    document.getElementById('inputPlPickerSearch')?.addEventListener('input', renderPlaylistPicker);

    document.getElementById('btnPlQuickAdd')?.addEventListener('click', async () => {
      const inp = document.getElementById('inputPlQuickUrl');
      const statusEl = document.getElementById('plQuickAddStatus');
      const urlVal = inp?.value.trim() || '';
      const parsed = parseVideoUrl(urlVal);
      if (!parsed.valid) {
        if (statusEl) statusEl.textContent = 'Please paste a valid YouTube, Shorts, Playlist, or Vimeo URL.';
        return;
      }
      if (statusEl) statusEl.textContent = 'Detecting video metadata...';
      const meta = await fetchVideoOEmbedMetadata(urlVal);
      const tax = inferVideoTaxonomy({ title: meta?.title || '', creator: meta?.creator || '', url: urlVal });

      const newVid = {
        id: 'local_plv_' + Date.now(),
        url: safeUrl(urlVal),
        title: meta?.title || `Study Video (${parsed.platform})`,
        creator: meta?.creator || parsed.platform,
        suggestedBy: userProfile.name,
        category: 'rise_suggested',
        semester: document.getElementById('inputPlaylistSemester')?.value || 'all',
        topic: tax.topic || document.getElementById('inputPlaylistTopic')?.value || 'Study',
        desc: 'Added directly via Playlist Builder.',
        customThumbUrl: meta?.thumbnailUrl || '',
        customThumbBase64: '',
        creatorUid: activeUid(),
        likedBy: [],
        likesCount: 0,
        createdAt: new Date().toISOString(),
        _localOwner: true
      };

      const cached = readJsonStore(STORAGE_KEYS.VIDEOS, []);
      writeJsonStore(STORAGE_KEYS.VIDEOS, [newVid, ...cached]);
      pickedPlaylistVideoIds.add(newVid.id);
      if (inp) inp.value = '';
      if (statusEl) statusEl.textContent = `✓ Added "${newVid.title}" & selected it for your playlist!`;
      mergeVideos();
      renderPlaylistPicker();
    });

    formCreatePlaylist?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('btnPublishPlaylist');
      if (btn && btn.disabled) return;
      if (pickedPlaylistVideoIds.size === 0) {
        showToast('Select at least 1 video (or add a link) for your playlist.');
        return;
      }

      if (btn) { btn.disabled = true; btn.textContent = 'Creating Shareable Playlist...'; }

      const newPl = {
        title: document.getElementById('inputPlaylistTitle').value.trim(),
        creator: document.getElementById('inputPlaylistCreator').value.trim() || userProfile.name,
        topic: document.getElementById('inputPlaylistTopic').value || 'Study',
        semester: document.getElementById('inputPlaylistSemester').value || 'all',
        desc: document.getElementById('inputPlaylistDesc').value.trim(),
        videoIds: Array.from(pickedPlaylistVideoIds),
        creatorUid: activeUid(),
        createdAt: new Date().toISOString()
      };

      let plId = 'local_pl_' + Date.now();
      let synced = false;
      try {
        const ref = await addDoc(collection(db, 'suggested_playlists'), newPl);
        plId = ref.id;
        synced = true;
      } catch (err) {
        showRulesBannerIfNeeded(err);
      }

      const createdObj = { id: plId, ...newPl, _localOwner: true };
      const cached = readJsonStore(STORAGE_KEYS.PLAYLISTS, []);
      writeJsonStore(STORAGE_KEYS.PLAYLISTS, [createdObj, ...cached]);
      mergePlaylists();

      if (btn) { btn.disabled = false; btn.textContent = 'Publish & Copy Share Link ✦'; }
      formCreatePlaylist.reset();
      pickedPlaylistVideoIds.clear();
      closeModals();
      copyPlaylistShareUrl(createdObj);
    });

    function copyVideoShareLink(vidId) {
      const shareUrl = `${window.location.origin}${window.location.pathname}?video=${encodeURIComponent(vidId)}`;
      navigator.clipboard?.writeText(shareUrl)
        .then(() => showToast('✓ Video share link copied!'))
        .catch(() => window.prompt('Share video link:', shareUrl));
    }

    function renderAllRows() {
      updateStats();
      renderSpotlight();
      renderPlaylistsTrack();
      const riseList = allVideos.filter(v => v.category === 'rise_suggested' && filterMatchesCommon(v));
      const techList = allVideos.filter(v => {
        if (v.category !== 'tech_videos') return false;
        if (!filterMatchesCommon(v)) return false;
        if (selectedTechTopic !== 'all' && v.topic !== selectedTechTopic) return false;
        return true;
      });
      const semList = allVideos.filter(v => {
        if (v.category !== 'semester_videos') return false;
        if (!filterMatchesCommon(v)) return false;
        if (selectedSemester !== 'all' && String(v.semester) !== selectedSemester && String(v.semester) !== 'all') return false;
        return true;
      });

      const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(val); };
      set('countRowRise', riseList.length);
      set('countRowTech', techList.length);
      set('countRowSem', semList.length);

      renderTrack(trackRise, riseList, 'No RISE suggested videos match your filter. Click "+ Upload to RISE Track"!');
      renderTrack(trackTech, techList, 'No Tech videos match this topic filter. Try "All Topics" or upload one!');
      renderTrack(trackSem, semList, `No videos found for ${selectedSemester === 'all' ? 'All Semesters' : `Semester ${selectedSemester}`}. Try another semester or click "+ Upload Sem Video"!`);
    }

    // ===== INTERACTIVE ACTIONS (LIKE / SAVE / PLAYER / DELETE / SHARE) =====
    async function toggleLikeVideo(vidId) {
      const v = allVideos.find(x => x.id === vidId);
      if (!v) return;
      const uid = activeUid();
      const liked = isVideoLikedByMe(v);
      const curLikes = effectiveLikesCount(v, 'video');
      const nextLikes = liked ? Math.max(0, curLikes - 1) : curLikes + 1;

      if (liked) {
        localLikesSet.delete(vidId);
        if (Array.isArray(v.likedBy)) v.likedBy = v.likedBy.filter(u => u !== uid);
      } else {
        localLikesSet.add(vidId);
        if (Array.isArray(v.likedBy) && !v.likedBy.includes(uid)) v.likedBy.push(uid);
      }
      v.likesCount = nextLikes;
      localLikeCountsMap[`video:${vidId}`] = nextLikes;
      writeJsonStore(STORAGE_KEYS.LIKED, Array.from(localLikesSet));
      writeJsonStore('rise_video_like_counts_v1', localLikeCountsMap);

      if (!v.isSeed && currentUser) {
        try {
          await updateDoc(doc(db, 'suggested_videos', vidId), {
            likedBy: liked ? arrayRemove(uid) : arrayUnion(uid),
            likesCount: nextLikes
          });
        } catch {}
      }
      mergeVideos();
      if (activePlayerVideoId === vidId) syncPlayerModalState(v);
      showToast(liked ? 'Removed video like.' : `👍 Liked! Rankings updated by highest likes (${nextLikes}).`);
    }

    async function toggleLikePlaylist(plId) {
      const pl = allPlaylists.find(x => x.id === plId);
      if (!pl) return;
      const uid = activeUid();
      const liked = localLikedPlaylistsSet.has(plId);
      const curLikes = effectiveLikesCount(pl, 'playlist');
      const nextLikes = liked ? Math.max(0, curLikes - 1) : curLikes + 1;

      if (liked) {
        localLikedPlaylistsSet.delete(plId);
      } else {
        localLikedPlaylistsSet.add(plId);
      }
      pl.likesCount = nextLikes;
      localLikeCountsMap[`playlist:${plId}`] = nextLikes;
      writeJsonStore(STORAGE_KEYS.LIKED_PLAYLISTS, Array.from(localLikedPlaylistsSet));
      writeJsonStore('rise_video_like_counts_v1', localLikeCountsMap);

      if (!pl.isSeed && !pl.isImported && currentUser) {
        try {
          await updateDoc(doc(db, 'suggested_playlists', plId), {
            likedBy: liked ? arrayRemove(uid) : arrayUnion(uid),
            likesCount: nextLikes
          });
        } catch {}
      }

      mergePlaylists();
      renderSpotlightQueue();
      if (activeTheaterPlaylist?.pl?.id === plId) {
        const plLikeBtn = document.getElementById('btnPlLike');
        if (plLikeBtn) {
          plLikeBtn.classList.toggle('is-active', !liked);
          plLikeBtn.innerHTML = `👍 Helpful Playlist (<span id="plTheaterLikes">${nextLikes}</span>)`;
        }
      }
      showToast(liked ? 'Removed playlist like.' : `👍 Liked playlist! (${nextLikes} likes)`);
    }

    async function persistSavedLibrary(videoObj = null, added = false) {
      writeJsonStore(STORAGE_KEYS.SAVED, Array.from(savedIds));
      let items = readJsonStore(STORAGE_KEYS.SAVED_ITEMS, []);
      if (!Array.isArray(items)) items = [];

      if (videoObj) {
        if (added) {
          if (!items.some(x => x.id === videoObj.id)) {
            items.unshift({
              id: videoObj.id,
              url: safeUrl(videoObj.url || '') || '',
              title: videoObj.title || 'Saved Video',
              creator: videoObj.creator || 'Creator',
              suggestedBy: videoObj.suggestedBy || 'Student',
              category: videoObj.category || 'rise_suggested',
              semester: String(videoObj.semester || 'all'),
              topic: videoObj.topic || 'Study',
              desc: videoObj.desc || '',
              customThumbUrl: safeUrl(videoObj.customThumbUrl || ''),
              customThumbBase64: videoObj.customThumbBase64 || '',
              createdAt: videoObj.createdAt || new Date().toISOString(),
              savedAt: new Date().toISOString(),
              playlist: 'Watch Later',
              watched: false,
              personalNote: ''
            });
          }
        } else {
          items = items.filter(x => x.id !== videoObj.id);
        }
      } else {
        items = items.filter(x => savedIds.has(x.id));
      }

      writeJsonStore(STORAGE_KEYS.SAVED_ITEMS, items);
      if (currentUser) {
        try {
          const cloudPayload = items.map(item => {
            const copy = { ...item };
            if (copy.customThumbBase64 && copy.customThumbBase64.length > 65000) {
              copy.customThumbBase64 = '';
            }
            return copy;
          });
          await setDoc(doc(db, 'users', currentUser.uid), {
            savedVideos: cloudPayload
          }, { merge: true });
        } catch {}
      }
    }

    function toggleSaveVideo(vidId) {
      const v = allVideos.find(x => x.id === vidId);
      const isNowSaved = !savedIds.has(vidId);
      if (isNowSaved) {
        savedIds.add(vidId);
        showToast('🔖 Saved to My Library! Click "My Library ↗" anytime.');
      } else {
        savedIds.delete(vidId);
        showToast('Removed from Saved videos & Library.');
      }
      persistSavedLibrary(v || { id: vidId }, isNowSaved);
      renderAllRows();
      if (v && activePlayerVideoId === vidId) syncPlayerModalState(v);
    }

    function syncPlayerModalState(v) {
      const isLiked = isVideoLikedByMe(v);
      const isSaved = savedIds.has(v.id);
      const likeCount = effectiveLikesCount(v, 'video');
      const likeBtn = document.getElementById('btnPlayerLike');
      const saveBtn = document.getElementById('btnPlayerSave');
      if (likeBtn) {
        likeBtn.classList.toggle('is-active', isLiked);
        likeBtn.innerHTML = `👍 Helpful (<span id="playerLikeCount">${likeCount}</span>)`;
      }
      if (saveBtn) {
        saveBtn.classList.toggle('is-active', isSaved);
        saveBtn.textContent = isSaved ? '🔖 Saved' : '🔖 Save Video';
      }
    }

    function openVideoPlayer(vidId) {
      const v = allVideos.find(x => x.id === vidId);
      if (!v) return;
      activePlayerVideoId = vidId;
      const parsed = parseVideoUrl(v.url);
      const thumbUrl = resolveVideoThumbnail(v);
      const fallbackPoster = createPosterSvgUri({ title: v.title, creator: v.creator, topic: v.topic, platform: parsed.platform });
      const isOwner = !v.isSeed && (v.creatorUid === activeUid() || Boolean(v._localOwner));

      document.getElementById('playerBadgesRow').innerHTML = `
        <span class="sv-row-badge sv-badge-tech">${escapeHtml(parsed.platform)}</span>
        <span class="sv-row-badge sv-badge-rise">${escapeHtml(v.topic || 'Study')}</span>
        ${v.semester && v.semester !== 'all' ? `<span class="sv-row-badge sv-badge-sem">Sem ${escapeHtml(v.semester)}</span>` : ''}
      `;
      document.getElementById('playerVideoTitle').textContent = v.title;
      document.getElementById('playerVideoMeta').textContent = `${v.creator} · Suggested by ${v.suggestedBy || 'Peer'}`;
      document.getElementById('playerVideoDesc').textContent = v.desc || 'Watch & bookmark helpful study resources.';

      const host = document.getElementById('playerStageHost');
      if (host) {
        if (parsed.embedUrl) {
          host.innerHTML = `<iframe src="${escapeHtml(parsed.embedUrl)}" title="${escapeHtml(v.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
        } else {
          const img = document.createElement('img');
          img.src = thumbUrl;
          img.alt = v.title;
          img.addEventListener('error', () => { img.src = fallbackPoster; }, { once: true });
          host.innerHTML = '';
          host.appendChild(img);
        }
      }

      const extBtn = document.getElementById('btnPlayerExternal');
      if (extBtn) {
        const cleanExt = safeUrl(v.url);
        if (cleanExt) {
          extBtn.href = cleanExt;
          extBtn.classList.remove('hidden');
        } else {
          extBtn.removeAttribute('href');
          extBtn.classList.add('hidden');
        }
      }

      const delBtn = document.getElementById('btnPlayerDelete');
      if (delBtn) {
        delBtn.classList.toggle('hidden', !isOwner);
        delBtn.onclick = async () => {
          if (!confirm(`Remove "${v.title}"?`)) return;
          try { await deleteDoc(doc(db, 'suggested_videos', v.id)); } catch {}
          const cached = readJsonStore(STORAGE_KEYS.VIDEOS, []);
          writeJsonStore(STORAGE_KEYS.VIDEOS, cached.filter(x => x.id !== v.id));
          remoteVideos = remoteVideos.filter(x => x.id !== v.id);
          closeModals();
          mergeVideos();
          showToast('Video removed.');
        };
      }

      document.getElementById('btnPlayerLike').onclick = () => toggleLikeVideo(v.id);
      document.getElementById('btnPlayerSave').onclick = () => toggleSaveVideo(v.id);
      document.getElementById('btnPlayerShare').onclick = () => copyVideoShareLink(v.id);

      syncPlayerModalState(v);
      playerModal?.classList.add('active');
    }

    function checkDeepLinks() {
      const params = new URLSearchParams(window.location.search);
      const importEncoded = params.get('import_playlist');
      if (importEncoded && !checkDeepLinks._done) {
        const decoded = decodeShareablePlaylistPayload(importEncoded);
        if (decoded && decoded.videos.length > 0) {
          checkDeepLinks._done = true;
          try { window.history.replaceState({}, '', window.location.pathname); } catch {}
          openPlaylistModal({
            id: 'imported_' + Date.now(),
            title: decoded.title,
            creator: 'Shared Study Pack',
            topic: decoded.videos[0].topic || 'Study',
            semester: decoded.videos[0].semester || 'all',
            desc: 'Shared by a peer via RISE Video Library — save all episodes in one click.',
            inlineVideos: decoded.videos,
            isImported: true
          });
          return;
        }
      }

      const deepPlaylist = params.get('playlist');
      if (deepPlaylist && !checkDeepLinks._done) {
        const foundPl = allPlaylists.find(x => x.id === deepPlaylist);
        if (foundPl) {
          checkDeepLinks._done = true;
          try { window.history.replaceState({}, '', window.location.pathname); } catch {}
          openPlaylistModal(foundPl.id);
          return;
        }
      }

      const deepVid = params.get('video');
      if (deepVid && !checkDeepLinks._done) {
        const found = allVideos.find(x => x.id === deepVid);
        if (found) {
          checkDeepLinks._done = true;
          try { window.history.replaceState({}, '', window.location.pathname); } catch {}
          spotlightPlayingInline = false;
          renderSpotlight(found.id);
          openVideoPlayer(found.id);
        }
      }
    }

    function mergePlaylists() {
      const localCached = readJsonStore(STORAGE_KEYS.PLAYLISTS, []);
      const map = new Map();
      SEED_PLAYLISTS.forEach(p => map.set(p.id, p));
      remotePlaylists.forEach(p => map.set(p.id, p));
      localCached.forEach(p => {
        if (!map.has(p.id)) map.set(p.id, p);
      });
      allPlaylists = Array.from(map.values()).sort((a, b) => {
        if (sortMode === 'top_rated') {
          const diff = effectiveLikesCount(b, 'playlist') - effectiveLikesCount(a, 'playlist');
          if (diff !== 0) return diff;
        }
        return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      });
      renderPlaylistsTrack();
      renderSpotlightQueue();
      updateStats();
      checkDeepLinks();
    }

    function mergeVideos() {
      const localCached = readJsonStore(STORAGE_KEYS.VIDEOS, []);
      const map = new Map();
      SEED_VIDEOS.forEach(v => map.set(v.id, v));
      remoteVideos.forEach(v => map.set(v.id, v));
      localCached.forEach(v => {
        if (!map.has(v.id)) map.set(v.id, v);
      });
      const list = Array.from(map.values());

      // Compute website-wide Top Rated ranking strictly by highest user Likes
      const byLikes = [...list].sort((a, b) => {
        const diff = effectiveLikesCount(b, 'video') - effectiveLikesCount(a, 'video');
        return diff !== 0 ? diff : new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      });
      videoRankMap = new Map();
      byLikes.forEach((v, idx) => videoRankMap.set(v.id, idx + 1));

      allVideos = sortMode === 'top_rated'
        ? byLikes
        : list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

      renderAllRows();
      checkDeepLinks();
    }

    mergeVideos();
    mergePlaylists();

    try {
      const qVideos = query(collection(db, 'suggested_videos'), orderBy('createdAt', 'desc'));
      onSnapshot(qVideos, (snap) => {
        remoteLoaded = true;
        remoteVideos = [];
        snap.forEach(d => remoteVideos.push({ id: d.id, ...d.data() }));
        cloudBanner?.classList.add('hidden');
        mergeVideos();
      }, (err) => {
        console.warn('Firestore suggested_videos fallback:', err);
        showRulesBannerIfNeeded(err);
        mergeVideos();
      });

      const qPlaylists = query(collection(db, 'suggested_playlists'), orderBy('createdAt', 'desc'));
      onSnapshot(qPlaylists, (snap) => {
        remotePlaylists = [];
        snap.forEach(d => remotePlaylists.push({ id: d.id, ...d.data() }));
        mergePlaylists();
      }, () => {
        mergePlaylists();
      });
    } catch {
      mergeVideos();
      mergePlaylists();
    }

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
            userProfile.semester = String(d.semester || userProfile.semester || '1');
            localStorage.setItem('studentName', userProfile.name);
            localStorage.setItem('studentSemester', userProfile.semester);
            if (Array.isArray(d.savedVideos) && d.savedVideos.length > 0) {
              let items = readJsonStore(STORAGE_KEYS.SAVED_ITEMS, []);
              if (!Array.isArray(items)) items = [];
              d.savedVideos.forEach(sv => {
                if (sv?.id) {
                  savedIds.add(sv.id);
                  if (!items.some(x => x.id === sv.id)) items.push(sv);
                }
              });
              writeJsonStore(STORAGE_KEYS.SAVED, Array.from(savedIds));
              writeJsonStore(STORAGE_KEYS.SAVED_ITEMS, items);
            }
          }
        } catch {}
        renderAllRows();
      } else {
        localStorage.removeItem('rise_is_logged_in');
      }
    });
  });
}
