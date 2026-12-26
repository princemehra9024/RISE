/* ==========================================================================
   ACADEMICS.JS — Stage 3 Assignments Manager & Exam Preparation Workspace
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
import { getSubjectIllustration, MODULE_HERO_SVGS } from './academic-icons.js';

let currentAcad = { assignments: [], exams: [], timetableEvents: [], revisionChecklist: {} };
let currentSylStats = { overallPct: 0, completedTopics: 0, totalTopics: 0, subjectStats: [] };
let activeStatusFilter = 'All';
let activeSubjectFilter = 'All';
let activeGroupMode = 'status'; // 'status' | 'subject' | 'deadline'
let searchTerm = '';

const acadHeroIllus = document.getElementById('acadHeroIllus');
if (acadHeroIllus) acadHeroIllus.innerHTML = MODULE_HERO_SVGS.academics;

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isAssignmentDone(a) {
  return a && (a.status === 'Completed' || a.status === 'Submitted');
}

function setupTabs() {
  const tabs = document.querySelectorAll('.acad-tab');
  const assignPane = document.getElementById('assignmentsPane');
  const examsPane = document.getElementById('examsPane');
  const subAssign = document.getElementById('subnavAssignmentsLink');
  const subExams = document.getElementById('subnavExamsLink');
  const breadcrumbTitle = document.getElementById('acadBreadcrumbTitle');

  const activate = (paneId, syncHash = false) => {
    const isExams = paneId === 'examsPane';
    tabs.forEach((t) => t.classList.toggle('active', t.getAttribute('data-pane') === paneId));
    assignPane.style.display = !isExams ? '' : 'none';
    examsPane.style.display = isExams ? '' : 'none';

    if (subAssign) subAssign.classList.toggle('is-active', !isExams);
    if (subExams) subExams.classList.toggle('is-active', isExams);
    if (breadcrumbTitle) breadcrumbTitle.textContent = isExams ? 'Exam Preparation' : 'Assignments';

    if (syncHash) {
      const targetHash = isExams ? '#exams' : '#assignments';
      if (window.location.hash !== targetHash) {
        history.replaceState(null, '', targetHash);
        window.dispatchEvent(new Event('hashchange'));
      }
    }
  };

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => activate(tab.getAttribute('data-pane'), true));
  });

  // Exam internal sub-tabs (Schedule | Readiness | Resources & Tools)
  const subTabs = document.querySelectorAll('#examSubTabs .acad-subtab');
  const subViews = ['examPlansView', 'examReadinessView', 'examToolsView'];
  subTabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-exam-sub');
      subTabs.forEach((b) => b.classList.toggle('active', b === btn));
      subViews.forEach((vid) => {
        const el = document.getElementById(vid);
        if (el) el.style.display = vid === targetId ? '' : 'none';
      });
    });
  });

  const applyHash = () => {
    activate(window.location.hash === '#exams' ? 'examsPane' : 'assignmentsPane', false);
  };
  applyHash();
  window.addEventListener('hashchange', applyHash);
}

function populateSubjectSelects() {
  const subjects = currentSylStats.subjectStats.map((s) => s.name);
  const assignmentSubjects = (currentAcad.assignments || []).map((a) => a.subject).filter(Boolean);
  const uniqueAll = [...new Set([...subjects, ...assignmentSubjects])];

  const optionsHtml = [
    ...subjects.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`),
    `<option value="General / Elective">General / Elective</option>`
  ].join('');

  ['assignSubject', 'examSubject'].forEach((id) => {
    const sel = document.getElementById(id);
    if (sel) sel.innerHTML = optionsHtml;
  });

  const filterSubSel = document.getElementById('assignFilterSubject');
  if (filterSubSel) {
    const prev = filterSubSel.value || 'All';
    filterSubSel.innerHTML = [
      `<option value="All">All Subjects</option>`,
      ...uniqueAll.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`)
    ].join('');
    if (uniqueAll.includes(prev)) filterSubSel.value = prev;
    else activeSubjectFilter = 'All';
  }
}

function updateSummaryCounts() {
  const list = currentAcad.assignments || [];
  const pending = list.filter((a) => !isAssignmentDone(a)).length;
  const examsCount = (currentAcad.exams || []).length;
  document.getElementById('acadPendingCount').textContent = pending;
  document.getElementById('acadExamsCount').textContent = examsCount;
  document.getElementById('acadReadinessPct').textContent = `${currentSylStats.overallPct}%`;

  const goldBar = document.getElementById('acadHeroGoldBar');
  if (goldBar) goldBar.style.width = `${currentSylStats.overallPct}%`;
}

function buildAssignmentCardHtml(a, today) {
  const prioClass =
    a.priority === 'High' ? 'acad-badge--high' :
    a.priority === 'Low' ? 'acad-badge--low' : 'acad-badge--medium';
  const isDone = isAssignmentDone(a);
  const isOverdue = !isDone && a.dueDate && a.dueDate < today;
  const daysUntil = !isDone && a.dueDate
    ? Math.ceil((new Date(a.dueDate) - new Date(today)) / 86400000)
    : null;

  let dueBadgeHtml = '';
  if (isOverdue) {
    dueBadgeHtml = `<span class="acad-badge acad-badge--high">Overdue</span>`;
  } else if (daysUntil === 0) {
    dueBadgeHtml = `<span class="acad-badge acad-badge--medium">Due Today</span>`;
  } else if (daysUntil !== null && daysUntil > 0 && daysUntil <= 3) {
    dueBadgeHtml = `<span class="acad-badge acad-badge--medium">Due in ${daysUntil}d</span>`;
  }

  return `
    <article class="acad-item${isOverdue ? ' is-overdue' : ''}${isDone ? ' is-completed' : ''}">
      <div class="acad-item-head">
        <div>
          <div class="acad-item-title">${isDone ? '✓ ' : ''}${escapeHtml(a.title)}</div>
          <div class="acad-item-meta">${escapeHtml(a.subject)} &middot; Due ${escapeHtml(a.dueDate || 'No date')}</div>
        </div>
        <div class="acad-badges">
          ${dueBadgeHtml}
          <span class="acad-badge ${prioClass}">${escapeHtml(a.priority || 'Medium')}</span>
          <span class="acad-badge ${isDone ? 'acad-badge--done' : 'acad-badge--status'}">${escapeHtml(a.status)}</span>
        </div>
      </div>
      ${a.description ? `<p style="font-size:0.83rem;color:#594333;">${escapeHtml(a.description)}</p>` : ''}
      <div class="acad-item-actions">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <button type="button" class="acad-btn-toggle-done assign-quick-toggle" data-id="${a.id}">
            ${isDone ? 'Reopen Pending' : 'Mark Completed'}
          </button>
          <select class="acad-select assign-status-select" data-id="${a.id}" style="padding:5px 9px;font-size:0.77rem;width:auto;">
            ${['Not Started', 'In Progress', 'Submitted', 'Completed'].map((st) => `
              <option value="${st}" ${a.status === st ? 'selected' : ''}>${st}</option>
            `).join('')}
          </select>
        </div>
        <div style="display:flex;gap:6px;">
          <button type="button" class="acad-btn-sm assign-edit-btn" data-id="${a.id}">Edit</button>
          <button type="button" class="acad-btn-sm assign-del-btn" data-id="${a.id}" style="color:#9D3422;">Delete</button>
        </div>
      </div>
    </article>
  `;
}

function bindAssignmentItemHandlers(listEl) {
  listEl.querySelectorAll('.assign-quick-toggle').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      const idx = currentAcad.assignments.findIndex((x) => x.id === id);
      if (idx === -1) return;
      const wasDone = isAssignmentDone(currentAcad.assignments[idx]);
      currentAcad.assignments[idx].status = wasDone ? 'In Progress' : 'Completed';
      currentAcad.assignments[idx].completedAt = wasDone ? null : todayISO();
      await saveBucket('academics', currentAcad);
      updateSummaryCounts();
      renderAssignments();
    });
  });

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
      populateSubjectSelects();
      updateSummaryCounts();
      renderAssignments();
    });
  });
}

function renderAssignments() {
  const listEl = document.getElementById('assignmentsList');
  const summaryEl = document.getElementById('assignStatusSummary');
  if (!listEl) return;

  const allItems = currentAcad.assignments || [];
  const today = todayISO();

  if (summaryEl) {
    const pendingCnt = allItems.filter((a) => !isAssignmentDone(a)).length;
    const overdueCnt = allItems.filter((a) => !isAssignmentDone(a) && a.dueDate && a.dueDate < today).length;
    const doneCnt = allItems.filter((a) => isAssignmentDone(a)).length;
    summaryEl.innerHTML = `
      <span class="acad-stat-chip">${pendingCnt} Pending</span>
      ${overdueCnt > 0 ? `<span class="acad-stat-chip is-warn">${overdueCnt} Overdue</span>` : ''}
      <span class="acad-stat-chip is-gold">${doneCnt} Completed</span>
    `;
  }

  const items = allItems
    .filter((a) => {
      if (activeStatusFilter === 'All') return true;
      if (activeStatusFilter === 'Pending') return !isAssignmentDone(a);
      return a.status === activeStatusFilter;
    })
    .filter((a) => activeSubjectFilter === 'All' || a.subject === activeSubjectFilter)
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
        Add your coursework deadlines on the left to organize tasks by subject, deadline, and completion status.
      </div>
    `;
    return;
  }

  if (activeGroupMode === 'subject') {
    const bySub = new Map();
    items.forEach((a) => {
      const subName = a.subject || 'General';
      if (!bySub.has(subName)) bySub.set(subName, []);
      bySub.get(subName).push(a);
    });

    listEl.innerHTML = Array.from(bySub.entries()).map(([subName, arr], idx) => {
      const pCnt = arr.filter((x) => !isAssignmentDone(x)).length;
      const dCnt = arr.length - pCnt;
      return `
        <details class="acad-subject-group" ${idx < 2 || pCnt > 0 ? 'open' : ''}>
          <summary>
            <span>${escapeHtml(subName)}</span>
            <span style="font-size:0.74rem;color:#594333;">${pCnt} pending &middot; ${dCnt} completed</span>
          </summary>
          <div class="acad-done-drawer-body">
            ${arr.map((a) => buildAssignmentCardHtml(a, today)).join('')}
          </div>
        </details>
      `;
    }).join('');
  } else if (activeGroupMode === 'status') {
    const pendingItems = items.filter((a) => !isAssignmentDone(a));
    const doneItems = items.filter((a) => isAssignmentDone(a));

    let html = '';
    if (pendingItems.length > 0) {
      html += `<div class="acad-group-heading">Pending Work <span>${pendingItems.length} item${pendingItems.length !== 1 ? 's' : ''}</span></div>`;
      html += pendingItems.map((a) => buildAssignmentCardHtml(a, today)).join('');
    }
    if (doneItems.length > 0) {
      const openByDefault = activeStatusFilter === 'Completed' || activeStatusFilter === 'Submitted' || pendingItems.length === 0;
      html += `
        <details class="acad-done-drawer" ${openByDefault ? 'open' : ''}>
          <summary>
            <span>Completed &amp; Submitted (${doneItems.length})</span>
            <span style="font-size:0.73rem;color:#594333;">Click to toggle</span>
          </summary>
          <div class="acad-done-drawer-body">
            ${doneItems.map((a) => buildAssignmentCardHtml(a, today)).join('')}
          </div>
        </details>
      `;
    }
    listEl.innerHTML = html;
  } else {
    listEl.innerHTML = items.map((a) => buildAssignmentCardHtml(a, today)).join('');
  }

  bindAssignmentItemHandlers(listEl);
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

  listEl.innerHTML = exams.map((ex, examIdx) => {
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
            <span class="acad-badge ${daysLeft !== null && daysLeft <= 5 && daysLeft >= 0 ? 'acad-badge--high' : 'acad-badge--purple'}">${countdownText}</span>
            <button type="button" class="acad-btn-sm exam-del-btn" data-id="${ex.id}" style="color:#9D3422;">Remove</button>
          </div>
        </div>

        <div>
          <div style="display:flex;justify-content:space-between;font-size:0.78rem;margin-bottom:5px;gap:8px;">
            <span style="color:#594333;font-weight:700;">Syllabus Mastery</span>
            <strong style="color:#5546D8;">${sylMatch ? `${sylPct}% (${sylMatch.completed}/${sylMatch.total} topics)` : 'Custom Subject'}</strong>
          </div>
          <div class="acad-progress-track"><div class="acad-progress-fill" style="width:${sylPct}%;"></div></div>
          ${sylMatch ? `<div style="margin-top:6px;"><a href="topics.html?subject=${encodeURIComponent(sylMatch.id)}" style="font-size:0.74rem;font-weight:700;color:#5546D8;text-decoration:none;">Open ${escapeHtml(ex.subject)} in Syllabus Tracker →</a></div>` : ''}
        </div>

        <details class="acad-exam-checklist" ${examIdx === 0 ? 'open' : ''}>
          <summary>
            <span>REVISION CHECKLIST (${doneChecks}/${checklist.length})</span>
            <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;color:#594333;">
              <input type="checkbox" class="exam-papers-toggle" data-id="${ex.id}" ${ex.papersPracticed ? 'checked' : ''}>
              <span>Old Papers Practiced</span>
            </label>
          </summary>

          <div class="acad-checklist">
            ${checklist.map((item, idx) => `
              <div class="acad-check-row">
                <label>
                  <input type="checkbox" class="exam-chk-toggle" data-exam="${ex.id}" data-idx="${idx}" ${item.done ? 'checked' : ''}>
                  <span>${escapeHtml(item.text)}</span>
                </label>
                <a href="ai-study.html?topic=${encodeURIComponent(item.text)}" class="acad-ai-chip" title="Revise with Astra AI">Ask AI</a>
              </div>
            `).join('')}
            <div style="display:flex;gap:8px;margin-top:4px;">
              <input type="text" class="acad-input exam-new-topic-input" data-exam="${ex.id}" placeholder="Add revision topic..." style="padding:7px 11px;font-size:0.8rem;">
              <button type="button" class="acad-btn-sm exam-add-topic-btn" data-exam="${ex.id}">Add</button>
            </div>
          </div>
        </details>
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

function renderExamReadinessAndTools() {
  const readyGrid = document.getElementById('examReadinessGrid');
  if (readyGrid) {
    const subs = currentSylStats.subjectStats || [];
    if (subs.length === 0) {
      readyGrid.innerHTML = `<div class="acad-empty">Sign in and select your semester in <a href="study.html">Study Hub</a> to inspect live subject readiness.</div>`;
    } else {
      readyGrid.innerHTML = subs.map((s) => {
        const needsFocus = s.pct < 35;
        const previewPending = (s.remainingList || []).slice(0, 4);
        return `
          <article class="acad-ready-card">
            <div class="acad-ready-top">
              <div class="acad-ready-svg">${getSubjectIllustration(s.id, s.name)}</div>
              <div>
                <h3>${escapeHtml(s.name)}</h3>
                <div class="acad-ready-meta">${s.completed}/${s.total} topics done &middot; ${s.remaining} pending</div>
              </div>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;font-size:0.76rem;margin-bottom:5px;">
                <span class="acad-badge ${needsFocus ? 'acad-badge--high' : 'acad-badge--purple'}">${needsFocus ? 'Needs Focus' : s.pct === 100 ? 'Ready' : 'In Progress'}</span>
                <strong style="color:#5546D8;">${s.pct}%</strong>
              </div>
              <div class="acad-progress-track"><div class="acad-progress-fill" style="width:${s.pct}%;"></div></div>
            </div>
            ${previewPending.length > 0 ? `
              <details class="acad-exam-checklist">
                <summary><span>Next Pending Topics (${s.remaining})</span></summary>
                <div class="acad-ready-pending-list">
                  ${previewPending.map((p) => `<div class="acad-ready-pending-item">${escapeHtml(p.topic)}</div>`).join('')}
                </div>
              </details>
            ` : ''}
            <div style="display:flex;justify-content:space-between;gap:8px;margin-top:auto;">
              <a href="topics.html?subject=${encodeURIComponent(s.id)}" style="font-size:0.76rem;font-weight:800;color:#5546D8;text-decoration:none;">Practice Topics →</a>
              <a href="old-papers.html" style="font-size:0.76rem;font-weight:700;color:#594333;text-decoration:none;">Old Papers →</a>
            </div>
          </article>
        `;
      }).join('');
    }
  }

  const toolsGrid = document.getElementById('examToolsGrid');
  if (toolsGrid) {
    const tools = [
      {
        title: 'Old Question Papers',
        desc: 'Browse university past papers organized by semester, subject, and year.',
        href: 'old-papers.html',
        cta: 'Open Paper Archives →',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`
      },
      {
        title: 'Syllabus Tracker',
        desc: `Track ${currentSylStats.completedTopics || 0}/${currentSylStats.totalTopics || 0} topics unit-by-unit across your semester.`,
        href: 'topics.html',
        cta: 'Track Units & Topics →',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`
      },
      {
        title: 'Events & Quizzes',
        desc: 'Practice timed campus quizzes, semester tests, and challenge events.',
        href: 'events.html',
        cta: 'Join Practice Quizzes →',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`
      },
      {
        title: 'Astra AI Revision',
        desc: 'Ask topic explanations, viva questions, and concept summaries using your syllabus context.',
        href: 'ai-study.html',
        cta: 'Ask Astra AI →',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l1.9 5.8L20 10.7l-6.1 1.9L12 18.5l-1.9-5.9L4 10.7l6.1-1.9L12 3z"/></svg>`
      },
      {
        title: 'Focus Timer',
        desc: 'Run structured deep-work study sprints synced to your productivity log.',
        href: 'productivity.html#timer',
        cta: 'Start Study Sprint →',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M9 2h6"/></svg>`
      },
      {
        title: 'Study Hub Overview',
        desc: 'Inspect all active semester subjects with custom unit previews and filters.',
        href: 'study.html',
        cta: 'Open Study Hub →',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>`
      }
    ];

    toolsGrid.innerHTML = tools.map((t) => `
      <a href="${t.href}" class="acad-tool-card">
        <div class="acad-tool-ico">${t.icon}</div>
        <strong>${escapeHtml(t.title)}</strong>
        <p>${escapeHtml(t.desc)}</p>
        <span class="acad-tool-cta">${escapeHtml(t.cta)}</span>
      </a>
    `).join('');
  }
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
    populateSubjectSelects();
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

  document.getElementById('assignFilterSubject')?.addEventListener('change', (e) => {
    activeSubjectFilter = e.target.value || 'All';
    renderAssignments();
  });

  document.getElementById('assignGroupMode')?.addEventListener('change', (e) => {
    activeGroupMode = e.target.value || 'status';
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

  try {
    const [root, acad] = await Promise.race([
      Promise.all([loadUserRootDoc(), loadBucket('academics')]),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 7500))
    ]);

    currentAcad = acad;
    currentSylStats = computeSyllabusStats(root.profile, root.progress);
    populateSubjectSelects();
    updateSummaryCounts();
    renderAssignments();
    renderExams();
    renderExamReadinessAndTools();
  } catch (err) {
    console.warn('Academics load timeout/error:', err);
    ['assignmentsList', 'examsList', 'examReadinessGrid'].forEach((id) => {
      const box = document.getElementById(id);
      if (box && /Loading/i.test(box.textContent || '')) {
        box.innerHTML = `<div class="acad-empty">Unable to load right now. <button type="button" class="acad-btn-sm" onclick="window.location.reload()">Retry</button></div>`;
      }
    });
  }
}

onAuthStateChanged(auth, () => {
  init().catch((err) => console.warn('Academics init note:', err));
});

document.addEventListener('DOMContentLoaded', () => {
  init().catch(() => {});
});
