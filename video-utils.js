// video-utils.js — Shared YouTube/Vimeo/URL parsers, oEmbed Auto-Detection, Thumbnails & Seed Catalog

export const STORAGE_KEYS = {
  VIDEOS: 'rise_suggested_videos_cache',
  PLAYLISTS: 'rise_suggested_playlists_cache',
  SAVED: 'rise_saved_suggested_videos',
  SAVED_ITEMS: 'rise_saved_video_items_v1',
  LIKED: 'rise_liked_suggested_videos',
  LIKED_PLAYLISTS: 'rise_liked_suggested_playlists',
  LOCAL_UID: 'rise_local_uid',
  THEME: 'rise_sv_theme'
};

export function getEntityLikes(item) {
  if (!item) return 0;
  return Math.max(Number(item.likesCount) || 0, Array.isArray(item.likedBy) ? item.likedBy.length : 0);
}

export const SEED_PLAYLISTS = [
  {
    id: 'pl_rise_dsa',
    title: 'DSA & C/C++ Mastery Series',
    creator: 'RISE Academic Guild',
    semester: '3',
    topic: 'DSA',
    desc: 'From pointers & memory diagrams to stacks, linked lists, trees & sorting — full exam + interview sequence.',
    videoIds: ['seed_rise_1', 'seed_rise_2', 'seed_sem_2', 'seed_sem_3'],
    likesCount: 24,
    createdAt: '2026-12-21T10:00:00.000Z',
    isSeed: true
  },
  {
    id: 'pl_rise_dbms',
    title: 'Sem 4 · DBMS, ER & SQL Exam Pack',
    creator: 'IMCA Mentors',
    semester: '4',
    topic: 'DBMS / SQL',
    desc: 'Complete relational database progression covering tables, normalization, joins & complex SQL queries.',
    videoIds: ['seed_rise_3', 'seed_tech_4', 'seed_sem_4'],
    likesCount: 19,
    createdAt: '2026-12-20T10:00:00.000Z',
    isSeed: true
  },
  {
    id: 'pl_rise_web',
    title: 'Full Web Dev & JavaScript Builder Track',
    creator: 'Frontend Club',
    semester: '5',
    topic: 'Web Dev',
    desc: 'Start from semantic HTML5 layouts through interactive DOM JavaScript apps & async patterns.',
    videoIds: ['seed_sem_1', 'seed_tech_3', 'seed_tech_2', 'seed_sem_5'],
    likesCount: 21,
    createdAt: '2026-12-19T10:00:00.000Z',
    isSeed: true
  },
  {
    id: 'pl_rise_python_git',
    title: 'Python, Git & Capstone Workflow Bundle',
    creator: 'RISE Senior Wing',
    semester: '6',
    topic: 'AI / Cloud',
    desc: 'Master Python scripting alongside branching, PR collaboration, and capstone repo management.',
    videoIds: ['seed_rise_4', 'seed_sem_6', 'seed_tech_1', 'seed_sem_7'],
    likesCount: 15,
    createdAt: '2026-12-18T10:00:00.000Z',
    isSeed: true
  }
];

