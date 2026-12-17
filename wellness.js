/* ==========================================================================
   WELLNESS.JS — Optional Private Student Wellness Modules
   Hydration (ml), Manual Activity, Sleep Duration & Private Mood Check-ins.
   ========================================================================== */

import { auth } from './firebase-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { todayISO, loadBucket, saveBucket } from './rise-data.js';

let wellData = { hydrationLogs: [], activityLogs: [], sleepLogs: [], moodCheckins: [] };
let prefsData = { wellnessTargets: { hydrationMl: 2500, sleepHours: 8, activityMins: 30 } };
let selectedMood = 'Calm';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function calcSleepDurationHours(bedTime, wakeTime) {
  const [bh, bm] = (bedTime || '23:00').split(':').map(Number);
  const [wh, wm] = (wakeTime || '07:00').split(':').map(Number);
  let start = bh * 60 + bm;
  let end = wh * 60 + wm;
  if (end <= start) end += 24 * 60;
  return Number(((end - start) / 60).toFixed(1));
}

function renderOverview() {
  const today = todayISO();
  const targetMl = prefsData?.wellnessTargets?.hydrationMl || 2500;
  const todayWater = (wellData.hydrationLogs || [])
    .filter((l) => l.date === today)
    .reduce((s, l) => s + Number(l.amountMl || 0), 0);

  document.getElementById('wellSumWater').textContent = `${todayWater} ml`;
  document.getElementById('wellSumWaterTarget').textContent = `Target: ${targetMl} ml (${Math.min(100, Math.round((todayWater * 100) / targetMl))}%)`;
  document.getElementById('waterProgressBar').style.width = `${Math.min(100, Math.round((todayWater * 100) / targetMl))}%`;

  const todayAct = (wellData.activityLogs || [])
    .filter((l) => l.date === today)
    .reduce((s, l) => s + Number(l.durationMins || 0), 0);
  const weekCutoff = new Date();
  weekCutoff.setDate(weekCutoff.getDate() - 7);
  const weekIso = weekCutoff.toISOString().slice(0, 10);
  const weekAct = (wellData.activityLogs || [])
    .filter((l) => l.date >= weekIso)
    .reduce((s, l) => s + Number(l.durationMins || 0), 0);

  document.getElementById('wellSumActivity').textContent = `${todayAct} mins`;
  document.getElementById('wellSumActivityWeek').textContent = `This week: ${weekAct} mins`;

  const sortedSleep = (wellData.sleepLogs || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const latestSleep = sortedSleep[0];
  const weekSleep = sortedSleep.filter((s) => s.date >= weekIso);
  const avgSleep = weekSleep.length
    ? (weekSleep.reduce((s, x) => s + Number(x.durationHours || 0), 0) / weekSleep.length).toFixed(1)
    : null;

  document.getElementById('wellSumSleep').textContent = latestSleep ? `${latestSleep.durationHours} hrs` : '—';
  document.getElementById('wellSumSleepAvg').textContent = avgSleep ? `7-day avg: ${avgSleep} hrs` : '7-day avg: —';

  const todayMood = (wellData.moodCheckins || []).find((m) => m.date === today);
  document.getElementById('wellSumMood').textContent = todayMood ? todayMood.mood : 'Not logged';
}

function renderLists() {
  // Water history
  const wList = document.getElementById('waterHistoryList');
  const wLogs = (wellData.hydrationLogs || []).slice().reverse();
  wList.innerHTML = wLogs.length === 0
    ? `<div class="well-log-row"><span>No hydration entries yet today.</span></div>`
    : wLogs.slice(0, 12).map((l) => `
      <div class="well-log-row">
        <span><strong>${l.amountMl} ml</strong> · ${escapeHtml(l.date)} ${l.time ? 'at ' + escapeHtml(l.time) : ''}</span>
        <button type="button" class="well-log-del" data-bucket="hydrationLogs" data-id="${l.id}">&times;</button>
      </div>
    `).join('');

  // Activity history
  const aList = document.getElementById('activityHistoryList');
  const aLogs = (wellData.activityLogs || []).slice().reverse();
  aList.innerHTML = aLogs.length === 0
    ? `<div class="well-log-row"><span>No manual physical activities logged yet.</span></div>`
    : aLogs.slice(0, 12).map((l) => `
      <div class="well-log-row">
        <span><strong>${escapeHtml(l.type)}</strong> · ${l.durationMins} mins · ${escapeHtml(l.date)}</span>
        <button type="button" class="well-log-del" data-bucket="activityLogs" data-id="${l.id}">&times;</button>
      </div>
    `).join('');

  // Sleep history
  const sList = document.getElementById('sleepHistoryList');
  const sLogs = (wellData.sleepLogs || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  sList.innerHTML = sLogs.length === 0
    ? `<div class="well-log-row"><span>No sleep logs recorded yet.</span></div>`
    : sLogs.slice(0, 12).map((l) => `
      <div class="well-log-row">
        <span><strong>${l.durationHours} hrs</strong> (${escapeHtml(l.bedTime)} → ${escapeHtml(l.wakeTime)}) · ${escapeHtml(l.date)}</span>
        <button type="button" class="well-log-del" data-bucket="sleepLogs" data-id="${l.id}">&times;</button>
      </div>
    `).join('');

  // Mood history
  const mList = document.getElementById('moodHistoryList');
  const mLogs = (wellData.moodCheckins || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  mList.innerHTML = mLogs.length === 0
    ? `<div class="well-log-row"><span>No private mood check-ins yet.</span></div>`
    : mLogs.slice(0, 12).map((l) => `
      <div class="well-log-row">
        <div>
          <strong>${escapeHtml(l.mood)}</strong> · ${escapeHtml(l.date)}
          ${l.note ? `<div style="font-size:0.75rem;color:var(--text-muted);">${escapeHtml(l.note)}</div>` : ''}
        </div>
        <button type="button" class="well-log-del" data-bucket="moodCheckins" data-id="${l.id}">&times;</button>
      </div>
    `).join('');

  document.querySelectorAll('.well-log-del').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const arrName = btn.getAttribute('data-bucket');
      const id = btn.getAttribute('data-id');
      wellData[arrName] = (wellData[arrName] || []).filter((x) => x.id !== id);
      await saveBucket('wellness', wellData);
      renderOverview();
      renderLists();
    });
  });
}

