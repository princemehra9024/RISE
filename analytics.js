/* ==========================================================================
   ANALYTICS.JS — Unified Analytics (Academic, Productivity, Private Wellness, Overall)
   Never generates artificial data; displays real metrics and clean empty states.
   ========================================================================== */

import { auth } from './firebase-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  todayISO,
  loadBucket,
  saveBucket,
  loadUserRootDoc,
  computeSyllabusStats
} from './rise-data.js';

let activeTab = 'overall';
let rangeDays = 7;
let state = { root: null, acad: null, prod: null, well: null, prefs: null, sylStats: null };
let chartInstances = [];

function destroyCharts() {
  chartInstances.forEach((c) => c.destroy());
  chartInstances = [];
}

function getCutoffDate(days) {
  const d = new Date();
  d.setDate(d.getDate() - (days - 1));
  return d.toISOString().slice(0, 10);
}

function getDateSeries(days) {
  const dates = [];
  const d = new Date();
  d.setDate(d.getDate() - (days - 1));
  for (let i = 0; i < days; i++) {
    dates.push(d.toISOString().slice(0, 10));
    d.setDate(d.getDate() + 1);
  }
  return dates;
}

function renderKpis(cards) {
  const grid = document.getElementById('anaKpiGrid');
  if (!grid) return;
  grid.innerHTML = cards.map((c) => `
    <div class="ana-kpi-card">
      <div class="ana-kpi-lbl">${c.label}</div>
      <div class="ana-kpi-val">${c.value}</div>
      <div class="ana-kpi-sub">${c.sub}</div>
    </div>
  `).join('');
}

function renderChartCard(container, id, title, hasData, emptyText, buildChart) {
  const card = document.createElement('div');
  card.className = 'ana-card';
  card.innerHTML = `<div class="ana-card-title"><span>${title}</span></div>`;

  if (!hasData) {
    card.innerHTML += `<div class="ana-empty">${emptyText}</div>`;
    container.appendChild(card);
    return;
  }

  const box = document.createElement('div');
  box.className = 'ana-chart-box';
  const canvas = document.createElement('canvas');
  canvas.id = id;
  box.appendChild(canvas);
  card.appendChild(box);
  container.appendChild(card);

  if (typeof Chart !== 'undefined') {
    const ch = buildChart(canvas.getContext('2d'));
    if (ch) chartInstances.push(ch);
  }
}