export const SEED_VIDEOS = [
  // Row 1: RISE Suggested Videos
  {
    id: 'seed_rise_1',
    category: 'rise_suggested',
    semester: 'all',
    topic: 'DSA',
    title: 'CS50x Lecture 5 — Data Structures Foundation',
    creator: 'Harvard CS50',
    suggestedBy: 'RISE Team',
    creatorUid: 'system_demo',
    url: 'https://www.youtube.com/watch?v=PmAI76OGE_E',
    desc: 'Clear mental models for pointers, linked lists, trees, hash tables & tries — top campus foundation pick.',
    likedBy: [],
    likesCount: 18,
    createdAt: '2026-12-20T12:00:00.000Z',
    isSeed: true
  },
  {
    id: 'seed_rise_2',
    category: 'rise_suggested',
    semester: 'all',
    topic: 'C / C++',
    title: 'Data Structures — Complete Course Using C & C++',
    creator: 'freeCodeCamp',
    suggestedBy: 'RISE Mentor',
    creatorUid: 'system_demo',
    url: 'https://www.youtube.com/watch?v=B31LgI4Y4DQ',
    desc: 'Full step-by-step DSA implementation walkthrough in C/C++ covering stacks, queues, trees & graphs.',
    likedBy: [],
    likesCount: 14,
    createdAt: '2026-12-19T12:00:00.000Z',
    isSeed: true
  },
  {
    id: 'seed_rise_3',
    category: 'rise_suggested',
    semester: 'all',
    topic: 'DBMS / SQL',
    title: 'Harvard CS50 Intro to Databases with SQL',
    creator: 'freeCodeCamp · CS50',
    suggestedBy: 'RISE Team',
    creatorUid: 'system_demo',
    url: 'https://www.youtube.com/watch?v=WXk7yDqsKxs',
    desc: 'Master relational tables, JOIN queries, views, indexing, and optimization with practical examples.',
    likedBy: [],
    likesCount: 16,
    createdAt: '2026-12-18T12:00:00.000Z',
    isSeed: true
  },
  {
    id: 'seed_rise_4',
    category: 'rise_suggested',
    semester: 'all',
    topic: 'Python',
    title: 'Learn Python — Complete Beginner Masterclass',
    creator: 'freeCodeCamp',
    suggestedBy: 'RISE Scholar',
    creatorUid: 'system_demo',
    url: 'https://www.youtube.com/watch?v=rfscVS0vtbw',
    desc: 'Structured hands-on introduction to Python loops, functions, files, dictionaries & OOP.',
    likedBy: [],
    likesCount: 11,
    createdAt: '2026-12-17T12:00:00.000Z',
    isSeed: true
  },

  // Row 2: Tech Videos
  {
    id: 'seed_tech_1',
    category: 'tech_videos',
    semester: 'all',
    topic: 'AI / Cloud',
    title: 'Git & GitHub Full Course — Branching, PRs & Teamwork',
    creator: 'freeCodeCamp',
    suggestedBy: 'Tech Club',
    creatorUid: 'system_demo',
    url: 'https://www.youtube.com/watch?v=mAFoROnOfHs',
    desc: 'Essential workflow guide for commits, branches, merge conflict resolution & open-source collaboration.',
    likedBy: [],
    likesCount: 22,
    createdAt: '2026-12-20T10:00:00.000Z',
    isSeed: true
  },
  {
    id: 'seed_tech_2',
    category: 'tech_videos',
    semester: 'all',
    topic: 'Web Dev',
    title: 'JavaScript Programming Full Course & DOM Games',
    creator: 'freeCodeCamp',
    suggestedBy: 'Frontend Lead',
    creatorUid: 'system_demo',
    url: 'https://www.youtube.com/watch?v=jS4aFq5-91M',
    desc: 'Build strong JavaScript fundamentals: arrays, ES6 functions, async patterns & DOM manipulation.',
    likedBy: [],
    likesCount: 15,
    createdAt: '2026-12-19T10:00:00.000Z',
    isSeed: true
  },
  {
    id: 'seed_tech_3',
    category: 'tech_videos',
    semester: 'all',
    topic: 'Web Dev',
    title: 'HTML5 Full Course — Build a Website from Scratch',
    creator: 'freeCodeCamp',
    suggestedBy: 'Web Mentor',
    creatorUid: 'system_demo',
    url: 'https://www.youtube.com/watch?v=pQN-pnXPaVg',
    desc: 'Clean semantic HTML tags, forms, tables, and accessible layouts for student portfolios.',
    likedBy: [],
    likesCount: 10,
    createdAt: '2026-12-18T10:00:00.000Z',
    isSeed: true
  },
  {
    id: 'seed_tech_4',
    category: 'tech_videos',
    semester: 'all',
    topic: 'DBMS / SQL',
    title: 'SQL Queries, Joins & Relational Modeling',
    creator: 'freeCodeCamp',
    suggestedBy: 'Backend Guild',
    creatorUid: 'system_demo',
    url: 'https://www.youtube.com/watch?v=WXk7yDqsKxs',
    desc: 'Practical relational SQL modeling and aggregate querying useful for projects and tech interviews.',
    likedBy: [],
    likesCount: 9,
    createdAt: '2026-12-17T10:00:00.000Z',
    isSeed: true
  },

  // Row 3: Semester Videos
  {
    id: 'seed_sem_1',
    category: 'semester_videos',
    semester: '1',
    topic: 'Web Dev',
    title: 'Sem 1 · HTML Foundations & First Campus Webpage',
    creator: 'freeCodeCamp',
    suggestedBy: 'IMCA Sem 1',
    creatorUid: 'system_demo',
    url: 'https://www.youtube.com/watch?v=pQN-pnXPaVg',
    desc: 'Great starter companion for Semester 1 web basics & practical file assignments.',
    likedBy: [],
    likesCount: 8,
    createdAt: '2026-12-20T09:00:00.000Z',
    isSeed: true
  },
  {
    id: 'seed_sem_2',
    category: 'semester_videos',
    semester: '2',
    topic: 'C / C++',
    title: 'Sem 2 · C Pointers, Memory & Linked Structures',
    creator: 'Harvard CS50',
    suggestedBy: 'IMCA Sem 2',
    creatorUid: 'system_demo',
    url: 'https://www.youtube.com/watch?v=PmAI76OGE_E',
    desc: 'Step-by-step memory diagrams explaining C pointers, structs & linked nodes.',
    likedBy: [],
    likesCount: 12,
    createdAt: '2026-12-19T09:00:00.000Z',
    isSeed: true
  },
  {
    id: 'seed_sem_3',
    category: 'semester_videos',
    semester: '3',
    topic: 'DSA',
    title: 'Sem 3 · OOP C++ & Complete Data Structures',
    creator: 'freeCodeCamp',
    suggestedBy: 'IMCA Sem 3',
    creatorUid: 'system_demo',
    url: 'https://www.youtube.com/watch?v=B31LgI4Y4DQ',
    desc: 'Must-watch playlist covering Semester 3 DSA & OOP exam and lab practical topics.',
    likedBy: [],
    likesCount: 19,
    createdAt: '2026-12-18T09:00:00.000Z',
    isSeed: true
  },
  {
    id: 'seed_sem_4',
    category: 'semester_videos',
    semester: '4',
    topic: 'DBMS / SQL',
    title: 'Sem 4 · DBMS, ER Models & SQL Queries Complete Guide',
    creator: 'freeCodeCamp · CS50',
    suggestedBy: 'IMCA Sem 4',
    creatorUid: 'system_demo',
    url: 'https://www.youtube.com/watch?v=WXk7yDqsKxs',
    desc: 'Covers SQL DDL/DML, foreign keys, joins, and normalization for Semester 4 DBMS.',
    likedBy: [],
    likesCount: 15,
    createdAt: '2026-12-17T09:00:00.000Z',
    isSeed: true
  },
  {
    id: 'seed_sem_5',
    category: 'semester_videos',
    semester: '5',
    topic: 'Web Dev',
    title: 'Sem 5 · JavaScript Full Course & Async Patterns',
    creator: 'freeCodeCamp',
    suggestedBy: 'IMCA Sem 5',
    creatorUid: 'system_demo',
    url: 'https://www.youtube.com/watch?v=jS4aFq5-91M',
    desc: 'Frontend & JavaScript revision pack tailored to Semester 5 web development labs.',
    likedBy: [],
    likesCount: 11,
    createdAt: '2026-12-16T09:00:00.000Z',
    isSeed: true
  },
  {
    id: 'seed_sem_6',
    category: 'semester_videos',
    semester: '6',
    topic: 'Python',
    title: 'Sem 6 · Python Programming & Project Scripting',
    creator: 'freeCodeCamp',
    suggestedBy: 'IMCA Sem 6',
    creatorUid: 'system_demo',
    url: 'https://www.youtube.com/watch?v=rfscVS0vtbw',
    desc: 'Useful for Semester 6 Python labs, data automation scripts & minor projects.',
    likedBy: [],
    likesCount: 10,
    createdAt: '2026-12-15T09:00:00.000Z',
    isSeed: true
  },
  {
    id: 'seed_sem_7',
    category: 'semester_videos',
    semester: '7',
    topic: 'AI / Cloud',
    title: 'Sem 7 & 8 · Git Collaboration & Major Project Workflow',
    creator: 'freeCodeCamp',
    suggestedBy: 'IMCA Senior',
    creatorUid: 'system_demo',
    url: 'https://www.youtube.com/watch?v=mAFoROnOfHs',
    desc: 'Manage capstone project repositories, PR reviews, and release history cleanly.',
    likedBy: [],
    likesCount: 7,
    createdAt: '2026-12-14T09:00:00.000Z',
    isSeed: true
  }
];

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[ch]);
}

