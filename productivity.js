/* ==========================================================================
   PRODUCTIVITY.JS — Stage 4 Unified Productivity & Smart Planner
   Covers: Overview, Smart Scheduler, Task Manager, Focus Timer, Projects, Goals & Habits
   Preserves users/{uid}/private/productivity & mirrors localStorage rise_tasks
   ========================================================================== */

import { auth } from './firebase-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  todayISO,
  loadBucket,
  saveBucket,
  loadUserRootDoc,
  computeSyllabusStats,
  getLegacyTimetables,
  getTodayWeekdayName
} from './rise-data.js';

let prodData = { tasks: [], projects: [], focusSessions: [], goals: [], habits: [], habitLogs: {} };
let acadData = { assignments: [], exams: [], timetableEvents: [] };
let sylStats = { subjectStats: [] };
let groupByDate = false;
let activeTaskStatus = 'all'; // 'all' | 'pending' | 'completed'
let activeProjectFilter = 'All';
let proposedBlocks = [];

// Focus Timer State
let timerMode = 'focus'; // 'focus' | 'short' | 'long'
let remainingSecs = 25 * 60;
let totalModeSecs = 25 * 60;
let timerInterval = null;
let sessionStartMins = 25;
const RING_CIRC = 502.65; // 2 * PI * 80

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function mirrorLegacyTasks(tasks) {
  try {
    const legacy = (tasks || []).map((t) => ({
      id: t.id,
      text: t.title,
      dueDate: t.dueDate || '',
      priority: t.priority || 'Medium',
      completed: Boolean(t.completed),
      category: t.category || 'Academic',
      subject: t.subject || ''
    }));
    localStorage.setItem('rise_tasks', JSON.stringify(legacy));
  } catch { /* ignore */ }
}

function mirrorLegacyProjects(projects) {
  try {
    localStorage.setItem('rise_projects', JSON.stringify(projects || []));
  } catch { /* ignore */ }
}

async function persistProd() {
  await saveBucket('productivity', prodData);
  mirrorLegacyTasks(prodData.tasks);
  mirrorLegacyProjects(prodData.projects);
  updateHeroStats();
  renderOverview();
}

// =========================================================================
// TAB NAVIGATION (1. Overview .. 6. Goals & Habits)
// =========================================================================
let activateProdPane = null;

function setupTabs() {
  const tabs = document.querySelectorAll('.prod-tab');
  const panes = ['overviewPane', 'schedulerPane', 'tasksPane', 'timerPane', 'projectsPane', 'goalsPane'];
  const crumb = document.getElementById('prodBreadcrumbCurrent');
  const labels = {
    overviewPane: 'Productivity Overview',
    schedulerPane: 'Smart Scheduler',
    tasksPane: 'Task Manager',
    timerPane: 'Focus Timer',
    projectsPane: 'Projects',
    goalsPane: 'Goals & Habits'
  };

  activateProdPane = (paneId, syncHash = false) => {
    tabs.forEach((t) => t.classList.toggle('active', t.getAttribute('data-pane') === paneId));
    panes.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.style.display = id === paneId ? '' : 'none';
    });
    if (crumb && labels[paneId]) crumb.textContent = labels[paneId];

    if (syncHash) {
      const matchedTab = Array.from(tabs).find((t) => t.getAttribute('data-pane') === paneId);
      const targetHash = matchedTab?.getAttribute('data-hash') || '#overview';
      if (window.location.hash !== targetHash) {
        history.replaceState(null, '', targetHash);
        window.dispatchEvent(new Event('hashchange'));
      }
    }
  };

  tabs.forEach((t) => t.addEventListener('click', () => activateProdPane(t.getAttribute('data-pane'), true)));

  document.querySelectorAll('[data-jump-pane]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-jump-pane');
      if (target) {
        activateProdPane(target, true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  });

  const applyHash = () => {
    const hash = (window.location.hash || '').toLowerCase();
    if (hash === '#tasks') activateProdPane('tasksPane', false);
    else if (hash === '#scheduler') activateProdPane('schedulerPane', false);
    else if (hash === '#timer') activateProdPane('timerPane', false);
    else if (hash === '#projects') activateProdPane('projectsPane', false);
    else if (hash === '#goals') activateProdPane('goalsPane', false);
    else activateProdPane('overviewPane', false);
  };

  applyHash();
  window.addEventListener('hashchange', applyHash);
}

