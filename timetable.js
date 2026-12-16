// ============================================================
//  TIMETABLE.JS — RISE Class Timetable (Server-Side OCR + Manual Editor + Conflict Detection)
// ============================================================

import { auth } from './firebase-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { loadBucket, saveBucket, getTodayWeekdayName } from './rise-data.js';

const STORAGE_KEY = 'rise_timetables_json';
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// ---------- DOM Elements ----------
const uploadZone = document.getElementById('uploadZone');
const fileInput = document.getElementById('fileInput');
const browseBtn = document.getElementById('browseBtn');
const uploadSemester = document.getElementById('uploadSemester');
const uploadProgress = document.getElementById('uploadProgress');
const gridContainer = document.getElementById('gridContainer');
const emptyState = document.getElementById('emptyState');
const filterSemester = document.getElementById('filterSemester');
const filterClearBtn = document.getElementById('filterClearBtn');
const toast = document.getElementById('toast');
const toastText = document.getElementById('toastText');

const viewWeeklyBtn = document.getElementById('viewWeeklyBtn');
const viewDailyBtn = document.getElementById('viewDailyBtn');
const dayPillsRow = document.getElementById('ttDayPillsRow');
const conflictBanner = document.getElementById('ttConflictBanner');
const aiStatusBanner = document.getElementById('ttAiStatusBanner');

let viewMode = 'weekly'; // 'weekly' | 'daily'
let selectedDay = getTodayWeekdayName();
let manualEvents = [];

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(message) {
  if (!toast || !toastText) return;
  toastText.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3200);
}

// ---------- LocalStorage Helpers for Legacy OCR Timetables ----------
function getTimetables() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveTimetables(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function timeToMinutes(t) {
  if (!t || !t.includes(':')) return null;
  const [h, m] = t.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

function detectConflicts(events) {
  const conflictIds = new Set();
  const conflictMsgs = [];

  DAYS.forEach((day) => {
    const dayEvs = events
      .filter((e) => e.day === day)
      .map((e) => ({ ...e, s: timeToMinutes(e.startTime), end: timeToMinutes(e.endTime) }))
      .filter((e) => e.s !== null && e.end !== null)
      .sort((a, b) => a.s - b.s);

    for (let i = 0; i < dayEvs.length - 1; i++) {
      if (dayEvs[i].end > dayEvs[i + 1].s) {
        conflictIds.add(dayEvs[i].id);
        conflictIds.add(dayEvs[i + 1].id);
        conflictMsgs.push(`${day}: "${dayEvs[i].subject}" overlaps with "${dayEvs[i + 1].subject}"`);
      }
    }
  });

  if (conflictBanner) {
    if (conflictMsgs.length > 0) {
      conflictBanner.textContent = `Schedule conflict detected — ${conflictMsgs.join(' | ')}`;
      conflictBanner.classList.add('visible');
    } else {
      conflictBanner.textContent = '';
      conflictBanner.classList.remove('visible');
    }
  }

  return conflictIds;
}

function renderDayPills() {
  if (!dayPillsRow) return;
  dayPillsRow.style.display = viewMode === 'daily' ? 'flex' : 'none';
  dayPillsRow.innerHTML = DAYS.map((d) => `
    <button type="button" class="tt-day-pill ${selectedDay === d ? 'active' : ''}" data-day="${d}">${d}</button>
  `).join('');

  dayPillsRow.querySelectorAll('.tt-day-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedDay = btn.getAttribute('data-day');
      renderDayPills();
      renderGrid();
    });
  });
}