export function safeUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    return (u.protocol === 'http:' || u.protocol === 'https:') ? u.href : '';
  } catch {
    return '';
  }
}

export function readJsonStore(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJsonStore(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (err) {
    console.warn('Local cache skipped:', err);
  }
}

export function getLocalUid() {
  let id = localStorage.getItem(STORAGE_KEYS.LOCAL_UID);
  if (!id) {
    id = 'local_' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(STORAGE_KEYS.LOCAL_UID, id);
  }
  return id;
}

export function parseVideoUrl(rawUrl) {
  const href = safeUrl(rawUrl);
  if (!href) return { valid: false, platform: 'Link', videoId: '', listId: '', isPlaylist: false, embedUrl: '', autoThumb: '' };
  try {
    const u = new URL(href);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();

    let ytId = '';
    const listId = (u.searchParams.get('list') || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);

    if (host === 'youtu.be') {
      ytId = u.pathname.split('/').filter(Boolean)[0] || '';
    } else if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      if (u.searchParams.get('v')) {
        ytId = u.searchParams.get('v');
      } else {
        const parts = u.pathname.split('/').filter(Boolean);
        const markerIdx = parts.findIndex(p => ['shorts', 'embed', 'live', 'v'].includes(p));
        if (markerIdx !== -1 && parts[markerIdx + 1]) ytId = parts[markerIdx + 1];
      }
    }
    ytId = ytId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 15);
    if (ytId.length >= 6) {
      return {
        valid: true,
        platform: listId ? 'YouTube Playlist' : (u.pathname.includes('/shorts/') ? 'YouTube Shorts' : 'YouTube'),
        videoId: ytId,
        listId,
        isPlaylist: Boolean(listId),
        embedUrl: listId
          ? `https://www.youtube-nocookie.com/embed/${ytId}?list=${encodeURIComponent(listId)}&autoplay=1`
          : `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1`,
        autoThumb: `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`
      };
    }

    if ((host.includes('youtube.com') || host.includes('youtube-nocookie.com')) && listId.length >= 6) {
      return {
        valid: true,
        platform: 'YouTube Playlist',
        videoId: '',
        listId,
        isPlaylist: true,
        embedUrl: `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(listId)}`,
        autoThumb: ''
      };
    }

    if (host.includes('vimeo.com')) {
      const m = u.pathname.match(/\/(\d{6,12})/);
      if (m) {
        return {
          valid: true,
          platform: 'Vimeo',
          videoId: m[1],
          embedUrl: `https://player.vimeo.com/video/${m[1]}?autoplay=1`,
          autoThumb: ''
        };
      }
    }

    if (host.includes('drive.google.com')) {
      return { valid: true, platform: 'Google Drive', videoId: '', embedUrl: '', autoThumb: '' };
    }

    return { valid: true, platform: host, videoId: '', embedUrl: '', autoThumb: '' };
  } catch {
    return { valid: false, platform: 'Link', videoId: '', embedUrl: '', autoThumb: '' };
  }
}

