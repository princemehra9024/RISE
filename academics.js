/* ==========================================================================
   ACADEMICS.JS — Assignments Manager & Exam Preparation Workspace
   ========================================================================== */

import { auth } from './firebase-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  todayISO,
  loadBucket,
  saveBucket,
  loadUserRootDoc,
  computeSyllabusStats,
  syncSmartNotifications
} from './rise-data.js';

let currentAcad = { assignments: [], exams: [], timetableEvents: [], revisionChecklist: {} };
let currentSylStats = { overallPct: 0, subjectStats: [] };
let activeStatusFilter = 'All';
let searchTerm = '';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setupTabs() {
  const tabs = document.querySelectorAll('.acad-tab');
  const assignPane = document.getElementById('assignmentsPane');
  const examsPane = document.getElementById('examsPane');

  const activate = (paneId) => {
    tabs.forEach((t) => t.classList.toggle('active', t.getAttribute('data-pane') === paneId));
    assignPane.style.display = paneId === 'assignmentsPane' ? '' : 'none';
    examsPane.style.display = paneId === 'examsPane' ? '' : 'none';
  };

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => activate(tab.getAttribute('data-pane')));
  });

  if (window.location.hash === '#exams') activate('examsPane');
}

function populateSubjectSelects() {
  const subjects = currentSylStats.subjectStats.map((s) => s.name);
  const optionsHtml = [
    ...subjects.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`),
    `<option value="General / Elective">General / Elective</option>`
  ].join('');

  ['assignSubject', 'examSubject'].forEach((id) => {
    const sel = document.getElementById(id);
    if (sel) sel.innerHTML = optionsHtml;
  });
}

function updateSummaryCounts() {
  const pending = (currentAcad.assignments || []).filter((a) => a.status !== 'Completed').length;
  const examsCount = (currentAcad.exams || []).length;
  document.getElementById('acadPendingCount').textContent = pending;
  document.getElementById('acadExamsCount').textContent = examsCount;
  document.getElementById('acadReadinessPct').textContent = `${currentSylStats.overallPct}%`;
}

function renderAssignments() {
  const listEl = document.getElementById('assignmentsList');
  if (!listEl) return;

  const items = (currentAcad.assignments || [])
    .filter((a) => activeStatusFilter === 'All' || a.status === activeStatusFilter)
    .filter((a) => {
      if (!searchTerm) return true;
      const q = searchTerm.toLowerCase();
      return (
        String(a.title || '').toLowerCase().includes(q) ||
        String(a.subject || '').toLowerCase().includes(q) ||
        String(a.description || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999')));

  if (items.length === 0) {
    listEl.innerHTML = `
      <div class="acad-empty">
        <strong>No assignments found</strong><br>
        Add your coursework deadlines on the left to track status and receive smart deadline reminders.
      </div>
    `;
    return;
  }

  const today = todayISO();

  listEl.innerHTML = items.map((a) => {
    const prioClass =
      a.priority === 'High' ? 'acad-badge--high' :
      a.priority === 'Low' ? 'acad-badge--low' : 'acad-badge--medium';
    const isDone = a.status === 'Completed' || a.status === 'Submitted';
    const isOverdue = !isDone && a.dueDate && a.dueDate < today;

    return `
      <article class="acad-item">
        <div class="acad-item-head">
          <div>
            <div class="acad-item-title">${escapeHtml(a.title)}</div>
            <div class="acad-item-meta">${escapeHtml(a.subject)} · Due ${escapeHtml(a.dueDate || 'No date')}${isOverdue ? ' · Overdue' : ''}</div>
          </div>
          <div class="acad-badges">
            <span class="acad-badge ${prioClass}">${escapeHtml(a.priority || 'Medium')}</span>
            <span class="acad-badge ${isDone ? 'acad-badge--done' : 'acad-badge--status'}">${escapeHtml(a.status)}</span>
          </div>
        </div>
        ${a.description ? `<p style="font-size:0.84rem;color:var(--text-muted);">${escapeHtml(a.description)}</p>` : ''}
        <div class="acad-item-actions">
          <div style="display:flex;align-items:center;gap:6px;">
            <label style="font-size:0.74rem;color:var(--text-muted);font-weight:600;">Status:</label>
            <select class="acad-select assign-status-select" data-id="${a.id}" style="padding:5px 9px;font-size:0.78rem;width:auto;">
              ${['Not Started', 'In Progress', 'Submitted', 'Completed'].map((st) => `
                <option value="${st}" ${a.status === st ? 'selected' : ''}>${st}</option>
              `).join('')}
            </select>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="acad-btn-sm assign-edit-btn" data-id="${a.id}">Edit</button>
            <button type="button" class="acad-btn-sm assign-del-btn" data-id="${a.id}" style="color:#9B2C2C;">Delete</button>
          </div>
        </div>
      </article>
    `;
  }).join('');

  listEl.querySelectorAll('.assign-status-select').forEach((sel) => {
    sel.addEventListener('change', async () => {
      const id = sel.getAttribute('data-id');
      const idx = currentAcad.assignments.findIndex((x) => x.id === id);
      if (idx === -1) return;
      currentAcad.assignments[idx].status = sel.value;
      currentAcad.assignments[idx].completedAt = sel.value === 'Completed' ? todayISO() : null;
      await saveBucket('academics', currentAcad);
      updateSummaryCounts();
      renderAssignments();
    });
  });

  listEl.querySelectorAll('.assign-edit-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = currentAcad.assignments.find((x) => x.id === btn.getAttribute('data-id'));
      if (!item) return;
      document.getElementById('assignEditId').value = item.id;
      document.getElementById('assignTitle').value = item.title || '';
      document.getElementById('assignSubject').value = item.subject || '';
      document.getElementById('assignDueDate').value = item.dueDate || '';
      document.getElementById('assignPriority').value = item.priority || 'Medium';
      document.getElementById('assignStatus').value = item.status || 'Not Started';
      document.getElementById('assignDesc').value = item.description || '';
      document.getElementById('assignFormHeading').textContent = 'Edit Assignment';
      document.getElementById('assignResetBtn').style.display = 'inline-block';
    });
  });

  listEl.querySelectorAll('.assign-del-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      currentAcad.assignments = currentAcad.assignments.filter((x) => x.id !== id);
      await saveBucket('academics', currentAcad);
      updateSummaryCounts();
      renderAssignments();
    });
  });
}

function renderExams() {
  const listEl = document.getElementById('examsList');
  if (!listEl) return;

  const exams = (currentAcad.exams || [])
    .slice()
    .sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')));

  if (exams.length === 0) {
    listEl.innerHTML = `
      <div class="acad-empty">
        <strong>No upcoming exams added yet</strong><br>
        Add your exam schedule on the left to track days remaining, syllabus readiness, and revision checklists.
      </div>
    `;
    return;
  }

  const today = todayISO();

  listEl.innerHTML = exams.map((ex) => {
    const daysLeft = ex.date ? Math.ceil((new Date(ex.date) - new Date(today)) / 86400000) : null;
    const countdownText =
      daysLeft === null ? 'Date TBD' :
      daysLeft < 0 ? 'Completed date' :
      daysLeft === 0 ? 'Today' :
      `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`;

    const sylMatch = currentSylStats.subjectStats.find((s) => s.name === ex.subject);
    const sylPct = sylMatch ? sylMatch.pct : 0;

    const checklist = Array.isArray(ex.checklist) ? ex.checklist : [];
    const doneChecks = checklist.filter((c) => c.done).length;

    return `
      <article class="acad-item">
        <div class="acad-item-head">
          <div>
            <div class="acad-item-title">${escapeHtml(ex.subject)} — ${escapeHtml(ex.title)}</div>
            <div class="acad-item-meta">Exam Date: ${escapeHtml(ex.date || 'TBD')}</div>
          </div>
          <div class="acad-badges">
            <span class="acad-badge ${daysLeft !== null && daysLeft <= 5 && daysLeft >= 0 ? 'acad-badge--high' : 'acad-badge--low'}">${countdownText}</span>
            <button type="button" class="acad-btn-sm exam-del-btn" data-id="${ex.id}" style="color:#9B2C2C;">Remove</button>
          </div>
        </div>

        <div>
          <div style="display:flex;justify-content:space-between;font-size:0.78rem;margin-bottom:5px;">
            <span style="color:var(--text-muted);font-weight:600;">Syllabus Mastery</span>
            <strong style="color:var(--deep-green);">${sylMatch ? `${sylPct}% (${sylMatch.completed}/${sylMatch.total} topics)` : 'Custom Subject'}</strong>
          </div>
          <div class="acad-progress-track"><div class="acad-progress-fill" style="width:${sylPct}%;"></div></div>
        </div>

        <div class="acad-checklist">
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.76rem;color:var(--text-muted);font-weight:700;">
            <span>REVISION CHECKLIST (${doneChecks}/${checklist.length})</span>
            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
              <input type="checkbox" class="exam-papers-toggle" data-id="${ex.id}" ${ex.papersPracticed ? 'checked' : ''}>
              <span>Previous Papers Practiced</span>
            </label>
          </div>
          ${checklist.map((item, idx) => `
            <div class="acad-check-row">
              <label>
                <input type="checkbox" class="exam-chk-toggle" data-exam="${ex.id}" data-idx="${idx}" ${item.done ? 'checked' : ''}>
                <span>${escapeHtml(item.text)}</span>
              </label>
            </div>
          `).join('')}
          <div style="display:flex;gap:8px;margin-top:4px;">
            <input type="text" class="acad-input exam-new-topic-input" data-exam="${ex.id}" placeholder="Add revision topic..." style="padding:7px 11px;font-size:0.8rem;">
            <button type="button" class="acad-btn-sm exam-add-topic-btn" data-exam="${ex.id}">Add</button>
          </div>
        </div>
      </article>
    `;
  }).join('');

  listEl.querySelectorAll('.exam-del-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      currentAcad.exams = currentAcad.exams.filter((e) => e.id !== id);
      await saveBucket('academics', currentAcad);
      updateSummaryCounts();
      renderExams();
    });
  });

  listEl.querySelectorAll('.exam-papers-toggle').forEach((chk) => {
    chk.addEventListener('change', async () => {
      const ex = currentAcad.exams.find((e) => e.id === chk.getAttribute('data-id'));
      if (ex) {
        ex.papersPracticed = chk.checked;
        await saveBucket('academics', currentAcad);
      }
    });
  });

  listEl.querySelectorAll('.exam-chk-toggle').forEach((chk) => {
    chk.addEventListener('change', async () => {
      const ex = currentAcad.exams.find((e) => e.id === chk.getAttribute('data-exam'));
      const idx = Number(chk.getAttribute('data-idx'));
      if (ex && ex.checklist && ex.checklist[idx]) {
        ex.checklist[idx].done = chk.checked;
        await saveBucket('academics', currentAcad);
        renderExams();
      }
    });
  });

  listEl.querySelectorAll('.exam-add-topic-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-exam');
      const input = listEl.querySelector(`.exam-new-topic-input[data-exam="${id}"]`);
      const text = input?.value.trim();
      if (!text) return;
      const ex = currentAcad.exams.find((e) => e.id === id);
      if (ex) {
        ex.checklist = ex.checklist || [];
        ex.checklist.push({ text, done: false });
        await saveBucket('academics', currentAcad);
        renderExams();
      }
    });
  });
}

function setupForms() {
  const assignForm = document.getElementById('assignmentForm');
  const assignResetBtn = document.getElementById('assignResetBtn');

  const resetAssignForm = () => {
    document.getElementById('assignEditId').value = '';
    assignForm.reset();
    document.getElementById('assignFormHeading').textContent = 'New Assignment';
    assignResetBtn.style.display = 'none';
  };

  assignResetBtn?.addEventListener('click', resetAssignForm);

  assignForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = document.getElementById('assignEditId').value;
    const payload = {
      id: editId || 'asg_' + Date.now(),
      title: document.getElementById('assignTitle').value.trim(),
      subject: document.getElementById('assignSubject').value,
      dueDate: document.getElementById('assignDueDate').value,
      priority: document.getElementById('assignPriority').value,
      status: document.getElementById('assignStatus').value,
      description: document.getElementById('assignDesc').value.trim(),
      completedAt: document.getElementById('assignStatus').value === 'Completed' ? todayISO() : null
    };

    if (!payload.title) return;

    currentAcad.assignments = currentAcad.assignments || [];
    const idx = currentAcad.assignments.findIndex((a) => a.id === payload.id);
    if (idx !== -1) currentAcad.assignments[idx] = payload;
    else currentAcad.assignments.unshift(payload);

    await saveBucket('academics', currentAcad);
    syncSmartNotifications().catch(() => {});
    resetAssignForm();
    updateSummaryCounts();
    renderAssignments();
  });

  document.getElementById('assignFilterPills')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.acad-pill');
    if (!btn) return;
    activeStatusFilter = btn.getAttribute('data-filter');
    document.querySelectorAll('#assignFilterPills .acad-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    renderAssignments();
  });

  document.getElementById('assignSearchInput')?.addEventListener('input', (e) => {
    searchTerm = e.target.value || '';
    renderAssignments();
  });

  document.getElementById('examForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const subject = document.getElementById('examSubject').value;
    const title = document.getElementById('examTitle').value.trim();
    const date = document.getElementById('examDate').value;
    const rawTopics = document.getElementById('examImportantTopics').value.trim();

    if (!subject || !title || !date) return;

    const checklist = rawTopics
      ? rawTopics.split(',').map((t) => t.trim()).filter(Boolean).map((text) => ({ text, done: false }))
      : [];

    currentAcad.exams = currentAcad.exams || [];
    currentAcad.exams.push({
      id: 'ex_' + Date.now(),
      subject,
      title,
      date,
      checklist,
      papersPracticed: false
    });

    await saveBucket('academics', currentAcad);
    syncSmartNotifications().catch(() => {});
    e.target.reset();
    updateSummaryCounts();
    renderExams();
  });
}

let tabsAndFormsBound = false;

async function init() {
  if (!tabsAndFormsBound) {
    setupTabs();
    setupForms();
    tabsAndFormsBound = true;
  }

  const [root, acad] = await Promise.all([
    loadUserRootDoc(),
    loadBucket('academics')
  ]);

  currentAcad = acad;
  currentSylStats = computeSyllabusStats(root.profile, root.progress);
  populateSubjectSelects();
  updateSummaryCounts();
  renderAssignments();
  renderExams();
}

onAuthStateChanged(auth, () => {
  init().catch((err) => console.warn('Academics init note:', err));
});

document.addEventListener('DOMContentLoaded', () => {
  init().catch(() => {});
});