function setupControls() {
  document.getElementById('sleepDateInput').value = todayISO();

  document.getElementById('waterTargetInput')?.addEventListener('change', async (e) => {
    const val = Math.min(6000, Math.max(500, Number(e.target.value || 2500)));
    prefsData.wellnessTargets = prefsData.wellnessTargets || {};
    prefsData.wellnessTargets.hydrationMl = val;
    await saveBucket('preferences', prefsData);
    renderOverview();
  });

  document.querySelectorAll('[data-add-water]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ml = Number(btn.getAttribute('data-add-water'));
      wellData.hydrationLogs = wellData.hydrationLogs || [];
      wellData.hydrationLogs.push({
        id: 'h_' + Date.now(),
        date: todayISO(),
        amountMl: ml,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      });
      await saveBucket('wellness', wellData);
      renderOverview();
      renderLists();
    });
  });

  document.getElementById('customWaterForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ml = Number(document.getElementById('customWaterInput').value || 0);
    if (ml <= 0) return;
    wellData.hydrationLogs = wellData.hydrationLogs || [];
    wellData.hydrationLogs.push({
      id: 'h_' + Date.now(),
      date: todayISO(),
      amountMl: ml,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
    await saveBucket('wellness', wellData);
    e.target.reset();
    renderOverview();
    renderLists();
  });

  document.getElementById('activityForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const type = document.getElementById('actTypeSelect').value;
    const durationMins = Number(document.getElementById('actMinsInput').value || 0);
    if (durationMins <= 0) return;
    wellData.activityLogs = wellData.activityLogs || [];
    wellData.activityLogs.push({
      id: 'act_' + Date.now(),
      date: todayISO(),
      type,
      durationMins
    });
    await saveBucket('wellness', wellData);
    renderOverview();
    renderLists();
  });

  document.getElementById('sleepForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const date = document.getElementById('sleepDateInput').value || todayISO();
    const bedTime = document.getElementById('sleepBedInput').value;
    const wakeTime = document.getElementById('sleepWakeInput').value;
    const durationHours = calcSleepDurationHours(bedTime, wakeTime);
    wellData.sleepLogs = (wellData.sleepLogs || []).filter((s) => s.date !== date);
    wellData.sleepLogs.push({ id: 'slp_' + Date.now(), date, bedTime, wakeTime, durationHours });
    await saveBucket('wellness', wellData);
    renderOverview();
    renderLists();
  });

  const moodBtns = document.querySelectorAll('#moodButtonsRow .well-chip-btn');
  moodBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedMood = btn.getAttribute('data-mood');
      moodBtns.forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  document.getElementById('moodForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const note = document.getElementById('moodNoteInput').value.trim();
    const date = todayISO();
    wellData.moodCheckins = (wellData.moodCheckins || []).filter((m) => m.date !== date);
    wellData.moodCheckins.push({ id: 'm_' + Date.now(), date, mood: selectedMood, note, private: true });
    await saveBucket('wellness', wellData);
    document.getElementById('moodNoteInput').value = '';
    renderOverview();
    renderLists();
  });
}

let wellControlsBound = false;

function setupWellnessTabs() {
  const tabs = document.querySelectorAll('.well-tab[data-well-tab]');
  const grid = document.getElementById('wellTrackersGrid');
  const overviewSection = document.querySelector('.well-overview-grid');
  const cards = ['hydration', 'activity', 'sleep', 'mood'];

  const activate = (tabKey) => {
    const valid = ['overview', ...cards].includes(tabKey) ? tabKey : 'overview';
    tabs.forEach((btn) => btn.classList.toggle('active', btn.getAttribute('data-well-tab') === valid));
    if (overviewSection) overviewSection.style.display = valid === 'overview' ? '' : '';
    if (grid) grid.classList.toggle('is-single', valid !== 'overview');

    cards.forEach((id) => {
      const card = document.getElementById(id);
      if (!card) return;
      card.style.display = (valid === 'overview' || valid === id) ? '' : 'none';
    });
  };

  tabs.forEach((btn) => {
    btn.addEventListener('click', () => activate(btn.getAttribute('data-well-tab')));
  });

  const hashKey = (window.location.hash || '').replace('#', '').toLowerCase();
  activate(cards.includes(hashKey) ? hashKey : 'overview');
}

async function init() {
  if (!wellControlsBound) {
    setupWellnessTabs();
    setupControls();
    wellControlsBound = true;
  }
  const [well, prefs] = await Promise.all([loadBucket('wellness'), loadBucket('preferences')]);
  wellData = well;
  prefsData = prefs;
  if (prefsData?.wellnessTargets?.hydrationMl) {
    document.getElementById('waterTargetInput').value = prefsData.wellnessTargets.hydrationMl;
  }
  renderOverview();
  renderLists();
}

onAuthStateChanged(auth, () => {
  init().catch((err) => console.warn('Wellness init note:', err));
});
document.addEventListener('DOMContentLoaded', () => {
  init().catch(() => {});
});
