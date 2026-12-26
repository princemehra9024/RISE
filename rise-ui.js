/* ==========================================================================
   RISE-UI.JS — Unified Navigation Shell, Lucide Icons, Search & Notifications
   ========================================================================== */
(function () {
  const RISE_COURSES = ['IMCA', 'MCA', 'BCA', 'B.Sc IT', 'B.Tech CSE'];
  const RISE_SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8];

  window.RISE_CONFIG = {
    COURSES: RISE_COURSES.slice(),
    SEMESTERS: RISE_SEMESTERS.slice()
  };

  const PAGE_META = {
    'index.html':            { current: 'Campus Dashboard', placeholder: 'Search modules, papers, planner, events...' },
    'study.html':            { section: 'Academics', sectionUrl: 'study.html', current: 'Study Hub' },
    'topics.html':           { section: 'Academics', sectionUrl: 'study.html', current: 'Syllabus Tracker' },
    'old-papers.html':       { section: 'Academics', sectionUrl: 'study.html', current: 'Old Papers' },
    'upload-paper.html':     { section: 'Academics', sectionUrl: 'old-papers.html', current: 'Upload Paper' },
    'academics.html':        { section: 'Academics', sectionUrl: 'study.html', current: 'Assignments & Exams' },
    'labs.html':             { section: 'Academics', sectionUrl: 'study.html', current: 'Lab Practicals' },
    'library.html':          { section: 'Academics', sectionUrl: 'study.html', current: 'Video Library' },
    'timetable.html':        { section: 'Academics', sectionUrl: 'study.html', current: 'Class Timetable' },
    'events.html':           { section: 'Campus', sectionUrl: 'index.html#create-post', current: 'Events & Quizzes' },
    'leaderboard.html':      { section: 'Campus', sectionUrl: 'index.html#create-post', current: 'Leaderboard' },
    'suggestions.html':      { section: 'Campus', sectionUrl: 'index.html#create-post', current: 'Community Videos' },
    'productivity.html':     { section: 'Productivity', sectionUrl: 'productivity.html', current: 'Productivity & Planner' },
    'work.html':             { section: 'Productivity', sectionUrl: 'productivity.html', current: 'Projects' },
    'wellness.html':         { current: 'My Wellness' },
    'ai-study.html':         { section: 'AI Tools', sectionUrl: 'ai-study.html', current: 'Astra AI' },
    'profile.html':          { section: 'Account', sectionUrl: 'profile.html', current: 'Profile & Settings' },
    'add-back-subject.html': { section: 'Profile', sectionUrl: 'profile.html', current: 'Add Back Subject' },
    'analytics.html':        { section: 'Account', sectionUrl: 'profile.html', current: 'Analytics & Settings' }
  };

  const NAV_SECTIONS = [
    {
      id: 'home',
      title: 'HOME',
      items: [
        { label: 'Campus Dashboard', url: 'index.html', match: ['index.html', ''], hashMatch: [''], icon: 'LayoutDashboard' }
      ]
    },
    {
      id: 'campus',
      title: 'MY CAMPUS',
      items: [
        { label: 'Community Hub', url: 'index.html#create-post', match: ['index.html'], hashMatch: ['#create-post', '#chat'], icon: 'MessageSquare' },
        { label: 'Events & Quizzes', url: 'events.html', match: ['events.html'], icon: 'CalendarCheck' },
        { label: 'Leaderboard', url: 'leaderboard.html', match: ['leaderboard.html'], icon: 'Trophy' },
        { label: 'Community Videos', url: 'suggestions.html', match: ['suggestions.html'], icon: 'PlaySquare' }
      ]
    },
    {
      id: 'academics',
      title: 'ACADEMICS',
      items: [
        { label: 'Study Hub', url: 'study.html', match: ['study.html'], icon: 'GraduationCap' },
        { label: 'Syllabus Tracker', url: 'topics.html', match: ['topics.html'], icon: 'BookOpen' },
        { label: 'Old Papers', url: 'old-papers.html', match: ['old-papers.html', 'upload-paper.html'], icon: 'Files' },
        { label: 'Assignments & Exams', url: 'academics.html', match: ['academics.html'], icon: 'ClipboardCheck' },
        { label: 'Lab Practicals', url: 'labs.html', match: ['labs.html'], icon: 'FlaskConical' },
        { label: 'Video Library', url: 'library.html', match: ['library.html'], icon: 'BookmarkCheck' }
      ]
    },
    {
      id: 'productivity',
      title: 'PRODUCTIVITY',
      items: [
        { label: 'Productivity & Planner', url: 'productivity.html', match: ['productivity.html'], hashMatch: ['', '#overview', '#scheduler', '#tasks', '#timer', '#goals'], icon: 'Timer' },
        { label: 'Projects', url: 'productivity.html#projects', match: ['productivity.html', 'work.html'], hashMatch: ['#projects'], icon: 'FolderKanban' }
      ]
    },
    {
      id: 'wellness',
      title: 'MY WELLNESS',
      items: [
        {
          id: 'wellness-overview',
          label: 'Wellness Overview',
          url: 'wellness.html',
          match: ['wellness.html'],
          icon: 'HeartPulse'
        }
      ]
    },
    {
      id: 'ai',
      title: 'AI TOOLS',
      items: [
        { label: 'Astra AI', url: 'ai-study.html', match: ['ai-study.html'], icon: 'Sparkles', badge: 'AI' }
      ]
    },
    {
      id: 'account',
      title: 'ACCOUNT',
      items: [
        { label: 'Profile', url: 'profile.html', match: ['profile.html', 'add-back-subject.html'], icon: 'CircleUserRound' },
        { label: 'Analytics & Settings', url: 'analytics.html', match: ['analytics.html'], icon: 'ChartNoAxesCombined' }
      ]
    }
  ];

  const SEARCH_MODULES = [
    { title: 'Campus Dashboard', sub: 'Unified daily overview', url: 'index.html', keys: 'home dashboard campus overview' },
    { title: 'Community Feed', sub: 'Campus posts & study notes', url: 'index.html#create-post', keys: 'community feed posts notes' },
    { title: 'Semester Chat', sub: 'Same-semester live batch chat', url: 'index.html#chat', keys: 'semester chat room batch messaging' },
    { title: 'Events & Quizzes', sub: 'Campus quizzes & challenges', url: 'events.html', keys: 'events quizzes challenge badges' },
    { title: 'Leaderboard', sub: 'Top campus scholars', url: 'leaderboard.html', keys: 'leaderboard ranking points' },
    { title: 'Community Videos', sub: 'RISE, tech & semester study videos', url: 'suggestions.html', keys: 'community suggestions videos youtube tech semester playlist' },
    { title: 'Study Hub', sub: 'Subjects & semester progress', url: 'study.html', keys: 'study hub subjects syllabus' },
    { title: 'Syllabus Tracker', sub: 'Unit & topic mastery', url: 'topics.html', keys: 'topics syllabus units progress' },
    { title: 'Old Papers', sub: 'University paper archives', url: 'old-papers.html', keys: 'old papers pyq exam pdf' },
    { title: 'Assignments', sub: 'Deadlines & coursework tasks', url: 'academics.html#assignments', keys: 'assignments deadlines tasks coursework' },
    { title: 'Exam Preparation', sub: 'Exam schedule & revision checklists', url: 'academics.html#exams', keys: 'exams preparation revision tests' },
    { title: 'Lab Practicals', sub: 'Create & solve coding labs', url: 'labs.html', keys: 'lab practicals coding open selective submit score' },
    { title: 'Video Library', sub: 'All saved study videos & playlists', url: 'library.html', keys: 'library saved videos bookmarks watch later notes' },
    { title: 'Productivity & Planner', sub: 'Focus timer, tasks, scheduler & goals', url: 'productivity.html', keys: 'productivity planner timer tasks scheduler goals habits' },
    { title: 'Projects', sub: 'Project cards & deliverables tracker', url: 'productivity.html#projects', keys: 'projects work todo deliverables' },
    { title: 'Wellness Overview', sub: 'Hydration, activity, sleep & mood', url: 'wellness.html', keys: 'wellness water hydration activity sleep mood' },
    { title: 'Astra AI', sub: 'Context-aware AI study assistant', url: 'ai-study.html', keys: 'astra ai assistant study buddy help' },
    { title: 'Profile', sub: 'Identity, backlogs & achievements', url: 'profile.html', keys: 'profile account badges report' },
    { title: 'Analytics', sub: 'Academic, productivity & wellness', url: 'analytics.html', keys: 'analytics charts progress' },
    { title: 'Settings', sub: 'Study targets & notification settings', url: 'analytics.html#preferences', keys: 'settings preferences targets notifications' },
    { title: 'Upload Question Paper', sub: 'Contribute & earn +10 pts', url: 'upload-paper.html', keys: 'upload contribute paper pdf' }
  ];

  function getActiveFilename() {
    const seg = window.location.pathname.split('/').pop() || 'index.html';
    return seg === '' ? 'index.html' : seg;
  }

  function isNavItemActive(item, currentPage, currentHash) {
    if (!item || !Array.isArray(item.match) || !item.match.includes(currentPage)) return false;
    if (Array.isArray(item.hashMatch)) {
      return item.hashMatch.includes(currentHash);
    }
    if (typeof item.hashMatch === 'string') {
      return item.hashMatch === currentHash || (item.hashMatch === '' && !currentHash);
    }
    return true;
  }

  function readUiStateMap(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function writeUiStateMap(key, map) {
    try {
      localStorage.setItem(key, JSON.stringify(map));
    } catch {}
  }

  function renderUnifiedSidebar(iconSvg) {
    const aside = document.querySelector('.sidebar');
    if (aside) {
      if (!aside.querySelector('.sidebar-brand')) {
        aside.innerHTML = `
          <div class="sidebar-brand">
            <a href="index.html" class="sb-brand-link">
              <span class="sb-logo-mark"><img src="assets/rise-logo-r.png" alt="RISE" class="rise-logo-symbol-img"></span>
              <div class="sb-brand-text">
                <div class="sb-brand-row"><span class="sb-rise">RISE</span></div>
                <span class="sb-tagline">LEARN. CONNECT. GROW.</span>
              </div>
            </a>
            <button type="button" class="sb-collapse-btn" id="sidebarCollapseBtn" aria-label="Toggle sidebar">${iconSvg('ChevronLeft', 16)}</button>
          </div>
          <nav class="sidebar-nav" aria-label="Main navigation"></nav>
          <div class="sb-user-footer">
            <a href="profile.html" class="sb-user-link">
              <div class="sb-user-avatar" id="sbUserAvatar">RS</div>
              <div class="sb-user-meta">
                <div class="sb-user-name" id="sbUserName">RISE Scholar</div>
                <div class="sb-user-role" id="sbUserRole">Campus Student</div>
              </div>
            </a>
          </div>
        `;
      } else {
        const brandCopy = aside.querySelector('.sb-brand-text');
        if (brandCopy) {
          brandCopy.innerHTML = `
            <div class="sb-brand-row"><span class="sb-rise">RISE</span></div>
            <span class="sb-tagline">LEARN. CONNECT. GROW.</span>
          `;
        }
      }
    }

    const nav = document.querySelector('.sidebar .sidebar-nav');
    if (!nav) return;

    const currentPage = getActiveFilename();
    const currentHash = window.location.hash || '';
    const savedGroups = readUiStateMap('rise_nav_expanded_groups');
    const savedSubs = readUiStateMap('rise_nav_expanded_subs');

    const renderLink = (item, extraClass = '') => {
      const childActive = Array.isArray(item.children)
        ? item.children.some(c => isNavItemActive(c, currentPage, currentHash))
        : false;
      const isSelfActive = isNavItemActive(item, currentPage, currentHash);
      const isActive = isSelfActive || childActive;

      if (Array.isArray(item.children) && item.children.length > 0) {
        const subExpanded = typeof savedSubs[item.id] === 'boolean'
          ? (savedSubs[item.id] || isActive)
          : isActive;

        const childrenHtml = item.children.map(sub => {
          const subActive = isNavItemActive(sub, currentPage, currentHash);
          return `
            <a href="${sub.url}" class="sb-nav-item sb-sub-item ${subActive ? 'active' : ''}" data-nav-url="${sub.url}">
              <span class="sb-icon">${iconSvg(sub.icon, 16)}</span>
              <span>${sub.label}</span>
            </a>
          `;
        }).join('');

        return `
          <div class="sb-parent-wrap ${subExpanded ? '' : 'is-sub-collapsed'}" data-sub-wrap="${item.id}">
            <div class="sb-parent-row">
              <a href="${item.url}" class="sb-nav-item ${isActive ? 'active' : ''}" data-nav-url="${item.url}" title="${item.label}">
                <span class="sb-icon">${iconSvg(item.icon, 18)}</span>
                <span>${item.label}</span>
              </a>
              <button type="button" class="sb-sub-toggle" data-toggle-sub="${item.id}" aria-expanded="${subExpanded}" aria-label="Toggle ${item.label} sub-items">
                ${iconSvg('ChevronDown', 13)}
              </button>
            </div>
            <div class="sb-sub-panel">
              <div class="sb-sub-list">${childrenHtml}</div>
            </div>
          </div>
        `;
      }

      return `
        <a href="${item.url}" class="sb-nav-item ${extraClass} ${isActive ? 'active' : ''}" data-nav-url="${item.url}" title="${item.label}">
          <span class="sb-icon">${iconSvg(item.icon, 18)}</span>
          <span>${item.label}</span>
          ${item.badge ? `<span class="sb-beta-pill">${item.badge}</span>` : ''}
        </a>
      `;
    };

    nav.innerHTML = NAV_SECTIONS.map(sec => {
      const hasActive = sec.items.some(item =>
        isNavItemActive(item, currentPage, currentHash) ||
        (Array.isArray(item.children) && item.children.some(c => isNavItemActive(c, currentPage, currentHash)))
      );
      const isExpanded = typeof savedGroups[sec.id] === 'boolean'
        ? (savedGroups[sec.id] || hasActive)
        : (sec.id === 'home' || hasActive);

      const itemsHtml = sec.items.map(item => renderLink(item)).join('');
      return `
        <div class="nav-group ${hasActive ? 'has-active' : ''} ${isExpanded ? '' : 'is-collapsed'}" data-nav-group="${sec.id}">
          <button type="button" class="nav-group-btn" data-toggle-group="${sec.id}" aria-expanded="${isExpanded}">
            <span>${sec.title}</span>
            <span class="nav-group-chevron">${iconSvg('ChevronDown', 13)}</span>
          </button>
          <div class="nav-group-panel">
            <div class="nav-group-items">${itemsHtml}</div>
          </div>
        </div>
      `;
    }).join('');

    // Collapsible category toggle listeners
    nav.querySelectorAll('[data-toggle-group]').forEach(btn => {
      btn.addEventListener('click', () => {
        const gid = btn.dataset.toggleGroup;
        const groupEl = btn.closest('.nav-group');
        if (!groupEl) return;
        const nowCollapsed = groupEl.classList.toggle('is-collapsed');
        btn.setAttribute('aria-expanded', String(!nowCollapsed));
        const st = readUiStateMap('rise_nav_expanded_groups');
        st[gid] = !nowCollapsed;
        writeUiStateMap('rise_nav_expanded_groups', st);
      });
    });

    // Nested sub-menu toggle listeners (Productivity & Planner / Wellness Overview)
    nav.querySelectorAll('[data-toggle-sub]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const sid = btn.dataset.toggleSub;
        const wrapEl = btn.closest('.sb-parent-wrap');
        if (!wrapEl) return;
        const nowCollapsed = wrapEl.classList.toggle('is-sub-collapsed');
        btn.setAttribute('aria-expanded', String(!nowCollapsed));
        const st = readUiStateMap('rise_nav_expanded_subs');
        st[sid] = !nowCollapsed;
        writeUiStateMap('rise_nav_expanded_subs', st);
      });
    });

    // Handle same-page hash navigation smoothly (e.g., index.html#chat opens Semester Chat tab)
    nav.querySelectorAll('a.sb-nav-item').forEach(link => {
      link.addEventListener('click', () => {
        document.body.classList.remove('mobile-nav-open');
        const href = link.getAttribute('href') || '';
        if (currentPage === 'index.html' && href === 'index.html#chat') {
          document.getElementById('tabGroupChat')?.click();
          document.getElementById('homeCommunitySection')?.scrollIntoView({ behavior: 'smooth' });
        } else if (currentPage === 'index.html' && href === 'index.html#create-post') {
          document.getElementById('tabCommunityFeed')?.click();
          document.getElementById('create-post')?.scrollIntoView({ behavior: 'smooth' });
        } else if (currentPage === 'index.html' && href === 'index.html') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
    });

    if (currentPage === 'index.html' && currentHash === '#chat') {
      setTimeout(() => document.getElementById('tabGroupChat')?.click(), 120);
    } else if (currentPage === 'index.html' && currentHash === '#create-post') {
      setTimeout(() => document.getElementById('tabCommunityFeed')?.click(), 120);
    }
  }

  function hydrateCourseAndSemesterSelects() {
    document.querySelectorAll('select[data-rise-courses]').forEach((sel) => {
      const mode = sel.getAttribute('data-rise-courses') || 'plain';
      const prev = sel.value;
      const opts = [];
      if (mode === 'all') {
        opts.push('<option value="all">All Courses</option>');
      } else if (mode === 'placeholder') {
        opts.push('<option value="">Select course</option>');
      }
      RISE_COURSES.forEach((c) => {
        const label = mode === 'prefixed' ? `Course: ${c}` : c;
        opts.push(`<option value="${escapeHtml(c)}">${escapeHtml(label)}</option>`);
      });
      sel.innerHTML = opts.join('');
      if (prev && Array.from(sel.options).some(o => o.value === prev)) {
        sel.value = prev;
      } else if (mode === 'placeholder' || mode === 'all') {
        sel.value = mode === 'all' ? 'all' : '';
      } else if (RISE_COURSES.includes('IMCA')) {
        sel.value = 'IMCA';
      }
    });

    document.querySelectorAll('select[data-rise-semesters]').forEach((sel) => {
      const mode = sel.getAttribute('data-rise-semesters') || 'plain';
      const prev = sel.value;
      const opts = [];
      if (mode === 'all') {
        opts.push('<option value="all">All Semesters (1–8)</option>');
      } else if (mode === 'all-empty') {
        opts.push('<option value="">All Semesters (1–8)</option>');
      } else if (mode === 'placeholder') {
        opts.push('<option value="" disabled selected>Select Semester</option>');
      }
      RISE_SEMESTERS.forEach((s) => {
        const label = mode === 'short' ? `Sem ${s}` : `Semester ${s}`;
        opts.push(`<option value="${s}">${label}</option>`);
      });
      sel.innerHTML = opts.join('');
      if (prev && Array.from(sel.options).some(o => o.value === prev)) {
        sel.value = prev;
      } else if (mode === 'all') {
        sel.value = 'all';
      } else if (mode === 'all-empty' || mode === 'placeholder') {
        sel.value = '';
      }
    });
  }

  function renderUnifiedTopbar(iconSvg) {
    const topbar = document.querySelector('.rise-topbar');
    if (!topbar) return;
    const currentPage = getActiveFilename();
    const meta = PAGE_META[currentPage] || { current: 'Campus' };
    const prevName = document.getElementById('topbarUserName')?.textContent || 'Student';
    const existingThemeBtn = document.getElementById('btnThemeToggle');

    const sectionCrumb = meta.section
      ? `<a href="${escapeHtml(meta.sectionUrl || 'index.html')}" class="rise-breadcrumb-brand">${escapeHtml(meta.section)}</a><span class="rise-breadcrumb-sep">/</span>`
      : '';

    topbar.innerHTML = `
      <div class="rise-topbar-left">
        <button type="button" class="rise-mobile-menu-btn" id="riseMobileMenuBtn" aria-label="Open menu">
          ${iconSvg('Menu', 20)}
        </button>
        <a href="index.html" class="rise-topbar-mobile-logo" aria-label="RISE Home">
          <span class="rise-brand-badge"><img src="assets/rise-logo-r.png" alt="RISE" class="rise-logo-symbol-img"></span>
        </a>
        <nav class="rise-breadcrumb" aria-label="Breadcrumb">
          <a href="index.html" class="rise-breadcrumb-brand">RISE</a>
          <span class="rise-breadcrumb-sep">/</span>
          ${sectionCrumb}
          <span class="rise-breadcrumb-current">${escapeHtml(meta.current)}</span>
        </nav>
      </div>

      <div class="rise-search-wrap">
        <span class="rise-search-icon">${iconSvg('Search', 16)}</span>
        <input type="search" id="riseSearchInput" class="rise-search-input" placeholder="${escapeHtml(meta.placeholder || 'Search modules, papers, planner, events...')}" autocomplete="off">
        <div id="riseSearchResults" class="rise-search-results"></div>
      </div>

      <div class="rise-topbar-right">
        <button type="button" class="rise-avatar-btn" id="riseUserMenuBtn" aria-label="Student menu">
          <span class="rise-avatar-circle" id="topbarUserAvatar">RS</span>
          <span class="rise-avatar-name" id="topbarUserName">${escapeHtml(prevName)}</span>
        </button>
        <div id="riseUserMenu" class="rise-dropdown">
          <div class="rise-dropdown-header"><span class="rise-dropdown-title">Student Account</span></div>
          <a href="profile.html" class="rise-dropdown-link">My Profile</a>
          <a href="study.html" class="rise-dropdown-link">Study Hub</a>
          <a href="productivity.html" class="rise-dropdown-link">Productivity &amp; Planner</a>
          <a href="analytics.html#preferences" class="rise-dropdown-link">Settings</a>
          <button type="button" id="signOutBtn" class="rise-dropdown-link">Sign Out</button>
        </div>
      </div>
    `;

    const rightBox = topbar.querySelector('.rise-topbar-right');
    if (existingThemeBtn && rightBox) {
      rightBox.prepend(existingThemeBtn);
    }

    const signOutEl = document.getElementById('signOutBtn');
    if (signOutEl) {
      signOutEl.addEventListener('click', async () => {
        try {
          localStorage.removeItem('rise_is_logged_in');
          localStorage.removeItem('rise_cached_profile');
          document.documentElement.classList.remove('rise-authed');
          const { auth } = await import('./firebase-config.js');
          const { signOut } = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js');
          await signOut(auth);
        } catch {}
        window.location.href = 'index.html';
      });
    }
  }

  function renderUnifiedFooter() {
    let footer = document.querySelector('footer.rise-footer');
    if (!footer) {
      const targetParent = document.querySelector('.dash-wrap')?.parentElement || document.body;
      const dashWrap = document.querySelector('.dash-wrap');
      if (targetParent && dashWrap) {
        footer = document.createElement('footer');
        footer.className = 'rise-footer dash-footer';
        dashWrap.insertAdjacentElement('afterend', footer);
      }
    }
    if (!footer) return;

    const currentYear = new Date().getFullYear();
    footer.innerHTML = `
      <div class="rf-blob rf-blob-1"></div>
      <div class="rf-blob rf-blob-2"></div>
      <div class="rf-blob rf-blob-3"></div>
      <div class="rf-acronym-strip">
        <div class="rf-acronym-item"><span class="rf-acr-letter">R</span><span class="rf-acr-word">Review</span></div>
        <div class="rf-acronym-item"><span class="rf-acr-letter">I</span><span class="rf-acr-word">Improve</span></div>
        <div class="rf-acronym-item"><span class="rf-acr-letter">S</span><span class="rf-acr-word">Study</span></div>
        <div class="rf-acronym-item"><span class="rf-acr-letter">E</span><span class="rf-acr-word">Excel</span></div>
      </div>
      <div class="rf-acronym-rule"></div>
      <div class="rise-footer-inner">
        <div class="rf-brand-col">
          <div class="rf-logo">
            <span class="rise-brand-badge"><img src="assets/rise-logo-r.png" alt="RISE" class="rise-logo-symbol-img"></span>
            <span class="rf-logo-rise">RISE</span>
          </div>
          <p class="rf-tagline">LEARN. CONNECT. GROW.</p>
          <p class="rf-sub-desc">A student-first platform built to track progress, access resources and achieve academic excellence.</p>
          <div class="rf-powered"><span class="rf-powered-dot"></span><span class="rf-powered-label">Powered by</span><span class="rf-powered-name">Educant</span></div>
          <p class="rf-copyright">&copy; ${currentYear} RISE Platform &middot; All rights reserved</p>
        </div>
        <div class="rf-links-col">
          <span class="rf-col-heading">Academics</span>
          <a href="study.html">Study Hub</a>
          <a href="topics.html">Syllabus Tracker</a>
          <a href="old-papers.html">Old Papers</a>
          <a href="academics.html">Assignments &amp; Exams</a>
        </div>
        <div class="rf-links-col">
          <span class="rf-col-heading">Campus &amp; Tools</span>
          <a href="index.html">Campus Dashboard</a>
          <a href="events.html">Events &amp; Quizzes</a>
          <a href="labs.html">Lab Practicals</a>
          <a href="suggestions.html">Community Videos</a>
          <a href="productivity.html">Productivity &amp; Planner</a>
        </div>
        <div class="rf-credits-col">
          <span class="rf-made-label">Crafted for Campus</span>
          <p class="rf-made-love">Built with <strong>&#10022;</strong> for students across every semester</p>
          <div class="rf-credits-grid">
            <div class="rf-credit-item is-founder"><span class="rf-credit-av">P</span><div class="rf-credit-info"><span class="rf-credit-name">Priyanshu</span><span class="rf-credit-role">Founder</span></div></div>
            <div class="rf-credit-item"><span class="rf-credit-av">P</span><div class="rf-credit-info"><span class="rf-credit-name">Prince Mehra</span><span class="rf-credit-role">Lead Developer</span></div></div>
          </div>
        </div>
      </div>
      <div class="rf-bottom-bar">
        <div class="rf-bottom-left">
          <span class="rf-bottom-copy">&copy; ${currentYear} RISE &nbsp;&middot;&nbsp; Review &middot; Improve &middot; Study &middot; Excel</span>
          <div class="rf-bottom-pills">
            <span class="rf-bottom-pill">Semesters 1&ndash;8</span>
            <span class="rf-bottom-pill">Open Platform</span>
            <span class="rf-bottom-pill">Student First</span>
          </div>
        </div>
        <div class="rf-bottom-right">
          <a href="https://executiveplans.antideploy.com/" target="_blank" rel="noopener noreferrer" class="ep-card">
            <div class="ep-noise"></div>
            <div class="ep-logo"><span class="ep-logo-mark">EP</span><span class="ep-logo-text">EXECUTIVE <strong>PLANS</strong></span><div class="ep-ornament"><div class="ep-line-l"></div><div class="ep-diamond"></div><div class="ep-line-r"></div></div></div>
            <div class="ep-content"><h3>CRAFTED WITH <span class="ep-accent">PURPOSE.</span></h3><p class="ep-sub">Designed &amp; Developed by Executive Plans</p><div class="ep-divider"></div><p class="ep-desc">We build modern digital experiences<br>that help businesses grow.</p></div>
            <div class="ep-bottom"><span class="ep-explore">EXPLORE OUR WORK <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 17L17 7M17 7H7M17 7V17"/></svg></span><span class="ep-domain">executiveplans.antideploy.com</span></div>
            <div class="ep-shine"></div>
          </a>
        </div>
      </div>
    `;
  }

  function populateChromeIcons(iconSvg) {
    const collapseBtn = document.getElementById('sidebarCollapseBtn');
    if (collapseBtn && !collapseBtn.querySelector('svg')) {
      collapseBtn.innerHTML = iconSvg('ChevronLeft', 16);
    }
    const mobileMenuBtn = document.getElementById('riseMobileMenuBtn');
    if (mobileMenuBtn && !mobileMenuBtn.querySelector('svg')) {
      mobileMenuBtn.innerHTML = iconSvg('Menu', 20);
    }
    document.querySelectorAll('.rise-search-icon').forEach(el => {
      if (!el.querySelector('svg')) el.innerHTML = iconSvg('Search', 16);
    });
  }

  function renderUnifiedMobileNav(iconSvg) {
    const mob = document.querySelector('.mobile-bottom-nav');
    if (!mob) return;
    const currentPage = getActiveFilename();
    const tabs = [
      { label: 'Home', url: 'index.html', match: ['index.html', ''], icon: 'Home' },
      { label: 'Campus', url: 'events.html', match: ['events.html', 'leaderboard.html', 'suggestions.html'], icon: 'CalendarCheck' },
      { label: 'Academics', url: 'study.html', match: ['study.html', 'topics.html', 'old-papers.html', 'upload-paper.html', 'academics.html', 'labs.html', 'library.html'], icon: 'GraduationCap' },
      { label: 'Planner', url: 'productivity.html', match: ['productivity.html', 'work.html', 'wellness.html', 'ai-study.html'], icon: 'Timer' },
      { label: 'Profile', url: 'profile.html', match: ['profile.html', 'analytics.html', 'add-back-subject.html'], icon: 'CircleUserRound' }
    ];
    mob.innerHTML = tabs.map(t => {
      const active = t.match.includes(currentPage);
      return `<a href="${t.url}" class="${active ? 'active' : ''}"><span class="mob-icon">${iconSvg(t.icon, 20)}</span><span>${t.label}</span></a>`;
    }).join('');
  }

  async function initNotificationCenter(dataMod, iconSvg) {
    const topbarRight = document.querySelector('.rise-topbar-right');
    if (!topbarRight) return;

    // Ensure Notification Bell & Drawer exist on every page with .rise-topbar-right
    let notifBtn = document.getElementById('riseNotifBtn');
    let notifMenu = document.getElementById('riseNotifMenu');
    if (!notifBtn) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rise-icon-btn';
      btn.id = 'riseNotifBtn';
      btn.title = 'Notifications';
      btn.setAttribute('aria-label', 'Notifications');
      btn.innerHTML = `${iconSvg('Bell', 18)}<span class="rise-notif-count is-zero" id="riseNotifCount">0</span>`;

      const menu = document.createElement('div');
      menu.id = 'riseNotifMenu';
      menu.className = 'rise-dropdown';
      topbarRight.prepend(menu);
      topbarRight.prepend(btn);
      notifBtn = btn;
      notifMenu = menu;
    } else if (!document.getElementById('riseNotifCount')) {
      notifBtn.innerHTML = `${iconSvg('Bell', 18)}<span class="rise-notif-count is-zero" id="riseNotifCount">0</span>`;
    }

    let activeCat = 'all';

    const renderNotifications = async () => {
      const store = await dataMod.loadBucket('notifications');
      const allItems = Array.isArray(store.items) ? store.items : [];
      const unreadCount = allItems.filter(i => !i.read).length;

      const countEl = document.getElementById('riseNotifCount');
      const dotEl = notifBtn.querySelector('.rise-notif-dot');
      if (countEl) {
        countEl.textContent = unreadCount > 9 ? '9+' : String(unreadCount);
        countEl.classList.toggle('is-zero', unreadCount === 0);
      }
      if (dotEl) dotEl.classList.toggle('is-hidden', unreadCount === 0);

      const filtered = activeCat === 'all'
        ? allItems
        : allItems.filter(i => i.category === activeCat);

      notifMenu.innerHTML = `
        <div class="rise-dropdown-header">
          <span class="rise-dropdown-title">Notifications</span>
          <button type="button" class="rise-dropdown-action" id="riseMarkAllReadBtn">Mark all read</button>
        </div>
        <div class="rise-notif-filters">
          ${['all', 'assignment', 'exam', 'study', 'hydration'].map(c => `
            <button type="button" class="rise-notif-chip ${activeCat === c ? 'active' : ''}" data-ncat="${c}">
              ${c === 'all' ? 'All' : c.charAt(0).toUpperCase() + c.slice(1)}
            </button>
          `).join('')}
        </div>
        <div class="rise-notif-list">
          ${filtered.length === 0
            ? `<div class="rise-empty-box" style="padding:18px 12px;">No notifications in this view.</div>`
            : filtered.map(n => `
              <div class="rise-notif-item ${n.read ? '' : 'unread'}" data-nid="${n.id}">
                <div class="rise-notif-item-body">
                  <strong>${escapeHtml(n.title)}</strong>
                  <span>${escapeHtml(n.message)}</span>
                  <div class="rise-notif-item-meta">${escapeHtml(n.category)} · ${formatShortDate(n.createdAt)}</div>
                </div>
                <button type="button" class="rise-notif-del" data-del-nid="${n.id}" title="Delete notification" aria-label="Delete notification">×</button>
              </div>
            `).join('')
          }
        </div>
        <div style="margin-top:8px; padding-top:8px; border-top:1px solid var(--border-subtle); display:flex; justify-content:space-between;">
          <a href="academics.html" class="rise-dropdown-link" style="padding:5px 8px; font-size:0.76rem;">Assignments &amp; Exams</a>
          <a href="analytics.html#preferences" class="rise-dropdown-link" style="padding:5px 8px; font-size:0.76rem; justify-content:flex-end;">Preferences</a>
        </div>
      `;

      notifMenu.querySelectorAll('.rise-notif-chip').forEach(ch => {
        ch.addEventListener('click', (e) => {
          e.stopPropagation();
          activeCat = ch.dataset.ncat;
          renderNotifications();
        });
      });

      notifMenu.querySelector('#riseMarkAllReadBtn')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        const updated = { items: allItems.map(i => ({ ...i, read: true })) };
        await dataMod.saveBucket('notifications', updated);
        renderNotifications();
      });

      notifMenu.querySelectorAll('[data-del-nid]').forEach(del => {
        del.addEventListener('click', async (e) => {
          e.stopPropagation();
          const id = del.getAttribute('data-del-nid');
          const updated = { items: allItems.filter(i => i.id !== id) };
          await dataMod.saveBucket('notifications', updated);
          renderNotifications();
        });
      });

      notifMenu.querySelectorAll('.rise-notif-item.unread').forEach(row => {
        row.addEventListener('click', async () => {
          const id = row.getAttribute('data-nid');
          const updated = { items: allItems.map(i => i.id === id ? { ...i, read: true } : i) };
          await dataMod.saveBucket('notifications', updated);
          renderNotifications();
        });
      });
    };

    notifBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const userMenu = document.getElementById('riseUserMenu');
      if (userMenu) userMenu.classList.remove('open');
      notifMenu.classList.toggle('open');
    });

    window.addEventListener('rise:notifications-updated', renderNotifications);

    // Wait briefly for Firebase Auth to resolve before syncing reminders
    await dataMod.waitForCurrentUser(2500);
    await dataMod.syncSmartNotifications();
    await renderNotifications();
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function formatShortDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  async function init() {
    if (localStorage.getItem('rise_sidebar_collapsed') === '1') {
      document.body.classList.add('sidebar-collapsed');
    }

    const [{ iconSvg }, dataMod] = await Promise.all([
      import('./rise-icons.js'),
      import('./rise-data.js')
    ]);

    hydrateCourseAndSemesterSelects();
    renderUnifiedTopbar(iconSvg);
    renderUnifiedSidebar(iconSvg);
    populateChromeIcons(iconSvg);
    renderUnifiedMobileNav(iconSvg);
    renderUnifiedFooter();
    window.RISE_UI = window.RISE_UI || {};
    window.RISE_UI.hydrateCourseAndSemesterSelects = hydrateCourseAndSemesterSelects;
    window.addEventListener('hashchange', () => renderUnifiedSidebar(iconSvg));
    initNotificationCenter(dataMod, iconSvg).catch(err => console.warn('Notif init note:', err));

    const collapseBtn = document.getElementById('sidebarCollapseBtn');
    if (collapseBtn) {
      collapseBtn.addEventListener('click', () => {
        document.body.classList.toggle('sidebar-collapsed');
        localStorage.setItem('rise_sidebar_collapsed', document.body.classList.contains('sidebar-collapsed') ? '1' : '0');
      });
    }

    const mobileMenuBtn = document.getElementById('riseMobileMenuBtn');
    const backdrop = document.getElementById('riseSidebarBackdrop');
    if (mobileMenuBtn) {
      mobileMenuBtn.addEventListener('click', () => document.body.classList.toggle('mobile-nav-open'));
    }
    if (backdrop) {
      backdrop.addEventListener('click', () => document.body.classList.remove('mobile-nav-open'));
    }

    // Search
    const searchInput = document.getElementById('riseSearchInput');
    const searchResults = document.getElementById('riseSearchResults');
    if (searchInput && searchResults) {
      const renderResults = (query) => {
        const q = query.trim().toLowerCase();
        const matches = q
          ? SEARCH_MODULES.filter(m => (m.title + ' ' + m.sub + ' ' + m.keys).toLowerCase().includes(q))
          : SEARCH_MODULES.slice(0, 7);

        searchResults.innerHTML = matches.length === 0
          ? `<div class="rise-search-item"><span>No matching modules</span><small>Try "wellness" or "exams"</small></div>`
          : matches.slice(0, 7).map(m => `
              <a href="${m.url}" class="rise-search-item">
                <span>${m.title}</span>
                <small>${m.sub} ↗</small>
              </a>
            `).join('');
        searchResults.classList.add('open');
      };

      searchInput.addEventListener('focus', () => renderResults(searchInput.value));
      searchInput.addEventListener('input', () => renderResults(searchInput.value));
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const first = searchResults.querySelector('a.rise-search-item');
          if (first) window.location.href = first.getAttribute('href');
        } else if (e.key === 'Escape') {
          searchResults.classList.remove('open');
          searchInput.blur();
        }
      });
    }

    // User Menu Dropdown
    const userBtn = document.getElementById('riseUserMenuBtn');
    const userMenu = document.getElementById('riseUserMenu');
    if (userBtn && userMenu) {
      userBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        document.getElementById('riseNotifMenu')?.classList.remove('open');
        userMenu.classList.toggle('open');
      });
    }

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.rise-search-wrap') && !e.target.closest('.rise-topbar-right')) {
        document.getElementById('riseNotifMenu')?.classList.remove('open');
        document.getElementById('riseUserMenu')?.classList.remove('open');
        searchResults?.classList.remove('open');
      }
    });

    // Passive Identity Sync
    const syncIdentityUI = () => {
      const heroNameEl = document.getElementById('heroName');
      const badgeEl = document.getElementById('heroCourseBadge');
      const creatorNameEl = document.getElementById('postCreatorName');
      const creatorAvatarImg = document.querySelector('#postCreatorAvatar img');
      const pfNameEl = document.getElementById('pfName');
      const pfAvatarImg = document.getElementById('pfAvatar');

      let cachedProf = null;
      try { cachedProf = JSON.parse(localStorage.getItem('rise_cached_profile') || 'null'); } catch {}

      let rawName = 'RISE Scholar';
      if (heroNameEl && heroNameEl.textContent && heroNameEl.textContent !== 'Student!') {
        rawName = heroNameEl.textContent.replace(/!+$/, '').trim();
      } else if (pfNameEl && pfNameEl.textContent && pfNameEl.textContent !== '--') {
        rawName = pfNameEl.textContent.trim();
      } else if (creatorNameEl && creatorNameEl.textContent && creatorNameEl.textContent !== 'Student') {
        rawName = creatorNameEl.textContent.trim();
      } else if (cachedProf && cachedProf.studentName) {
        rawName = cachedProf.studentName.trim();
      }

      const branch = (cachedProf && cachedProf.branch) || localStorage.getItem('studentBranch') || 'IMCA';
      const sem = (cachedProf && cachedProf.semester) || localStorage.getItem('studentSemester') || '';
      const roleText = (badgeEl && badgeEl.textContent.trim())
        ? badgeEl.textContent.trim()
        : (sem ? `${branch} · Sem ${sem}` : `${branch} Campus`);

      const initials = rawName.split(/\s+/).map(w => w[0]).join('').substring(0, 2).toUpperCase() || 'RS';

      const sbName = document.getElementById('sbUserName');
      const sbRole = document.getElementById('sbUserRole');
      const sbAvatar = document.getElementById('sbUserAvatar');
      const topName = document.getElementById('topbarUserName');
      const topAvatar = document.getElementById('topbarUserAvatar');

      if (sbName) sbName.textContent = rawName;
      if (sbRole) sbRole.textContent = roleText;
      if (topName) topName.textContent = rawName;

      const isPlaceholderPixel = (s) => !s || s.startsWith('data:image/gif;base64,R0lGODlh');
      const rawPfSrc = pfAvatarImg && pfAvatarImg.getAttribute('src');
      const rawCrSrc = creatorAvatarImg && creatorAvatarImg.getAttribute('src');
      const photoSrc = (!isPlaceholderPixel(rawPfSrc) ? rawPfSrc : '')
        || (!isPlaceholderPixel(rawCrSrc) ? rawCrSrc : '')
        || (cachedProf && cachedProf.photoURL)
        || '';
      const safePhotoSrc = /^(https?:\/\/|data:image\/(png|jpeg|jpg|webp|gif);base64,|[a-z0-9._/-]+\.(png|jpe?g|webp|gif|svg)$)/i.test(String(photoSrc || '').trim())
        ? String(photoSrc).trim()
        : '';
      const setSafeAvatarImg = (el) => {
        if (!el) return;
        el.innerHTML = '';
        const img = document.createElement('img');
        img.src = safePhotoSrc;
        img.alt = rawName;
        img.addEventListener('error', () => { el.textContent = initials; });
        el.appendChild(img);
      };
      if (safePhotoSrc) {
        setSafeAvatarImg(sbAvatar);
        setSafeAvatarImg(topAvatar);
      } else {
        if (sbAvatar && !sbAvatar.querySelector('img')) sbAvatar.textContent = initials;
        if (topAvatar && !topAvatar.querySelector('img')) topAvatar.textContent = initials;
      }
    };

    syncIdentityUI();
    const targets = ['heroName', 'heroCourseBadge', 'postCreatorName', 'postCreatorAvatar', 'pfName', 'pfAvatar']
      .map(id => document.getElementById(id))
      .filter(Boolean);
    if (targets.length > 0) {
      const mo = new MutationObserver(syncIdentityUI);
      targets.forEach(t => mo.observe(t, { childList: true, characterData: true, subtree: true, attributes: true }));
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