export function inferVideoTaxonomy({ title = '', creator = '', url = '' } = {}) {
  const combined = `${title} ${creator} ${url}`.toLowerCase();
  let topic = null;
  if (/\b(?:c\+\+|cpp|printf|scanf|c\s+program|pointers?)\b/.test(combined)) topic = 'C / C++';
  else if (/\b(?:dbms|sql|mysql|sqlite|normalization|er\s*diagram|database)\b/.test(combined)) topic = 'DBMS / SQL';
  else if (/\b(?:dsa|data\s*structures?|binary\s*search|linked\s*list|graph|algorithm|recursion)\b/.test(combined)) topic = 'DSA';
  else if (/\b(?:python|pandas|django|flask|numpy)\b/.test(combined)) topic = 'Python';
  else if (/\b(?:java|jvm|spring)\b(?!script)/.test(combined)) topic = 'Java';
  else if (/\b(?:html5?|css3?|javascript|react|node\.js|frontend|web\s*dev)\b/.test(combined)) topic = 'Web Dev';
  else if (/\b(?:risc|cisc|architecture|coa|operating\s*system|os\b|compiler|network|microprocessor|gate|csvtu)\b/.test(combined)) topic = 'CS Core / COA';
  else if (/\b(?:ai|machine\s*learning|deep\s*learning|cloud|aws|docker|git|github)\b/.test(combined)) topic = 'AI / Cloud';
  else if (/\b(?:exam|syllabus|revision|one\s*shot|important\s*questions|previous\s*year)\b/.test(combined)) topic = 'Exam Prep';

  let semester = null;
  const semMatch = combined.match(/\bsem(?:ester)?[\s\-:]*([1-8])\b/);
  if (semMatch) semester = semMatch[1];

  let suggestedCategory = null;
  if (semester || /\b(?:gate|csvtu|university|syllabus|exam|unit\s*\d|architecture|dbms|normalization)\b/.test(combined)) {
    suggestedCategory = 'semester_videos';
  } else if (/\b(?:cs50|freecodecamp|full\s*course|roadmap|interview)\b/.test(combined)) {
    suggestedCategory = 'rise_suggested';
  } else if (topic && ['Web Dev', 'AI / Cloud', 'Python', 'Java', 'C / C++', 'DBMS / SQL', 'DSA'].includes(topic)) {
    suggestedCategory = 'tech_videos';
  }

  return { topic, semester, suggestedCategory };
}

