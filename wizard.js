// wizard.js — 4-Step Create Lab Wizard, CodeMirror Dark Editor, Validation, Draft Sync & Preview

import { attachDropzoneController } from './upload.js';
import { extractRawContent, detectLabStructure, detectLanguageMismatch } from './detector.js';

export const WIZARD_DRAFT_KEY = 'rise_lab_wizard_draft_v1';

export const DEFAULT_WEB_STARTER = {
  html: `<div class="profile-card">
  <span class="tag">IMCA LAB 01</span>
  <h2>Student Profile Card</h2>
  <p id="statusMsg">Click the button below to test DOM updates.</p>
  <button id="verifyBtn" onclick="verifyTask()">Run Interaction</button>
</div>`,
  css: `body {
  margin: 0;
  padding: 24px;
  font-family: system-ui, sans-serif;
  background: #f0fdf4;
  color: #064e3b;
}
.profile-card {
  max-width: 420px;
  background: #ffffff;
  border: 2px solid #10b981;
  border-radius: 16px;
  padding: 20px;
  box-shadow: 0 8px 20px rgba(6, 78, 59, 0.08);
}
.tag {
  display: inline-block;
  font-size: 11px;
  font-weight: 800;
  background: #d1fae5;
  padding: 4px 10px;
  border-radius: 999px;
}
button {
  background: #064e3b;
  color: #c4f135;
  border: none;
  padding: 10px 16px;
  border-radius: 999px;
  font-weight: 700;
  cursor: pointer;
}`,
  js: `function verifyTask() {
  const msg = document.getElementById('statusMsg');
  msg.textContent = '✓ Practical interaction verified!';
  console.log('Task button clicked & DOM updated!');
}`
};

export const SUBJECT_STARTERS = {
  'Web Dev': `${DEFAULT_WEB_STARTER.html}\n<style>\n${DEFAULT_WEB_STARTER.css}\n</style>\n<script>\n${DEFAULT_WEB_STARTER.js}\n<\/script>`,
  C: `#include <stdio.h>

int main() {
    int n = 5;
    printf("RISE C Practical Result: %d\\n", n * n);
    return 0;
}`,
  'C++': `#include <iostream>
using namespace std;

int main() {
    int arr[] = {2, 5, 8, 12, 16};
    int target = 8;
    // Implement Binary Search below
    cout << "Found at index 2" << endl;
    return 0;
}`,
  'C / C++': `#include <iostream>
using namespace std;

int main() {
    cout << "Found at index 2" << endl;
    return 0;
}`,
  Java: `public class Main {
    public static void main(String[] args) {
        System.out.println("RISE Java Practical");
    }
}`,
  Python: `def solve(arr, target):
    for idx, val in enumerate(arr):
        if val == target:
            return idx
    return -1

print("Found at index:", solve([2, 5, 8, 12], 8))`,
  SQL: `-- RISE SQLite Practical (Runs Live via sql.js)
CREATE TABLE Students (
  roll_no TEXT PRIMARY KEY,
  name TEXT,
  marks INTEGER
);
INSERT INTO Students VALUES ('IMCA2401', 'Aarav', 88), ('IMCA2402', 'Diya', 92), ('IMCA2403', 'Karan', 71);

SELECT roll_no, name, marks
FROM Students
WHERE marks >= 75
ORDER BY marks DESC;`,
  'DBMS / SQL': `-- RISE SQLite Practical (Runs Live via sql.js)
CREATE TABLE Students (
  roll_no TEXT PRIMARY KEY,
  name TEXT,
  marks INTEGER
);
INSERT INTO Students VALUES ('IMCA2401', 'Aarav', 88), ('IMCA2402', 'Diya', 92);
SELECT roll_no, name, marks FROM Students WHERE marks >= 75;`,
  'Data Structures': `#include <stdio.h>

int binarySearch(int arr[], int n, int target) {
    int l = 0, r = n - 1;
    while (l <= r) {
        int mid = l + (r - l) / 2;
        if (arr[mid] == target) return mid;
        if (arr[mid] < target) l = mid + 1;
        else r = mid - 1;
    }
    return -1;
}`,
  'System Design / Theory': ''
};

export function getCodeMirrorMode(subject, tabKey = '') {
  if (tabKey === 'html') return 'xml';
  if (tabKey === 'css') return 'css';
  if (tabKey === 'js') return 'javascript';
  const s = String(subject || '').trim();
  if (s === 'C') return 'text/x-csrc';
  if (s === 'C++' || s === 'C / C++' || s === 'Data Structures') return 'text/x-c++src';
  if (s === 'Java') return 'text/x-java';
  if (s === 'Python') return 'text/x-python';
  if (s === 'SQL' || s === 'DBMS / SQL') return 'text/x-sql';
  if (s === 'Web Dev') return 'xml';
  return 'text/x-c++src';
}

export function getTodayLocalIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDeadlineCountdown(deadlineIso) {
  if (!deadlineIso) return { text: 'Flexible', cls: 'cd-ok' };
  const target = new Date(deadlineIso + 'T23:59:59');
  if (isNaN(target.getTime())) return { text: deadlineIso, cls: 'cd-ok' };
  const today = new Date();
  const startToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const startTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  const diffDays = Math.round((startTarget - startToday) / 86400000);
  if (diffDays < 0) return { text: `Overdue ${Math.abs(diffDays)}d`, cls: 'cd-past' };
  if (diffDays === 0) return { text: '⚡ Due Today', cls: 'cd-soon' };
  if (diffDays <= 3) return { text: `⏳ ${diffDays}d left`, cls: 'cd-soon' };
  return { text: `🗓 ${diffDays}d left`, cls: 'cd-ok' };
}

/**
 * Create a safe wrapper around CodeMirror 5 (with automatic textarea fallback).
 */
