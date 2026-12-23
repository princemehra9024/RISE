/* ==========================================================================
   HOME-ECOSYSTEM.JS — Unified Student Ecosystem Controller for index.html
   Connects Academics, Schedule, Productivity, Optional Wellness, Rule-Based
   Suggestions, Quick Actions & Dashboard Widget Customization using real user
   data from Firestore + local cache via rise-data.js.
   ========================================================================== */

import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { collection, getDocs, limit, orderBy, query } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { iconSvg } from './rise-icons.js';
import {
  todayISO,
  loadBucket,
  saveBucket,
  loadUserRootDoc,
  computeSyllabusStats,
  getLegacyTimetables,
  getTodayWeekdayName,
  syncSmartNotifications
} from './rise-data.js';

const WIDGET_MAP = [
  { id: 'ecoSuggestionsSection', key: 'suggestions', label: 'Personalized Suggestions' },
  { id: 'ecoScheduleCard', key: 'schedule', label: "Today's Schedule & Deadlines" },
  { id: 'ecoProdCard', key: 'productivity', label: 'Productivity Overview' },
  { id: 'ecoWellCard', key: 'wellness', label: 'Basic Wellness Overview (Optional)' },
  { id: 'homeCommunitySection', key: 'community', label: 'Campus Community & Chat' }
];

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderDateHeader() {
  const el = document.getElementById('heroDateWeekday');
  if (!el) return;
  const now = new Date();
  el.textContent = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

function hydrateQuickActionIcons() {
  document.querySelectorAll('[data-eco-icon]').forEach((el) => {
    const iconName = el.getAttribute('data-eco-icon');
    const size = Number(el.getAttribute('data-eco-size') || 15);
    if (iconName) el.innerHTML = iconSvg(iconName, size);
  });
}

async function fetchUpcomingCampusEvents() {
  try {
    const q = query(collection(db, 'events'), orderBy('date', 'asc'), limit(6));
    const snap = await getDocs(q);
    const today = todayISO();
    const list = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (!d.date || d.date >= today) {
        list.push({ id: docSnap.id, title: d.title || 'Campus Event', date: d.date || '', venue: d.venue || d.location || '' });
      }
    });
    return list.slice(0, 3);
  } catch {
    return [];
  }
}

function getTodayClasses(profile, manualEvents = []) {
  const dayName = getTodayWeekdayName();
  const dayShort = dayName.slice(0, 3).toLowerCase();
  const classes = [];

  const legacy = getLegacyTimetables(profile?.semester || null);
  legacy.forEach((tt) => {
    const schedule = tt.schedule || {};
    Object.keys(schedule).forEach((k) => {
      if (k.toLowerCase() === dayName.toLowerCase() || k.toLowerCase().startsWith(dayShort)) {
        const items = Array.isArray(schedule[k]) ? schedule[k] : [];
        items.forEach((slot) => {
          classes.push({
            title: slot.subject || slot.course || 'Class Session',
            time: slot.time || slot.slot || '',
            room: slot.room || slot.location || '',
            source: 'Timetable'
          });
        });
      }
    });
  });

  manualEvents.forEach((ev) => {
    if (
      String(ev.day || '').toLowerCase() === dayName.toLowerCase() ||
      ev.date === todayISO()
    ) {
      classes.push({
        title: ev.title || ev.subject || 'Class',
        time: ev.startTime ? `${ev.startTime}${ev.endTime ? ' - ' + ev.endTime : ''}` : '',
        room: ev.room || '',
        source: ev.type || 'Scheduled'
      });
    }
  });

  return classes;
}

