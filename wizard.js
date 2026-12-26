// wizard.js — Simple 1-Screen HTML Lab Builder, Upload Auto-Fill, CodeMirror & Validation

import { attachDropzoneController } from './upload.js?v=9';
import { extractRawContent, detectLabStructure, detectLanguageMismatch } from './detector.js?v=9';

export const WIZARD_DRAFT_KEY = 'rise_html_lab_simple_draft_v3';

export const DEFAULT_WEB_STARTER = {
  html: `<div class="lab-shell" data-max-marks="25">
  <span class="tag">UNIVERSAL HTML LAB</span>
  <h2>Interactive HTML Practical</h2>
  <p id="statusMsg">Complete the activity below to update your output and send marks to RISE automatically.</p>
  <div class="btn-row">
    <button id="verifyBtn" type="button" onclick="verifyTask(15)">Test Partial Progress (15/25)</button>
    <button id="completeBtn" type="button" onclick="verifyTask(25)">Complete Full Lab (25/25)</button>
  </div>
  <div id="finalScore" class="score-box" data-rise-score="0">Score: 0 / 25 Marks</div>
</div>`,
  css: `body {
  margin: 0;
  padding: 24px;
  font-family: system-ui, -apple-system, sans-serif;
  background: #f5f2eb;
  color: #062d27;
}
.lab-shell {
  max-width: 540px;
  margin: 0 auto;
  background: #ffffff;
  border: 2px solid #064e3b;
  border-radius: 18px;
  padding: 22px;
  box-shadow: 0 10px 24px rgba(6, 45, 39, 0.08);
}
.tag {
  display: inline-block;
  font-size: 11px;
  font-weight: 800;
  background: #e8efe5;
  color: #064e3b;
  padding: 4px 10px;
  border-radius: 999px;
}
.btn-row { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0; }
button {
  background: #062d27;
  color: #c6f36b;
  border: none;
  padding: 10px 15px;
  border-radius: 999px;
  font-weight: 700;
  cursor: pointer;
}
.score-box {
  margin-top: 10px;
  padding: 10px 14px;
  border-radius: 12px;
  background: #f0fdf4;
  border: 1px solid #10b981;
  font-weight: 800;
  color: #065f46;
}`,
  js: `function verifyTask(pts) {
  const scoreEl = document.getElementById('finalScore');
  const msg = document.getElementById('statusMsg');
  scoreEl.setAttribute('data-rise-score', String(pts));
  scoreEl.textContent = 'Score: ' + pts + ' / 25 Marks';
  msg.textContent = pts >= 25
    ? '✓ Full lab completed and marks saved on RISE!'
    : 'Progress saved (' + pts + '/25 marks). Complete all steps for 25/25!';
  if (typeof window.riseReportScore === 'function') {
    window.riseReportScore(pts, 25, msg.textContent);
  }
}`
};