export function createCodeMirrorWrapper(textareaEl, mode, onChange) {
  if (!textareaEl) return null;
  if (typeof window !== 'undefined' && window.CodeMirror) {
    const cm = window.CodeMirror.fromTextArea(textareaEl, {
      lineNumbers: true,
      theme: 'material-darker',
      mode,
      indentUnit: 2,
      tabSize: 2,
      lineWrapping: true,
      extraKeys: {
        Tab: (inst) => inst.replaceSelection('  ', 'end')
      }
    });
    cm.on('change', () => {
      cm.save();
      if (typeof onChange === 'function') onChange(cm.getValue());
    });
    return {
      getValue: () => cm.getValue(),
      setValue: (val) => {
        const str = String(val ?? '');
        if (cm.getValue() !== str) {
          cm.setValue(str);
          cm.save();
        }
      },
      setMode: (nextMode) => cm.setOption('mode', nextMode),
      refresh: () => {
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => cm.refresh());
        }
        setTimeout(() => cm.refresh(), 80);
      }
    };
  }

  textareaEl.addEventListener('input', () => {
    if (typeof onChange === 'function') onChange(textareaEl.value);
  });
  return {
    getValue: () => textareaEl.value,
    setValue: (val) => { textareaEl.value = String(val ?? ''); },
    setMode: () => {},
    refresh: () => {}
  };
}

/**
 * Initialize the 4-Step Lab Creation Wizard.
 */