function populateSubjectOptions() {
  const subjects = (sylStats.subjectStats || []).map((s) => s.name);
  const opts = [
    `<option value="General Study">General Study</option>`,
    ...subjects.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`)
  ].join('');
  ['focusSubjectSelect', 'prodTaskSubject'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = opts;
  });
}

function getCompletedFocusStats() {
  const today = todayISO();
  const sessions = (prodData.focusSessions || []).filter((s) => s.completed);
  const focusToday = sessions
    .filter((s) => s.date === today)
    .reduce((sum, s) => sum + Number(s.durationMins || 0), 0);

  const weekCutoff = new Date();
  weekCutoff.setDate(weekCutoff.getDate() - 7);
  const weekIso = weekCutoff.toISOString().slice(0, 10);
  const focusWeek = sessions
    .filter((s) => s.date >= weekIso)
    .reduce((sum, s) => sum + Number(s.durationMins || 0), 0);

  return { focusToday, focusWeek, sessions };
}

function updateHeroStats() {
  const { focusToday } = getCompletedFocusStats();
  const doneCount = (prodData.tasks || []).filter((t) => t.completed).length;

  let streak = 0;
  if ((prodData.habits || []).length > 0 && prodData.habitLogs) {
    const d = new Date();
    for (let i = 0; i < 30; i++) {
      const iso = d.toISOString().slice(0, 10);
      const dayLog = prodData.habitLogs[iso] || {};
      const anyChecked = Object.values(dayLog).some(Boolean);
      if (anyChecked) streak++;
      else if (i > 0) break;
      d.setDate(d.getDate() - 1);
    }
  }

  const fEl = document.getElementById('prodTodayFocusMins');
  const dEl = document.getElementById('prodDoneTasks');
  const sEl = document.getElementById('prodStreakVal');
  if (fEl) fEl.textContent = `${focusToday}m`;
  if (dEl) dEl.textContent = doneCount;
  if (sEl) sEl.textContent = `${streak}d`;
}

// =========================================================================
// 1. OVERVIEW PANE
// =========================================================================
function renderOverview() {
  const today = todayISO();
  const tasks = prodData.tasks || [];
  const goals = prodData.goals || [];
  const { focusToday, focusWeek } = getCompletedFocusStats();

  const todaysOpenTasks = tasks.filter((t) => !t.completed && (!t.dueDate || t.dueDate === today));
  const todaysDoneTasks = tasks.filter((t) => t.completed && t.completedAt === today);
  const totalDone = tasks.filter((t) => t.completed).length;
  const totalTasks = tasks.length;
  const completionPct = totalTasks === 0 ? 0 : Math.round((totalDone * 100) / totalTasks);

  const elTodayCnt = document.getElementById('ovTodayTasksCount');
  const elTodaySub = document.getElementById('ovTodayTasksSub');
  if (elTodayCnt) elTodayCnt.textContent = todaysOpenTasks.length;
  if (elTodaySub) elTodaySub.textContent = `${todaysDoneTasks.length} completed today · ${totalTasks - totalDone} open total`;

  const elCompCnt = document.getElementById('ovCompletedCount');
  const elCompRate = document.getElementById('ovCompletionRate');
  const elCompBar = document.getElementById('ovCompletionBar');
  if (elCompCnt) elCompCnt.textContent = `${totalDone}/${totalTasks}`;
  if (elCompRate) elCompRate.textContent = `${completionPct}%`;
  if (elCompBar) elCompBar.style.width = `${completionPct}%`;

  const elFocusToday = document.getElementById('ovFocusTodayMins');
  const elFocusWeek = document.getElementById('ovFocusWeekMins');
  if (elFocusToday) elFocusToday.textContent = `${focusToday}m`;
  if (elFocusWeek) elFocusWeek.textContent = `This week: ${focusWeek} mins`;

  const avgGoalPct = goals.length === 0
    ? 0
    : Math.round(goals.reduce((s, g) => s + Math.min(100, (Number(g.current || 0) * 100) / Math.max(1, Number(g.target || 1))), 0) / goals.length);
  const elGoalsCnt = document.getElementById('ovGoalsCount');
  const elGoalsPct = document.getElementById('ovGoalsAvgPct');
  const elGoalsBar = document.getElementById('ovGoalsBar');
  if (elGoalsCnt) elGoalsCnt.textContent = goals.length;
  if (elGoalsPct) elGoalsPct.textContent = `${avgGoalPct}%`;
  if (elGoalsBar) elGoalsBar.style.width = `${avgGoalPct}%`;

  // Today's Tasks Preview
  const tasksPrevEl = document.getElementById('ovTodayTasksPreview');
  if (tasksPrevEl) {
    const previewList = tasks.filter((t) => !t.completed).slice(0, 3);
    if (previewList.length === 0) {
      tasksPrevEl.innerHTML = `<div class="prod-empty">All caught up! Add a task in Task Manager when ready.</div>`;
    } else {
      tasksPrevEl.innerHTML = previewList.map((t) => `
        <div class="prod-item">
          <div class="prod-item-left">
            <div>
              <div class="prod-item-title">${escapeHtml(t.title)}</div>
              <div class="prod-item-meta">${escapeHtml(t.subject || 'General')} &middot; ${escapeHtml(t.dueDate || 'Today')}</div>
            </div>
          </div>
          <span class="prod-pill ${t.priority === 'High' ? 'prod-pill--gold' : ''}">${escapeHtml(t.priority || 'Medium')}</span>
        </div>
      `).join('');
    }
  }

  // Upcoming Deadlines (combining open tasks + pending assignments + exams)
  const deadlinesEl = document.getElementById('ovDeadlinesList');
  const deadlinesCountEl = document.getElementById('ovDeadlinesCount');
  if (deadlinesEl) {
    const dlItems = [];
    tasks.filter((t) => !t.completed && t.dueDate).forEach((t) => {
      dlItems.push({ title: t.title, meta: `Task · ${t.category || 'Academic'}`, date: t.dueDate });
    });
    (acadData.assignments || []).filter((a) => a.status !== 'Completed' && a.status !== 'Submitted' && a.dueDate).forEach((a) => {
      dlItems.push({ title: a.title, meta: `Assignment · ${a.subject || 'Coursework'}`, date: a.dueDate });
    });
    (acadData.exams || []).filter((e) => e.date).forEach((e) => {
      dlItems.push({ title: `${e.subject} — ${e.title}`, meta: 'Exam Schedule', date: e.date });
    });
    dlItems.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    if (deadlinesCountEl) deadlinesCountEl.textContent = `${dlItems.length} upcoming`;
    if (dlItems.length === 0) {
      deadlinesEl.innerHTML = `<div class="prod-empty">No dated deadlines pending right now.</div>`;
    } else {
      deadlinesEl.innerHTML = dlItems.slice(0, 4).map((d) => `
        <div class="prod-item">
          <div class="prod-item-left">
            <div>
              <div class="prod-item-title">${escapeHtml(d.title)}</div>
              <div class="prod-item-meta">${escapeHtml(d.meta)}</div>
            </div>
          </div>
          <span class="prod-pill ${d.date <= today ? 'prod-pill--gold' : ''}">${escapeHtml(d.date)}</span>
        </div>
      `).join('');
    }
  }

  // Goals Preview
  const goalsPrevEl = document.getElementById('ovGoalsPreview');
  if (goalsPrevEl) {
    if (goals.length === 0) {
      goalsPrevEl.innerHTML = `<div class="prod-empty">Set a study or focus milestone in Goals &amp; Habits.</div>`;
    } else {
      goalsPrevEl.innerHTML = goals.slice(0, 3).map((g) => {
        const pct = Math.min(100, Math.round((Number(g.current || 0) * 100) / Math.max(1, Number(g.target || 1))));
        return `
          <div class="prod-item" style="flex-direction:column;align-items:stretch;gap:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <div class="prod-item-title">${escapeHtml(g.title)}</div>
              <span class="prod-pill prod-pill--gold">${pct}%</span>
            </div>
            <div class="prod-gold-track"><div class="prod-gold-fill" style="width:${pct}%"></div></div>
          </div>
        `;
      }).join('');
    }
  }
}

// =========================================================================
// 2. FOCUS TIMER (Start, Pause & Reset + SVG Ring)
// =========================================================================
function formatClock(secs) {
  const m = String(Math.floor(secs / 60)).padStart(2, '0');
  const s = String(secs % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function updateClockDisplay() {
  const el = document.getElementById('focusClock');
  if (el) el.textContent = formatClock(remainingSecs);

  const ring = document.getElementById('focusRingProgress');
  if (ring && totalModeSecs > 0) {
    const ratio = Math.max(0, Math.min(1, remainingSecs / totalModeSecs));
    ring.style.strokeDashoffset = String(RING_CIRC * (1 - ratio));
  }
}

function getSelectedDurationMins() {
  if (timerMode === 'focus') return Math.max(1, Number(document.getElementById('focusDurationInput').value || 25));
  if (timerMode === 'short') return Math.max(1, Number(document.getElementById('shortBreakInput').value || 5));
  return 15;
}

function setTimerButtonsState(running, paused) {
  const startBtn = document.getElementById('focusStartPauseBtn');
  const pauseBtn = document.getElementById('focusPauseBtn');
  if (startBtn) {
    startBtn.textContent = running ? 'Running...' : paused ? 'Resume' : (timerMode === 'focus' ? 'Start Focus' : 'Start Break');
    startBtn.disabled = running;
  }
  if (pauseBtn) {
    pauseBtn.disabled = !running;
  }
}

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function resetTimer() {
  stopTimer();
  sessionStartMins = getSelectedDurationMins();
  totalModeSecs = sessionStartMins * 60;
  remainingSecs = totalModeSecs;
  updateClockDisplay();
  setTimerButtonsState(false, false);
  const lbl = document.getElementById('focusStatusLabel');
  if (lbl) lbl.textContent = 'Ready — incomplete or reset timers are not logged';
}

function pauseTimer() {
  if (!timerInterval) return;
  stopTimer();
  setTimerButtonsState(false, true);
  const lbl = document.getElementById('focusStatusLabel');
  if (lbl) lbl.textContent = 'Paused — click Resume to continue or Reset';
}

function startTimer() {
  if (timerInterval) return;
  const lbl = document.getElementById('focusStatusLabel');
  setTimerButtonsState(true, false);
  if (lbl) lbl.textContent = timerMode === 'focus' ? 'Focus session active...' : 'Break active...';

  timerInterval = setInterval(async () => {
    remainingSecs--;
    updateClockDisplay();

    if (remainingSecs <= 0) {
      stopTimer();
      if (timerMode === 'focus') {
        const subject = document.getElementById('focusSubjectSelect').value || 'General Study';
        prodData.focusSessions = prodData.focusSessions || [];
        prodData.focusSessions.unshift({
          id: 'fs_' + Date.now(),
          date: todayISO(),
          subject,
          durationMins: sessionStartMins,
          completed: true,
          finishedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        });
        await persistProd();
        renderFocusHistory();
        if (lbl) lbl.textContent = `Completed ${sessionStartMins}m on ${subject}! Recorded.`;
      } else {
        if (lbl) lbl.textContent = 'Break finished — ready to focus!';
      }
      sessionStartMins = getSelectedDurationMins();
      totalModeSecs = sessionStartMins * 60;
      remainingSecs = totalModeSecs;
      updateClockDisplay();
      setTimerButtonsState(false, false);
    }
  }, 1000);
}

function setupTimer() {
  document.querySelectorAll('.timer-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      timerMode = btn.getAttribute('data-mode');
      document.querySelectorAll('.timer-mode-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      resetTimer();
    });
  });

  ['focusDurationInput', 'shortBreakInput'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => {
      if (!timerInterval) resetTimer();
    });
  });

  document.getElementById('focusResetBtn')?.addEventListener('click', resetTimer);
  document.getElementById('focusPauseBtn')?.addEventListener('click', pauseTimer);
  document.getElementById('focusStartPauseBtn')?.addEventListener('click', () => {
    if (timerInterval) pauseTimer();
    else startTimer();
  });

  updateClockDisplay();
  setTimerButtonsState(false, false);
}

function renderFocusHistory() {
  const listEl = document.getElementById('focusHistoryList');
  if (!listEl) return;

  const { focusWeek, sessions } = getCompletedFocusStats();
  const weeklyLbl = document.getElementById('focusWeeklyTotalLabel');
  if (weeklyLbl) weeklyLbl.textContent = `This week: ${focusWeek} mins`;

  if (sessions.length === 0) {
    listEl.innerHTML = `<div class="prod-empty">No completed focus sessions recorded yet.</div>`;
    return;
  }

  listEl.innerHTML = sessions.slice(0, 15).map((s) => `
    <div class="prod-item">
      <div class="prod-item-left">
        <div>
          <div class="prod-item-title">${escapeHtml(s.subject)}</div>
          <div class="prod-item-meta">${escapeHtml(s.date)}${s.finishedAt ? ' · Finished ' + escapeHtml(s.finishedAt) : ''}</div>
        </div>
      </div>
      <span class="prod-pill prod-pill--gold">${s.durationMins} mins</span>
    </div>
  `).join('');
}

// =========================================================================
// 3. TASK MANAGER
// =========================================================================
function renderTasks() {
  const listEl = document.getElementById('prodTasksList');
  if (!listEl) return;

  const cat = document.getElementById('prodTaskCatFilter')?.value || 'All';
  const prio = document.getElementById('prodTaskPrioFilter')?.value || 'All';
  const q = (document.getElementById('prodTaskSearch')?.value || '').toLowerCase();

  let tasks = (prodData.tasks || [])
    .filter((t) => {
      if (activeTaskStatus === 'pending') return !t.completed;
      if (activeTaskStatus === 'completed') return !!t.completed;
      return true;
    })
    .filter((t) => cat === 'All' || t.category === cat)
    .filter((t) => prio === 'All' || (t.priority || 'Medium') === prio)
    .filter((t) => !q || String(t.title || '').toLowerCase().includes(q) || String(t.subject || '').toLowerCase().includes(q));

  if (groupByDate) {
    tasks = tasks.slice().sort((a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999')));
  }

  if (tasks.length === 0) {
    listEl.innerHTML = `<div class="prod-empty">No matching tasks. Add a task on the left to organize your work.</div>`;
    return;
  }

  listEl.innerHTML = tasks.map((t) => `
    <div class="prod-item ${t.completed ? 'done' : ''}">
      <div class="prod-item-left">
        <input type="checkbox" class="prod-task-chk" data-id="${t.id}" ${t.completed ? 'checked' : ''} style="margin-top:3px;width:16px;height:16px;accent-color:#5546D8;cursor:pointer;">
        <div>
          <div class="prod-item-title">${escapeHtml(t.title)}</div>
          <div class="prod-item-meta">${escapeHtml(t.subject || 'General')} &middot; ${t.dueDate ? 'Due ' + escapeHtml(t.dueDate) : 'No deadline'} &middot; ${escapeHtml(t.priority || 'Medium')}</div>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        <span class="prod-pill ${t.priority === 'High' ? 'prod-pill--dark' : t.priority === 'Medium' ? 'prod-pill--gold' : ''}">${escapeHtml(t.priority || 'Medium')}</span>
        <span class="prod-pill">${escapeHtml(t.category || 'Academic')}</span>
        <button type="button" class="prod-btn-sm prod-task-edit" data-id="${t.id}">Edit</button>
        <button type="button" class="prod-btn-sm prod-task-del" data-id="${t.id}" style="color:#9D3422;">Delete</button>
      </div>
    </div>
  `).join('');

  listEl.querySelectorAll('.prod-task-chk').forEach((chk) => {
    chk.addEventListener('change', async () => {
      const t = prodData.tasks.find((x) => x.id === chk.getAttribute('data-id'));
      if (t) {
        t.completed = chk.checked;
        t.completedAt = chk.checked ? todayISO() : null;
        await persistProd();
        renderTasks();
        renderProjects();
      }
    });
  });

  listEl.querySelectorAll('.prod-task-edit').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = prodData.tasks.find((x) => x.id === btn.getAttribute('data-id'));
      if (!t) return;
      document.getElementById('taskEditId').value = t.id;
      document.getElementById('prodTaskTitle').value = t.title || '';
      document.getElementById('prodTaskCategory').value = t.category || 'Academic';
      document.getElementById('prodTaskPriority').value = t.priority || 'Medium';
      document.getElementById('prodTaskDue').value = t.dueDate || '';
      document.getElementById('prodTaskSubject').value = t.subject || 'General Study';
      document.getElementById('taskFormTitle').textContent = 'Edit Task';
      document.getElementById('taskCancelEditBtn').style.display = 'inline-block';
    });
  });

  listEl.querySelectorAll('.prod-task-del').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      prodData.tasks = prodData.tasks.filter((x) => x.id !== id);
      await persistProd();
      renderTasks();
      renderProjects();
    });
  });
}

function setupTaskManager() {
  const form = document.getElementById('prodTaskForm');
  const cancelBtn = document.getElementById('taskCancelEditBtn');
  const reset = () => {
    document.getElementById('taskEditId').value = '';
    form.reset();
    document.getElementById('taskFormTitle').textContent = 'Add Task';
    cancelBtn.style.display = 'none';
  };
  cancelBtn?.addEventListener('click', reset);

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = document.getElementById('taskEditId').value;
    const payload = {
      id: editId || 't_' + Date.now(),
      title: document.getElementById('prodTaskTitle').value.trim(),
      category: document.getElementById('prodTaskCategory').value,
      priority: document.getElementById('prodTaskPriority').value,
      dueDate: document.getElementById('prodTaskDue').value,
      subject: document.getElementById('prodTaskSubject').value,
      completed: false,
      completedAt: null
    };
    if (!payload.title) return;

    const idx = prodData.tasks.findIndex((t) => t.id === payload.id);
    if (idx !== -1) {
      payload.completed = prodData.tasks[idx].completed;
      payload.completedAt = prodData.tasks[idx].completedAt || null;
      prodData.tasks[idx] = payload;
    } else {
      prodData.tasks.unshift(payload);
    }

    await persistProd();
    reset();
    renderTasks();
    renderProjects();
  });

  document.getElementById('prodTaskStatusTabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.prod-filter-pill');
    if (!btn) return;
    activeTaskStatus = btn.getAttribute('data-task-status') || 'all';
    document.querySelectorAll('#prodTaskStatusTabs .prod-filter-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    renderTasks();
  });

  document.getElementById('prodTaskCatFilter')?.addEventListener('change', renderTasks);
  document.getElementById('prodTaskPrioFilter')?.addEventListener('change', renderTasks);
  document.getElementById('prodTaskSearch')?.addEventListener('input', renderTasks);
  document.getElementById('prodViewCalendarBtn')?.addEventListener('click', (e) => {
    groupByDate = !groupByDate;
    e.target.textContent = groupByDate ? 'Default Order' : 'Group by Date';
    renderTasks();
  });
}

// =========================================================================
// 4. RULE-BASED SMART SCHEDULER
// =========================================================================
function parseHHMM(t) {
  const [h, m] = (t || '00:00').split(':').map(Number);
  return h * 60 + m;
}
function fmtHHMM(mins) {
  const h = String(Math.floor(mins / 60)).padStart(2, '0');
  const m = String(mins % 60).padStart(2, '0');
  return `${h}:${m}`;
}

function getFixedBusyRanges(dayName) {
  const busy = [];
  (acadData.timetableEvents || [])
    .filter((ev) => ev.day === dayName && ev.startTime && ev.endTime)
    .forEach((ev) => {
      busy.push({ start: parseHHMM(ev.startTime), end: parseHHMM(ev.endTime), label: ev.subject });
    });

  getLegacyTimetables().forEach((tt) => {
    const slots = tt.schedule?.[dayName] || [];
    slots.forEach((sl) => {
      const m = String(sl.time || '').match(/(\d{1,2}):(\d{2})\s*(AM|PM)?\s*[-–]\s*(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
      if (m) {
        let sh = Number(m[1]), sm = Number(m[2]), eh = Number(m[4]), em = Number(m[5]);
        if (m[3] && m[3].toUpperCase() === 'PM' && sh < 12) sh += 12;
        if (m[6] && m[6].toUpperCase() === 'PM' && eh < 12) eh += 12;
        busy.push({ start: sh * 60 + sm, end: eh * 60 + em, label: sl.subject || 'Fixed Class' });
      }
    });
  });

  return busy.sort((a, b) => a.start - b.start);
}

function updateSchedFixedBadge() {
  const daySel = document.getElementById('schedDaySelect');
  const badge = document.getElementById('schedFixedClassBadge');
  if (!daySel || !badge) return;
  const busy = getFixedBusyRanges(daySel.value);
  badge.textContent = `${busy.length} fixed class${busy.length === 1 ? '' : 'es'}`;
}

function buildPriorityQueue() {
  const items = [];
  (acadData.assignments || [])
    .filter((a) => a.status !== 'Completed' && a.status !== 'Submitted')
    .sort((a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999')))
    .forEach((a) => items.push({ title: `Assignment: ${a.title}`, subject: a.subject || 'Coursework', reason: a.dueDate ? `Due ${a.dueDate}` : 'Pending assignment' }));

  (acadData.exams || [])
    .sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')))
    .forEach((ex) => items.push({ title: `Exam Revision: ${ex.subject}`, subject: ex.subject, reason: ex.date ? `Exam ${ex.date}` : 'Upcoming exam' }));

  (prodData.tasks || [])
    .filter((t) => !t.completed)
    .forEach((t) => items.push({ title: t.title, subject: t.subject || 'General', reason: `${t.priority || 'Medium'} priority task` }));

  (sylStats.subjectStats || [])
    .filter((s) => s.remaining > 0)
    .sort((a, b) => a.pct - b.pct)
    .forEach((s) => items.push({ title: `Study ${s.name} Syllabus`, subject: s.name, reason: `${s.pct}% completed (${s.remaining} topics left)` }));

  if (items.length === 0) {
    items.push({ title: 'Focused Self-Study & Review', subject: 'Core Subjects', reason: 'General daily study target' });
  }
  return items;
}

function renderProposedSchedule() {
  const container = document.getElementById('schedProposalContainer');
  const confirmBtn = document.getElementById('schedConfirmSaveBtn');
  if (!container) return;

  if (proposedBlocks.length === 0) {
    confirmBtn.style.display = 'none';
    container.innerHTML = `<div class="prod-empty">No free time window large enough around fixed classes. Try widening Available From / Until.</div>`;
    return;
  }

  confirmBtn.style.display = 'inline-block';
  container.innerHTML = proposedBlocks.map((blk, i) => `
    <div class="sched-block ${blk.isBreak ? 'sched-block--break' : ''}">
      <div class="sched-time-chip">${fmtHHMM(blk.start)} – ${fmtHHMM(blk.end)}</div>
      <div>
        <div style="font-weight:700;font-size:0.9rem;color:#191715;">${escapeHtml(blk.title)}</div>
        <div style="font-size:0.75rem;color:#594333;">${escapeHtml(blk.reason)}</div>
      </div>
      <button type="button" class="prod-btn-sm sched-remove-btn" data-idx="${i}">Remove</button>
    </div>
  `).join('');

  container.querySelectorAll('.sched-remove-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      proposedBlocks.splice(Number(btn.getAttribute('data-idx')), 1);
      renderProposedSchedule();
    });
  });
}

function setupScheduler() {
  const daySel = document.getElementById('schedDaySelect');
  if (daySel) {
    daySel.value = getTodayWeekdayName();
    daySel.addEventListener('change', updateSchedFixedBadge);
  }

  document.getElementById('schedForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const dayName = document.getElementById('schedDaySelect').value;
    const winStart = parseHHMM(document.getElementById('schedStartWindow').value);
    const winEnd = parseHHMM(document.getElementById('schedEndWindow').value);
    const goalMins = Math.min(480, Math.max(30, Number(document.getElementById('schedDailyHours').value || 2) * 60));
    const breakMins = Math.max(5, Number(document.getElementById('schedBreakMins').value || 10));
    const blockLen = 45;

    const busy = getFixedBusyRanges(dayName);
    const queue = buildPriorityQueue();

    let freeWindows = [{ start: winStart, end: winEnd }];
    busy.forEach((b) => {
      const next = [];
      freeWindows.forEach((w) => {
        if (b.end <= w.start || b.start >= w.end) next.push(w);
        else {
          if (b.start > w.start) next.push({ start: w.start, end: b.start });
          if (b.end < w.end) next.push({ start: b.end, end: w.end });
        }
      });
      freeWindows = next;
    });

    proposedBlocks = [];
    let scheduledStudyMins = 0;
    let qIdx = 0;

    for (const fw of freeWindows) {
      let cursor = fw.start;
      while (cursor + blockLen <= fw.end && scheduledStudyMins < goalMins) {
        const task = queue[qIdx % queue.length];
        qIdx++;
        proposedBlocks.push({
          start: cursor,
          end: cursor + blockLen,
          title: task.title,
          subject: task.subject,
          reason: task.reason,
          isBreak: false
        });
        cursor += blockLen;
        scheduledStudyMins += blockLen;

        if (cursor + breakMins <= fw.end && scheduledStudyMins < goalMins) {
          proposedBlocks.push({
            start: cursor,
            end: cursor + breakMins,
            title: 'Short Rest & Stretch Break',
            subject: 'Break',
            reason: 'Pacing to prevent overload',
            isBreak: true
          });
          cursor += breakMins;
        }
      }
    }

    renderProposedSchedule();
  });

  document.getElementById('schedConfirmSaveBtn')?.addEventListener('click', async () => {
    const studyBlocks = proposedBlocks.filter((b) => !b.isBreak);
    if (studyBlocks.length === 0) return;

    const dayName = document.getElementById('schedDaySelect').value;
    studyBlocks.forEach((b) => {
      prodData.tasks.unshift({
        id: 't_sch_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        title: `${b.title} (${fmtHHMM(b.start)}–${fmtHHMM(b.end)})`,
        category: 'Revision',
        priority: 'Medium',
        dueDate: todayISO(),
        subject: b.subject,
        completed: false,
        scheduledDay: dayName
      });
    });

    await persistProd();
    renderTasks();
    const saveBtn = document.getElementById('schedConfirmSaveBtn');
    if (saveBtn) {
      saveBtn.textContent = 'Saved to Task Manager!';
      setTimeout(() => {
        saveBtn.textContent = 'Confirm & Save Tasks';
      }, 2500);
    }
  });
}

// =========================================================================
// 5. PROJECTS (Organized Project Cards + Project Tasks)
// =========================================================================
function renderProjects() {
  const grid = document.getElementById('projectsGrid');
  const tasksSection = document.getElementById('projectTasksSection');
  if (!grid) return;

  const projects = (prodData.projects || []).filter((p) => {
    if (activeProjectFilter === 'All') return true;
    return (p.status || 'In Progress') === activeProjectFilter;
  });

  if (projects.length === 0) {
    grid.innerHTML = `<div class="prod-empty" style="grid-column:1/-1;">No projects added in this view yet. Add a coursework, lab, or software project on the left.</div>`;
  } else {
    grid.innerHTML = projects.map((p) => {
      const pct = Math.min(100, Math.max(0, Number(p.progress || 0)));
      const status = p.status || 'In Progress';
      const statusPillCls = status === 'Completed' ? 'prod-pill--gold' : status === 'Planning' ? 'prod-pill--dark' : '';
      return `
        <article class="prod-project-card">
          <div class="prod-proj-top">
            <div>
              <div class="prod-proj-title">${escapeHtml(p.title)}</div>
              <div class="prod-proj-meta">${escapeHtml(p.subject || 'Project')}${p.dueDate ? ' · Target ' + escapeHtml(p.dueDate) : ''}</div>
            </div>
            <span class="prod-pill ${statusPillCls}">${escapeHtml(status)}</span>
          </div>
          ${p.description ? `<p style="font-size:0.8rem;color:#594333;line-height:1.45;">${escapeHtml(p.description)}</p>` : ''}
          <div>
            <div style="display:flex;justify-content:space-between;font-size:0.74rem;font-weight:700;margin-bottom:5px;">
              <span style="color:#594333;">Completion</span>
              <span style="color:#5546D8;">${pct}%</span>
            </div>
            <div class="prod-gold-track"><div class="prod-gold-fill" style="width:${pct}%"></div></div>
          </div>
          <div class="prod-proj-actions">
            <button type="button" class="prod-btn-sm proj-inc-btn" data-id="${p.id}">+10% Progress</button>
            <div style="display:flex;gap:6px;">
              <button type="button" class="prod-btn-sm proj-edit-btn" data-id="${p.id}">Edit</button>
              <button type="button" class="prod-btn-sm proj-del-btn" data-id="${p.id}" style="color:#9D3422;">Delete</button>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  grid.querySelectorAll('.proj-inc-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const p = prodData.projects.find((x) => x.id === btn.getAttribute('data-id'));
      if (p) {
        p.progress = Math.min(100, Number(p.progress || 0) + 10);
        if (p.progress === 100) p.status = 'Completed';
        await persistProd();
        renderProjects();
      }
    });
  });

  grid.querySelectorAll('.proj-edit-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = prodData.projects.find((x) => x.id === btn.getAttribute('data-id'));
      if (!p) return;
      document.getElementById('projectEditId').value = p.id;
      document.getElementById('projectTitleInput').value = p.title || '';
      document.getElementById('projectSubjectInput').value = p.subject || '';
      document.getElementById('projectDueInput').value = p.dueDate || '';
      document.getElementById('projectStatusSelect').value = p.status || 'In Progress';
      document.getElementById('projectProgressInput').value = Number(p.progress || 0);
      document.getElementById('projectProgressVal').textContent = Number(p.progress || 0);
      document.getElementById('projectDescInput').value = p.description || '';
      document.getElementById('projectFormTitle').textContent = 'Edit Project';
      document.getElementById('projectCancelEditBtn').style.display = 'inline-block';
    });
  });

  grid.querySelectorAll('.proj-del-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      prodData.projects = prodData.projects.filter((x) => x.id !== id);
      await persistProd();
      renderProjects();
    });
  });

  if (tasksSection) {
    const projTasks = (prodData.tasks || []).filter((t) => t.category === 'Project');
    if (projTasks.length === 0) {
      tasksSection.innerHTML = '';
    } else {
      tasksSection.innerHTML = `
        <div class="prod-card-title" style="padding-top:14px;border-top:1px solid rgba(85,70,216,0.12);font-size:0.92rem;">
          <span>Linked Project Tasks (${projTasks.length})</span>
        </div>
        <div class="prod-list">
          ${projTasks.map((t) => `
            <div class="prod-item ${t.completed ? 'done' : ''}">
              <div class="prod-item-left">
                <div>
                  <div class="prod-item-title">${escapeHtml(t.title)}</div>
                  <div class="prod-item-meta">${escapeHtml(t.subject || 'Project')}${t.dueDate ? ' · Due ' + escapeHtml(t.dueDate) : ''}</div>
                </div>
              </div>
              <span class="prod-pill ${t.completed ? 'prod-pill--gold' : ''}">${t.completed ? 'Done' : escapeHtml(t.priority || 'Active')}</span>
            </div>
          `).join('')}
        </div>
      `;
    }
  }
}