// ---------- Unified Render Grid ----------
function renderGrid() {
  const timetables = getTimetables();
  const filterVal = filterSemester?.value || '';

  const filteredManual = filterVal
    ? manualEvents.filter((e) => !e.semester || String(e.semester) === String(filterVal))
    : manualEvents;

  const filteredOcr = filterVal
    ? timetables.filter((t) => String(t.semester) === String(filterVal))
    : timetables;

  const conflictIds = detectConflicts(filteredManual);
  gridContainer.innerHTML = '';

  const daysToShow = viewMode === 'daily' ? [selectedDay] : DAYS;
  let totalItemsRendered = 0;

  // 1. Render Unified Manual & Recurring Schedule
  if (filteredManual.length > 0) {
    const manualSection = document.createElement('div');
    manualSection.style.marginBottom = '26px';
    manualSection.innerHTML = `<h3 style="font-family:var(--font-display);font-size:1.1rem;font-weight:800;color:var(--deep-green);margin-bottom:12px;">Custom Weekly Classes ${filterVal ? `(Sem ${escapeHtml(filterVal)})` : ''}</h3>`;

    const cols = document.createElement('div');
    cols.className = viewMode === 'weekly' ? 'tt-weekly-columns' : 'tt-grid-container';

    daysToShow.forEach((day) => {
      const list = filteredManual
        .filter((e) => e.day === day)
        .sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)));

      if (list.length === 0 && viewMode === 'weekly') return;

      totalItemsRendered += list.length;
      const dayGroup = document.createElement('div');
      dayGroup.className = 'tt-day-group';
      dayGroup.innerHTML = `<div class="tt-day-title">${day}</div>`;

      if (list.length === 0) {
        dayGroup.innerHTML += `<p style="font-size:0.84rem;color:var(--text-muted);">No manual classes scheduled for ${day}.</p>`;
      } else {
        const classList = document.createElement('div');
        classList.className = 'tt-class-list';
        list.forEach((ev) => {
          const isConf = conflictIds.has(ev.id);
          const card = document.createElement('div');
          card.className = `tt-class-item ${isConf ? 'tt-class-item--conflict' : ''}`;
          card.style.borderLeftColor = ev.color || 'var(--deep-green)';
          card.innerHTML = `
            <div class="tt-class-time">${escapeHtml(ev.startTime)} – ${escapeHtml(ev.endTime)}${ev.room ? ' · ' + escapeHtml(ev.room) : ''}${isConf ? ' · Conflict' : ''}</div>
            <div class="tt-class-subject">${escapeHtml(ev.subject)}</div>
            <div style="font-size:0.72rem;color:var(--text-muted);margin-top:2px;">Sem ${escapeHtml(ev.semester || 'All')} · Weekly</div>
            <div class="tt-class-actions">
              <button type="button" class="tt-mini-btn tt-edit-ev" data-id="${ev.id}">Edit</button>
              <button type="button" class="tt-mini-btn tt-del-ev" data-id="${ev.id}" style="color:#9B2C2C;">Delete</button>
            </div>
          `;
          classList.appendChild(card);
        });
        dayGroup.appendChild(classList);
      }
      cols.appendChild(dayGroup);
    });

    if (cols.children.length > 0) {
      manualSection.appendChild(cols);
      gridContainer.appendChild(manualSection);
    }
  }

  // 2. Render Uploaded OCR Extracted Schedules (Preserved)
  filteredOcr.forEach((item) => {
    const semWrapper = document.createElement('div');
    semWrapper.style.marginBottom = '34px';

    const semHeader = document.createElement('div');
    semHeader.style.display = 'flex';
    semHeader.style.justifyContent = 'space-between';
    semHeader.style.alignItems = 'center';
    semHeader.style.marginBottom = '14px';
    semHeader.innerHTML = `
      <h3 style="font-family:var(--font-display);font-size:1.1rem;font-weight:800;color:var(--deep-green);margin:0;">
        Semester ${escapeHtml(item.semester)} Extracted Schedule
      </h3>
      <button type="button" class="tt-day-delete" data-sem="${escapeHtml(item.semester)}">Delete Semester</button>
    `;
    semWrapper.appendChild(semHeader);

    const schedule = item.schedule || {};
    daysToShow.forEach((day) => {
      if (schedule[day] && schedule[day].length > 0) {
        totalItemsRendered += schedule[day].length;
        const dayGroup = document.createElement('div');
        dayGroup.className = 'tt-day-group';
        dayGroup.innerHTML = `<div class="tt-day-title">${day}</div>`;

        const classList = document.createElement('div');
        classList.className = 'tt-class-list';
        schedule[day].forEach((cls) => {
          const classItem = document.createElement('div');
          classItem.className = 'tt-class-item';
          classItem.innerHTML = `
            <div class="tt-class-time">${escapeHtml(cls.time || 'TBA')}</div>
            <div class="tt-class-subject">${escapeHtml(cls.subject || 'Unknown Subject')}</div>
          `;
          classList.appendChild(classItem);
        });

        dayGroup.appendChild(classList);
        semWrapper.appendChild(dayGroup);
      }
    });

    gridContainer.appendChild(semWrapper);
  });

  if (totalItemsRendered === 0 && filteredOcr.length === 0 && filteredManual.length === 0) {
    emptyState.classList.remove('hidden');
  } else {
    emptyState.classList.add('hidden');
  }

  // Bind OCR semester delete
  gridContainer.querySelectorAll('.tt-day-delete').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const sem = e.target.getAttribute('data-sem');
      if (confirm(`Delete Semester ${sem} extracted timetable?`)) {
        const remaining = getTimetables().filter((t) => String(t.semester) !== String(sem));
        saveTimetables(remaining);
        renderGrid();
        showToast(`Semester ${sem} deleted`);
      }
    });
  });

  // Bind manual edit/delete
  gridContainer.querySelectorAll('.tt-edit-ev').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ev = manualEvents.find((x) => x.id === btn.getAttribute('data-id'));
      if (!ev) return;
      document.getElementById('ttEditEventId').value = ev.id;
      document.getElementById('ttDayInput').value = ev.day || 'Monday';
      document.getElementById('ttSubjectInput').value = ev.subject || '';
      document.getElementById('ttStartInput').value = ev.startTime || '09:00';
      document.getElementById('ttEndInput').value = ev.endTime || '10:00';
      document.getElementById('ttRoomInput').value = ev.room || '';
      document.getElementById('ttSemInput').value = ev.semester || '1';
      document.getElementById('ttColorInput').value = ev.color || '#344C3B';
      document.getElementById('ttManualHeading').textContent = 'Edit Weekly Class';
      document.getElementById('ttManualCancelBtn').style.display = 'inline-block';
      window.scrollTo({ top: 200, behavior: 'smooth' });
    });
  });

  gridContainer.querySelectorAll('.tt-del-ev').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      manualEvents = manualEvents.filter((x) => x.id !== id);
      const acad = await loadBucket('academics');
      acad.timetableEvents = manualEvents;
      await saveBucket('academics', acad);
      renderGrid();
      showToast('Class removed from schedule');
    });
  });
}