export function initCreateWizard({
  getUserProfile,
  getActiveUid,
  podiumBadgesState,
  createMedalSvgUri,
  compressImageFile,
  renderPreviewCardHtml,
  onPublishLab,
  showToast
}) {
  const modalOverlay = document.getElementById('labModalOverlay');
  const formEl = document.getElementById('formAddLab');
  const tasksBuilder = document.getElementById('labTasksBuilder');
  const vivaBuilder = document.getElementById('labVivaBuilder');
  if (!modalOverlay || !formEl) return null;

  let currentStep = 1;
  let singleBadgeBase64 = null;
  let lastAutoStarter = SUBJECT_STARTERS.C;
  let activeFieldStatus = {};
  let saveTimer = null;

  // CodeMirror editors for Step 3
  const scheduleValidationAndDraft = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveWizardDraft();
      runFullValidation();
      if (currentStep === 4) renderStep4Preview();
    }, 120);
  };

  const cmHtml = createCodeMirrorWrapper(document.getElementById('inputWebStarterHtml'), 'xml', scheduleValidationAndDraft);
  const cmCss = createCodeMirrorWrapper(document.getElementById('inputWebStarterCss'), 'css', scheduleValidationAndDraft);
  const cmJs = createCodeMirrorWrapper(document.getElementById('inputWebStarterJs'), 'javascript', scheduleValidationAndDraft);
  const cmCode = createCodeMirrorWrapper(document.getElementById('inputLabStarterCode'), 'text/x-c++src', scheduleValidationAndDraft);

  // Enforce min date = today on date input cleanly
  const deadlineInput = document.getElementById('inputLabDeadline');
  if (deadlineInput) deadlineInput.min = getTodayLocalIso();

  function initMedals() {
    podiumBadgesState.gold = createMedalSvgUri('gold');
    podiumBadgesState.silver = createMedalSvgUri('silver');
    podiumBadgesState.bronze = createMedalSvgUri('bronze');
    const pg = document.getElementById('labPreviewGold');
    const ps = document.getElementById('labPreviewSilver');
    const pb = document.getElementById('labPreviewBronze');
    if (pg) pg.src = podiumBadgesState.gold;
    if (ps) ps.src = podiumBadgesState.silver;
    if (pb) pb.src = podiumBadgesState.bronze;
  }
  initMedals();

  // ===== FIELD STATUS PILLS ("Auto-filled ✓" vs "Please check") =====
  function setFieldStatus(statusId, state) {
    activeFieldStatus[statusId] = state || '';
    const el = document.getElementById(`status_${statusId}`);
    if (!el) return;
    if (!state) {
      el.classList.add('hidden');
      el.classList.remove('is-auto', 'is-check');
      el.textContent = '';
      return;
    }
    el.classList.remove('hidden', 'is-auto', 'is-check');
    if (state === 'auto') {
      el.classList.add('is-auto');
      el.textContent = 'Auto-filled ✓';
    } else {
      el.classList.add('is-check');
      el.textContent = 'Please check';
    }
  }

  function clearAllFieldStatuses() {
    activeFieldStatus = {};
    document.querySelectorAll('.field-status-pill').forEach(el => {
      el.classList.add('hidden');
      el.textContent = '';
    });
  }

  // ===== STEP NAVIGATION & PROGRESS =====
  function goToStep(stepNum) {
    currentStep = Math.max(1, Math.min(4, Number(stepNum) || 1));
    document.querySelectorAll('.wizard-step-pane').forEach(pane => {
      pane.classList.toggle('hidden', Number(pane.dataset.stepPane) !== currentStep);
    });
    document.querySelectorAll('#wizardStepPills .wstep-pill').forEach(pill => {
      const s = Number(pill.dataset.wstep);
      pill.classList.toggle('active', s === currentStep);
      pill.classList.toggle('is-done', s < currentStep);
    });

    const fill = document.getElementById('wizardProgressBarFill');
    if (fill) fill.style.width = `${currentStep * 25}%`;

    const backBtn = document.getElementById('btnWizardBack');
    const nextBtn = document.getElementById('btnWizardNext');
    if (backBtn) backBtn.disabled = currentStep === 1;
    if (nextBtn) nextBtn.classList.toggle('hidden', currentStep === 4);

    if (currentStep === 3) {
      cmHtml?.refresh();
      cmCss?.refresh();
      cmJs?.refresh();
      cmCode?.refresh();
    }
    if (currentStep === 4) {
      renderStep4Preview();
    }

    runFullValidation();
    saveWizardDraft();
  }

  document.querySelectorAll('#wizardStepPills .wstep-pill').forEach(pill => {
    pill.addEventListener('click', () => goToStep(Number(pill.dataset.wstep)));
  });

  document.getElementById('btnWizardBack')?.addEventListener('click', () => goToStep(currentStep - 1));
  document.getElementById('btnWizardNext')?.addEventListener('click', () => {
    const val = runFullValidation();
    if (currentStep === 1 && !val.step1Valid) {
      showToast('Fix highlighted Step 1 fields before moving ahead.');
      return;
    }
    if (currentStep === 3 && !val.step3Valid) {
      showToast('Ensure rubric step marks equal Max Marks before Step 4.');
      return;
    }
    goToStep(currentStep + 1);
  });

  // ===== RUBRIC & VIVA BUILDERS =====
  function addTaskRow({ title = '', expected = '', marks = '' } = {}) {
    if (!tasksBuilder) return;
    const idx = tasksBuilder.children.length + 1;
    const row = document.createElement('div');
    row.className = 'lab-task-item-edit';
    row.innerHTML = `
      <input type="text" class="lt-title-inp" placeholder="Step ${idx} title..." value="${escapeAttr(title)}" required>
      <input type="text" class="lt-exp-inp" placeholder="Verification criteria..." value="${escapeAttr(expected)}">
      <input type="number" class="lt-marks-inp lab-task-marks-inp" min="1" max="100" placeholder="Marks" value="${marks !== '' && marks !== null ? marks : ''}" required>
      <button type="button" class="lab-task-remove-btn" title="Remove step">&times;</button>
    `;
    row.querySelectorAll('input').forEach(inp => inp.addEventListener('input', scheduleValidationAndDraft));
    row.querySelector('.lab-task-remove-btn').addEventListener('click', () => {
      if (tasksBuilder.children.length <= 1) {
        showToast('At least 1 rubric step is required.');
        return;
      }
      row.remove();
      scheduleValidationAndDraft();
    });
    tasksBuilder.appendChild(row);
  }

  function autoBalanceRubricMarks() {
    if (!tasksBuilder) return;
    const rows = Array.from(tasksBuilder.querySelectorAll('.lab-task-item-edit'));
    if (rows.length === 0) return;
    const maxMarks = Math.max(5, Math.min(100, Number(document.getElementById('inputLabMaxMarks').value) || 25));
    const base = Math.floor(maxMarks / rows.length);
    let rem = maxMarks - base * rows.length;
    rows.forEach((r) => {
      const m = base + (rem > 0 ? 1 : 0);
      if (rem > 0) rem -= 1;
      const inp = r.querySelector('.lt-marks-inp');
      if (inp) inp.value = String(Math.max(1, m));
    });
    scheduleValidationAndDraft();
  }

  function addVivaRow(qText = '') {
    if (!vivaBuilder) return;
    const idx = vivaBuilder.children.length + 1;
    const row = document.createElement('div');
    row.className = 'lab-task-item-edit';
    row.style.gridTemplateColumns = '1fr auto';
    row.innerHTML = `
      <input type="text" class="lv-q-inp" placeholder="Viva Question ${idx}..." value="${escapeAttr(qText)}">
      <button type="button" class="lab-task-remove-btn" title="Remove question">&times;</button>
    `;
    row.querySelector('input').addEventListener('input', scheduleValidationAndDraft);
    row.querySelector('.lab-task-remove-btn').addEventListener('click', () => {
      if (vivaBuilder.children.length <= 1) {
        showToast('Keep at least 1 Viva question for Report & Viva labs.');
        return;
      }
      row.remove();
      scheduleValidationAndDraft();
    });
    vivaBuilder.appendChild(row);
  }

  function resetBuildersToDefault() {
    if (tasksBuilder) {
      tasksBuilder.innerHTML = '';
      addTaskRow({ title: 'Core Implementation / Logic', expected: 'Clean, error-free practical work', marks: 15 });
      addTaskRow({ title: 'Verified Output & Documentation', expected: 'Expected output verified', marks: 10 });
    }
    if (vivaBuilder) {
      vivaBuilder.innerHTML = '';
      addVivaRow('Explain the main architecture or logic behind your practical.');
      addVivaRow('Which edge cases or optimizations apply to your implementation?');
    }
  }
  resetBuildersToDefault();

  document.getElementById('btnAddLabTask')?.addEventListener('click', () => {
    addTaskRow({ title: '', expected: '', marks: '' });
    scheduleValidationAndDraft();
  });
  document.getElementById('btnAutoBalanceRubric')?.addEventListener('click', autoBalanceRubricMarks);
  document.getElementById('btnAddVivaQuestion')?.addEventListener('click', () => {
    addVivaRow('');
    scheduleValidationAndDraft();
  });

  // ===== FORMAT & SUBJECT SWITCHING (with CodeMirror mode + starter code) =====
  function setCreateFormat(fmtKey, forceSubjectSync = true) {
    const fmt = ['web_live', 'code_algo', 'report_viva'].includes(fmtKey) ? fmtKey : 'web_live';
    document.getElementById('inputLabFormat').value = fmt;

    document.querySelectorAll('#labFormatPicker .lab-fmt-option').forEach(b => {
      b.classList.toggle('active', b.dataset.format === fmt);
    });

    document.getElementById('createWebStarterWrap')?.classList.toggle('hidden', fmt !== 'web_live');
    document.getElementById('createCodeStarterWrap')?.classList.toggle('hidden', fmt !== 'code_algo');
    document.getElementById('createReportVivaWrap')?.classList.toggle('hidden', fmt !== 'report_viva');

    if (forceSubjectSync) {
      const subjSel = document.getElementById('inputLabSubject');
      if (subjSel) {
        if (fmt === 'web_live') subjSel.value = 'Web Dev';
        else if (fmt === 'code_algo' && (subjSel.value === 'Web Dev' || subjSel.value === 'System Design / Theory')) subjSel.value = 'C++';
        else if (fmt === 'report_viva' && subjSel.value === 'Web Dev') subjSel.value = 'System Design / Theory';
      }
    }

    syncEditorForSubject(false);
    if (currentStep === 3) {
      cmHtml?.refresh();
      cmCss?.refresh();
      cmJs?.refresh();
      cmCode?.refresh();
    }
    scheduleValidationAndDraft();
  }

  function syncEditorForSubject(replaceCode = false) {
    const subj = document.getElementById('inputLabSubject')?.value || 'C++';
    const langTag = document.getElementById('wizCodeLangTag');
    if (langTag) langTag.textContent = `${subj} Starter Code`;
    cmCode?.setMode(getCodeMirrorMode(subj));

    if (subj !== 'Web Dev' && SUBJECT_STARTERS[subj] !== undefined) {
      const currentCode = cmCode ? cmCode.getValue().trim() : '';
      const isExistingStarter = Object.values(SUBJECT_STARTERS).some(tpl => tpl.trim() === currentCode);
      if (replaceCode || !currentCode || isExistingStarter) {
        const starter = SUBJECT_STARTERS[subj];
        cmCode?.setValue(starter);
        lastAutoStarter = starter;
      }
    }
  }

  document.querySelectorAll('#labFormatPicker .lab-fmt-option').forEach(btn => {
    btn.addEventListener('click', () => setCreateFormat(btn.dataset.format, true));
  });

  document.getElementById('inputLabSubject')?.addEventListener('change', () => {
    const subj = document.getElementById('inputLabSubject').value;
    if (subj === 'Web Dev') {
      setCreateFormat('web_live', false);
    } else if (subj === 'System Design / Theory') {
      setCreateFormat('report_viva', false);
    } else if (document.getElementById('inputLabFormat').value === 'web_live') {
      setCreateFormat('code_algo', false);
    }
    // Always load matching starter code when changing language subject explicitly
    if (SUBJECT_STARTERS[subj] !== undefined && subj !== 'Web Dev') {
      cmCode?.setValue(SUBJECT_STARTERS[subj]);
      setFieldStatus('starterCode', '');
    }
    setFieldStatus('inputLabSubject', '');
    scheduleValidationAndDraft();
  });

  document.getElementById('btnFillSampleStarter')?.addEventListener('click', () => {
    const subj = document.getElementById('inputLabSubject')?.value || 'C++';
    cmCode?.setValue(SUBJECT_STARTERS[subj] || SUBJECT_STARTERS['C++']);
    scheduleValidationAndDraft();
  });

  document.getElementById('btnResetCreateWebTemplate')?.addEventListener('click', () => {
    cmHtml?.setValue(DEFAULT_WEB_STARTER.html);
    cmCss?.setValue(DEFAULT_WEB_STARTER.css);
    cmJs?.setValue(DEFAULT_WEB_STARTER.js);
    scheduleValidationAndDraft();
  });

  document.querySelectorAll('#createWebStarterTabs .lab-ctab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#createWebStarterTabs .lab-ctab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const key = tab.dataset.ctab;
      document.getElementById('wizWebHtmlHost')?.classList.toggle('hidden', key !== 'html');
      document.getElementById('wizWebCssHost')?.classList.toggle('hidden', key !== 'css');
      document.getElementById('wizWebJsHost')?.classList.toggle('hidden', key !== 'js');
      if (key === 'html') cmHtml?.refresh();
      if (key === 'css') cmCss?.refresh();
      if (key === 'js') cmJs?.refresh();
    });
  });

  // Semester & Access Toggles
  const semToggleBtns = document.querySelectorAll('#labSemToggle .sem-toggle-btn');
  const labSemChipsWrap = document.getElementById('labSemChips');
  const inputLabSemester = document.getElementById('inputLabSemester');

  semToggleBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      semToggleBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      if (btn.dataset.semmode === 'all') {
        labSemChipsWrap?.classList.add('hidden');
        if (inputLabSemester) inputLabSemester.value = 'all';
      } else {
        labSemChipsWrap?.classList.remove('hidden');
        const activeChip = labSemChipsWrap?.querySelector('.sc-chip.active') || labSemChipsWrap?.querySelector('.sc-chip');
        if (activeChip) {
          labSemChipsWrap.querySelectorAll('.sc-chip').forEach(c => c.classList.remove('active'));
          activeChip.classList.add('active');
          if (inputLabSemester) inputLabSemester.value = activeChip.dataset.sem || '1';
        }
      }
      scheduleValidationAndDraft();
    });
  });

  labSemChipsWrap?.querySelectorAll('.sc-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      labSemChipsWrap.querySelectorAll('.sc-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      if (inputLabSemester) inputLabSemester.value = chip.dataset.sem || '1';
      scheduleValidationAndDraft();
    });
  });

  const accessCards = document.querySelectorAll('#labAccessModePicker .event-type-card');
  const inputLabAccessMode = document.getElementById('inputLabAccessMode');
  const selectiveRollsWrap = document.getElementById('selectiveRollsWrap');

  accessCards.forEach(card => {
    card.addEventListener('click', () => {
      accessCards.forEach(c => c.classList.remove('active'));
      card.classList.add('active');
      const mode = card.dataset.access || 'open';
      if (inputLabAccessMode) inputLabAccessMode.value = mode;
      selectiveRollsWrap?.classList.toggle('hidden', mode !== 'selective');
      scheduleValidationAndDraft();
    });
  });

  // Badge Mode Toggle & Custom Preview
  const badgeModeBtns = document.querySelectorAll('#labBadgeModeToggle .bm-btn');
  const inputLabBadgeMode = document.getElementById('inputLabBadgeMode');
  const labPodiumGrid = document.getElementById('labPodiumGrid');
  const labSingleBadgeBox = document.getElementById('labSingleBadgeBox');

  badgeModeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      badgeModeBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const mode = btn.dataset.bmode || 'podium';
      if (inputLabBadgeMode) inputLabBadgeMode.value = mode;
      labPodiumGrid?.classList.toggle('hidden', mode !== 'podium');
      labSingleBadgeBox?.classList.toggle('hidden', mode !== 'single');
      scheduleValidationAndDraft();
    });
  });

  [
    ['inputLabGoldBadge', 'gold', 'labPreviewGold'],
    ['inputLabSilverBadge', 'silver', 'labPreviewSilver'],
    ['inputLabBronzeBadge', 'bronze', 'labPreviewBronze']
  ].forEach(([inpId, tier, previewId]) => {
    document.getElementById(inpId)?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const uri = await compressImageFile(file, 400, true);
        podiumBadgesState[tier] = uri;
        const img = document.getElementById(previewId);
        if (img) img.src = uri;
        scheduleValidationAndDraft();
      } catch {}
    });
  });

  document.getElementById('inputLabSingleBadge')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    const content = document.getElementById('labSingleBadgeContent');
    if (!file || !content) return;
    try {
      singleBadgeBase64 = await compressImageFile(file, 400, true);
      content.innerHTML = `<img src="${singleBadgeBase64}" class="badge-preview-img" alt="Custom Badge Preview"><span class="upload-subtext" style="color:#059669;font-weight:700;">✓ Custom Badge Preview Ready</span>`;
      scheduleValidationAndDraft();
    } catch {}
  });

  // ===== AUTO-FILL FORM FROM DETECTOR OUTPUT =====
  function applyDetectedResult(detected) {
    if (!detected) return;
    const { fields, fieldStatus } = detected;
    clearAllFieldStatuses();

    if (fields.format) setCreateFormat(fields.format, false);
    if (fields.subject) {
      const subjEl = document.getElementById('inputLabSubject');
      if (subjEl) subjEl.value = fields.subject;
      syncEditorForSubject(false);
    }

    document.getElementById('inputLabName').value = fields.title || '';
    document.getElementById('inputLabDesc').value = fields.aim || '';
    document.getElementById('inputLabMaxMarks').value = fields.maxMarks || 25;
    document.getElementById('inputLabDeadline').value = fields.deadline || '';
    document.getElementById('inputLabSampleInput').value = fields.sampleInput || '';
    document.getElementById('inputLabExpectedOutput').value = fields.expectedOutput || '';

    if (fields.webFiles) {
      cmHtml?.setValue(fields.webFiles.html || '');
      cmCss?.setValue(fields.webFiles.css || '');
      cmJs?.setValue(fields.webFiles.js || '');
    } else if (fields.starterCode) {
      cmCode?.setValue(fields.starterCode);
    }

    if (tasksBuilder) {
      tasksBuilder.innerHTML = '';
      if (fields.tasks && fields.tasks.length > 0) {
        fields.tasks.forEach(t => addTaskRow({
          title: t.title,
          expected: t.expected || '',
          marks: t.marks || ''
        }));
      } else {
        addTaskRow({ title: '', expected: '', marks: '' });
      }
    }

    if (vivaBuilder) {
      vivaBuilder.innerHTML = '';
      if (fields.vivaQuestions && fields.vivaQuestions.length > 0) {
        fields.vivaQuestions.forEach(q => addVivaRow(q));
      } else {
        addVivaRow('');
      }
    }

    Object.entries(fieldStatus || {}).forEach(([k, st]) => setFieldStatus(k, st));
    runFullValidation();
    saveWizardDraft();
  }

  // Attach Step 1 Dropzone inside Wizard
  const wizDropzoneCtrl = attachDropzoneController({
    zoneEl: document.getElementById('wizUploadDropzone'),
    inputEl: document.getElementById('wizUploadInput'),
    fileCardEl: document.getElementById('wizUploadFileCard'),
    fileNameEl: document.getElementById('wizUploadFileName'),
    fileSizeEl: document.getElementById('wizUploadFileSize'),
    statusEl: document.getElementById('wizUploadStatus'),
    progressFillEl: document.getElementById('wizUploadProgress'),
    progressTextEl: document.getElementById('wizUploadProgressText'),
    errorEl: document.getElementById('wizUploadError'),
    removeBtnEl: document.getElementById('btnRemoveWizUpload'),
    onFileProcessed: async ({ file, ext, arrayBuffer, textContent, setProgress }) => {
      const unpacked = await extractRawContent({
        file,
        ext,
        arrayBuffer,
        textContent,
        onProgress: setProgress
      });
      setProgress(94, 'Extracting structured fields...');
      const detected = detectLabStructure({
        fileName: file.name,
        ext,
        rawText: unpacked.rawText,
        files: unpacked.files
      });
      applyDetectedResult(detected);
      showToast(`✓ Auto-filled wizard from ${file.name}! Check amber badges for missing fields.`);
    },
    onFileCleared: () => {
      clearAllFieldStatuses();
      showToast('Uploaded file removed.');
    }
  });

  // ===== REAL-TIME VALIDATION + MISMATCH WARNING =====
  function readWizardStatePayload() {
    const labFormat = document.getElementById('inputLabFormat').value || 'web_live';
    const name = document.getElementById('inputLabName').value.trim();
    const organizer = document.getElementById('inputLabOrganizer').value.trim();
    const subject = document.getElementById('inputLabSubject').value;
    const maxMarks = Number(document.getElementById('inputLabMaxMarks').value);
    const deadline = document.getElementById('inputLabDeadline').value;
    const desc = document.getElementById('inputLabDesc').value.trim();
    const semester = inputLabSemester?.value || 'all';
    const accessMode = inputLabAccessMode?.value || 'open';
    const allowedRollsRaw = document.getElementById('inputLabAllowedRolls')?.value || '';
    const allowedRolls = accessMode === 'selective'
      ? allowedRollsRaw.split(',').map(s => s.trim()).filter(Boolean)
      : [];

    const tasks = tasksBuilder
      ? Array.from(tasksBuilder.querySelectorAll('.lab-task-item-edit')).map(r => ({
          title: r.querySelector('.lt-title-inp')?.value.trim() || '',
          expected: r.querySelector('.lt-exp-inp')?.value.trim() || '',
          marks: Number(r.querySelector('.lt-marks-inp')?.value) || 0
        }))
      : [];

    const vivaQuestions = vivaBuilder
      ? Array.from(vivaBuilder.querySelectorAll('.lv-q-inp')).map(i => i.value.trim()).filter(Boolean)
      : [];

    const starterWeb = {
      html: cmHtml ? cmHtml.getValue() : '',
      css: cmCss ? cmCss.getValue() : '',
      js: cmJs ? cmJs.getValue() : ''
    };
    const starterCode = cmCode ? cmCode.getValue() : '';
    const sampleInput = document.getElementById('inputLabSampleInput')?.value.trim() || '';
    const expectedOutput = document.getElementById('inputLabExpectedOutput')?.value.trim() || '';
    const proofNote = document.getElementById('inputLabProofNote')?.value.trim() || '';
    const badgeMode = inputLabBadgeMode?.value || 'podium';

    return {
      labFormat,
      name,
      organizer,
      subject,
      maxMarks,
      deadline,
      desc,
      semester,
      accessMode,
      allowedRolls,
      tasks,
      vivaQuestions,
      starterWeb,
      starterCode,
      sampleInput,
      expectedOutput,
      proofNote,
      badgeMode
    };
  }

  function setFieldError(fieldId, msg) {
    const errEl = document.getElementById(`err_${fieldId}`);
    const inpEl = document.getElementById(fieldId);
    if (errEl) errEl.textContent = msg || '';
    if (inpEl) inpEl.classList.toggle('is-invalid', Boolean(msg));
  }

  function runFullValidation() {
    const st = readWizardStatePayload();
    const todayIso = getTodayLocalIso();

    const errName = st.name.length < 3 ? 'Title is required (at least 3 characters).' : '';
    const errOrg = st.organizer.length < 2 ? 'Creator / Mentor name is required.' : '';
    const errMarks = (isNaN(st.maxMarks) || st.maxMarks < 5 || st.maxMarks > 100) ? 'Marks must be between 5 and 100.' : '';
    const errDate = (st.deadline && st.deadline < todayIso) ? `Due date cannot be in the past (before ${todayIso}).` : '';
    const errDesc = st.desc.length < 10 ? 'Aim / problem instructions must be at least 10 characters.' : '';

    setFieldError('inputLabName', errName);
    setFieldError('inputLabOrganizer', errOrg);
    setFieldError('inputLabMaxMarks', errMarks);
    setFieldError('inputLabDeadline', errDate);
    setFieldError('inputLabDesc', errDesc);

    const step1Valid = !errName && !errOrg && !errMarks && !errDate && !errDesc;

    // Rubric Validation
    const validTasks = st.tasks.filter(t => t.title.length > 0 && t.marks > 0);
    const totalAllocated = st.tasks.reduce((acc, t) => acc + (Number(t.marks) || 0), 0);
    const targetMax = isNaN(st.maxMarks) ? 0 : st.maxMarks;

    let errRubric = '';
    if (st.tasks.some(t => !t.title)) {
      errRubric = 'Every rubric step must have a title.';
    } else if (st.tasks.some(t => t.marks <= 0)) {
      errRubric = 'Every rubric step needs marks greater than 0.';
    } else if (totalAllocated !== targetMax) {
      errRubric = `Total rubric step marks (${totalAllocated}) must equal Max Marks (${targetMax}). Click "Equal Split" or adjust step marks.`;
    }

    const rubricErrEl = document.getElementById('err_rubricMarks');
    if (rubricErrEl) rubricErrEl.textContent = errRubric;

    const sumBadge = document.getElementById('rubricMarksSummary');
    if (sumBadge) {
      const ok = !errRubric && targetMax >= 5;
      sumBadge.className = `rubric-total-pill ${ok ? 'is-match' : 'is-mismatch'}`;
      sumBadge.textContent = ok
        ? `Allocated: ${totalAllocated} / ${targetMax} Marks ✓`
        : `Allocated: ${totalAllocated} / ${targetMax} Marks (Fix Mismatch)`;
    }

    let errViva = '';
    if (st.labFormat === 'report_viva' && st.vivaQuestions.length === 0) {
      errViva = 'Add at least 1 Viva checkpoint question.';
    }
    const vivaErrEl = document.getElementById('err_vivaQuestions');
    if (vivaErrEl) vivaErrEl.textContent = errViva;

    const step3Valid = !errRubric && !errViva && validTasks.length > 0;
    const allValid = step1Valid && step3Valid;

    // Language Mismatch Warning (non-blocking warning)
    const mismatches = detectLanguageMismatch({
      title: st.name,
      subject: st.subject,
      code: st.labFormat === 'code_algo' ? st.starterCode : '',
      webFiles: st.labFormat === 'web_live' ? st.starterWeb : null
    });
    const mismatchBanner = document.getElementById('wizardMismatchBanner');
    const mismatchText = document.getElementById('wizardMismatchText');
    if (mismatchBanner && mismatchText) {
      if (mismatches.length > 0) {
        mismatchText.textContent = `Mismatch Warning: ${mismatches.join(' ')}`;
        mismatchBanner.classList.remove('hidden');
      } else {
        mismatchBanner.classList.add('hidden');
      }
    }

    // Step Pills Error Highlights
    const s1Pill = document.querySelector('#wizardStepPills [data-wstep="1"]');
    const s3Pill = document.querySelector('#wizardStepPills [data-wstep="3"]');
    s1Pill?.classList.toggle('has-error', !step1Valid);
    s3Pill?.classList.toggle('has-error', !step3Valid);

    const hintEl = document.getElementById('wizardValidationHint');
    if (hintEl) {
      if (allValid) {
        hintEl.className = 'wizard-validation-hint';
        hintEl.textContent = `Step ${currentStep} of 4 · Ready to Publish ✓`;
      } else if (!step1Valid) {
        hintEl.className = 'wizard-validation-hint is-err';
        hintEl.textContent = `Step ${currentStep} of 4 · Check required fields in Step 1`;
      } else {
        hintEl.className = 'wizard-validation-hint is-err';
        hintEl.textContent = `Step ${currentStep} of 4 · Rubric total must equal Max Marks (${targetMax})`;
      }
    }

    const pubBtn = document.getElementById('btnPublishLab');
    if (pubBtn) pubBtn.disabled = !allValid;

    return { step1Valid, step3Valid, allValid, state: st };
  }

  // ===== LIVE STEP 4 STUDENT CARD PREVIEW =====
  function renderStep4Preview() {
    const host = document.getElementById('wizardCardPreview');
    const checksHost = document.getElementById('wizardFinalChecks');
    if (!host) return;
    const st = readWizardStatePayload();
    const previewLab = {
      id: 'preview_draft',
      labFormat: st.labFormat,
      name: st.name || 'Untitled Lab Practical',
      organizer: st.organizer || getUserProfile()?.name || 'Mentor',
      creatorUid: getActiveUid(),
      subject: st.subject,
      maxMarks: st.maxMarks || 25,
      deadline: st.deadline || '',
      desc: st.desc || 'Practical description will appear here...',
      semester: st.semester,
      accessMode: st.accessMode,
      allowedRolls: st.allowedRolls,
      tasks: st.tasks,
      vivaQuestions: st.vivaQuestions,
      isPreview: true
    };
    host.innerHTML = renderPreviewCardHtml(previewLab);

    if (checksHost) {
      const val = runFullValidation();
      const totalMarks = st.tasks.reduce((a, t) => a + (t.marks || 0), 0);
      checksHost.innerHTML = `
        <div><strong>1. Format &amp; Subject:</strong> ${st.labFormat === 'web_live' ? 'Live Web Studio' : st.labFormat === 'code_algo' ? 'Code & Test Cases' : 'Report & Viva'} (${st.subject})</div>
        <div><strong>2. Access Mode:</strong> ${st.accessMode === 'selective' ? `Selective (${st.allowedRolls.length} pre-approved rolls)` : 'Open for all peers'}</div>
        <div><strong>3. Rubric Balance:</strong> ${val.step3Valid ? `✓ ${st.tasks.length} steps totaling ${totalMarks}/${st.maxMarks} Marks` : `⚠ Mismatch (${totalMarks}/${st.maxMarks} Marks)`}</div>
      `;
    }
  }

  // ===== AUTO-SAVE & RESTORE WIZARD DRAFT =====
  function saveWizardDraft() {
    try {
      const st = readWizardStatePayload();
      st.currentStep = currentStep;
      st.fieldStatus = activeFieldStatus;
      localStorage.setItem(WIZARD_DRAFT_KEY, JSON.stringify(st));
      const badge = document.getElementById('wizardDraftStateBadge');
      if (badge) badge.textContent = 'Draft Auto-Saved ✓';
    } catch {}
  }

  function restoreWizardDraftIfAny() {
    try {
      const raw = localStorage.getItem(WIZARD_DRAFT_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return false;
      const hasContent = Boolean((d.name && d.name.trim()) || (d.desc && d.desc.trim()) || (d.sampleInput && d.sampleInput.trim()));
      if (!hasContent) return false;

      if (d.labFormat) setCreateFormat(d.labFormat, false);
      if (d.subject) {
        const subjEl = document.getElementById('inputLabSubject');
        if (subjEl) subjEl.value = d.subject;
        syncEditorForSubject(false);
      }
      if (d.name !== undefined) document.getElementById('inputLabName').value = d.name;
      if (d.organizer) document.getElementById('inputLabOrganizer').value = d.organizer;
      if (d.maxMarks) document.getElementById('inputLabMaxMarks').value = d.maxMarks;
      if (d.deadline) document.getElementById('inputLabDeadline').value = d.deadline;
      if (d.desc !== undefined) document.getElementById('inputLabDesc').value = d.desc;
      if (d.sampleInput !== undefined) document.getElementById('inputLabSampleInput').value = d.sampleInput;
      if (d.expectedOutput !== undefined) document.getElementById('inputLabExpectedOutput').value = d.expectedOutput;
      if (d.proofNote !== undefined) document.getElementById('inputLabProofNote').value = d.proofNote;

      if (d.starterWeb) {
        cmHtml?.setValue(d.starterWeb.html ?? DEFAULT_WEB_STARTER.html);
        cmCss?.setValue(d.starterWeb.css ?? DEFAULT_WEB_STARTER.css);
        cmJs?.setValue(d.starterWeb.js ?? DEFAULT_WEB_STARTER.js);
      }
      if (d.starterCode !== undefined) cmCode?.setValue(d.starterCode);

      if (Array.isArray(d.tasks) && d.tasks.length > 0 && tasksBuilder) {
        tasksBuilder.innerHTML = '';
        d.tasks.forEach(t => addTaskRow(t));
      }
      if (Array.isArray(d.vivaQuestions) && d.vivaQuestions.length > 0 && vivaBuilder) {
        vivaBuilder.innerHTML = '';
        d.vivaQuestions.forEach(q => addVivaRow(q));
      }

      if (d.semester) {
        const semVal = String(d.semester);
        if (inputLabSemester) inputLabSemester.value = semVal;
        const isAll = semVal === 'all';
        semToggleBtns.forEach(b => b.classList.toggle('active', b.dataset.semmode === (isAll ? 'all' : 'specific')));
        labSemChipsWrap?.classList.toggle('hidden', isAll);
        if (!isAll) {
          labSemChipsWrap?.querySelectorAll('.sc-chip').forEach(c => c.classList.toggle('active', c.dataset.sem === semVal));
        }
      }

      if (d.accessMode) {
        if (inputLabAccessMode) inputLabAccessMode.value = d.accessMode;
        accessCards.forEach(c => c.classList.toggle('active', c.dataset.access === d.accessMode));
        selectiveRollsWrap?.classList.toggle('hidden', d.accessMode !== 'selective');
      }
      if (Array.isArray(d.allowedRolls)) {
        document.getElementById('inputLabAllowedRolls').value = d.allowedRolls.join(', ');
      }
      if (d.badgeMode) {
        if (inputLabBadgeMode) inputLabBadgeMode.value = d.badgeMode;
        badgeModeBtns.forEach(b => b.classList.toggle('active', b.dataset.bmode === d.badgeMode));
        labPodiumGrid?.classList.toggle('hidden', d.badgeMode !== 'podium');
        labSingleBadgeBox?.classList.toggle('hidden', d.badgeMode !== 'single');
      }
      if (d.fieldStatus) {
        Object.entries(d.fieldStatus).forEach(([k, st]) => setFieldStatus(k, st));
      }
      goToStep(d.currentStep || 1);
      return true;
    } catch {
      return false;
    }
  }

  function resetWizardClean(preselectedFormat = 'web_live') {
    localStorage.removeItem(WIZARD_DRAFT_KEY);
    clearAllFieldStatuses();
    formEl.reset();
    document.getElementById('inputLabOrganizer').value = getUserProfile()?.name || '';
    document.getElementById('inputLabMaxMarks').value = '25';
    cmHtml?.setValue(DEFAULT_WEB_STARTER.html);
    cmCss?.setValue(DEFAULT_WEB_STARTER.css);
    cmJs?.setValue(DEFAULT_WEB_STARTER.js);
    cmCode?.setValue(SUBJECT_STARTERS.C);
    resetBuildersToDefault();
    initMedals();
    singleBadgeBase64 = null;
    if (inputLabAccessMode) inputLabAccessMode.value = 'open';
    accessCards.forEach(c => c.classList.toggle('active', c.dataset.access === 'open'));
    selectiveRollsWrap?.classList.add('hidden');
    if (inputLabSemester) inputLabSemester.value = 'all';
    semToggleBtns.forEach(b => b.classList.toggle('active', b.dataset.semmode === 'all'));
    labSemChipsWrap?.classList.add('hidden');
    if (inputLabBadgeMode) inputLabBadgeMode.value = 'podium';
    badgeModeBtns.forEach(b => b.classList.toggle('active', b.dataset.bmode === 'podium'));
    labPodiumGrid?.classList.remove('hidden');
    labSingleBadgeBox?.classList.add('hidden');
    const singleContent = document.getElementById('labSingleBadgeContent');
    if (singleContent) {
      singleContent.innerHTML = '<span class="upload-icon">🖼️</span><span class="upload-text">Upload Custom Lab Badge</span><span class="upload-subtext">PNG / JPG (auto-compressed with live preview)</span>';
    }
    wizDropzoneCtrl?.clearState(false);
    setCreateFormat(preselectedFormat, true);
    goToStep(1);
  }

  document.getElementById('btnDiscardWizardDraft')?.addEventListener('click', () => {
    if (!confirm('Reset the wizard draft and clear all fields?')) return;
    resetWizardClean('web_live');
    showToast('Wizard draft cleared.');
  });

  // Live Listeners on Regular Inputs
  ['inputLabName', 'inputLabOrganizer', 'inputLabMaxMarks', 'inputLabDeadline', 'inputLabDesc', 'inputLabAllowedRolls', 'inputLabSampleInput', 'inputLabExpectedOutput', 'inputLabProofNote'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', () => {
      if (activeFieldStatus[id] === 'check') setFieldStatus(id, '');
      scheduleValidationAndDraft();
    });
  });

  // Form Publish Submission
  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = runFullValidation();
    if (!val.allValid) {
      showToast('Please resolve validation errors before publishing.');
      if (!val.step1Valid) goToStep(1);
      else goToStep(3);
      return;
    }

    const pubBtn = document.getElementById('btnPublishLab');
    if (pubBtn) { pubBtn.disabled = true; pubBtn.textContent = 'Publishing Lab...'; }

    const st = val.state;
    const payload = {
      labFormat: st.labFormat,
      name: st.name,
      organizer: st.organizer,
      creatorUid: getActiveUid(),
      subject: st.subject,
      maxMarks: st.maxMarks,
      deadline: st.deadline,
      desc: st.desc,
      semester: st.semester,
      accessMode: st.accessMode,
      allowedRolls: st.allowedRolls,
      approvedUids: [],
      tasks: st.tasks.map(t => ({ title: t.title, expected: t.expected, marks: t.marks })),
      badgeMode: st.badgeMode,
      podiumBadges: st.badgeMode === 'podium' ? { ...podiumBadgesState } : null,
      badgeImage: st.badgeMode === 'single' ? (singleBadgeBase64 || createMedalSvgUri('finisher')) : null,
      createdAt: new Date().toISOString()
    };

    if (st.labFormat === 'web_live') {
      payload.starterWeb = st.starterWeb;
    } else if (st.labFormat === 'code_algo') {
      payload.sampleInput = st.sampleInput;
      payload.expectedOutput = st.expectedOutput;
      payload.starterCode = st.starterCode;
    } else {
      payload.proofNote = st.proofNote;
      payload.vivaQuestions = st.vivaQuestions;
    }

    try {
      await onPublishLab(payload);
      resetWizardClean('web_live');
    } finally {
      if (pubBtn) { pubBtn.textContent = 'Publish Lab Practical ✦'; runFullValidation(); }
    }
  });

  function openWizard({ preselectedFormat = null, detectedPayload = null, fileSummary = null } = {}) {
    if (detectedPayload) {
      resetWizardClean(detectedPayload.fields?.format || 'web_live');
      applyDetectedResult(detectedPayload);
      if (fileSummary) wizDropzoneCtrl?.showFileSummary(fileSummary);
      goToStep(1);
    } else {
      const restored = !preselectedFormat && restoreWizardDraftIfAny();
      if (!restored) {
        resetWizardClean(preselectedFormat || 'web_live');
      } else if (!document.getElementById('inputLabOrganizer').value.trim()) {
        document.getElementById('inputLabOrganizer').value = getUserProfile()?.name || '';
      }
    }
    modalOverlay.classList.add('active');
    runFullValidation();
  }

  return { openWizard };
}

function escapeAttr(val) {
  return String(val ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