function renderScheduleCard({ classes, assignments, events }) {
  const container = document.getElementById('ecoScheduleBody');
  if (!container) return;

  const dueSoon = (assignments || [])
    .filter((a) => a.status !== 'Completed' && a.status !== 'Submitted')
    .sort((a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999')))
    .slice(0, 2);

  const rows = [];
  classes.slice(0, 3).forEach((c) => {
    rows.push(`
      <div class="eco-mini-row">
        <div>
          <strong>${escapeHtml(c.title)}</strong>
          <span>${escapeHtml(c.time || 'Scheduled')}${c.room ? ' · ' + escapeHtml(c.room) : ''}</span>
        </div>
        <span class="eco-card-link" style="font-size:0.7rem;">Class</span>
      </div>
    `);
  });

  dueSoon.forEach((a) => {
    rows.push(`
      <div class="eco-mini-row">
        <div>
          <strong>${escapeHtml(a.title)}</strong>
          <span>${escapeHtml(a.subject || 'Assignment')} · Due ${escapeHtml(a.dueDate || 'Soon')}</span>
        </div>
        <a href="academics.html" class="eco-card-link">Open</a>
      </div>
    `);
  });

  if (rows.length < 3 && events.length > 0) {
    events.slice(0, 3 - rows.length).forEach((ev) => {
      rows.push(`
        <div class="eco-mini-row">
          <div>
            <strong>${escapeHtml(ev.title)}</strong>
            <span>${escapeHtml(ev.date || 'Upcoming')}${ev.venue ? ' · ' + escapeHtml(ev.venue) : ''}</span>
          </div>
          <a href="events.html" class="eco-card-link">Event</a>
        </div>
      `);
    });
  }

  if (rows.length === 0) {
    container.innerHTML = `
      <div class="eco-mini-row" style="flex-direction:column; align-items:flex-start; gap:6px;">
        <strong>No classes or deadlines scheduled for ${escapeHtml(getTodayWeekdayName())}</strong>
        <span>Add coursework deadlines or study blocks to view today's plan here.</span>
        <div style="display:flex; gap:12px; margin-top:4px;">
          <a href="productivity.html" class="eco-card-link">Open Planner →</a>
          <a href="academics.html" class="eco-card-link">Add Assignment →</a>
        </div>
      </div>
    `;
    return;
  }

  container.innerHTML = `<div class="eco-mini-list">${rows.join('')}</div>`;
}

function renderProductivityCard(prod) {
  const container = document.getElementById('ecoProdBody');
  if (!container) return;

  const tasks = Array.isArray(prod.tasks) ? prod.tasks : [];
  const completedCount = tasks.filter((t) => t.completed).length;
  const pendingCount = tasks.length - completedCount;

  const today = todayISO();
  const todayFocusMins = (prod.focusSessions || [])
    .filter((s) => s.date === today && s.completed)
    .reduce((sum, s) => sum + Number(s.durationMins || 0), 0);

  const activeGoals = (prod.goals || []).filter((g) => Number(g.current || 0) < Number(g.target || 1)).length;

  const nextTask = tasks.find((t) => !t.completed);

  container.innerHTML = `
    <div class="eco-stat-pairs">
      <div class="eco-mini-stat">
        <div class="eco-mini-stat-val">${completedCount}/${tasks.length}</div>
        <div class="eco-mini-stat-lbl">Tasks Done</div>
      </div>
      <div class="eco-mini-stat">
        <div class="eco-mini-stat-val">${todayFocusMins}m</div>
        <div class="eco-mini-stat-lbl">Focus Today</div>
      </div>
    </div>
    <div class="eco-mini-row" style="margin-top:2px;">
      <div>
        <strong>${nextTask ? escapeHtml(nextTask.title) : `${pendingCount} Pending · ${activeGoals} Active Goals`}</strong>
        <span>${nextTask ? `Next priority: ${escapeHtml(nextTask.priority || 'normal')} · ${escapeHtml(nextTask.category || 'Academic')}` : 'Plan focused blocks with Smart Scheduler'}</span>
      </div>
      <a href="productivity.html" class="eco-card-link">Open →</a>
    </div>
  `;
}

function renderWellnessCard(well, prefs) {
  const container = document.getElementById('ecoWellBody');
  if (!container) return;

  const today = todayISO();
  const targets = prefs?.wellnessTargets || { hydrationMl: 2500, sleepHours: 8, activityMins: 30 };
  const todayWaterMl = (well.hydrationLogs || [])
    .filter((l) => l.date === today)
    .reduce((s, l) => s + Number(l.amountMl || 0), 0);

  const latestSleep = (well.sleepLogs || [])
    .slice()
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0];

  const todayActivityMins = (well.activityLogs || [])
    .filter((l) => l.date === today)
    .reduce((s, l) => s + Number(l.durationMins || 0), 0);

  const todayMood = (well.moodCheckins || []).find((m) => m.date === today)?.mood || '';

  container.innerHTML = `
    <div class="eco-stat-pairs">
      <div class="eco-mini-stat">
        <div class="eco-mini-stat-val">${todayWaterMl}<span style="font-size:0.74rem;font-weight:600;color:var(--text-muted);"> / ${targets.hydrationMl} ml</span></div>
        <div class="eco-mini-stat-lbl">Hydration Today</div>
      </div>
      <div class="eco-mini-stat">
        <div class="eco-mini-stat-val">${latestSleep ? latestSleep.durationHours + 'h' : '—'} <span style="font-size:0.74rem;font-weight:600;color:var(--text-muted);">· ${todayActivityMins}m move</span></div>
        <div class="eco-mini-stat-lbl">Sleep &amp; Activity</div>
      </div>
    </div>
    <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
      <button type="button" class="eco-qa-chip" id="ecoQuickWaterBtn" style="padding:5px 10px; font-size:0.74rem;">
        +250 ml Water
      </button>
      <div class="eco-mood-row" aria-label="Optional private mood check-in">
        ${['Great', 'Calm', 'Tired', 'Stressed'].map((mood) => `
          <button type="button" class="eco-mood-btn ${todayMood === mood ? 'active' : ''}" data-mood="${mood}">${mood}</button>
        `).join('')}
      </div>
    </div>
  `;

  document.getElementById('ecoQuickWaterBtn')?.addEventListener('click', async () => {
    const fresh = await loadBucket('wellness');
    fresh.hydrationLogs = fresh.hydrationLogs || [];
    fresh.hydrationLogs.push({ id: 'h_' + Date.now(), date: todayISO(), amountMl: 250, time: new Date().toTimeString().slice(0, 5) });
    await saveBucket('wellness', fresh);
    renderWellnessCard(fresh, prefs);
  });

  container.querySelectorAll('.eco-mood-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const selected = btn.getAttribute('data-mood');
      const fresh = await loadBucket('wellness');
      fresh.moodCheckins = (fresh.moodCheckins || []).filter((m) => m.date !== todayISO());
      fresh.moodCheckins.push({ id: 'm_' + Date.now(), date: todayISO(), mood: selected, note: '', private: true });
      await saveBucket('wellness', fresh);
      renderWellnessCard(fresh, prefs);
    });
  });
}

