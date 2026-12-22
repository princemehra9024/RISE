/* ==========================================================================
   RISE-UI.JS — Unified Navigation Shell, Lucide Icons, Search & Notifications
   ========================================================================== */
(function () {
  const NAV_SECTIONS = [
    {
      title: 'MY CAMPUS',
      items: [
        { label: 'Campus Dashboard', url: 'index.html', match: ['index.html', ''], icon: 'LayoutDashboard' },
        { label: 'Community & Chat', url: 'index.html#create-post', match: [], icon: 'MessageSquare' },
        { label: 'Events & Quizzes', url: 'events.html', match: ['events.html'], icon: 'CalendarCheck' },
        { label: 'Lab Practicals', url: 'labs.html', match: ['labs.html'], icon: 'FlaskConical', badge: 'New' },
        { label: 'Community Videos', url: 'suggestions.html', match: ['suggestions.html'], icon: 'PlaySquare', badge: 'New' },
        { label: 'Video Library', url: 'library.html', match: ['library.html'], icon: 'BookmarkCheck' },
        { label: 'Leaderboard', url: 'leaderboard.html', match: ['leaderboard.html'], icon: 'Trophy' }
      ]
    },
    {
      title: 'MY ACADEMICS',
      items: [
        { label: 'Study Hub & Syllabus', url: 'study.html', match: ['study.html', 'topics.html'], icon: 'GraduationCap' },
        { label: 'Assignments & Exams', url: 'academics.html', match: ['academics.html'], icon: 'ClipboardCheck' },
        { label: 'Old Papers', url: 'old-papers.html', match: ['old-papers.html', 'upload-paper.html'], icon: 'Files' }
      ]
    },
    {
      title: 'MY PRODUCTIVITY',
      items: [
        { label: 'Productivity & Planner', url: 'productivity.html', match: ['productivity.html'], icon: 'Timer' },
        { label: 'Projects', url: 'work.html', match: ['work.html'], icon: 'FolderKanban' }
      ]
    },
    {
      title: 'MY WELLNESS',
      items: [
        { label: 'My Wellness', url: 'wellness.html', match: ['wellness.html'], icon: 'HeartPulse' }
      ]
    },
    {
      title: 'MY PROFILE',
      items: [
        { label: 'Analytics & Preferences', url: 'analytics.html', match: ['analytics.html'], icon: 'ChartNoAxesCombined' },
        { label: 'Badges & Profile', url: 'profile.html', match: ['profile.html', 'add-back-subject.html'], icon: 'CircleUserRound' }
      ]
    }
  ];

  const SEARCH_MODULES = [
    { title: 'Campus Dashboard', sub: 'Unified daily overview', url: 'index.html', keys: 'home dashboard campus overview' },
    { title: 'Community Feed & Chat', sub: 'Campus posts & semester room', url: 'index.html#create-post', keys: 'community feed posts chat' },
    { title: 'Study Hub', sub: 'Subjects & semester progress', url: 'study.html', keys: 'study hub subjects syllabus' },
    { title: 'Syllabus Tracker', sub: 'Unit & topic mastery', url: 'topics.html', keys: 'topics syllabus units progress' },
    { title: 'Assignments & Exams', sub: 'Deadlines & exam prep', url: 'academics.html', keys: 'assignments deadlines exams revision' },
    { title: 'Old Question Papers', sub: 'University paper archives', url: 'old-papers.html', keys: 'old papers pyq exam pdf' },
    { title: 'Smart Scheduler & Focus', sub: 'Timer, tasks, goals & schedule', url: 'productivity.html', keys: 'scheduler focus timer pomodoro tasks goals habits' },
    { title: 'Projects & Quick Timer', sub: 'Classic 100x task board', url: 'work.html', keys: 'projects work todo pomodoro' },
    { title: 'Wellness Overview', sub: 'Hydration, activity, sleep & mood', url: 'wellness.html', keys: 'wellness water hydration activity sleep mood' },
    { title: 'Unified Analytics', sub: 'Academic, productivity & wellness', url: 'analytics.html', keys: 'analytics charts progress settings preferences' },
    { title: 'Events & Quizzes', sub: 'Campus quizzes & challenges', url: 'events.html', keys: 'events quizzes challenge badges' },
    { title: 'Online Lab Practicals', sub: 'Create & solve coding labs', url: 'labs.html', keys: 'lab practicals coding open selective submit score' },
    { title: 'Community Video Suggestions', sub: 'RISE, tech & semester study videos', url: 'suggestions.html', keys: 'community suggestions videos youtube tech semester playlist' },
    { title: 'My Video Library', sub: 'All saved study videos & playlists', url: 'library.html', keys: 'library saved videos bookmarks watch later notes' },
    { title: 'Leaderboard', sub: 'Top campus scholars', url: 'leaderboard.html', keys: 'leaderboard ranking points' },
    { title: 'Profile & Badges', sub: 'Identity, backlogs & achievements', url: 'profile.html', keys: 'profile account badges report' },
    { title: 'Upload Question Paper', sub: 'Contribute & earn +10 pts', url: 'upload-paper.html', keys: 'upload contribute paper pdf' }
  ];

  function getActiveFilename() {
    const seg = window.location.pathname.split('/').pop() || 'index.html';
    return seg === '' ? 'index.html' : seg;
  }

  function renderUnifiedSidebar(iconSvg) {
    const nav = document.querySelector('.sidebar .sidebar-nav');
    if (!nav) return;

    const currentPage = getActiveFilename();
    const currentHash = window.location.hash || '';

    nav.innerHTML = NAV_SECTIONS.map(sec => {
      const itemsHtml = sec.items.map(item => {
        let isActive = false;
        if (item.match.includes(currentPage)) {
          if (typeof item.hashMatch === 'string') {
            isActive = item.hashMatch === currentHash || (item.hashMatch === '' && !currentHash);
          } else {
            isActive = true;
          }
        }
        return `
          <a href="${item.url}" class="sb-nav-item ${isActive ? 'active' : ''}" data-nav-url="${item.url}">
            <span class="sb-icon">${iconSvg(item.icon, 19)}</span>
            <span>${item.label}</span>
            ${item.badge ? `<span class="sb-beta-pill">${item.badge}</span>` : ''}
          </a>
        `;
      }).join('');
      return `<div class="nav-section-title">${sec.title}</div>${itemsHtml}`;
    }).join('');

    // Handle same-page hash navigation smoothly (e.g., index.html#chat opens Semester Chat tab)
    nav.querySelectorAll('a.sb-nav-item').forEach(link => {
      link.addEventListener('click', () => {
        document.body.classList.remove('mobile-nav-open');
        const href = link.getAttribute('href') || '';
        if (currentPage === 'index.html' && href === 'index.html#chat') {
          document.getElementById('tabGroupChat')?.click();
        } else if (currentPage === 'index.html' && href === 'index.html#create-post') {
          document.getElementById('tabCommunityFeed')?.click();
        }
      });
    });

    if (currentPage === 'index.html' && currentHash === '#chat') {
      setTimeout(() => document.getElementById('tabGroupChat')?.click(), 120);
    }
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
      { label: 'Study', url: 'study.html', match: ['study.html', 'topics.html', 'academics.html', 'old-papers.html'], icon: 'GraduationCap' },
      { label: 'Videos', url: 'suggestions.html', match: ['suggestions.html', 'library.html'], icon: 'PlaySquare' },
      { label: 'Labs', url: 'labs.html', match: ['labs.html', 'events.html'], icon: 'FlaskConical' },
      { label: 'Profile', url: 'profile.html', match: ['profile.html', 'analytics.html', 'leaderboard.html', 'wellness.html', 'productivity.html', 'work.html'], icon: 'CircleUserRound' }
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

    renderUnifiedSidebar(iconSvg);
    populateChromeIcons(iconSvg);
    renderUnifiedMobileNav(iconSvg);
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

      let rawName = 'RISE Scholar';
      if (heroNameEl && heroNameEl.textContent && heroNameEl.textContent !== 'Student!') {
        rawName = heroNameEl.textContent.replace(/!+$/, '').trim();
      } else if (creatorNameEl && creatorNameEl.textContent && creatorNameEl.textContent !== 'Student') {
        rawName = creatorNameEl.textContent.trim();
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
        if (sbAvatar) sbAvatar.innerHTML = `<img src="${photoSrc}" alt="${escapeHtml(rawName)}" onerror="this.parentElement.textContent='${initials}'">`;
        if (topAvatar) topAvatar.innerHTML = `<img src="${photoSrc}" alt="${escapeHtml(rawName)}" onerror="this.parentElement.textContent='${initials}'">`;
      } else {
        if (sbAvatar && !sbAvatar.querySelector('img')) sbAvatar.textContent = initials;
        if (topAvatar && !topAvatar.querySelector('img')) topAvatar.textContent = initials;
      }
    };

    syncIdentityUI();
    const targets = ['heroName', 'heroCourseBadge', 'postCreatorName', 'postCreatorAvatar']
      .map(id => document.getElementById(id))
      .filter(Boolean);
    if (targets.length > 0) {
      const mo = new MutationObserver(syncIdentityUI);
      targets.forEach(t => mo.observe(t, { childList: true, characterData: true, subtree: true }));
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
