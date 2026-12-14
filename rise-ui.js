/* ==========================================================================
   RISE-UI.JS — Pure UI Shell Controller (Non-intrusive)
   Handles collapsible sidebar, mobile drawer, topbar search, and dropdowns.
   Never alters Firebase auth, Firestore, or existing page logic.
   ========================================================================== */
(function () {
  const RISE_MODULES = [
    { title: 'Home & Community Feed', sub: 'Dashboard & discussions', url: 'index.html', keys: 'home dashboard community feed chat posts' },
    { title: 'Study Hub', sub: 'Syllabus & topic tracker', url: 'study.html', keys: 'study hub subjects syllabus progress' },
    { title: 'Old Question Papers', sub: 'University paper archives', url: 'old-papers.html', keys: 'old papers pyq question exam pdf' },
    { title: 'Astra AI Assistant', sub: 'AI study buddy & Q&A', url: 'ai-study.html', keys: 'ai assistant astra chat study helper' },
    { title: 'Class Timetable', sub: 'Weekly schedule & OCR', url: 'timetable.html', keys: 'timetable schedule classes weekly' },
    { title: 'Events & Quizzes', sub: 'Campus quizzes & challenges', url: 'events.html', keys: 'events quizzes hackathon challenge badges' },
    { title: 'Global Leaderboard', sub: 'Top campus scholars', url: 'leaderboard.html', keys: 'leaderboard ranking points scholars' },
    { title: 'Projects & Tasks', sub: 'Pomodoro & 100x productivity', url: 'work.html', keys: 'projects work tasks todo pomodoro timer' },
    { title: 'Student Profile', sub: 'Analytics, badges & backlogs', url: 'profile.html', keys: 'profile student account badges report' },
    { title: 'Upload Question Paper', sub: 'Contribute & earn +10 pts', url: 'upload-paper.html', keys: 'upload contribute paper pdf' }
  ];

  function init() {
    // 1. Restore sidebar collapse preference
    if (localStorage.getItem('rise_sidebar_collapsed') === '1') {
      document.body.classList.add('sidebar-collapsed');
    }

    const collapseBtn = document.getElementById('sidebarCollapseBtn');
    if (collapseBtn) {
      collapseBtn.addEventListener('click', () => {
        document.body.classList.toggle('sidebar-collapsed');
        const isCollapsed = document.body.classList.contains('sidebar-collapsed');
        localStorage.setItem('rise_sidebar_collapsed', isCollapsed ? '1' : '0');
      });
    }

    // 2. Mobile drawer toggle
    const mobileMenuBtn = document.getElementById('riseMobileMenuBtn');
    const backdrop = document.getElementById('riseSidebarBackdrop');
    if (mobileMenuBtn) {
      mobileMenuBtn.addEventListener('click', () => {
        document.body.classList.toggle('mobile-nav-open');
      });
    }
    if (backdrop) {
      backdrop.addEventListener('click', () => {
        document.body.classList.remove('mobile-nav-open');
      });
    }

    // 3. Topbar Search
    const searchInput = document.getElementById('riseSearchInput');
    const searchResults = document.getElementById('riseSearchResults');
    if (searchInput && searchResults) {
      const renderResults = (query) => {
        const q = query.trim().toLowerCase();
        const matches = q
          ? RISE_MODULES.filter(m => (m.title + ' ' + m.sub + ' ' + m.keys).toLowerCase().includes(q))
          : RISE_MODULES.slice(0, 6);

        if (matches.length === 0) {
          searchResults.innerHTML = `<div class="rise-search-item"><span>No matching modules</span><small>Try "papers" or "AI"</small></div>`;
        } else {
          searchResults.innerHTML = matches.slice(0, 6).map(m => `
            <a href="${m.url}" class="rise-search-item">
              <span>${m.title}</span>
              <small>${m.sub} ↗</small>
            </a>
          `).join('');
        }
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

    // 4. Dropdowns (Notification & User Menu)
    const notifBtn = document.getElementById('riseNotifBtn');
    const notifMenu = document.getElementById('riseNotifMenu');
    const userBtn = document.getElementById('riseUserMenuBtn');
    const userMenu = document.getElementById('riseUserMenu');

    const closeAllMenus = () => {
      if (notifMenu) notifMenu.classList.remove('open');
      if (userMenu) userMenu.classList.remove('open');
      if (searchResults) searchResults.classList.remove('open');
    };

    if (notifBtn && notifMenu) {
      notifBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const wasOpen = notifMenu.classList.contains('open');
        closeAllMenus();
        if (!wasOpen) notifMenu.classList.add('open');
      });
    }

    if (userBtn && userMenu) {
      userBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const wasOpen = userMenu.classList.contains('open');
        closeAllMenus();
        if (!wasOpen) userMenu.classList.add('open');
      });
    }

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.rise-search-wrap') && !e.target.closest('.rise-topbar-right')) {
        closeAllMenus();
      }
    });

    // 5. Passive Student Identity Sync for Sidebar Footer & Topbar Avatar
    const syncIdentityUI = () => {
      const heroNameEl = document.getElementById('heroName');
      const badgeEl = document.getElementById('heroCourseBadge');
      const creatorNameEl = document.getElementById('postCreatorName');
      const creatorAvatarImg = document.querySelector('#postCreatorAvatar img');

      let rawName = '';
      if (heroNameEl && heroNameEl.textContent && heroNameEl.textContent !== 'Student!') {
        rawName = heroNameEl.textContent.replace(/!+$/, '').trim();
      } else if (creatorNameEl && creatorNameEl.textContent && creatorNameEl.textContent !== 'Student') {
        rawName = creatorNameEl.textContent.trim();
      } else {
        rawName = 'RISE Scholar';
      }

      const branch = localStorage.getItem('studentBranch') || 'IMCA';
      const sem = localStorage.getItem('studentSemester') || '';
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

      const photoSrc = creatorAvatarImg ? creatorAvatarImg.getAttribute('src') : '';
      if (photoSrc) {
        if (sbAvatar) sbAvatar.innerHTML = `<img src="${photoSrc}" alt="${rawName}" onerror="this.parentElement.textContent='${initials}'">`;
        if (topAvatar) topAvatar.innerHTML = `<img src="${photoSrc}" alt="${rawName}" onerror="this.parentElement.textContent='${initials}'">`;
      } else {
        if (sbAvatar && !sbAvatar.querySelector('img')) sbAvatar.textContent = initials;
        if (topAvatar && !topAvatar.querySelector('img')) topAvatar.textContent = initials;
      }
    };

    syncIdentityUI();
    const observerTargets = ['heroName', 'heroCourseBadge', 'postCreatorName', 'postCreatorAvatar']
      .map(id => document.getElementById(id))
      .filter(Boolean);

    if (observerTargets.length > 0) {
      const mo = new MutationObserver(syncIdentityUI);
      observerTargets.forEach(t => mo.observe(t, { childList: true, characterData: true, subtree: true }));
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
