/* ==========================================================================
   PRODUCTIVITY.JS — Focus Timer, Task Manager, Rule-Based Smart Scheduler, Goals & Habits
   Syncs safely with users/{uid}/private/productivity and mirrors rise_tasks
   for full backward compatibility with work.html.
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

let prodData = { tasks: [], focusSessions: [], goals: [], habits: [], habitLogs: {} };
let acadData = { assignments: [], exams: [], timetableEvents: [] };
let sylStats = { subjectStats: [] };
let groupByDate = false;
let proposedBlocks = [];

// Focus Timer State
let timerMode = 'focus'; // 'focus' | 'short' | 'long'
let remainingSecs = 25 * 60;
let timerInterval = null;
let sessionStartMins = 25;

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
      text: t.title,
      dueDate: t.dueDate || '',
      priority: t.priority || 'Medium',
      completed: Boolean(t.completed)
    }));
    localStorage.setItem('rise_tasks', JSON.stringify(legacy));
  } catch { /* ignore */ }
}

async function persistProd() {
  await saveBucket('productivity', prodData);
  mirrorLegacyTasks(prodData.tasks);
  updateHeroStats();
}

function setupTabs() {
  const tabs = document.querySelectorAll('.prod-tab');
  const panes = ['timerPane', 'tasksPane', 'schedulerPane', 'goalsPane'];

  const activate = (paneId) => {
    tabs.forEach((t) => t.classList.toggle('active', t.getAttribute('data-pane') === paneId));
    panes.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.style.display = id === paneId ? '' : 'none';
    });
  };

  tabs.forEach((t) => t.addEventListener('click', () => activate(t.getAttribute('data-pane'))));

  const hash = window.location.hash;
  if (hash === '#tasks') activate('tasksPane');
  else if (hash === '#scheduler') activate('schedulerPane');
  else if (hash === '#goals') activate('goalsPane');
  else activate('timerPane');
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

function updateHeroStats() {
  const today = todayISO();
  const focusMins = (prodData.focusSessions || [])
    .filter((s) => s.date === today && s.completed)
    .reduce((sum, s) => sum + Number(s.durationMins || 0), 0);
  const doneCount = (prodData.tasks || []).filter((t) => t.completed).length;

  // Compute gentle habit streak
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

  document.getElementById('prodTodayFocusMins').textContent = `${focusMins}m`;
  document.getElementById('prodDoneTasks').textContent = doneCount;
  document.getElementById('prodStreakVal').textContent = `${streak}d`;
}

// =========================================================================
// 1. FOCUS TIMER
// =========================================================================
function formatClock(secs) {
  const m = String(Math.floor(secs / 60)).padStart(2, '0');
  const s = String(secs % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function updateClockDisplay() {
  const el = document.getElementById('focusClock');
  if (el) el.textContent = formatClock(remainingSecs);
}

function getSelectedDurationMins() {
  if (timerMode === 'focus') return Math.max(1, Number(document.getElementById('focusDurationInput').value || 25));
  if (timerMode === 'short') return Math.max(1, Number(document.getElementById('shortBreakInput').value || 5));
  return 15;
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
  remainingSecs = sessionStartMins * 60;
  updateClockDisplay();
  const btn = document.getElementById('focusStartPauseBtn');
  if (btn) btn.textContent = timerMode === 'focus' ? 'Start Focus' : 'Start Break';
  const lbl = document.getElementById('focusStatusLabel');
  if (lbl) lbl.textContent = 'Ready — incomplete or reset timers are not logged';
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

  document.getElementById('focusStartPauseBtn')?.addEventListener('click', () => {
    const btn = document.getElementById('focusStartPauseBtn');
    const lbl = document.getElementById('focusStatusLabel');
    if (timerInterval) {
      stopTimer();
      btn.textContent = 'Resume';
      lbl.textContent = 'Paused';
      return;
    }

    btn.textContent = 'Pause';
    lbl.textContent = timerMode === 'focus' ? 'Focus session active...' : 'Break active...';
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
          lbl.textContent = `Completed ${sessionStartMins}m on ${subject}! Recorded.`;
        } else {
          lbl.textContent = 'Break finished — ready to focus!';
        }
        btn.textContent = timerMode === 'focus' ? 'Start Focus' : 'Start Break';
        remainingSecs = getSelectedDurationMins() * 60;
        updateClockDisplay();
      }
    }, 1000);
  });
}