export function createPosterSvgUri({ title = 'Community Video', creator = 'RISE', topic = 'Study', platform = 'Video' } = {}) {
  const safeT = escapeHtml(String(title).slice(0, 38));
  const safeMeta = escapeHtml(`${platform} · ${creator}`.slice(0, 42));
  const safeTopic = escapeHtml(String(topic).slice(0, 18));
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">` +
    `<defs>` +
    `<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#062D27"/><stop offset="65%" stop-color="#0E4239"/><stop offset="100%" stop-color="#101B24"/></linearGradient>` +
    `<radialGradient id="glow" cx="75%" cy="22%" r="55%"><stop offset="0%" stop-color="#FFC928" stop-opacity="0.32"/><stop offset="100%" stop-color="#062D27" stop-opacity="0"/></radialGradient>` +
    `</defs>` +
    `<rect width="640" height="360" fill="url(#bg)"/>` +
    `<rect width="640" height="360" fill="url(#glow)"/>` +
    `<rect x="34" y="34" width="150" height="32" rx="16" fill="#FFC928"/>` +
    `<text x="109" y="55" text-anchor="middle" font-family="Arial,sans-serif" font-weight="800" font-size="14" fill="#062D27">${safeTopic}</text>` +
    `<circle cx="540" cy="180" r="46" fill="#062D27" stroke="#FFC928" stroke-width="4"/>` +
    `<polygon points="528,160 528,200 562,180" fill="#FFC928"/>` +
    `<text x="36" y="168" font-family="Arial,sans-serif" font-weight="800" font-size="28" fill="#FFFFFF">${safeT}</text>` +
    `<text x="36" y="212" font-family="Arial,sans-serif" font-weight="600" font-size="18" fill="#C6F36B">${safeMeta}</text>` +
    `<text x="36" y="316" font-family="Arial,sans-serif" font-weight="700" font-size="14" fill="#FFE58A" opacity="0.85">RISE VIDEO LIBRARY</text>` +
    `</svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

export function resolveVideoThumbnail(video) {
  if (video.customThumbBase64) return video.customThumbBase64;
  const customHref = safeUrl(video.customThumbUrl);
  if (customHref) return customHref;
  const parsed = parseVideoUrl(video.url);
  if (parsed.autoThumb) return parsed.autoThumb;
  return createPosterSvgUri({
    title: video.title,
    creator: video.creator,
    topic: video.topic,
    platform: parsed.platform
  });
}

export function compressThumbImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const targetW = 640;
        const targetH = 360;
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        const scale = Math.max(targetW / img.width, targetH / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (targetW - w) / 2, (targetH - h) / 2, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function fetchViaJsonp(url, callbackParam = 'callback', timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const cbName = `__riseJsonp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const script = document.createElement('script');
    const timer = setTimeout(() => { cleanup(); reject(new Error('Timeout')); }, timeoutMs);
    function cleanup() {
      clearTimeout(timer);
      delete window[cbName];
      script.remove();
    }
    window[cbName] = (data) => { cleanup(); resolve(data); };
    const sep = url.includes('?') ? '&' : '?';
    script.src = `${url}${sep}${callbackParam}=${encodeURIComponent(cbName)}`;
    script.async = true;
    script.onerror = () => { cleanup(); reject(new Error('Failed')); };
    document.head.appendChild(script);
  });
}