function setupProjects() {
  const form = document.getElementById('projectForm');
  const cancelBtn = document.getElementById('projectCancelEditBtn');
  const rangeInput = document.getElementById('projectProgressInput');
  const rangeVal = document.getElementById('projectProgressVal');

  rangeInput?.addEventListener('input', () => {
    if (rangeVal) rangeVal.textContent = rangeInput.value;
  });

  const reset = () => {
    document.getElementById('projectEditId').value = '';
    form?.reset();
    if (rangeVal) rangeVal.textContent = '0';
    document.getElementById('projectFormTitle').textContent = 'Add Project';
    if (cancelBtn) cancelBtn.style.display = 'none';
  };
  cancelBtn?.addEventListener('click', reset);

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = document.getElementById('projectEditId').value;
    const progress = Number(document.getElementById('projectProgressInput').value || 0);
    const statusVal = document.getElementById('projectStatusSelect').value;
    const payload = {
      id: editId || 'prj_' + Date.now(),
      title: document.getElementById('projectTitleInput').value.trim(),
      subject: document.getElementById('projectSubjectInput').value.trim() || 'Academic Project',
      dueDate: document.getElementById('projectDueInput').value,
      status: progress === 100 ? 'Completed' : statusVal,
      progress,
      description: document.getElementById('projectDescInput').value.trim()
    };
    if (!payload.title) return;

    prodData.projects = prodData.projects || [];
    const idx = prodData.projects.findIndex((p) => p.id === payload.id);
    if (idx !== -1) prodData.projects[idx] = payload;
    else prodData.projects.unshift(payload);

    await persistProd();
    reset();
    renderProjects();
  });

  document.getElementById('projectFilterPills')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.prod-filter-pill');
    if (!btn) return;
    activeProjectFilter = btn.getAttribute('data-proj-status') || 'All';
    document.querySelectorAll('#projectFilterPills .prod-filter-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    renderProjects();
  });
}

