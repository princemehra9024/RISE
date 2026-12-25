/* ==========================================================================
   HERO-IMAGES.JS — Centralized Hero Background Image Config & Slide Engine
   - Add your photos at the paths listed in RISE_HERO_IMAGES below.
   - Missing images automatically fall back to the RISE emerald gradient.
   - Smooth 600ms slide-in from the right (respects prefers-reduced-motion).
   ========================================================================== */

(function () {
  const RISE_HERO_IMAGES = {
    'dashboard':        'images/hero/dashboard.jpg',
    'community-feed':   'images/hero/community-feed.jpg',
    'semester-chat':    'images/hero/semester-chat.jpg',
    'events':           'images/hero/events.jpg',
    'leaderboard':      'images/hero/leaderboard.jpg',
    'study-hub':        'images/hero/study-hub.jpg',
    'syllabus-tracker': 'images/hero/syllabus-tracker.jpg',
    'old-papers':       'images/hero/old-papers.jpg',
    'upload-paper':     'images/hero/upload-paper.jpg',
    'assignments':      'images/hero/assignments.jpg',
    'exam-preparation': 'images/hero/exam-preparation.jpg',
    'timetable':        'images/hero/timetable.jpg',
    'productivity':     'images/hero/productivity.jpg',
    'projects':         'images/hero/projects.jpg',
    'wellness':         'images/hero/wellness.jpg',
    'analytics':        'images/hero/analytics.jpg',
    'profile':          'images/hero/profile.jpg',
    'back-subjects':    'images/hero/back-subjects.jpg',
    'astra-ai':         'images/hero/astra-ai.jpg',
    'labs':             'images/hero/labs.jpg',
    'library':          'images/hero/library.jpg',
    'suggestions':      'images/hero/suggestions.jpg'
  };

  window.RISE_HERO_IMAGES = RISE_HERO_IMAGES;

  const PAGE_TO_KEY = {
    '':                     'dashboard',
    'index.html':           'dashboard',
    'events.html':          'events',
    'leaderboard.html':     'leaderboard',
    'study.html':           'study-hub',
    'topics.html':          'syllabus-tracker',
    'old-papers.html':      'old-papers',
    'upload-paper.html':    'upload-paper',
    'academics.html':       'assignments',
    'timetable.html':       'timetable',
    'productivity.html':    'productivity',
    'work.html':            'projects',
    'wellness.html':        'wellness',
    'analytics.html':       'analytics',
    'profile.html':         'profile',
    'add-back-subject.html':'back-subjects',
    'ai-study.html':        'astra-ai',
    'labs.html':            'labs',
    'library.html':         'library',
    'suggestions.html':     'suggestions'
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
    const src = RISE_HERO_IMAGES[key] || RISE_HERO_IMAGES['dashboard'];
    if (!src || !bg) return;

    heroEl.dataset.riseHeroKey = key;

    const probe = new Image();
    probe.onload = function () {
      // Restart slide-in animation cleanly on tab change
      bg.classList.remove('is-loaded');
      bg.style.backgroundImage = 'url("' + src + '")';
      void bg.offsetWidth;
      bg.classList.add('is-loaded');
    };
    probe.onerror = function () {
      // Graceful emerald gradient fallback — never show a broken image
      bg.classList.remove('is-loaded');
      bg.style.backgroundImage = 'none';
    };
    probe.src = src;
  }

  window.setRiseHero = function (key, targetEl) {
    const hero = targetEl || document.querySelector(HERO_SELECTOR);
    if (hero) applyHeroImage(hero, key);
  };

  function bindTabHeroSlides() {
    const file = getFilename();

    // Home dashboard / Community Feed / Semester Chat tabs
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

    // Academics: Assignments vs Exam Preparation tabs
    if (file === 'academics.html') {
      document.querySelectorAll('[data-tab], .acad-tab').forEach(btn => {
        btn.addEventListener('click', () => {
          const t = (btn.dataset.tab || btn.textContent || '').toLowerCase();
          window.setRiseHero(t.includes('exam') ? 'exam-preparation' : 'assignments');
        });
      });
    }

    // Hash change sync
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
