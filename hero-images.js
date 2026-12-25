/* ==========================================================================
   HERO-IMAGES.JS — Centralized Hero Background Image Config & Slide Engine
   - Alternates campus-building.jpg (center 45%) and campus-gate.jpg
     (center 35%) in exact sidebar order, starting with campus-building
     on the Dashboard.
   - Change any single entry below to give that tab its own photo later.
   - Missing images automatically fall back to the RISE emerald gradient.
   - Smooth 600ms slide-in from the right (respects prefers-reduced-motion).
   ========================================================================== */

(function () {
  const CAMPUS_BUILDING = {
    src: 'images/hero/campus-building.jpg',
    position: 'center 45%'
  };

  const CAMPUS_GATE = {
    src: 'images/hero/campus-gate.jpg',
    position: 'center 35%'
  };

  // Single config map in exact sidebar order (alternating building <-> gate)
  const RISE_HERO_IMAGES = {
    // HOME
    'dashboard':        { ...CAMPUS_BUILDING },
    // MY CAMPUS
    'community-feed':   { ...CAMPUS_GATE },
    'semester-chat':    { ...CAMPUS_BUILDING },
    'events':           { ...CAMPUS_GATE },
    'leaderboard':      { ...CAMPUS_BUILDING },
    'suggestions':      { ...CAMPUS_GATE },
    // ACADEMICS
    'study-hub':        { ...CAMPUS_BUILDING },
    'syllabus-tracker': { ...CAMPUS_GATE },
    'old-papers':       { ...CAMPUS_BUILDING },
    'upload-paper':     { ...CAMPUS_GATE },
    'assignments':      { ...CAMPUS_BUILDING },
    'exam-preparation': { ...CAMPUS_GATE },
    'labs':             { ...CAMPUS_BUILDING },
    'library':          { ...CAMPUS_GATE },
    // PRODUCTIVITY
    'productivity':     { ...CAMPUS_BUILDING },
    'projects':         { ...CAMPUS_GATE },
    'timetable':        { ...CAMPUS_BUILDING },
    // MY WELLNESS
    'wellness':         { ...CAMPUS_GATE },
    // AI TOOLS
    'astra-ai':         { ...CAMPUS_BUILDING },
    // ACCOUNT
    'profile':          { ...CAMPUS_GATE },
    'back-subjects':    { ...CAMPUS_BUILDING },
    'analytics':        { ...CAMPUS_GATE }
  };

  window.RISE_HERO_IMAGES = RISE_HERO_IMAGES;

  const PAGE_TO_KEY = {
    '':                      'dashboard',
    'index.html':            'dashboard',
    'events.html':           'events',
    'leaderboard.html':      'leaderboard',
    'suggestions.html':      'suggestions',
    'study.html':            'study-hub',
    'topics.html':           'syllabus-tracker',
    'old-papers.html':       'old-papers',
    'upload-paper.html':     'upload-paper',
    'academics.html':        'assignments',
    'labs.html':             'labs',
    'library.html':          'library',
    'productivity.html':     'productivity',
    'work.html':             'projects',
    'timetable.html':        'timetable',
    'wellness.html':         'wellness',
    'ai-study.html':         'astra-ai',
    'profile.html':          'profile',
    'add-back-subject.html': 'back-subjects',
    'analytics.html':        'analytics'
  };

  const HERO_SELECTOR = [
    '.pw-home-hero',
    '.acad-hero',
    '.dash-hero',
    '.events-hero',
    '.labs-hero',
    '.lib-hero',
    '.op-hero-banner',
    '.prod-hero',
    '.pf-hero-banner',
    '.well-hero',
    '.work-hero',
    '.up-hero',
    '.ai-welcome-hero-card',
    '.sv-hero'
  ].join(',');

  function getFilename() {
    const seg = window.location.pathname.split('/').pop() || 'index.html';
    return seg === '' ? 'index.html' : seg.toLowerCase();
  }

  function resolveInitialKey() {
    const file = getFilename();
    const hash = (window.location.hash || '').toLowerCase();
    if (file === 'index.html') {
      if (hash === '#chat') return 'semester-chat';
      if (hash === '#create-post' || hash === '#feed') return 'community-feed';
      return 'dashboard';
    }
    if (file === 'academics.html') {
      if (hash.includes('exam')) return 'exam-preparation';
      return 'assignments';
    }
    return PAGE_TO_KEY[file] || 'dashboard';
  }

  function normalizeEntry(entry) {
    if (!entry) return CAMPUS_BUILDING;
    if (typeof entry === 'string') return { src: entry, position: 'center 45%' };
    return {
      src: entry.src || CAMPUS_BUILDING.src,
      position: entry.position || 'center 45%'
    };
  }

  function ensureLayers(heroEl) {
    if (!heroEl) return null;
    heroEl.classList.add('rise-hero-host');

    let bg = heroEl.querySelector(':scope > .rise-hero-bg-layer');
    if (!bg) {
      bg = document.createElement('div');
      bg.className = 'rise-hero-bg-layer';
      bg.setAttribute('aria-hidden', 'true');
      heroEl.prepend(bg);
    }

    let overlay = heroEl.querySelector(':scope > .rise-hero-overlay-layer');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = 'rise-hero-overlay-layer';
      overlay.setAttribute('aria-hidden', 'true');
      bg.after(overlay);
    }
    return bg;
  }

  function applyHeroImage(heroEl, key) {
    if (!heroEl) return;
    const bg = ensureLayers(heroEl);
    const entry = normalizeEntry(RISE_HERO_IMAGES[key] || RISE_HERO_IMAGES['dashboard']);
    if (!entry.src || !bg) return;

    heroEl.dataset.riseHeroKey = key;

    const probe = new Image();
    probe.onload = function () {
      bg.classList.remove('is-loaded');
      bg.style.backgroundImage = 'url("' + entry.src + '")';
      bg.style.backgroundPosition = entry.position;
      bg.style.backgroundSize = 'cover';
      void bg.offsetWidth;
      bg.classList.add('is-loaded');
    };
    probe.onerror = function () {
      // Graceful emerald gradient fallback — no broken image icon
      bg.classList.remove('is-loaded');
      bg.style.backgroundImage = 'none';
    };
    probe.src = entry.src;
  }

  window.setRiseHero = function (key, targetEl) {
    const hero = targetEl || document.querySelector(HERO_SELECTOR);
    if (hero) applyHeroImage(hero, key);
  };

  function bindTabHeroSlides() {
    const file = getFilename();

    if (file === 'index.html') {
      const feedHero = document.querySelector('.feed-hero-strip');
      if (feedHero) applyHeroImage(feedHero, 'community-feed');

      document.getElementById('tabCommunityFeed')?.addEventListener('click', () => {
        window.setRiseHero('community-feed');
      });
      document.getElementById('tabGroupChat')?.addEventListener('click', () => {
        window.setRiseHero('semester-chat');
      });
      document.querySelectorAll('[data-tab="overview"], [data-tab="dashboard"]').forEach(btn => {
        btn.addEventListener('click', () => window.setRiseHero('dashboard'));
      });
    }

    if (file === 'academics.html') {
      document.querySelectorAll('[data-tab], .acad-tab').forEach(btn => {
        btn.addEventListener('click', () => {
          const t = (btn.dataset.tab || btn.textContent || '').toLowerCase();
          window.setRiseHero(t.includes('exam') ? 'exam-preparation' : 'assignments');
        });
      });
    }

    window.addEventListener('hashchange', () => {
      window.setRiseHero(resolveInitialKey());
    });
  }

  function init() {
    const primaryHero = document.querySelector(HERO_SELECTOR);
    if (primaryHero) {
      applyHeroImage(primaryHero, resolveInitialKey());
    }
    bindTabHeroSlides();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