export function getCodeMirrorMode(_subject, tabKey = '') {
  if (tabKey === 'css') return 'css';
  if (tabKey === 'js') return 'javascript';
  return 'xml';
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
 * Initialize Simple 1-Screen Create / Upload HTML Lab Builder.
 */
export function initCreateWizard({
  getUserProfile,
  getActiveUid,
  podiumBadgesState,
  createMedalSvgUri,
  compressImageFile,
  onPublishLab,
  showToast
}) {
  const modalOverlay = document.getElementById('labModalOverlay');
  const formEl = document.getElementById('formAddLab');
  const tasksBuilder = document.getElementById('labTasksBuilder');
  if (!modalOverlay || !formEl) return null;

  let singleBadgeBase64 = null;
  let activeFieldStatus = {};
  let uploadedHeadAssets = '';
  let uploadedRawHtml = '';
  let uploadedMarksSource = '';
  let rubricCustomizedManually = false;
  let saveTimer = null;

  const scheduleValidationAndDraft = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveWizardDraft();
      runFullValidation();
    }, 100);
  };

  const cmHtml = createCodeMirrorWrapper(document.getElementById('inputWebStarterHtml'), 'xml', scheduleValidationAndDraft);
  const cmCss = createCodeMirrorWrapper(document.getElementById('inputWebStarterCss'), 'css', scheduleValidationAndDraft);
  const cmJs = createCodeMirrorWrapper(document.getElementById('inputWebStarterJs'), 'javascript', scheduleValidationAndDraft);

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
    row.querySelectorAll('input').forEach(inp => inp.addEventListener('input', () => {
      rubricCustomizedManually = true;
      scheduleValidationAndDraft();
    }));
    row.querySelector('.lab-task-remove-btn').addEventListener('click', () => {
      if (tasksBuilder.children.length <= 1) {
        showToast('At least 1 rubric step is required.');
        return;
      }
      rubricCustomizedManually = true;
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

  function resetBuildersToDefault(targetMax = 25) {
    rubricCustomizedManually = false;
    if (tasksBuilder) {
      tasksBuilder.innerHTML = '';
      const firstHalf = Math.ceil(targetMax * 0.6);
      const secondHalf = Math.max(1, targetMax - firstHalf);
      addTaskRow({ title: 'Run HTML Practical in Live Sandbox', expected: 'Executes cleanly without errors', marks: firstHalf });
      addTaskRow({ title: 'Complete Tasks & Record Score', expected: 'Marks detected or submitted cleanly', marks: secondHalf });
    }
  }
  resetBuildersToDefault(25);

  document.getElementById('btnAddLabTask')?.addEventListener('click', () => {
    rubricCustomizedManually = true;
    addTaskRow({ title: '', expected: '', marks: '' });
    scheduleValidationAndDraft();
  });
  document.getElementById('btnAutoBalanceRubric')?.addEventListener('click', autoBalanceRubricMarks);

  document.getElementById('btnResetCreateWebTemplate')?.addEventListener('click', () => {
    uploadedHeadAssets = '';
    uploadedRawHtml = '';
    uploadedMarksSource = '';
    cmHtml?.setValue(DEFAULT_WEB_STARTER.html);
    cmCss?.setValue(DEFAULT_WEB_STARTER.css);
    cmJs?.setValue(DEFAULT_WEB_STARTER.js);
    scheduleValidationAndDraft();
  });

  document.getElementById('wizAdvancedDetails')?.addEventListener('toggle', (e) => {
    if (e.target.open) {
      cmHtml?.refresh();
      cmCss?.refresh();
      cmJs?.refresh();
    }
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
      content.innerHTML = `<img src="${singleBadgeBase64}" class="badge-preview-img" alt="Custom Badge Preview"><span class="upload-subtext" style="color:#059669;font-weight:700;">✓ Custom Badge Ready</span>`;
      scheduleValidationAndDraft();
    } catch {}
  });

  function applyDetectedResult(detected) {
    if (!detected) return;
    const { fields, fieldStatus } = detected;
    clearAllFieldStatuses();

    const subjEl = document.getElementById('inputLabSubject');
    if (subjEl && fields.subject) {
      subjEl.value = fields.subject;
    }

    document.getElementById('inputLabName').value = fields.title || '';
    document.getElementById('inputLabDesc').value = fields.aim || '';
    const resolvedMarks = fields.maxMarks || 25;
    document.getElementById('inputLabMaxMarks').value = String(resolvedMarks);
    document.getElementById('inputLabDeadline').value = fields.deadline || '';

    uploadedHeadAssets = fields.webFiles?.headAssets || '';
    uploadedRawHtml = fields.webFiles?.rawHtml || '';
    uploadedMarksSource = fields.detectedMarksSource || '';

    const srcHintEl = document.getElementById('wizMarksSourceHint');
    if (srcHintEl) {
      srcHintEl.textContent = uploadedMarksSource
        ? `✓ Detected from HTML: ${uploadedMarksSource}`
        : 'Default 25 Marks (auto-updates if running HTML reports its score)';
    }

    if (fields.webFiles) {
      cmHtml?.setValue(fields.webFiles.html || '');
      cmCss?.setValue(fields.webFiles.css || '');
      cmJs?.setValue(fields.webFiles.js || '');
    }

    if (tasksBuilder) {
      tasksBuilder.innerHTML = '';
      if (fields.tasks && fields.tasks.length > 0) {
        fields.tasks.forEach(t => addTaskRow({
          title: t.title,
          expected: t.expected || '',
          marks: t.marks || ''
        }));
        autoBalanceRubricMarks();
      } else {
        resetBuildersToDefault(resolvedMarks);
      }
    }

    Object.entries(fieldStatus || {}).forEach(([k, st]) => setFieldStatus(k, st));
    runFullValidation();
    saveWizardDraft();
  }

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
      setProgress(94, 'Extracting HTML & marks...');
      const detected = detectLabStructure({
        fileName: file.name,
        ext,
        rawText: unpacked.rawText
      });
      applyDetectedResult(detected);
      showToast(`✓ Loaded "${file.name}" (${detected.fields.maxMarks || 25} Marks)!`);
    },
    onFileCleared: () => {
      uploadedHeadAssets = '';
      uploadedRawHtml = '';
      uploadedMarksSource = '';
      clearAllFieldStatuses();
      showToast('Uploaded HTML file removed.');
    }
  });

  function readWizardStatePayload() {
    const name = document.getElementById('inputLabName').value.trim();
    const organizer = document.getElementById('inputLabOrganizer').value.trim();
    const subject = document.getElementById('inputLabSubject').value.trim() || 'Custom HTML Lab';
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

    const starterWeb = {
      html: cmHtml ? cmHtml.getValue() : '',
      css: cmCss ? cmCss.getValue() : '',
      js: cmJs ? cmJs.getValue() : '',
      headAssets: uploadedHeadAssets || '',
      rawHtml: uploadedRawHtml || ''
    };
    const badgeMode = inputLabBadgeMode?.value || 'podium';

    return {
      labFormat: 'web_live',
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
      starterWeb,
      badgeMode,
      detectedMarksSource: uploadedMarksSource || ''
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
    const errOrg = st.organizer.length < 2 ? 'Creator name is required.' : '';
    const errMarks = (isNaN(st.maxMarks) || st.maxMarks < 5 || st.maxMarks > 100) ? 'Marks must be between 5 and 100.' : '';
    const errDate = (st.deadline && st.deadline < todayIso) ? `Due date cannot be in the past (before ${todayIso}).` : '';
    const errDesc = st.desc.length < 8 ? 'Aim / instructions must be at least 8 characters.' : '';

    setFieldError('inputLabName', errName);
    setFieldError('inputLabOrganizer', errOrg);
    setFieldError('inputLabMaxMarks', errMarks);
    setFieldError('inputLabDeadline', errDate);
    setFieldError('inputLabDesc', errDesc);

    const coreValid = !errName && !errOrg && !errMarks && !errDate && !errDesc;

    const validTasks = st.tasks.filter(t => t.title.length > 0 && t.marks > 0);
    const totalAllocated = st.tasks.reduce((acc, t) => acc + (Number(t.marks) || 0), 0);
    const targetMax = isNaN(st.maxMarks) ? 0 : st.maxMarks;

    let errRubric = '';
    if (st.tasks.some(t => !t.title)) {
      errRubric = 'Every step must have a title.';
    } else if (totalAllocated !== targetMax) {
      errRubric = `Step marks (${totalAllocated}) must equal Max Marks (${targetMax}) — click "Equal Split".`;
    }

    const rubricErrEl = document.getElementById('err_rubricMarks');
    if (rubricErrEl) rubricErrEl.textContent = errRubric;

    const sumBadge = document.getElementById('rubricMarksSummary');
    if (sumBadge) {
      const ok = !errRubric && targetMax >= 5;
      sumBadge.className = `rubric-total-pill ${ok ? 'is-match' : 'is-mismatch'}`;
      sumBadge.textContent = ok
        ? `Allocated: ${totalAllocated} / ${targetMax} Marks ✓`
        : `Allocated: ${totalAllocated} / ${targetMax} Marks`;
    }

    const allValid = coreValid && !errRubric && validTasks.length > 0;

    const mismatches = detectLanguageMismatch({ title: st.name });
    const mismatchBanner = document.getElementById('wizardMismatchBanner');
    const mismatchText = document.getElementById('wizardMismatchText');
    if (mismatchBanner && mismatchText) {
      if (mismatches.length > 0) {
        mismatchText.textContent = mismatches.join(' ');
        mismatchBanner.classList.remove('hidden');
      } else {
        mismatchBanner.classList.add('hidden');
      }
    }

    const hintEl = document.getElementById('wizardValidationHint');
    if (hintEl) {
      if (allValid) {
        hintEl.className = 'wizard-validation-hint';
        hintEl.textContent = 'Ready to Publish & Run ✓';
      } else if (!coreValid) {
        hintEl.className = 'wizard-validation-hint is-err';
        hintEl.textContent = 'Fill Title, Aim & Marks above to publish';
      } else {
        hintEl.className = 'wizard-validation-hint is-err';
        hintEl.textContent = 'Check Rubric Steps under Advanced';
      }
    }

    const pubBtn = document.getElementById('btnPublishLab');
    if (pubBtn) pubBtn.disabled = !allValid;

    return { coreValid, allValid, state: st };
  }

  function saveWizardDraft() {
    try {
      const st = readWizardStatePayload();
      st.fieldStatus = activeFieldStatus;
      localStorage.setItem(WIZARD_DRAFT_KEY, JSON.stringify(st));
      const badge = document.getElementById('wizardDraftStateBadge');
      if (badge) badge.textContent = 'Auto-Saved ✓';
    } catch {}
  }

  function restoreWizardDraftIfAny() {
    try {
      const raw = localStorage.getItem(WIZARD_DRAFT_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return false;
      const hasContent = Boolean((d.name && d.name.trim()) || (d.desc && d.desc.trim()));
      if (!hasContent) return false;

      if (d.subject) {
        const subjEl = document.getElementById('inputLabSubject');
        if (subjEl) subjEl.value = d.subject;
      }
      if (d.name !== undefined) document.getElementById('inputLabName').value = d.name;
      if (d.organizer) document.getElementById('inputLabOrganizer').value = d.organizer;
      if (d.maxMarks) document.getElementById('inputLabMaxMarks').value = d.maxMarks;
      if (d.deadline) document.getElementById('inputLabDeadline').value = d.deadline;
      if (d.desc !== undefined) document.getElementById('inputLabDesc').value = d.desc;

      if (d.starterWeb) {
        uploadedHeadAssets = d.starterWeb.headAssets || '';
        uploadedRawHtml = d.starterWeb.rawHtml || '';
        cmHtml?.setValue(d.starterWeb.html ?? DEFAULT_WEB_STARTER.html);
        cmCss?.setValue(d.starterWeb.css ?? DEFAULT_WEB_STARTER.css);
        cmJs?.setValue(d.starterWeb.js ?? DEFAULT_WEB_STARTER.js);
      }

      if (Array.isArray(d.tasks) && d.tasks.length > 0 && tasksBuilder) {
        tasksBuilder.innerHTML = '';
        d.tasks.forEach(t => addTaskRow(t));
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
      return true;
    } catch {
      return false;
    }
  }

  function resetWizardClean() {
    localStorage.removeItem(WIZARD_DRAFT_KEY);
    clearAllFieldStatuses();
    uploadedHeadAssets = '';
    uploadedRawHtml = '';
    uploadedMarksSource = '';
    rubricCustomizedManually = false;
    formEl.reset();
    document.getElementById('inputLabOrganizer').value = getUserProfile()?.name || '';
    document.getElementById('inputLabSubject').value = 'C++';
    document.getElementById('inputLabMaxMarks').value = '25';
    const srcHintEl = document.getElementById('wizMarksSourceHint');
    if (srcHintEl) srcHintEl.textContent = 'Auto-detected from HTML file (default 25)';
    cmHtml?.setValue(DEFAULT_WEB_STARTER.html);
    cmCss?.setValue(DEFAULT_WEB_STARTER.css);
    cmJs?.setValue(DEFAULT_WEB_STARTER.js);
    resetBuildersToDefault(25);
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
    const advEl = document.getElementById('wizAdvancedDetails');
    if (advEl) advEl.open = false;
    const singleContent = document.getElementById('labSingleBadgeContent');
    if (singleContent) {
      singleContent.innerHTML = '<span class="upload-icon">🖼️</span><span class="upload-text">Upload Custom Badge</span><span class="upload-subtext">PNG / JPG</span>';
    }
    wizDropzoneCtrl?.clearState(false);
  }

  document.getElementById('btnDiscardWizardDraft')?.addEventListener('click', () => {
    if (!confirm('Reset form and clear saved draft?')) return;
    resetWizardClean();
    runFullValidation();
    showToast('Form cleared.');
  });

  // Automatically balance rubric steps when user edits Max Marks unless customized
  document.getElementById('inputLabMaxMarks')?.addEventListener('input', () => {
    if (!rubricCustomizedManually) {
      const m = Math.max(5, Math.min(100, Number(document.getElementById('inputLabMaxMarks').value) || 25));
      resetBuildersToDefault(m);
    }
    if (activeFieldStatus.inputLabMaxMarks === 'check') setFieldStatus('inputLabMaxMarks', '');
    scheduleValidationAndDraft();
  });

  ['inputLabName', 'inputLabOrganizer', 'inputLabDeadline', 'inputLabDesc', 'inputLabAllowedRolls'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', () => {
      if (activeFieldStatus[id] === 'check') setFieldStatus(id, '');
      scheduleValidationAndDraft();
    });
  });

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = runFullValidation();
    if (!val.allValid) {
      showToast('Please check highlighted fields before publishing.');
      return;
    }

    const pubBtn = document.getElementById('btnPublishLab');
    if (pubBtn) { pubBtn.disabled = true; pubBtn.textContent = 'Launching HTML Lab...'; }

    const st = val.state;
    const payload = {
      labFormat: 'web_live',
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
      starterWeb: st.starterWeb,
      detectedMarksSource: st.detectedMarksSource || '',
      createdAt: new Date().toISOString()
    };

    try {
      await onPublishLab(payload);
      resetWizardClean();
    } finally {
      if (pubBtn) { pubBtn.textContent = 'Publish & Launch Lab ✦'; runFullValidation(); }
    }
  });

  function openWizard({ detectedPayload = null, fileSummary = null } = {}) {
    if (detectedPayload) {
      resetWizardClean();
      applyDetectedResult(detectedPayload);
      if (fileSummary) wizDropzoneCtrl?.showFileSummary(fileSummary);
    } else {
      const restored = restoreWizardDraftIfAny();
      if (!restored) {
        resetWizardClean();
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