function renderPersonalizedSuggestions({ sylStats, acad, prod, well, prefs }) {
  const listEl = document.getElementById('ecoSuggestionsList');
  if (!listEl) return;

  const suggestions = [];
  const today = todayISO();

  // 1. Lowest progress subject with remaining topics
  const pendingSubjects = (sylStats.subjectStats || [])
    .filter((s) => s.remaining > 0)
    .sort((a, b) => a.pct - b.pct);
  if (pendingSubjects.length > 0) {
    const sub = pendingSubjects[0];
    suggestions.push({
      title: `Continue ${sub.name}`,
      detail: `${sub.remaining} topic${sub.remaining === 1 ? '' : 's'} remaining (${sub.pct}% complete).`,
      href: 'study.html'
    });
  }

  // 2. Urgent assignment due within 3 days
  const urgentAssign = (acad.assignments || []).find((a) => {
    if (a.status === 'Completed' || a.status === 'Submitted' || !a.dueDate) return false;
    const diff = Math.ceil((new Date(a.dueDate) - new Date(today)) / 86400000);
    return diff >= 0 && diff <= 3;
  });
  if (urgentAssign) {
    suggestions.push({
      title: `Submit "${urgentAssign.title}"`,
      detail: `${urgentAssign.subject || 'Assignment'} due ${urgentAssign.dueDate}.`,
      href: 'academics.html'
    });
  }

  // 3. Upcoming exam within 10 days
  const nextExam = (acad.exams || []).find((e) => {
    if (!e.date) return false;
    const diff = Math.ceil((new Date(e.date) - new Date(today)) / 86400000);
    return diff >= 0 && diff <= 10;
  });
  if (nextExam) {
    suggestions.push({
      title: `Revise for ${nextExam.subject}`,
      detail: `${nextExam.title || 'Exam'} scheduled on ${nextExam.date}. Review past papers.`,
      href: 'old-papers.html'
    });
  }

  // 4. Optional wellness balance prompt based on actual today logs
  const todayAct = (well.activityLogs || [])
    .filter((l) => l.date === today)
    .reduce((s, l) => s + Number(l.durationMins || 0), 0);
  const targetAct = prefs?.wellnessTargets?.activityMins || 30;
  if (todayAct < targetAct && suggestions.length < 3) {
    suggestions.push({
      title: 'Take a short movement break',
      detail: `${todayAct}/${targetAct} min physical activity logged today.`,
      href: 'wellness.html'
    });
  }

  if (suggestions.length === 0) {
    listEl.innerHTML = `
      <a href="study.html" class="eco-suggestion-item">
        <div>
          <strong>All caught up for now</strong>
          <span>Check your Study Hub, add an assignment, or start a Focus session when ready.</span>
        </div>
        <span>→</span>
      </a>
    `;
    return;
  }

  listEl.innerHTML = suggestions.slice(0, 4).map((s) => `
    <a href="${s.href}" class="eco-suggestion-item">
      <div>
        <strong>${escapeHtml(s.title)}</strong>
        <span>${escapeHtml(s.detail)}</span>
      </div>
      <span>→</span>
    </a>
  `).join('');
}