// =========================================================================
// 6. GOALS & HABITS
// =========================================================================
function renderGoalsAndHabits() {
  const gList = document.getElementById('goalsList');
  const hList = document.getElementById('habitsList');
  if (!gList || !hList) return;

  const goals = prodData.goals || [];
  if (goals.length === 0) {
    gList.innerHTML = `<div class="prod-empty">No goals set yet. Add a daily or weekly milestone on the left.</div>`;
  } else {
    gList.innerHTML = goals.map((g) => {
      const pct = Math.min(100, Math.round((Number(g.current || 0) * 100) / Math.max(1, Number(g.target || 1))));
      return `
        <div class="prod-item" style="flex-direction:column;align-items:stretch;gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div>
              <div class="prod-item-title">${escapeHtml(g.title)}</div>
              <div class="prod-item-meta">${escapeHtml(g.period)} &middot; ${g.current}/${g.target} (${pct}%)</div>
            </div>
            <div style="display:flex;gap:6px;">
              <button type="button" class="prod-btn-sm goal-inc" data-id="${g.id}">+1 Progress</button>
              <button type="button" class="prod-btn-sm goal-del" data-id="${g.id}" style="color:#9D3422;">Delete</button>
            </div>
          </div>
          <div class="prod-gold-track"><div class="prod-gold-fill" style="width:${pct}%"></div></div>
        </div>
      `;
    }).join('');
  }

  gList.querySelectorAll('.goal-inc').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const g = prodData.goals.find((x) => x.id === btn.getAttribute('data-id'));
      if (g) {
        g.current = Math.min(Number(g.target), Number(g.current || 0) + 1);
        await persistProd();
        renderGoalsAndHabits();
      }
    });
  });

  gList.querySelectorAll('.goal-del').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      prodData.goals = prodData.goals.filter((x) => x.id !== id);
      await persistProd();
      renderGoalsAndHabits();
    });
  });

  const habits = prodData.habits || [];
  const today = todayISO();
  const todayLog = prodData.habitLogs?.[today] || {};

  if (habits.length === 0) {
    hList.innerHTML = `<div class="prod-empty">No daily habits added yet.</div>`;
  } else {
    hList.innerHTML = habits.map((h) => {
      const checked = Boolean(todayLog[h.id]);
      return `
        <div class="prod-item ${checked ? 'done' : ''}">
          <div class="prod-item-left">
            <input type="checkbox" class="habit-chk" data-id="${h.id}" ${checked ? 'checked' : ''} style="width:16px;height:16px;accent-color:#5546D8;cursor:pointer;">
            <div>
              <div class="prod-item-title">${escapeHtml(h.title)}</div>
              <div class="prod-item-meta">${checked ? 'Checked in today' : 'Pending today'}</div>
            </div>
          </div>
          <button type="button" class="prod-btn-sm habit-del" data-id="${h.id}" style="color:#9D3422;">Remove</button>
        </div>
      `;
    }).join('');
  }

  hList.querySelectorAll('.habit-chk').forEach((chk) => {
    chk.addEventListener('change', async () => {
      prodData.habitLogs = prodData.habitLogs || {};
      prodData.habitLogs[today] = prodData.habitLogs[today] || {};
      prodData.habitLogs[today][chk.getAttribute('data-id')] = chk.checked;
      await persistProd();
      renderGoalsAndHabits();
    });
  });

  hList.querySelectorAll('.habit-del').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      prodData.habits = prodData.habits.filter((h) => h.id !== id);
      await persistProd();
      renderGoalsAndHabits();
    });
  });
}