// ---------- View Switcher & Filters ----------
viewWeeklyBtn?.addEventListener('click', () => {
  viewMode = 'weekly';
  viewWeeklyBtn.classList.add('active');
  viewDailyBtn.classList.remove('active');
  renderDayPills();
  renderGrid();
});

viewDailyBtn?.addEventListener('click', () => {
  viewMode = 'daily';
  viewDailyBtn.classList.add('active');
  viewWeeklyBtn.classList.remove('active');
  renderDayPills();
  renderGrid();
});

filterSemester?.addEventListener('change', renderGrid);
filterClearBtn?.addEventListener('click', () => {
  filterSemester.value = '';
  renderGrid();
});

// ---------- Manual Form Handler ----------
const manualForm = document.getElementById('ttManualForm');
const cancelEditBtn = document.getElementById('ttManualCancelBtn');

function resetManualForm() {
  document.getElementById('ttEditEventId').value = '';
  manualForm?.reset();
  document.getElementById('ttManualHeading').textContent = 'Add / Edit Weekly Class';
  if (cancelEditBtn) cancelEditBtn.style.display = 'none';
}

cancelEditBtn?.addEventListener('click', resetManualForm);

manualForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const startTime = document.getElementById('ttStartInput').value;
  const endTime = document.getElementById('ttEndInput').value;
  if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
    showToast('End time must be after start time');
    return;
  }

  const editId = document.getElementById('ttEditEventId').value;
  const payload = {
    id: editId || 'tt_' + Date.now(),
    day: document.getElementById('ttDayInput').value,
    subject: document.getElementById('ttSubjectInput').value.trim(),
    startTime,
    endTime,
    room: document.getElementById('ttRoomInput').value.trim(),
    semester: document.getElementById('ttSemInput').value,
    color: document.getElementById('ttColorInput').value,
    recurring: true
  };

  const idx = manualEvents.findIndex((x) => x.id === payload.id);
  if (idx !== -1) manualEvents[idx] = payload;
  else manualEvents.push(payload);

  const acad = await loadBucket('academics');
  acad.timetableEvents = manualEvents;
  await saveBucket('academics', acad);

  resetManualForm();
  renderGrid();
  showToast('Class saved to timetable');
});