function renderView() {
  destroyCharts();
  const chartsGrid = document.getElementById('anaChartsGrid');
  if (!chartsGrid || !state.sylStats) return;
  chartsGrid.innerHTML = '';

  const cutoff = getCutoffDate(rangeDays);
  const dateLabels = getDateSeries(rangeDays);

  const assignments = state.acad.assignments || [];
  const doneAssign = assignments.filter((a) => a.status === 'Completed' || a.status === 'Submitted').length;

  const focusSessions = (state.prod.focusSessions || []).filter((s) => s.completed && s.date >= cutoff);
  const focusMins = focusSessions.reduce((s, x) => s + Number(x.durationMins || 0), 0);

  const tasks = state.prod.tasks || [];
  const doneTasks = tasks.filter((t) => t.completed).length;

  const goals = state.prod.goals || [];
  const goalsDone = goals.filter((g) => Number(g.current || 0) >= Number(g.target || 1)).length;

  const waterLogs = (state.well.hydrationLogs || []).filter((w) => w.date >= cutoff);
  const actLogs = (state.well.activityLogs || []).filter((a) => a.date >= cutoff);
  const sleepLogs = (state.well.sleepLogs || []).filter((s) => s.date >= cutoff);
  const moodLogs = (state.well.moodCheckins || []).filter((m) => m.date >= cutoff);

  const totalActMins = actLogs.reduce((s, x) => s + Number(x.durationMins || 0), 0);
  const avgSleep = sleepLogs.length
    ? (sleepLogs.reduce((s, x) => s + Number(x.durationHours || 0), 0) / sleepLogs.length).toFixed(1)
    : null;

  if (activeTab === 'academic' || activeTab === 'overall') {
    renderKpis(
      activeTab === 'overall'
        ? [
            { label: 'Semester Completion', value: `${state.sylStats.overallPct}%`, sub: `${state.sylStats.completedTopics}/${state.sylStats.totalTopics} topics` },
            { label: `Focus (${rangeDays}d)`, value: `${(focusMins / 60).toFixed(1)}h`, sub: `${focusSessions.length} completed sessions` },
            { label: 'Tasks & Assignments', value: `${doneTasks + doneAssign}/${tasks.length + assignments.length}`, sub: 'Completed overall' },
            { label: `Wellness (${rangeDays}d avg)`, value: avgSleep ? `${avgSleep}h sleep` : 'No sleep logs', sub: `${totalActMins} mins movement logged` }
          ]
        : [
            { label: 'Syllabus Mastery', value: `${state.sylStats.overallPct}%`, sub: `${state.sylStats.completedTopics} topics done` },
            { label: 'Topics Remaining', value: `${state.sylStats.remainingTopics}`, sub: `Across ${state.sylStats.subjectStats.length} subjects` },
            { label: 'Assignments Completed', value: `${doneAssign}/${assignments.length}`, sub: 'Submitted or completed' },
            { label: 'Exams Tracked', value: `${(state.acad.exams || []).length}`, sub: 'Active exam prep plans' }
          ]
    );

    renderChartCard(
      chartsGrid,
      'anaSubChart',
      'Subject-wise Syllabus Completion (%)',
      state.sylStats.subjectStats.length > 0,
      'No syllabus subjects found for your semester yet.',
      (ctx) => new Chart(ctx, {
        type: 'bar',
        data: {
          labels: state.sylStats.subjectStats.map((s) => s.name.length > 18 ? s.name.slice(0, 16) + '..' : s.name),
          datasets: [{
            label: 'Completed %',
            data: state.sylStats.subjectStats.map((s) => s.pct),
            backgroundColor: '#5546D8',
            borderRadius: 6
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: { y: { beginAtZero: true, max: 100 } },
          plugins: { legend: { display: false } }
        }
      })
    );
  }

  if (activeTab === 'productivity' || activeTab === 'overall') {
    if (activeTab === 'productivity') {
      renderKpis([
        { label: `Focus Hours (${rangeDays}d)`, value: `${(focusMins / 60).toFixed(1)}h`, sub: `${focusMins} minutes logged` },
        { label: 'Completed Tasks', value: `${doneTasks}/${tasks.length}`, sub: 'From Task Manager & Work' },
        { label: 'Goals Achieved', value: `${goalsDone}/${goals.length}`, sub: 'Active milestones' },
        { label: 'Active Days', value: `${new Set(focusSessions.map((s) => s.date)).size}d`, sub: `In last ${rangeDays} days` }
      ]);
    }

    const focusSeries = dateLabels.map((dt) =>
      focusSessions.filter((s) => s.date === dt).reduce((sum, x) => sum + Number(x.durationMins || 0), 0)
    );

    renderChartCard(
      chartsGrid,
      'anaFocusChart',
      `Completed Focus Minutes (Last ${rangeDays} Days)`,
      focusSessions.length > 0,
      'No completed focus sessions recorded in this period yet.',
      (ctx) => new Chart(ctx, {
        type: 'line',
        data: {
          labels: dateLabels.map((d) => d.slice(5)),
          datasets: [{
            label: 'Focus Mins',
            data: focusSeries,
            borderColor: '#5546D8',
            backgroundColor: 'rgba(85, 70, 216, 0.14)',
            fill: true,
            tension: 0.3
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: { y: { beginAtZero: true } },
          plugins: { legend: { display: false } }
        }
      })
    );
  }

  if (activeTab === 'wellness') {
    const todayWater = waterLogs.filter((w) => w.date === todayISO()).reduce((s, x) => s + Number(x.amountMl || 0), 0);
    renderKpis([
      { label: 'Hydration Today', value: `${todayWater} ml`, sub: `Target: ${state.prefs.wellnessTargets?.hydrationMl || 2500} ml` },
      { label: `Movement (${rangeDays}d)`, value: `${totalActMins} mins`, sub: `${actLogs.length} logged activities` },
      { label: `Avg Sleep (${rangeDays}d)`, value: avgSleep ? `${avgSleep} hrs` : '—', sub: `${sleepLogs.length} night(s) logged` },
      { label: `Mood Check-ins (${rangeDays}d)`, value: `${moodLogs.length}`, sub: 'Private to you only' }
    ]);

    const waterSeries = dateLabels.map((dt) =>
      waterLogs.filter((w) => w.date === dt).reduce((s, x) => s + Number(x.amountMl || 0), 0)
    );
    const sleepSeries = dateLabels.map((dt) => {
      const found = sleepLogs.find((s) => s.date === dt);
      return found ? Number(found.durationHours) : null;
    });

    renderChartCard(
      chartsGrid,
      'anaWaterChart',
      `Private Water Intake (ml · Last ${rangeDays} Days)`,
      waterLogs.length > 0,
      'No hydration logs recorded in this period yet.',
      (ctx) => new Chart(ctx, {
        type: 'bar',
        data: {
          labels: dateLabels.map((d) => d.slice(5)),
          datasets: [{
            label: 'Water (ml)',
            data: waterSeries,
            backgroundColor: '#F5C542',
            borderRadius: 6
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: { y: { beginAtZero: true } },
          plugins: { legend: { display: false } }
        }
      })
    );

    renderChartCard(
      chartsGrid,
      'anaSleepChart',
      `Private Sleep Duration (Hours · Last ${rangeDays} Days)`,
      sleepLogs.length > 0,
      'No sleep duration logs recorded in this period yet.',
      (ctx) => new Chart(ctx, {
        type: 'line',
        data: {
          labels: dateLabels.map((d) => d.slice(5)),
          datasets: [{
            label: 'Hours',
            data: sleepSeries,
            borderColor: '#F28B78',
            backgroundColor: 'rgba(255, 225, 217, 0.5)',
            spanGaps: true,
            tension: 0.25
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: { y: { beginAtZero: true, max: 12 } },
          plugins: { legend: { display: false } }
        }
      })
    );
  }
}

function populatePreferencesForm(prefs) {
  document.getElementById('prefStudyTarget').value = prefs.dailyStudyTargetMins ?? 120;
  document.getElementById('prefStudyStart').value = prefs.preferredStudyStart || '18:00';
  document.getElementById('prefStudyEnd').value = prefs.preferredStudyEnd || '22:00';
  document.getElementById('prefWaterMl').value = prefs.wellnessTargets?.hydrationMl ?? 2500;
  document.getElementById('prefActivityMins').value = prefs.wellnessTargets?.activityMins ?? 30;
  document.getElementById('prefSleepHrs').value = prefs.wellnessTargets?.sleepHours ?? 8;

  const nc = prefs.notificationsConfig || {};
  document.getElementById('notifAssignments').checked = nc.assignments !== false;
  document.getElementById('notifExams').checked = nc.exams !== false;
  document.getElementById('notifHydration').checked = Boolean(nc.hydration);
  document.getElementById('notifBedtime').checked = Boolean(nc.bedtime);
  document.getElementById('notifBrowserPush').checked = Boolean(nc.browserPush);
}

function setupEvents() {
  document.querySelectorAll('.ana-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.getAttribute('data-tab');
      document.querySelectorAll('.ana-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      renderView();
    });
  });

  const applyHash = () => {
    if (window.location.hash === '#wellness') {
      activeTab = 'wellness';
      document.querySelectorAll('.ana-tab').forEach((b) => b.classList.toggle('active', b.getAttribute('data-tab') === 'wellness'));
      renderView();
    } else if (window.location.hash === '#settings' || window.location.hash === '#preferences') {
      setTimeout(() => document.getElementById('preferences')?.scrollIntoView({ behavior: 'smooth' }), 150);
    }
  };
  applyHash();
  window.addEventListener('hashchange', applyHash);

  document.querySelectorAll('.ana-range-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      rangeDays = Number(btn.getAttribute('data-days') || 7);
      document.querySelectorAll('.ana-range-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      renderView();
    });
  });

  document.getElementById('prefsForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pushWanted = document.getElementById('notifBrowserPush').checked;
    if (pushWanted && 'Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission().catch(() => {});
    }

    const updated = {
      ...(state.prefs || {}),
      dailyStudyTargetMins: Number(document.getElementById('prefStudyTarget').value || 120),
      preferredStudyStart: document.getElementById('prefStudyStart').value || '18:00',
      preferredStudyEnd: document.getElementById('prefStudyEnd').value || '22:00',
      wellnessTargets: {
        hydrationMl: Number(document.getElementById('prefWaterMl').value || 2500),
        activityMins: Number(document.getElementById('prefActivityMins').value || 30),
        sleepHours: Number(document.getElementById('prefSleepHrs').value || 8)
      },
      notificationsConfig: {
        assignments: document.getElementById('notifAssignments').checked,
        exams: document.getElementById('notifExams').checked,
        classes: true,
        study: true,
        hydration: document.getElementById('notifHydration').checked,
        bedtime: document.getElementById('notifBedtime').checked,
        browserPush: pushWanted && ('Notification' in window) && Notification.permission === 'granted'
      }
    };

    await saveBucket('preferences', updated);
    state.prefs = updated;
    const msg = document.getElementById('prefsSavedMsg');
    if (msg) {
      msg.textContent = 'Preferences saved';
      setTimeout(() => (msg.textContent = ''), 2500);
    }
    renderView();
  });
}

async function init() {
  const [root, acad, prod, well, prefs] = await Promise.all([
    loadUserRootDoc(),
    loadBucket('academics'),
    loadBucket('productivity'),
    loadBucket('wellness'),
    loadBucket('preferences')
  ]);
  state = {
    root,
    acad,
    prod,
    well,
    prefs,
    sylStats: computeSyllabusStats(root.profile, root.progress)
  };
  populatePreferencesForm(prefs);
  renderView();
}

setupEvents();
onAuthStateChanged(auth, () => { init().catch(() => {}); });
document.addEventListener('DOMContentLoaded', () => { init().catch(() => {}); });