function renderFocusHistory() {
  const listEl = document.getElementById('focusHistoryList');
  if (!listEl) return;

  const sessions = (prodData.focusSessions || []).filter((s) => s.completed);
  const weekCutoff = new Date();
  weekCutoff.setDate(weekCutoff.getDate() - 7);
  const weekIso = weekCutoff.toISOString().slice(0, 10);

  const weeklyMins = sessions
    .filter((s) => s.date >= weekIso)
    .reduce((sum, s) => sum + Number(s.durationMins || 0), 0);
  document.getElementById('focusWeeklyTotalLabel').textContent = `This week: ${weeklyMins} mins`;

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
      <span class="prod-pill">${s.durationMins} mins</span>
    </div>
  `).join('');
}

// =========================================================================
// 2. TASK MANAGER
// =========================================================================
function renderTasks() {
  const listEl = document.getElementById('prodTasksList');
  if (!listEl) return;

  const cat = document.getElementById('prodTaskCatFilter')?.value || 'All';
  const q = (document.getElementById('prodTaskSearch')?.value || '').toLowerCase();

  let tasks = (prodData.tasks || [])
    .filter((t) => cat === 'All' || t.category === cat)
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
        <input type="checkbox" class="prod-task-chk" data-id="${t.id}" ${t.completed ? 'checked' : ''} style="margin-top:3px;width:16px;height:16px;accent-color:var(--deep-green);cursor:pointer;">
        <div>
          <div class="prod-item-title">${escapeHtml(t.title)}</div>
          <div class="prod-item-meta">${escapeHtml(t.subject || 'General')} · ${t.dueDate ? 'Due ' + escapeHtml(t.dueDate) : 'No deadline'} · ${escapeHtml(t.priority || 'Medium')}</div>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        <span class="prod-pill ${t.category === 'Project' ? 'prod-pill--lavender' : t.category === 'Revision' ? 'prod-pill--blue' : ''}">${escapeHtml(t.category || 'Academic')}</span>
        <button type="button" class="prod-btn-sm prod-task-edit" data-id="${t.id}">Edit</button>
        <button type="button" class="prod-btn-sm prod-task-del" data-id="${t.id}" style="color:#9B2C2C;">Delete</button>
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
  });

  document.getElementById('prodTaskCatFilter')?.addEventListener('change', renderTasks);
  document.getElementById('prodTaskSearch')?.addEventListener('input', renderTasks);
  document.getElementById('prodViewCalendarBtn')?.addEventListener('click', (e) => {
    groupByDate = !groupByDate;
    e.target.textContent = groupByDate ? 'Default Order' : 'Group by Date';
    renderTasks();
  });
}

// =========================================================================
// 3. RULE-BASED SMART SCHEDULER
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

  // Also parse simple HH:MM ranges from uploaded legacy timetables if formatted cleanly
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

function buildPriorityQueue() {
  const items = [];
  // Urgent assignments
  (acadData.assignments || [])
    .filter((a) => a.status !== 'Completed' && a.status !== 'Submitted')
    .sort((a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999')))
    .forEach((a) => items.push({ title: `Assignment: ${a.title}`, subject: a.subject || 'Coursework', reason: a.dueDate ? `Due ${a.dueDate}` : 'Pending assignment' }));

  // Upcoming exams
  (acadData.exams || [])
    .sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')))
    .forEach((ex) => items.push({ title: `Exam Revision: ${ex.subject}`, subject: ex.subject, reason: ex.date ? `Exam ${ex.date}` : 'Upcoming exam' }));

  // Pending tasks
  (prodData.tasks || [])
    .filter((t) => !t.completed)
    .forEach((t) => items.push({ title: t.title, subject: t.subject || 'General', reason: `${t.priority || 'Medium'} priority task` }));

  // Syllabus subjects needing focus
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
      <div style="font-weight:800;font-size:0.84rem;color:var(--deep-green);">${fmtHHMM(blk.start)} – ${fmtHHMM(blk.end)}</div>
      <div>
        <div style="font-weight:700;font-size:0.9rem;color:var(--text-main);">${escapeHtml(blk.title)}</div>
        <div style="font-size:0.74rem;color:var(--text-muted);">${escapeHtml(blk.reason)}</div>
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
  if (daySel) daySel.value = getTodayWeekdayName();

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

    // Calculate free windows by subtracting busy ranges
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
    document.getElementById('schedConfirmSaveBtn').textContent = 'Saved to Task Manager!';
    setTimeout(() => {
      document.getElementById('schedConfirmSaveBtn').textContent = 'Confirm & Save Tasks';
    }, 2500);
  });
}

// =========================================================================
// 4. GOALS & HABITS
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
        <div class="prod-item" style="flex-direction:column;align-items:stretch;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div>
              <div class="prod-item-title">${escapeHtml(g.title)}</div>
              <div class="prod-item-meta">${escapeHtml(g.period)} · ${g.current}/${g.target} (${pct}%)</div>
            </div>
            <div style="display:flex;gap:6px;">
              <button type="button" class="prod-btn-sm goal-inc" data-id="${g.id}">+1 Progress</button>
              <button type="button" class="prod-btn-sm goal-del" data-id="${g.id}" style="color:#9B2C2C;">Delete</button>
            </div>
          </div>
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
            <input type="checkbox" class="habit-chk" data-id="${h.id}" ${checked ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--deep-green);cursor:pointer;">
            <div>
              <div class="prod-item-title">${escapeHtml(h.title)}</div>
              <div class="prod-item-meta">${checked ? 'Checked in today' : 'Pending today'}</div>
            </div>
          </div>
          <button type="button" class="prod-btn-sm habit-del" data-id="${h.id}" style="color:#9B2C2C;">Remove</button>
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
    setupGoalsAndHabits();
    prodControlsBound = true;
  }

  const [root, prod, acad] = await Promise.all([
    loadUserRootDoc(),
    loadBucket('productivity'),
    loadBucket('academics')
  ]);

  prodData = prod;
  acadData = acad;
  sylStats = computeSyllabusStats(root.profile, root.progress);
  populateSubjectOptions();
  updateHeroStats();
  renderFocusHistory();
  renderTasks();
  renderGoalsAndHabits();
}

onAuthStateChanged(auth, () => {
  init().catch((err) => console.warn('Productivity init note:', err));
});

document.addEventListener('DOMContentLoaded', () => {
  init().catch(() => {});
});