export async function fetchVideoOEmbedMetadata(rawUrl) {
  const parsed = parseVideoUrl(rawUrl);
  if (!parsed.valid) return null;
  let canonicalUrl = safeUrl(rawUrl);
  if (parsed.videoId && parsed.platform.startsWith('YouTube')) {
    canonicalUrl = `https://www.youtube.com/watch?v=${parsed.videoId}`;
  } else if (parsed.listId) {
    canonicalUrl = `https://www.youtube.com/playlist?list=${parsed.listId}`;
  }
  try {
    const data = await fetchViaJsonp(`https://noembed.com/embed?url=${encodeURIComponent(canonicalUrl)}`);
    if (data && !data.error && (data.title || data.author_name)) {
      return {
        title: String(data.title || '').trim(),
        creator: String(data.author_name || '').trim(),
        thumbnailUrl: String(data.thumbnail_url || parsed.autoThumb || '').trim()
      };
    }
  } catch {}
  if (parsed.platform === 'Vimeo') {
    try {
      const res = await fetch(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(canonicalUrl)}`);
      if (res.ok) {
        const d = await res.json();
        return {
          title: String(d.title || '').trim(),
          creator: String(d.author_name || '').trim(),
          thumbnailUrl: String(d.thumbnail_url || '').trim()
        };
      }
    } catch {}
  }
  return null;
}

export function attachSafeFallbackImg(containerEl) {
  if (!containerEl) return;
  containerEl.querySelectorAll('img[data-fallback-src]').forEach(img => {
    const applyFallback = () => {
      const fb = img.getAttribute('data-fallback-src');
      if (fb && img.src !== fb) img.src = fb;
    };
    img.addEventListener('error', applyFallback, { once: true });
    img.addEventListener('load', () => {
      if (img.naturalWidth === 120 && img.naturalHeight === 90) applyFallback();
    }, { once: true });
    if (img.complete && (img.naturalWidth === 0 || (img.naturalWidth === 120 && img.naturalHeight === 90))) {
      applyFallback();
    }
  });
}

export function encodeShareablePlaylistPayload(playlistTitle, videos = []) {
  const cleanVideos = videos.slice(0, 20).map(v => ({
    id: String(v.id || ('sh_' + Math.random().toString(36).slice(2, 8))),
    title: String(v.title || 'Shared Video').slice(0, 120),
    creator: String(v.creator || 'Creator').slice(0, 60),
    url: safeUrl(v.url || ''),
    topic: String(v.topic || 'Study'),
    semester: String(v.semester || 'all'),
    desc: String(v.desc || '').slice(0, 180)
  })).filter(v => v.url);

  const payload = {
    t: String(playlistTitle || 'RISE Shared Playlist').slice(0, 80),
    v: cleanVideos
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeShareablePlaylistPayload(encoded) {
  try {
    const b64 = String(encoded || '').replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(pad);
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || !Array.isArray(parsed.v)) return null;
    return {
      title: String(parsed.t || 'Shared Playlist'),
      videos: parsed.v.filter(x => x && safeUrl(x.url))
    };
  } catch {
    return null;
  }
}