function renderHomepageAnnouncements({ acad, events }) {
  const host = document.getElementById('homeAnnouncementsList');
  if (!host) return;

  const today = todayISO();
  const notices = [];

  const urgentExam = (acad.exams || [])
    .filter((e) => e.date && e.date >= today)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))[0];
  if (urgentExam) {
    notices.push({
      title: `Upcoming Exam: ${urgentExam.subject || urgentExam.title || 'Exam'}`,
      detail: `${urgentExam.title || 'Scheduled exam'} on ${urgentExam.date}. Review syllabus & old papers.`
    });
  }

  const urgentAssign = (acad.assignments || [])
    .filter((a) => a.status !== 'Completed' && a.status !== 'Submitted' && a.dueDate && a.dueDate >= today)
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))[0];
  if (urgentAssign) {
    notices.push({
      title: `Assignment Due: ${urgentAssign.title}`,
      detail: `${urgentAssign.subject || 'Coursework'} · Due ${urgentAssign.dueDate}`
    });
  }

  if (notices.length === 0 && Array.isArray(events) && events.length > 0) {
    notices.push({
      title: `Featured Event: ${events[0].title}`,
      detail: `${events[0].date ? 'Scheduled ' + events[0].date : 'Open for registration'}${events[0].venue ? ' · ' + events[0].venue : ''}`
    });
  }

  if (notices.length === 0) {
    notices.push({
      title: 'Semester Resources & Peer Quizzes Live',
      detail: 'Explore updated old question papers, lab practicals, and batch quizzes.'
    });
  }

  host.innerHTML = notices.slice(0, 2).map((n) => `
    <div class="pw-ann-item">
      <strong>${escapeHtml(n.title)}</strong>
      <span>${escapeHtml(n.detail)}</span>
    </div>
  `).join('');
}

function renderHomepageUpcomingEvents(events) {
  const host = document.getElementById('homeUpcomingEventsList');
  if (!host) return;

  if (!Array.isArray(events) || events.length === 0) {
    host.innerHTML = `
      <a href="events.html" class="pw-event-row">
        <div class="pw-ev-date"><strong>LIVE</strong><span>QUIZ</span></div>
        <div class="pw-ev-info">
          <strong>Semester Quizzes &amp; Challenges</strong>
          <span>Participate to earn verified campus medals</span>
        </div>
      </a>
      <a href="upload-paper.html" class="pw-event-row">
        <div class="pw-ev-date"><strong>+10</strong><span>PTS</span></div>
        <div class="pw-ev-info">
          <strong>Share Exam Question Papers</strong>
          <span>Help peers &amp; climb the leaderboard</span>
        </div>
      </a>
    `;
    return;
  }

  host.innerHTML = events.slice(0, 3).map((ev) => {
    const dt = ev.date ? new Date(ev.date) : null;
    const validDt = dt && !isNaN(dt.getTime());
    const dayStr = validDt ? String(dt.getDate()).padStart(2, '0') : '✦';
    const monStr = validDt ? dt.toLocaleString('en-US', { month: 'short' }).toUpperCase() : 'EVENT';
    return `
      <a href="events.html" class="pw-event-row">
        <div class="pw-ev-date"><strong>${escapeHtml(dayStr)}</strong><span>${escapeHtml(monStr)}</span></div>
        <div class="pw-ev-info">
          <strong>${escapeHtml(ev.title)}</strong>
          <span>${escapeHtml(ev.date || 'Upcoming')}${ev.venue ? ' · ' + escapeHtml(ev.venue) : ''}</span>
        </div>
      </a>
    `;
  }).join('');
}