function setupGoalsAndHabits() {
  document.getElementById('goalForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('goalTitleInput').value.trim();
    const target = Math.max(1, Number(document.getElementById('goalTargetInput').value || 1));
    const period = document.getElementById('goalPeriodInput').value;
    if (!title) return;
    prodData.goals = prodData.goals || [];
    prodData.goals.unshift({ id: 'g_' + Date.now(), title, current: 0, target, period });
    await persistProd();
    e.target.reset();
    renderGoalsAndHabits();
  });

  document.getElementById('habitForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('habitTitleInput').value.trim();
    if (!title) return;
    prodData.habits = prodData.habits || [];
    prodData.habits.push({ id: 'hb_' + Date.now(), title });
    await persistProd();
    e.target.reset();
    renderGoalsAndHabits();
  });
}

let prodControlsBound = false;

async function init() {
  if (!prodControlsBound) {
    setupTabs();
    setupTimer();
    setupTaskManager();
    setupScheduler();
    setupProjects();
    setupGoalsAndHabits();
    prodControlsBound = true;
  }

  const [root, prod, acad] = await Promise.all([
    loadUserRootDoc(),
    loadBucket('productivity'),
    loadBucket('academics')
  ]);

  prodData = prod;
  if (!Array.isArray(prodData.projects) || prodData.projects.length === 0) {
    try {
      const cachedProj = JSON.parse(localStorage.getItem('rise_projects') || '[]');
      if (Array.isArray(cachedProj) && cachedProj.length > 0) prodData.projects = cachedProj;
    } catch { /* ignore */ }
  }
  acadData = acad;
  sylStats = computeSyllabusStats(root.profile, root.progress);
  populateSubjectOptions();
  updateSchedFixedBadge();
  updateHeroStats();
  renderOverview();
  renderFocusHistory();
  renderTasks();
  renderProjects();
  renderGoalsAndHabits();
}

onAuthStateChanged(auth, () => {
  init().catch((err) => console.warn('Productivity init note:', err));
});

document.addEventListener('DOMContentLoaded', () => {
  init().catch(() => {});
});