// ---------- Drag & Drop / Upload OCR ----------
uploadZone?.addEventListener('dragover', (e) => {
  e.preventDefault();
  uploadZone.classList.add('dragover');
});
uploadZone?.addEventListener('dragleave', (e) => {
  e.preventDefault();
  uploadZone.classList.remove('dragover');
});
uploadZone?.addEventListener('drop', (e) => {
  e.preventDefault();
  uploadZone.classList.remove('dragover');
  const file = e.dataTransfer.files[0];
  if (file) handleFile(file);
});
browseBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  fileInput.click();
});
uploadZone?.addEventListener('click', (e) => {
  if (e.target === uploadZone || e.target.closest('.tt-upload-icon') || e.target.closest('.tt-upload-title') || e.target.closest('.tt-upload-sub')) {
    fileInput.click();
  }
});
fileInput?.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) handleFile(file);
  fileInput.value = '';
});
uploadSemester?.addEventListener('click', (e) => e.stopPropagation());

async function handleFile(file) {
  const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!validTypes.includes(file.type)) {
    showToast('Only JPG, PNG, WEBP images allowed');
    return;
  }
  if (file.size > MAX_FILE_SIZE) {
    showToast('File too large (Max 5 MB)');
    return;
  }
  const semester = uploadSemester.value;
  if (!semester) {
    showToast('Please select a semester first');
    uploadSemester.style.borderColor = '#C53030';
    setTimeout(() => (uploadSemester.style.borderColor = ''), 2000);
    return;
  }

  const timetables = getTimetables();
  if (timetables.find((t) => String(t.semester) === String(semester))) {
    if (!confirm(`Replace existing extracted timetable for Semester ${semester}?`)) return;
  }

  uploadProgress.classList.add('active');
  try {
    const base64Data = await readFileAsBase64(file);
    const base64Clean = base64Data.split(',')[1];
    const scheduleJSON = await callServerGeminiOCR(base64Clean, file.type);

    const next = timetables.filter((t) => String(t.semester) !== String(semester));
    next.push({ semester, schedule: scheduleJSON, uploadedAt: new Date().toISOString() });
    next.sort((a, b) => Number(a.semester) - Number(b.semester));
    saveTimetables(next);
    uploadSemester.value = '';
    renderGrid();
    showToast(`Semester ${semester} timetable extracted and saved!`);
  } catch (err) {
    console.warn('Timetable OCR note:', err.message);
    if (aiStatusBanner) {
      aiStatusBanner.textContent = err.message || 'AI image extraction requires server-side GEMINI_API_KEY configuration. You can add and edit classes manually anytime using the form above.';
      aiStatusBanner.classList.add('visible');
    }
    showToast('AI extraction service unavailable — use manual class editor above');
  } finally {
    uploadProgress.classList.remove('active');
  }
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function callServerGeminiOCR(base64Image, mimeType) {
  const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
  const response = await fetch('/api/gemini', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify({
      mode: 'timetable-ocr',
      imageBase64: base64Image,
      mimeType
    })
  });

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    if (response.status === 503 || response.status === 404) {
      throw new Error(errBody.error || 'Server-side AI OCR endpoint is not configured in this environment. Set GEMINI_API_KEY on Vercel (see docs/DEPLOYMENT.md), or enter classes manually above.');
    }
    throw new Error(errBody.error || 'Could not extract timetable from image.');
  }

  const data = await response.json();
  if (!data || !data.schedule) throw new Error('Invalid OCR schedule response');
  return data.schedule;
}

async function initTimetable() {
  const acad = await loadBucket('academics');
  manualEvents = Array.isArray(acad.timetableEvents) ? acad.timetableEvents : [];
  renderDayPills();
  renderGrid();
}

onAuthStateChanged(auth, () => {
  initTimetable().catch(() => {});
});
document.addEventListener('DOMContentLoaded', () => {
  initTimetable().catch(() => {});
});