function updateHeroReadiness(sylStats, acad) {
  const el = document.getElementById('heroExamReadiness');
  if (!el) return;
  const upcomingCount = (acad.exams || []).filter((e) => !e.date || e.date >= todayISO()).length;
  el.textContent = `${sylStats.overallPct}%`;
  const lbl = document.getElementById('heroExamReadinessLabel');
  if (lbl) lbl.textContent = upcomingCount > 0 ? `${upcomingCount} Upcoming Exam${upcomingCount > 1 ? 's' : ''}` : 'Syllabus Ready';
}

function applyHiddenWidgets(hidden = []) {
  WIDGET_MAP.forEach((w) => {
    const node = document.getElementById(w.id);
    if (!node) return;
    node.style.display = hidden.includes(w.key) ? 'none' : '';
  });
}

let ecoModalBound = false;

function setupCustomizerModal(prefs) {
  const openBtn = document.getElementById('ecoCustomizeBtn');
  const modal = document.getElementById('ecoCustomizeModal');
  const closeBtn = document.getElementById('ecoCustomizeClose');
  const list = document.getElementById('ecoCustomizeList');
  if (!openBtn || !modal || !list) return;

  const renderToggles = (hidden) => {
    list.innerHTML = WIDGET_MAP.map((w) => {
      const visible = !hidden.includes(w.key);
      return `
        <label class="eco-toggle-row">
          <span>${w.label}</span>
          <input type="checkbox" data-widget-key="${w.key}" ${visible ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--deep-green);cursor:pointer;">
        </label>
      `;
    }).join('');

    list.querySelectorAll('input[type="checkbox"]').forEach((chk) => {
      chk.addEventListener('change', async () => {
        const key = chk.getAttribute('data-widget-key');
        const currentPrefs = await loadBucket('preferences');
        const set = new Set(currentPrefs.hiddenWidgets || []);
        if (chk.checked) set.delete(key);
        else set.add(key);
        currentPrefs.hiddenWidgets = Array.from(set);
        await saveBucket('preferences', currentPrefs);
        applyHiddenWidgets(currentPrefs.hiddenWidgets);
      });
    });
  };

  if (!ecoModalBound) {
    openBtn.addEventListener('click', async () => {
      const latest = await loadBucket('preferences');
      renderToggles(latest.hiddenWidgets || []);
      modal.classList.add('open');
    });
    closeBtn?.addEventListener('click', () => modal.classList.remove('open'));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.remove('open');
    });
    ecoModalBound = true;
  }

  applyHiddenWidgets(prefs.hiddenWidgets || []);
}

async function initDashboardEcosystem() {
  renderDateHeader();
  hydrateQuickActionIcons();

  const [root, acad, prod, well, prefs, events] = await Promise.all([
    loadUserRootDoc(),
    loadBucket('academics'),
    loadBucket('productivity'),
    loadBucket('wellness'),
    loadBucket('preferences'),
    fetchUpcomingCampusEvents()
  ]);

  const sylStats = computeSyllabusStats(root.profile, root.progress);
  const classes = getTodayClasses(root.profile, acad.timetableEvents || []);

  updateHeroReadiness(sylStats, acad);
  renderHomepageAnnouncements({ acad, events });
  renderHomepageUpcomingEvents(events);
  renderScheduleCard({ classes, assignments: acad.assignments || [], events });
  renderProductivityCard(prod);
  renderWellnessCard(well, prefs);
  renderPersonalizedSuggestions({ sylStats, acad, prod, well, prefs });
  setupCustomizerModal(prefs);

  syncSmartNotifications().catch(() => {});
}

onAuthStateChanged(auth, (user) => {
  if (user) {
    initDashboardEcosystem().catch((err) => console.warn('Dashboard ecosystem sync note:', err));
  }
});

// Safe immediate render for date & icons before auth resolves
document.addEventListener('DOMContentLoaded', () => {
  renderDateHeader();
  hydrateQuickActionIcons();
});
