// labs.js — Orchestrator for RISE Online Lab Practicals
// Connects UI, upload.js, detector.js, wizard.js, CodeMirror, Pyodide (Python), sql.js (SQL), and Firestore.

import { db, auth } from './firebase-config.js';
import {
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  increment
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';

import { attachDropzoneController } from './upload.js';
import { extractRawContent, detectLabStructure } from './detector.js';
import {
  DEFAULT_WEB_STARTER,
  SUBJECT_STARTERS,
  getCodeMirrorMode,
  formatDeadlineCountdown,
  createCodeMirrorWrapper,
  initCreateWizard
} from './wizard.js';

const STORAGE_KEYS = {
  LABS: 'rise_labs_cache',
  SUBS: 'rise_lab_submissions_cache',
  REQS: 'rise_lab_requests_cache',
  LOCAL_UID: 'rise_local_uid',
  ROLL: 'rise_student_roll',
  THEME: 'rise_labs_theme'
};

const LABS_FIRESTORE_RULES_SNIPPET = `    // ── Online Lab Practicals (Creator -> Peer Collaboration) ──────
    match /labs/{labId} {
      allow read:   if true;
      allow create: if request.auth != null;
      allow update: if request.auth != null;
      allow delete: if request.auth != null && resource.data.creatorUid == request.auth.uid;

      match /requests/{reqUid} {
        allow read:  if true;
        allow write: if request.auth != null;
      }

      match /submissions/{subUid} {
        allow read:  if true;
        allow write: if request.auth != null;
      }
    }`;

const FORMAT_META = {
  web_live: {
    key: 'web_live',
    badge: 'FORMAT 1 · LIVE WEB STUDIO',
    title: '🌐 Live Web Coding Labs (HTML / CSS / JS)',
    desc: 'Separate index.html, styles.css & script.js CodeMirror tabs rendered in a sandboxed iframe.',
    pillClass: 'fmt-pill-web',
    sectionClass: 'sec-web',
    cardClass: 'fmt-card-web',
    addLabel: '+ New Web Studio Lab'
  },
  code_algo: {
    key: 'code_algo',
    badge: 'FORMAT 2 · CODE & TEST CASES',
    title: '💻 Programming & SQL Algorithm Labs',
    desc: 'C, C++, Java, Python (Pyodide) & SQL (sql.js) with Sample Input & Expected Output checks.',
    pillClass: 'fmt-pill-code',
    sectionClass: 'sec-code',
    cardClass: 'fmt-card-code',
    addLabel: '+ New Code & SQL Lab'
  },
  report_viva: {
    key: 'report_viva',
    badge: 'FORMAT 3 · REPORT & VIVA',
    title: '📋 Practical File, Diagram & Viva Labs',
    desc: 'Submit architectural/ER diagrams, written observations, GitHub/PDF links & Viva Q&A.',
    pillClass: 'fmt-pill-report',
    sectionClass: 'sec-report',
    cardClass: 'fmt-card-report',
    addLabel: '+ New Report & Viva Lab'
  }
};

const SEED_LABS = [
  {
    id: 'demo_web_lab_1',
    labFormat: 'web_live',
    name: 'Responsive Campus Profile Card Lab',
    organizer: 'RISE Lab Mentor',
    creatorUid: 'system_demo',
    subject: 'Web Dev',
    desc: 'Build a clean responsive student card using separated HTML, CSS, and JS tabs. Click Run Live Preview to test your layout and JS console.',
    semester: 'all',
    maxMarks: 25,
    deadline: '2026-12-30',
    accessMode: 'open',
    allowedRolls: [],
    approvedUids: [],
    badgeMode: 'podium',
    starterWeb: { ...DEFAULT_WEB_STARTER },
    tasks: [
      { title: 'Semantic HTML Card Structure', expected: 'Badge, heading, paragraph & button', marks: 8 },
      { title: 'Responsive Emerald Styling', expected: 'Rounded border, shadow & contrast text', marks: 8 },
      { title: 'Interactive JS Handler', expected: 'Updates status text & logs console', marks: 9 }
    ],
    createdAt: '2026-12-20T10:00:00.000Z',
    isSeed: true
  },
  {
    id: 'demo_code_lab_1',
    labFormat: 'code_algo',
    name: 'Binary Search & Python Execution Lab',
    organizer: 'Prof. Dept Mentor',
    creatorUid: 'system_demo',
    subject: 'Python',
    desc: 'Selective batch coding practical. Implement Binary Search in Python and execute it live via Pyodide in-browser WebAssembly runtime.',
    semester: 'all',
    maxMarks: 30,
    deadline: '2026-12-31',
    accessMode: 'selective',
    allowedRolls: ['IMCA2401', 'IMCA2402'],
    approvedUids: [],
    badgeMode: 'podium',
    sampleInput: 'arr = [2, 5, 8, 12, 16], target = 8',
    expectedOutput: 'Found at index: 2',
    starterCode: SUBJECT_STARTERS.Python,
    tasks: [
      { title: 'Safe Midpoint Search Logic', expected: 'O(log n) search without off-by-one bugs', marks: 15 },
      { title: 'Verified Live Pyodide Output', expected: 'Matches expected index 2', marks: 15 }
    ],
    createdAt: '2026-12-19T10:00:00.000Z',
    isSeed: true
  },
  {
    id: 'demo_sql_lab_1',
    labFormat: 'code_algo',
    name: 'Student Marks SQLite Query Lab',
    organizer: 'DBMS Mentor',
    creatorUid: 'system_demo',
    subject: 'SQL',
    desc: 'Create a normalized Students table, insert sample student rows, and query high scorers using SQL executed live with sql.js.',
    semester: 'all',
    maxMarks: 25,
    deadline: '2026-12-31',
    accessMode: 'open',
    allowedRolls: [],
    approvedUids: [],
    badgeMode: 'podium',
    sampleInput: 'Students table with 3 rows (Aarav 88, Diya 92, Karan 71)',
    expectedOutput: 'Diya (92), Aarav (88)',
    starterCode: SUBJECT_STARTERS.SQL,
    tasks: [
      { title: 'Create Table & Seed Records', expected: 'Primary key + marks column created', marks: 10 },
      { title: 'SELECT WHERE + ORDER BY Query', expected: 'Runs cleanly via sql.js returning ranked rows', marks: 15 }
    ],
    createdAt: '2026-12-18T12:00:00.000Z',
    isSeed: true
  },
  {
    id: 'demo_report_lab_1',
    labFormat: 'report_viva',
    name: 'Library DBMS ER Diagram & 3NF Report Lab',
    organizer: 'DBMS Lab Coordinator',
    creatorUid: 'system_demo',
    subject: 'System Design / Theory',
    desc: 'Design an Entity-Relationship diagram for a Campus Library system, normalize entities to 3NF, attach your diagram/PDF proof, and answer Viva questions.',
    semester: 'all',
    maxMarks: 20,
    deadline: '2026-12-31',
    accessMode: 'open',
    allowedRolls: [],
    approvedUids: [],
    badgeMode: 'podium',
    proofNote: 'Attach ER Diagram screenshot PNG/JPG or Google Drive PDF link + answer both Viva questions.',
    vivaQuestions: [
      'Why do we resolve Many-to-Many relationships using a junction table (e.g., Issued_Books)?',
      'What transitive dependency must be eliminated to achieve Third Normal Form (3NF)?'
    ],
    tasks: [
      { title: 'Entities & Cardinality Diagram', expected: 'Books, Members, Issues clearly connected', marks: 10 },
      { title: '1NF → 2NF → 3NF Justification', expected: 'Written neatly in Work Summary', marks: 10 }
    ],
    createdAt: '2026-12-17T10:00:00.000Z',
    isSeed: true
  }
];

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[ch]);
}

function safeExternalUrl(raw) {
  const val = String(raw || '').trim();
  if (!val) return '';
  try {
    const u = new URL(val);
    return (u.protocol === 'http:' || u.protocol === 'https:') ? u.href : '';
  } catch {
    return '';
  }
}

function readJsonStore(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonStore(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (err) {
    console.warn('Local cache write skipped:', err);
  }
}

function getLocalUid() {
  let id = localStorage.getItem(STORAGE_KEYS.LOCAL_UID);
  if (!id) {
    id = 'local_' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(STORAGE_KEYS.LOCAL_UID, id);
  }
  return id;
}

function normalizeLabFormat(lab) {
  if (lab?.labFormat && FORMAT_META[lab.labFormat]) return lab.labFormat;
  const subj = String(lab?.subject || '');
  if (subj.startsWith('Web Dev')) return 'web_live';
  if (subj.startsWith('System Design') || subj === 'Other') return 'report_viva';
  return 'code_algo';
}

function createMedalSvgUri(tier) {
  const configs = {
    gold: {
      rim1: '#FFF7CC', rim2: '#F59E0B', rim3: '#92400E',
      face1: '#FEF3C7', face2: '#F59E0B', face3: '#B45309',
      ribbonL: '#065F46', ribbonR: '#047857', text: '#78350F', laurel: '#92400E',
      rank: '1', label: 'GOLD PRIZE', icon: '♛'
    },
    silver: {
      rim1: '#FFFFFF', rim2: '#94A3B8', rim3: '#475569',
      face1: '#F8FAFC', face2: '#CBD5E1', face3: '#64748B',
      ribbonL: '#1E293B', ribbonR: '#334155', text: '#1E293B', laurel: '#475569',
      rank: '2', label: 'SILVER PRIZE', icon: '✦'
    },
    bronze: {
      rim1: '#FFEDD5', rim2: '#D97706', rim3: '#7C2D12',
      face1: '#FED7AA', face2: '#CD7F32', face3: '#9A3412',
      ribbonL: '#064E3B', ribbonR: '#14532D', text: '#431407', laurel: '#7C2D12',
      rank: '3', label: 'BRONZE PRIZE', icon: '★'
    },
    finisher: {
      rim1: '#ECFCCB', rim2: '#84CC16', rim3: '#064E3B',
      face1: '#D9F99D', face2: '#10B981', face3: '#065F46',
      ribbonL: '#064E3B', ribbonR: '#047857', text: '#064E3B', laurel: '#064E3B',
      rank: '★', label: 'LAB MERIT', icon: '✦'
    }
  };
  const c = configs[tier] || configs.gold;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">` +
    `<defs>` +
    `<linearGradient id="rim_${tier}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c.rim1}"/><stop offset="55%" stop-color="${c.rim2}"/><stop offset="100%" stop-color="${c.rim3}"/></linearGradient>` +
    `<radialGradient id="face_${tier}" cx="32%" cy="26%" r="76%"><stop offset="0%" stop-color="${c.face1}"/><stop offset="65%" stop-color="${c.face2}"/><stop offset="100%" stop-color="${c.face3}"/></radialGradient>` +
    `</defs>` +
    `<path d="M36 0 L54 32 L66 32 L48 0 Z" fill="${c.ribbonL}"/>` +
    `<path d="M84 0 L66 32 L54 32 L72 0 Z" fill="${c.ribbonR}"/>` +
    `<rect x="49" y="18" width="22" height="7" rx="3.5" fill="url(#rim_${tier})"/>` +
    `<circle cx="60" cy="68" r="48" fill="url(#rim_${tier})"/>` +
    `<circle cx="60" cy="68" r="41" fill="url(#face_${tier})" stroke="#FFFFFF" stroke-opacity="0.65" stroke-width="1.5"/>` +
    `<circle cx="60" cy="68" r="36" fill="none" stroke="${c.laurel}" stroke-opacity="0.32" stroke-width="1.4" stroke-dasharray="3 3"/>` +
    `<text x="60" y="49" text-anchor="middle" font-size="13" fill="${c.text}">${c.icon}</text>` +
    `<text x="60" y="79" text-anchor="middle" font-family="Georgia,serif" font-weight="900" font-size="31" fill="${c.text}">${c.rank}</text>` +
    `<text x="60" y="93" text-anchor="middle" font-family="Arial,sans-serif" font-weight="800" font-size="7" letter-spacing="1.2" fill="${c.text}">${c.label}</text>` +
    `</svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

function compressImageFile(file, maxDim = 640, cropSquare = false) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        if (cropSquare) {
          const size = Math.min(img.width, img.height, maxDim);
          canvas.width = size;
          canvas.height = size;
          const sx = Math.max(0, (img.width - size) / 2);
          const sy = Math.max(0, (img.height - size) / 2);
          canvas.getContext('2d').drawImage(img, sx, sy, Math.min(img.width, img.height), Math.min(img.width, img.height), 0, 0, size, size);
          resolve(canvas.toDataURL('image/png', 0.9));
        } else {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        }
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function buildWebSandboxDocument(htmlPart, cssPart, jsPart, enableConsoleHook = false) {
  const hook = enableConsoleHook
    ? `<script>
        (function(){
          const oLog = console.log, oErr = console.error;
          console.log = function(){ parent.postMessage({ type: 'rise-lab-console', level: 'log', text: Array.from(arguments).join(' ') }, '*'); oLog.apply(console, arguments); };
          console.error = function(){ parent.postMessage({ type: 'rise-lab-console', level: 'error', text: Array.from(arguments).join(' ') }, '*'); oErr.apply(console, arguments); };
          window.addEventListener('error', function(ev){ parent.postMessage({ type: 'rise-lab-console', level: 'error', text: ev.message }, '*'); });
        })();
      <\/script>`
    : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>${cssPart || ''}</style>
  ${hook}
</head>
<body>
${htmlPart || ''}
<script>
${jsPart || ''}
<\/script>
</body>
</html>`;
}

// Lazy WASM Runtimes for In-Browser Python (Pyodide) and SQL (sql.js)
const runtimeLoadPromises = new Map();
let pyodideInstance = null;
let sqlJsFactory = null;

function loadRuntimeScript(src) {
  if (runtimeLoadPromises.has(src)) return runtimeLoadPromises.get(src);
  const p = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Could not load runtime script: ${src}`));
    document.head.appendChild(script);
  });
  runtimeLoadPromises.set(src, p);
  return p;
}

async function runPythonWithPyodide(code, stdinSample = '') {
  if (!pyodideInstance) {
    await loadRuntimeScript('https://cdn.jsdelivr.net/pyodide/v0.27.4/full/pyodide.js');
    if (typeof window.loadPyodide !== 'function') throw new Error('Pyodide runtime failed to initialize.');
    pyodideInstance = await window.loadPyodide({
      indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.27.4/full/'
    });
  }
  pyodideInstance.globals.set('__rise_user_code', code);
  pyodideInstance.globals.set('__rise_stdin_data', stdinSample || '');
  const pyOut = await pyodideInstance.runPythonAsync(`
import sys, io, traceback
_buf = io.StringIO()
_err = io.StringIO()
_old_out, _old_err, _old_in = sys.stdout, sys.stderr, sys.stdin
sys.stdout = _buf
sys.stderr = _err
sys.stdin = io.StringIO(__rise_stdin_data)
try:
    exec(__rise_user_code, {})
except Exception:
    traceback.print_exc(file=_err)
finally:
    sys.stdout = _old_out
    sys.stderr = _old_err
    sys.stdin = _old_in
(_buf.getvalue(), _err.getvalue())
`);
  const [stdout, stderr] = pyOut.toJs();
  return { stdout: String(stdout || ''), stderr: String(stderr || '') };
}

async function runSqlWithSqlJs(sqlText) {
  if (!sqlJsFactory) {
    await loadRuntimeScript('https://cdn.jsdelivr.net/npm/sql.js@1.14.0/dist/sql-wasm.js');
    if (typeof window.initSqlJs !== 'function') throw new Error('sql.js failed to load.');
    sqlJsFactory = await window.initSqlJs({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/sql.js@1.14.0/dist/${file}`
    });
  }
  const sqliteDb = new sqlJsFactory.Database();
  try {
    const results = sqliteDb.exec(sqlText);
    if (!results || results.length === 0) {
      return '✓ SQL statements executed successfully (0 SELECT result rows returned).';
    }
    return results.map((res, idx) => {
      const cols = res.columns || [];
      const rows = res.values || [];
      const widths = cols.map((c, ci) =>
        Math.max(String(c).length, ...rows.map(r => String(r[ci] ?? 'NULL').length))
      );
      const sep = '+' + widths.map(w => '-'.repeat(w + 2)).join('+') + '+';
      const fmtRow = (vals) => '| ' + vals.map((v, i) => String(v ?? 'NULL').padEnd(widths[i], ' ')).join(' | ') + ' |';
      return [
        results.length > 1 ? `Result Set #${idx + 1}:` : '',
        sep,
        fmtRow(cols),
        sep,
        ...rows.map(fmtRow),
        sep
      ].filter(Boolean).join('\n');
    }).join('\n\n');
  } finally {
    sqliteDb.close();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  // ===== STATE =====
  let cachedProfileSnapshot = {};
  try {
    cachedProfileSnapshot = JSON.parse(localStorage.getItem('rise_cached_profile') || '{}') || {};
  } catch {}

  let currentUser = null;
  let userProfile = {
    uid: getLocalUid(),
    name: cachedProfileSnapshot.studentName || cachedProfileSnapshot.name || localStorage.getItem('studentName') || 'RISE Scholar',
    rollNumber: cachedProfileSnapshot.rollNumber || localStorage.getItem(STORAGE_KEYS.ROLL) || '',
    semester: String(cachedProfileSnapshot.semester || localStorage.getItem('studentSemester') || '1')
  };

  let allLabs = [];
  let remoteLabsLoaded = false;
  let remoteLabs = [];
  let subsByLab = readJsonStore(STORAGE_KEYS.SUBS, {});
  let reqsByLab = readJsonStore(STORAGE_KEYS.REQS, {});

  let filterFormat = 'all';
  let filterAccess = 'all';
  let searchTerm = '';

  let pendingDeepLinkLabId = new URLSearchParams(window.location.search).get('lab') || '';
  let pendingMainDetected = null;
  let pendingMainFileSummary = null;

  let podiumBadgesState = {
    gold: createMedalSvgUri('gold'),
    silver: createMedalSvgUri('silver'),
    bronze: createMedalSvgUri('bronze')
  };

  let activeRequestLabId = null;
  let activeWorkspaceLabId = null;
  let activeWorkspaceScreenshot = '';
  let activeWorkspaceChecked = new Set();

  let activeGradingLabId = null;
  let activeInspectorUid = null;
  let unsubActiveSubs = null;
  let unsubActiveReqs = null;

  // ===== ELEMENTS =====
  const labsSectionsHost = document.getElementById('labsSectionsHost');
  const skeletonEl = document.getElementById('labsLoadingSkeleton');
  const cloudRulesBanner = document.getElementById('cloudRulesBanner');
  const labModalOverlay = document.getElementById('labModalOverlay');
  const labRequestModalOverlay = document.getElementById('labRequestModalOverlay');
  const labWorkspaceOverlay = document.getElementById('labWorkspaceOverlay');
  const labGradingOverlay = document.getElementById('labGradingOverlay');
  const badgeClaimModalOverlay = document.getElementById('badgeClaimModalOverlay');

  const wsLivePreviewFrame = document.getElementById('wsLivePreviewFrame');
  const wsWebConsole = document.getElementById('wsWebConsole');
  const wsCodeConsole = document.getElementById('wsCodeConsole');
  const wsOutputText = document.getElementById('wsOutputText');
  const wsReportNotes = document.getElementById('wsReportNotes');

  // Show loading skeleton initially until remote snapshot or timeout settles
  if (skeletonEl) {
    skeletonEl.classList.remove('hidden');
    setTimeout(() => skeletonEl.classList.add('hidden'), 2500);
  }

  function showToast(msg) {
    const el = document.getElementById('labToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.add('hidden'), 3800);
  }

  // ===== DARK MODE TOGGLE =====
  const themeBtn = document.getElementById('btnThemeToggle');
  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.body.classList.toggle('labs-dark', isDark);
    if (themeBtn) themeBtn.textContent = isDark ? '☀️' : '🌙';
  }
  applyTheme(localStorage.getItem(STORAGE_KEYS.THEME) || 'light');
  themeBtn?.addEventListener('click', () => {
    const next = document.body.classList.contains('labs-dark') ? 'light' : 'dark';
    localStorage.setItem(STORAGE_KEYS.THEME, next);
    applyTheme(next);
  });

  // ===== CLOUD RULES BANNER =====
  let cloudBannerDismissed = false;
  function showCloudRulesNoticeIfNeeded(err) {
    if (cloudBannerDismissed) return;
    const code = err?.code || '';
    if (code === 'permission-denied' || String(err?.message || '').toLowerCase().includes('permission')) {
      cloudRulesBanner?.classList.remove('hidden');
    }
  }

  document.getElementById('btnDismissCloudBanner')?.addEventListener('click', () => {
    cloudBannerDismissed = true;
    cloudRulesBanner?.classList.add('hidden');
  });

  document.getElementById('btnCopyLabsRules')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(LABS_FIRESTORE_RULES_SNIPPET);
      showToast('✓ Copied /labs rules! Paste inside your Firebase Firestore Rules & Publish.');
    } catch {
      window.prompt('Copy these /labs rules into firestore.rules:', LABS_FIRESTORE_RULES_SNIPPET);
    }
  });

  function activeUid() {
    return currentUser?.uid || userProfile.uid;
  }

  function copyLabShareLink(labId) {
    const url = `${window.location.origin}${window.location.pathname}?lab=${encodeURIComponent(labId)}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url)
        .then(() => showToast('✓ Direct Lab invite link copied! Share with classmates.'))
        .catch(() => window.prompt('Share this direct Lab link with peers:', url));
    } else {
      window.prompt('Share this direct Lab link with peers:', url);
    }
  }

  // ===== ACCESS & DATA HELPERS =====
  function isLabCreator(lab) {
    if (!lab) return false;
    return lab.creatorUid === activeUid() || Boolean(lab._localOwner && !lab.isSeed);
  }

  function isRollPreApproved(lab, candidateRoll, candidateName) {
    const allow = Array.isArray(lab.allowedRolls) ? lab.allowedRolls : [];
    if (allow.length === 0) return false;
    const checks = [candidateRoll, userProfile.rollNumber, candidateName, userProfile.name, currentUser?.email]
      .filter(Boolean)
      .map(s => String(s).trim().toLowerCase());
    return allow.some(entry => {
      const token = String(entry).trim().toLowerCase();
      return token && checks.includes(token);
    });
  }

  function getUserAccessState(lab) {
    if (isLabCreator(lab)) return 'creator';
    if ((lab.accessMode || 'open') !== 'selective') return 'approved';
    const uid = activeUid();
    if (Array.isArray(lab.approvedUids) && lab.approvedUids.includes(uid)) return 'approved';
    if (isRollPreApproved(lab)) return 'approved';
    const req = (reqsByLab[lab.id] || {})[uid];
    if (req) {
      if (req.status === 'approved') return 'approved';
      if (req.status === 'pending') return 'pending';
      if (req.status === 'rejected') return 'rejected';
    }
    return 'locked';
  }

  function getLabSubmissions(labId) {
    const map = subsByLab[labId] || {};
    return Object.values(map).sort((a, b) => new Date(b.submittedAt || 0) - new Date(a.submittedAt || 0));
  }

  function getLabRequests(labId) {
    const map = reqsByLab[labId] || {};
    return Object.values(map).sort((a, b) => new Date(b.requestedAt || 0) - new Date(a.requestedAt || 0));
  }

  function getGradedRanking(labId) {
    return getLabSubmissions(labId)
      .filter(s => s.status === 'graded')
      .sort((a, b) => {
        if ((b.score || 0) !== (a.score || 0)) return (b.score || 0) - (a.score || 0);
        return new Date(a.submittedAt || 0) - new Date(b.submittedAt || 0);
      });
  }

  // ===== AUTO-SYNC GRADED POINTS TO LOGGED-IN STUDENT PROFILE =====
  async function syncPendingStudentPoints(labList) {
    if (!currentUser) return;
    const uid = currentUser.uid;
    let totalToAdd = 0;
    const syncedUpdates = [];

    for (const lab of labList) {
      const sub = (subsByLab[lab.id] || {})[uid];
      if (!sub || sub.status !== 'graded') continue;
      const awarded = Number(sub.awardedDeltaPoints || 0);
      const alreadySynced = Number(sub.studentSyncedPoints || 0);
      if (awarded > alreadySynced) {
        totalToAdd += (awarded - alreadySynced);
        syncedUpdates.push({ labId: lab.id, sub, targetSynced: awarded });
      }
    }

    if (totalToAdd > 0) {
      try {
        await updateDoc(doc(db, 'users', uid), { quizPoints: increment(totalToAdd) });
        for (const item of syncedUpdates) {
          item.sub.studentSyncedPoints = item.targetSynced;
          subsByLab[item.labId][uid] = item.sub;
          await setDoc(doc(db, 'labs', item.labId, 'submissions', uid), { studentSyncedPoints: item.targetSynced }, { merge: true });
        }
        writeJsonStore(STORAGE_KEYS.SUBS, subsByLab);
        showToast(`🎉 +${totalToAdd} graded Lab points synced to your RISE profile!`);
      } catch (err) {
        console.warn('Student points sync deferred:', err);
      }
    }
  }

  // ===== MODAL HELPERS =====
  function closeAllModals() {
    [labModalOverlay, labRequestModalOverlay, labWorkspaceOverlay, labGradingOverlay, badgeClaimModalOverlay].forEach(m => {
      if (m) m.classList.remove('active');
    });
    if (unsubActiveSubs) { unsubActiveSubs(); unsubActiveSubs = null; }
    if (unsubActiveReqs) { unsubActiveReqs(); unsubActiveReqs = null; }
  }

  [labModalOverlay, labRequestModalOverlay, labWorkspaceOverlay, labGradingOverlay].forEach(overlay => {
    if (!overlay) return;
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeAllModals();
    });
  });

  document.getElementById('btnCloseCreateLab')?.addEventListener('click', closeAllModals);
  document.getElementById('btnCloseRequestModal')?.addEventListener('click', closeAllModals);
  document.getElementById('btnCloseWorkspace')?.addEventListener('click', closeAllModals);
  document.getElementById('btnCloseGradingModal')?.addEventListener('click', closeAllModals);
  document.getElementById('btnCloseBadgeModal')?.addEventListener('click', () => {
    badgeClaimModalOverlay?.classList.remove('active');
  });

  // ===== RENDER LAB CARD & STATS (Shared between Live Grid & Wizard Step 4 Preview) =====
  function computeCardProgress(lab, mySub, uid) {
    const totalTasks = Math.max(1, (lab.tasks || []).length);
    if (mySub) {
      if (mySub.status === 'graded') {
        const pct = Math.min(100, Math.round(((mySub.score || 0) / Math.max(1, Number(lab.maxMarks) || 25)) * 100));
        return { pct: 100, label: `Completed · Scored ${mySub.score}/${lab.maxMarks} (${pct}%)` };
      }
      if (mySub.status === 'submitted') {
        return { pct: 100, label: `Submitted Online · Pending Review` };
      }
    }
    const draft = lab.isPreview ? null : readJsonStore(`rise_lab_draft_${lab.id}_${uid}`, null);
    const doneSteps = mySub ? (mySub.checkedTasks || []).length : (draft?.checked?.length || 0);
    const pct = Math.min(100, Math.round((doneSteps / totalTasks) * 100));
    return { pct, label: `Progress: ${doneSteps}/${totalTasks} steps (${pct}%)` };
  }

  function renderLabCardHtml(lab, metaOverride = null) {
    const fmt = normalizeLabFormat(lab);
    const meta = metaOverride || FORMAT_META[fmt] || FORMAT_META.web_live;
    const uid = activeUid();
    const isCreator = lab.isPreview ? false : isLabCreator(lab);
    const accessState = lab.isPreview ? (lab.accessMode === 'selective' ? 'locked' : 'approved') : getUserAccessState(lab);
    const isSelective = lab.accessMode === 'selective';
    const subs = lab.isPreview ? [] : getLabSubmissions(lab.id);
    const reqs = lab.isPreview ? [] : getLabRequests(lab.id);
    const pendingReqCount = reqs.filter(r => r.status === 'pending').length;
    const mySub = lab.isPreview ? null : (subsByLab[lab.id] || {})[uid];

    const semLabel = !lab.semester || lab.semester === 'all' ? 'All Sem' : `Sem ${escapeHtml(lab.semester)}`;
    const cd = formatDeadlineCountdown(lab.deadline);
    const prog = computeCardProgress(lab, mySub, uid);

    let statusStripHtml = '';
    if (mySub) {
      if (mySub.status === 'graded') {
        statusStripHtml = `<div class="lab-user-status-strip status-graded"><span>✓ Graded: ${mySub.score}/${lab.maxMarks} Marks</span><span>View Score ↗</span></div>`;
      } else if (mySub.status === 'revision') {
        statusStripHtml = `<div class="lab-user-status-strip status-revision"><span>↺ Revision Requested</span><span>Edit &amp; Resubmit</span></div>`;
      } else {
        statusStripHtml = `<div class="lab-user-status-strip status-submitted"><span>📝 Submitted Online</span><span>Waiting Review</span></div>`;
      }
    } else if (!isCreator && isSelective && !lab.isPreview) {
      if (accessState === 'approved') {
        statusStripHtml = `<div class="lab-user-status-strip status-approved"><span>✓ Approved Seat</span><span>Open &amp; Solve</span></div>`;
      } else if (accessState === 'pending') {
        statusStripHtml = `<div class="lab-user-status-strip status-pending"><span>⏳ Join Request Pending</span><span>Creator Review</span></div>`;
      } else if (accessState === 'rejected') {
        statusStripHtml = `<div class="lab-user-status-strip status-revision"><span>✕ Request Declined</span><span>Re-apply with Roll No.</span></div>`;
      }
    }

    let primaryBtnHtml = '';
    if (accessState === 'creator' || accessState === 'approved') {
      const label = mySub ? 'Open My Submission →' : (isCreator ? 'Preview Workspace →' : 'Join & Solve →');
      primaryBtnHtml = `<button type="button" class="lab-btn-primary" data-open-ws="${escapeHtml(lab.id)}">${label}</button>`;
    } else if (accessState === 'pending') {
      primaryBtnHtml = `<button type="button" class="lab-btn-primary is-waiting" disabled>⏳ Approval Pending</button>`;
    } else {
      primaryBtnHtml = `<button type="button" class="lab-btn-primary is-request" data-req-lab="${escapeHtml(lab.id)}">🔒 Request Seat</button>`;
    }

    const manageBtnHtml = isCreator
      ? `<button type="button" class="lab-btn-manage" data-manage-lab="${escapeHtml(lab.id)}">Manage &amp; Score (${subs.length}${pendingReqCount ? ` · ${pendingReqCount} req` : ''})</button>`
      : `<button type="button" class="lab-btn-secondary" data-board-lab="${escapeHtml(lab.id)}">🏆 Ranks</button>`;

    const shareBtnHtml = `<button type="button" class="lab-btn-icon" data-share-lab="${escapeHtml(lab.id)}" title="Copy Invite Link">🔗</button>`;
    const deleteBtnHtml = (isCreator && !lab.isSeed)
      ? `<button type="button" class="lab-btn-icon is-danger" data-del-lab="${escapeHtml(lab.id)}" title="Delete Lab">🗑</button>`
      : '';

    const initials = String(lab.organizer || 'R').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
    const extraCount = fmt === 'report_viva' ? `${(lab.vivaQuestions || []).length}Q` : `${(lab.tasks || []).length}`;
    const extraLabel = fmt === 'report_viva' ? 'Viva' : 'Steps';

    return `
      <div class="event-card lab-card ${meta.cardClass}">
        <div class="ec-header">
          <div class="lab-card-badges">
            <span class="lab-access-pill ${isSelective ? 'is-selective' : 'is-open'}">
              ${isSelective ? '🔒 Selective' : '🌐 Open'}
            </span>
            <span class="lab-subject-pill">${escapeHtml(lab.subject || 'Practical')}</span>
          </div>
          <span class="lab-countdown-pill ${cd.cls}">${escapeHtml(cd.text)}</span>
        </div>

        <h3 class="ec-title">${escapeHtml(lab.name)}</h3>
        <p class="ec-desc">${escapeHtml(lab.desc)}</p>

        <div class="lab-meta-grid">
          <span class="lab-meta-item"><span>Marks</span><strong>${Number(lab.maxMarks) || 25}</strong></span>
          <span class="lab-meta-item"><span>${extraLabel}</span><strong>${extraCount}</strong></span>
          <span class="lab-meta-item"><span>Peers</span><strong>${subs.length}</strong></span>
          <span class="lab-meta-item"><span>Batch</span><strong>${semLabel}</strong></span>
        </div>

        <div class="lab-card-progress-wrap">
          <div class="lab-card-progress-top">
            <span>${escapeHtml(prog.label)}</span>
            <span>${prog.pct}%</span>
          </div>
          <div class="lab-card-progress-track">
            <div class="lab-card-progress-fill" style="width:${prog.pct}%;"></div>
          </div>
        </div>

        ${statusStripHtml}

        <div class="ec-footer" style="margin-top:6px;">
          <div class="ec-org">
            <div class="ec-org-av" style="background:#062D27; color:#c6f36b;">${escapeHtml(initials)}</div>
            <span class="ec-org-name">${escapeHtml(lab.organizer || 'Mentor')}${isCreator ? ' · Creator (You)' : ''}</span>
          </div>
        </div>

        <div class="lab-card-actions">
          ${primaryBtnHtml}
          ${manageBtnHtml}
          ${shareBtnHtml}
          ${deleteBtnHtml}
        </div>
      </div>
    `;
  }

  function updateHeroStats() {
    const uid = activeUid();
    const total = allLabs.length;
    const openCount = allLabs.filter(l => (l.accessMode || 'open') === 'open').length;
    let completed = 0;
    let myScoreSum = 0;

    for (const lab of allLabs) {
      const sub = (subsByLab[lab.id] || {})[uid];
      if (!sub) continue;
      if (sub.status === 'submitted' || sub.status === 'graded') completed += 1;
      if (sub.status === 'graded') myScoreSum += (Number(sub.score) || 0);
    }

    const setStat = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
    setStat('statTotalLabs', total);
    setStat('statOpenLabs', openCount);
    setStat('statCompletedLabs', completed);
    setStat('statMyScore', myScoreSum);
  }

  // ===== INITIALIZE 4-STEP WIZARD =====
  const wizardCtrl = initCreateWizard({
    getUserProfile: () => userProfile,
    getActiveUid: () => activeUid(),
    podiumBadgesState,
    createMedalSvgUri,
    compressImageFile,
    renderPreviewCardHtml: (previewLab) => renderLabCardHtml(previewLab),
    showToast,
    onPublishLab: async (newLabPayload) => {
      let createdId = 'local_lab_' + Date.now();
      let syncedRemote = false;
      try {
        const ref = await addDoc(collection(db, 'labs'), newLabPayload);
        createdId = ref.id;
        syncedRemote = true;
      } catch (err) {
        console.warn('Firestore labs write fallback:', err);
        showCloudRulesNoticeIfNeeded(err);
      }

      const cachedLab = { id: createdId, ...newLabPayload, _localOwner: true };
      const existingCache = readJsonStore(STORAGE_KEYS.LABS, []);
      writeJsonStore(STORAGE_KEYS.LABS, [cachedLab, ...existingCache.filter(l => l.id !== createdId)]);

      if (!syncedRemote) mergeAllLabs();
      closeAllModals();
      showToast(syncedRemote ? '✓ Published live for all campus peers!' : '✓ Saved locally (publish Firestore rules for cross-account sync).');
    }
  });

  // ===== MAIN PAGE DROPZONE INTEGRATION =====
  attachDropzoneController({
    zoneEl: document.getElementById('mainUploadDropzone'),
    inputEl: document.getElementById('mainUploadInput'),
    fileCardEl: document.getElementById('mainUploadFileCard'),
    fileNameEl: document.getElementById('mainUploadFileName'),
    fileSizeEl: document.getElementById('mainUploadFileSize'),
    statusEl: document.getElementById('mainUploadStatus'),
    progressFillEl: document.getElementById('mainUploadProgress'),
    progressTextEl: document.getElementById('mainUploadProgressText'),
    errorEl: document.getElementById('mainUploadError'),
    removeBtnEl: document.getElementById('btnRemoveMainUpload'),
    onFileProcessed: async ({ file, ext, arrayBuffer, textContent, setProgress }) => {
      const unpacked = await extractRawContent({
        file,
        ext,
        arrayBuffer,
        textContent,
        onProgress: setProgress
      });
      setProgress(95, 'Extracting lab fields...');
      pendingMainDetected = detectLabStructure({
        fileName: file.name,
        ext,
        rawText: unpacked.rawText,
        files: unpacked.files
      });
      pendingMainFileSummary = { name: file.name, size: file.size, status: 'Detected ✓' };
      document.getElementById('btnOpenWizardWithUpload')?.classList.remove('hidden');
      showToast(`✓ Detected ${pendingMainDetected.fields.format === 'web_live' ? 'Web Studio' : pendingMainDetected.fields.format === 'code_algo' ? 'Code & Test Cases' : 'Report & Viva'} from ${file.name}!`);
      wizardCtrl?.openWizard({
        detectedPayload: pendingMainDetected,
        fileSummary: pendingMainFileSummary
      });
    },
    onFileCleared: () => {
      pendingMainDetected = null;
      pendingMainFileSummary = null;
      document.getElementById('btnOpenWizardWithUpload')?.classList.add('hidden');
    }
  });

  document.getElementById('btnOpenWizardWithUpload')?.addEventListener('click', () => {
    if (!pendingMainDetected) return;
    wizardCtrl?.openWizard({
      detectedPayload: pendingMainDetected,
      fileSummary: pendingMainFileSummary
    });
  });

  document.getElementById('btnHeroCreateLab')?.addEventListener('click', () => wizardCtrl?.openWizard());
  document.getElementById('btnHeroJumpUpload')?.addEventListener('click', () => {
    document.getElementById('mainUploadDropzone')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    document.getElementById('mainUploadInput')?.click();
  });

  // ===== FILTER & FORMAT SHOWCASE LISTENERS =====
  function setFormatFilter(fmtKey) {
    filterFormat = fmtKey || 'all';
    document.getElementById('btnShowAllFormats')?.classList.toggle('active', filterFormat === 'all');
    document.querySelectorAll('#labsFormatFilterBar [data-format]').forEach(t => {
      t.classList.toggle('active', t.dataset.format === filterFormat);
    });
    renderLabs();
  }

  document.getElementById('btnShowAllFormats')?.addEventListener('click', () => setFormatFilter('all'));

  document.querySelectorAll('#labsFormatFilterBar [data-format]').forEach(card => {
    card.addEventListener('click', (e) => {
      const createBtn = e.target.closest('[data-create-format]');
      if (createBtn) {
        e.stopPropagation();
        wizardCtrl?.openWizard({ preselectedFormat: createBtn.dataset.createFormat });
        return;
      }
      setFormatFilter(filterFormat === card.dataset.format ? 'all' : card.dataset.format);
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setFormatFilter(filterFormat === card.dataset.format ? 'all' : card.dataset.format);
      }
    });
  });

  document.querySelectorAll('#labsAccessFilterBar .lab-subj-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('#labsAccessFilterBar .lab-subj-pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      filterAccess = pill.dataset.access || 'all';
      renderLabs();
    });
  });

  document.getElementById('labCardSearchInput')?.addEventListener('input', (e) => {
    searchTerm = e.target.value.trim().toLowerCase();
    renderLabs();
  });

  // ===== MERGE & RENDER LABS =====
  function mergeAllLabs() {
    const localLabs = readJsonStore(STORAGE_KEYS.LABS, []);
    const map = new Map();
    if (!remoteLabsLoaded || remoteLabs.length === 0) {
      SEED_LABS.forEach(l => map.set(l.id, l));
    }
    remoteLabs.forEach(l => map.set(l.id, l));
    localLabs.forEach(l => {
      if (!map.has(l.id)) map.set(l.id, l);
    });
    allLabs = Array.from(map.values())
      .map(l => ({ ...l, labFormat: normalizeLabFormat(l) }))
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

    if (skeletonEl && remoteLabsLoaded) skeletonEl.classList.add('hidden');
    renderLabs();
    handleDeepLinkIfPending();
  }

  function handleDeepLinkIfPending() {
    if (!pendingDeepLinkLabId) return;
    const found = allLabs.find(l => l.id === pendingDeepLinkLabId);
    if (!found) return;
    pendingDeepLinkLabId = '';
    try { window.history.replaceState({}, '', window.location.pathname); } catch {}
    const state = getUserAccessState(found);
    if (state === 'creator' || state === 'approved') openWorkspaceModal(found.id);
    else if (state === 'pending') showToast(`Access request for "${found.name}" is pending creator approval.`);
    else openRequestAccessModal(found.id);
  }

  function renderLabs() {
    if (!labsSectionsHost) return;
    const uid = activeUid();
    updateHeroStats();

    const webCount = allLabs.filter(l => l.labFormat === 'web_live').length;
    const codeCount = allLabs.filter(l => l.labFormat === 'code_algo').length;
    const repCount = allLabs.filter(l => l.labFormat === 'report_viva').length;

    const setEl = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
    setEl('countFormatAll', allLabs.length);
    setEl('countFormatWeb', webCount);
    setEl('countFormatCode', codeCount);
    setEl('countFormatReport', repCount);

    const applySecondaryFilters = (lab) => {
      if (filterAccess === 'open' && (lab.accessMode || 'open') !== 'open') return false;
      if (filterAccess === 'selective' && lab.accessMode !== 'selective') return false;
      if (filterAccess === 'created' && !isLabCreator(lab)) return false;
      if (filterAccess === 'joined' && !((subsByLab[lab.id] || {})[uid])) return false;
      if (searchTerm) {
        const hay = `${lab.name} ${lab.organizer} ${lab.subject} ${lab.desc} ${(lab.allowedRolls || []).join(' ')}`.toLowerCase();
        if (!hay.includes(searchTerm)) return false;
      }
      return true;
    };

    const formatOrder = filterFormat === 'all' ? ['web_live', 'code_algo', 'report_viva'] : [filterFormat];

    labsSectionsHost.innerHTML = formatOrder.map(fmtKey => {
      const meta = FORMAT_META[fmtKey];
      const labsInFmt = allLabs.filter(l => l.labFormat === fmtKey && applySecondaryFilters(l));
      const cardsHtml = labsInFmt.map(lab => renderLabCardHtml(lab, meta)).join('');
      const createTileHtml = `
        <div class="lab-card-create-slot" data-sec-create="${fmtKey}" role="button" tabindex="0">
          <div class="add-icon-wrap">+</div>
          <strong>${escapeHtml(meta.addLabel)}</strong>
          <span>${labsInFmt.length === 0 ? 'No matching labs yet — click to create in this format.' : meta.desc}</span>
        </div>
      `;

      return `
        <section class="lab-format-section ${meta.sectionClass}">
          <div class="lfs-header">
            <div>
              <div class="lfs-title-row">
                <span class="fmt-pill ${meta.pillClass}">${meta.badge}</span>
                <h2>${meta.title}</h2>
              </div>
              <p class="lfs-sub">${meta.desc}</p>
            </div>
            <button type="button" class="lfs-add-btn" data-sec-create="${fmtKey}">${meta.addLabel}</button>
          </div>
          <div class="lab-section-grid">${cardsHtml}${createTileHtml}</div>
        </section>
      `;
    }).join('');

    labsSectionsHost.querySelectorAll('[data-sec-create]').forEach(btn => {
      btn.addEventListener('click', () => wizardCtrl?.openWizard({ preselectedFormat: btn.dataset.secCreate }));
      if (btn.classList.contains('lab-card-create-slot')) {
        btn.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            wizardCtrl?.openWizard({ preselectedFormat: btn.dataset.secCreate });
          }
        });
      }
    });
    labsSectionsHost.querySelectorAll('[data-open-ws]').forEach(btn => btn.addEventListener('click', () => openWorkspaceModal(btn.dataset.openWs)));
    labsSectionsHost.querySelectorAll('[data-req-lab]').forEach(btn => btn.addEventListener('click', () => openRequestAccessModal(btn.dataset.reqLab)));
    labsSectionsHost.querySelectorAll('[data-manage-lab]').forEach(btn => btn.addEventListener('click', () => openGradingModal(btn.dataset.manageLab, 'submissions')));
    labsSectionsHost.querySelectorAll('[data-board-lab]').forEach(btn => btn.addEventListener('click', () => openGradingModal(btn.dataset.boardLab, 'scoreboard')));
    labsSectionsHost.querySelectorAll('[data-share-lab]').forEach(btn => btn.addEventListener('click', () => copyLabShareLink(btn.dataset.shareLab)));
    labsSectionsHost.querySelectorAll('[data-del-lab]').forEach(btn => btn.addEventListener('click', () => handleDeleteLab(btn.dataset.delLab)));
  }

  async function handleDeleteLab(labId) {
    const lab = allLabs.find(l => l.id === labId);
    if (!lab || !confirm(`Delete lab "${lab.name}"?`)) return;
    try { await deleteDoc(doc(db, 'labs', labId)); } catch (err) { console.warn('Delete note:', err); }
    const existingCache = readJsonStore(STORAGE_KEYS.LABS, []);
    writeJsonStore(STORAGE_KEYS.LABS, existingCache.filter(l => l.id !== labId));
    remoteLabs = remoteLabs.filter(l => l.id !== labId);
    mergeAllLabs();
    showToast('Lab removed.');
  }

  // ===== SELECTIVE REQUEST ACCESS =====
  function openRequestAccessModal(labId) {
    const lab = allLabs.find(l => l.id === labId);
    if (!lab) return;
    activeRequestLabId = labId;
    document.getElementById('reqLabTitleLabel').textContent =
      `Selective Lab: "${lab.name}". Send your Roll No. to request creator approval${lab.allowedRolls?.length ? ' (or auto-enter if pre-approved)' : ''}.`;
    document.getElementById('reqStudentName').value = userProfile.name || '';
    document.getElementById('reqStudentRoll').value = userProfile.rollNumber || '';
    document.getElementById('reqStudentSem').value = String(userProfile.semester || '1');
    document.getElementById('reqNote').value = '';
    labRequestModalOverlay?.classList.add('active');
  }

  document.getElementById('formRequestLabAccess')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const lab = allLabs.find(l => l.id === activeRequestLabId);
    if (!lab) return;
    const uid = activeUid();
    const name = document.getElementById('reqStudentName').value.trim();
    const rollNumber = document.getElementById('reqStudentRoll').value.trim();
    const semester = document.getElementById('reqStudentSem').value;
    const note = document.getElementById('reqNote').value.trim();

    if (rollNumber) { userProfile.rollNumber = rollNumber; localStorage.setItem(STORAGE_KEYS.ROLL, rollNumber); }
    if (name) { userProfile.name = name; localStorage.setItem('studentName', name); }

    const autoApproved = isRollPreApproved(lab, rollNumber, name);
    const reqObj = { uid, name, rollNumber, semester, note, status: autoApproved ? 'approved' : 'pending', requestedAt: new Date().toISOString() };

    if (!reqsByLab[lab.id]) reqsByLab[lab.id] = {};
    reqsByLab[lab.id][uid] = reqObj;
    writeJsonStore(STORAGE_KEYS.REQS, reqsByLab);

    try {
      await setDoc(doc(db, 'labs', lab.id, 'requests', uid), reqObj, { merge: true });
      if (autoApproved) {
        const nextApproved = Array.from(new Set([...(lab.approvedUids || []), uid]));
        await updateDoc(doc(db, 'labs', lab.id), { approvedUids: nextApproved });
        lab.approvedUids = nextApproved;
      }
    } catch (err) { showCloudRulesNoticeIfNeeded(err); }

    closeAllModals();
    renderLabs();
    if (autoApproved) {
      showToast('✓ Pre-approved roll matched! Entering lab workspace...');
      openWorkspaceModal(lab.id);
    } else {
      showToast('✓ Join request sent to creator! Wait for approval.');
    }
  });

  // ===== SPACIOUS WORKSPACE STUDIO WITH CODEMIRROR + PYODIDE + SQL.JS =====
  let wsDraftTimer = null;
  function saveWorkspaceDraft() {
    if (!activeWorkspaceLabId) return;
    clearTimeout(wsDraftTimer);
    wsDraftTimer = setTimeout(() => {
      const key = `rise_lab_draft_${activeWorkspaceLabId}_${activeUid()}`;
      const draft = {
        webHtml: wsCmHtml?.getValue() || '',
        webCss: wsCmCss?.getValue() || '',
        webJs: wsCmJs?.getValue() || '',
        code: wsCmCode?.getValue() || '',
        outputText: wsOutputText?.value || '',
        reportNotes: wsReportNotes?.value || '',
        vivaAnswers: collectVivaAnswersFromUi(),
        repoLink: document.getElementById('wsRepoLink')?.value || '',
        checked: Array.from(activeWorkspaceChecked),
        screenshot: activeWorkspaceScreenshot || ''
      };
      writeJsonStore(key, draft);
      const badge = document.getElementById('wsDraftStatus');
      if (badge) badge.textContent = 'Draft saved ✓';
    }, 100);
  }

  const wsCmHtml = createCodeMirrorWrapper(document.getElementById('wsWebHtmlEditor'), 'xml', saveWorkspaceDraft);
  const wsCmCss = createCodeMirrorWrapper(document.getElementById('wsWebCssEditor'), 'css', saveWorkspaceDraft);
  const wsCmJs = createCodeMirrorWrapper(document.getElementById('wsWebJsEditor'), 'javascript', saveWorkspaceDraft);
  const wsCmCode = createCodeMirrorWrapper(document.getElementById('wsCodeEditor'), 'text/x-python', saveWorkspaceDraft);

  window.addEventListener('message', (event) => {
    if (!wsLivePreviewFrame || event.source !== wsLivePreviewFrame.contentWindow) return;
    if (event.data && event.data.type === 'rise-lab-console' && wsWebConsole) {
      wsWebConsole.classList.remove('hidden');
      const prefix = event.data.level === 'error' ? '[Error] ' : '> ';
      wsWebConsole.textContent += (wsWebConsole.textContent ? '\n' : '') + prefix + event.data.text;
    }
  });

  function collectVivaAnswersFromUi() {
    return Array.from(document.querySelectorAll('#wsVivaAnswersList [data-viva-idx]')).map(ta => ({
      question: ta.dataset.vivaQ || '',
      answer: ta.value || ''
    }));
  }

  function renderWorkspaceTasks(lab) {
    const list = document.getElementById('wsTasksList');
    const prog = document.getElementById('wsTaskProgress');
    const tasks = lab.tasks || [];
    if (!list) return;

    list.innerHTML = tasks.map((t, idx) => {
      const done = activeWorkspaceChecked.has(idx);
      const marksChip = t.marks ? ` <small style="color:#059669;">(${t.marks}m)</small>` : '';
      return `
        <label class="lab-ws-task-check ${done ? 'is-done' : ''}">
          <input type="checkbox" data-ws-task="${idx}" ${done ? 'checked' : ''}>
          <div>
            <span class="lab-ws-task-title">${escapeHtml(t.title)}${marksChip}</span>
            ${t.expected ? `<span class="lab-ws-task-expected">Criteria: ${escapeHtml(t.expected)}</span>` : ''}
          </div>
        </label>
      `;
    }).join('');

    if (prog) prog.textContent = `${activeWorkspaceChecked.size} / ${tasks.length} done`;

    list.querySelectorAll('[data-ws-task]').forEach(cb => {
      cb.addEventListener('change', () => {
        const idx = Number(cb.dataset.wsTask);
        if (cb.checked) activeWorkspaceChecked.add(idx);
        else activeWorkspaceChecked.delete(idx);
        cb.closest('.lab-ws-task-check')?.classList.toggle('is-done', cb.checked);
        if (prog) prog.textContent = `${activeWorkspaceChecked.size} / ${tasks.length} done`;
        saveWorkspaceDraft();
        renderLabs();
      });
    });
  }

  function renderScreenshotPreview(dataUri) {
    const wrap = document.getElementById('wsScreenshotPreview');
    const clearBtn = document.getElementById('btnClearWsScreenshot');
    if (!wrap) return;
    if (dataUri) {
      wrap.innerHTML = `<img src="${dataUri}" alt="Practical Output Proof">`;
      wrap.classList.remove('hidden');
      clearBtn?.classList.remove('hidden');
    } else {
      wrap.innerHTML = '';
      wrap.classList.add('hidden');
      clearBtn?.classList.add('hidden');
    }
  }

  function runWebSandboxPreview() {
    if (!wsLivePreviewFrame) return;
    if (wsWebConsole) wsWebConsole.textContent = '';
    const html = wsCmHtml?.getValue() || '';
    const css = wsCmCss?.getValue() || '';
    const js = wsCmJs?.getValue() || '';
    wsLivePreviewFrame.srcdoc = buildWebSandboxDocument(html, css, js, true);
    if (wsWebConsole) {
      wsWebConsole.textContent = '✓ Live HTML + CSS + JS preview rendered in sandbox.';
      wsWebConsole.classList.remove('hidden');
    }
  }

  function updateWorkspaceRuntimeInfo(subject) {
    const s = String(subject || '');
    const badgeEl = document.getElementById('wsRuntimeEngineBadge');
    const runBtn = document.getElementById('btnRunCodeCheck');
    const noticeEl = document.getElementById('wsCompilerBackendNotice');

    if (s === 'Python') {
      if (badgeEl) badgeEl.textContent = '🐍 Pyodide Python WASM';
      if (runBtn) runBtn.textContent = '▶ Run Python (Pyodide)';
      noticeEl?.classList.add('hidden');
    } else if (s === 'SQL' || s === 'DBMS / SQL') {
      if (badgeEl) badgeEl.textContent = '🗄️ sql.js SQLite Engine';
      if (runBtn) runBtn.textContent = '▶ Execute SQL (sql.js)';
      noticeEl?.classList.add('hidden');
    } else {
      if (badgeEl) badgeEl.textContent = '⚙ Compiled Language';
      if (runBtn) runBtn.textContent = '✓ Check Syntax Structure';
      if (noticeEl) {
        noticeEl.innerHTML =
          `<strong>Compiler Backend Required for ${escapeHtml(s)}:</strong> Static browser pages cannot natively compile and run <code>C / C++ / Java</code> binaries safely without a server sandbox, so RISE never fakes output. To enable one-click compilation, connect a backend endpoint wrapping <strong>Judge0 CE</strong>, <strong>Piston</strong>, or a containerized <code>gcc/g++/javac</code> API (store any API keys strictly on the backend, never in client JS).`;
        noticeEl.classList.remove('hidden');
      }
    }
  }

  function openWorkspaceModal(labId) {
    const lab = allLabs.find(l => l.id === labId);
    if (!lab) return;
    const accState = getUserAccessState(lab);
    if (accState === 'locked' || accState === 'rejected' || accState === 'pending') {
      showToast('Selective Lab — submit request & get creator approval first.');
      return;
    }

    activeWorkspaceLabId = labId;
    const fmt = lab.labFormat;
    const meta = FORMAT_META[fmt] || FORMAT_META.web_live;
    const uid = activeUid();
    const mySub = (subsByLab[labId] || {})[uid];
    const draft = readJsonStore(`rise_lab_draft_${labId}_${uid}`, null);

    document.getElementById('wsLabTitle').textContent = lab.name;
    document.getElementById('wsLabMeta').textContent =
      `Created by ${lab.organizer || 'Mentor'} · Subject: ${lab.subject} · Max ${lab.maxMarks} Marks${lab.deadline ? ` · Due ${lab.deadline}` : ''}`;
    document.getElementById('wsLabDesc').textContent = lab.desc || '';

    document.getElementById('wsBadgesRow').innerHTML = `
      <span class="fmt-pill ${meta.pillClass}">${meta.badge}</span>
      <span class="lab-access-pill ${lab.accessMode === 'selective' ? 'is-selective' : 'is-open'}">
        ${lab.accessMode === 'selective' ? '🔒 Selective Lab' : '🌐 Open Lab'}
      </span>
      <span class="lab-subject-pill">${escapeHtml(lab.subject)}</span>
    `;

    document.getElementById('btnWsShareLink').onclick = () => copyLabShareLink(lab.id);

    const banner = document.getElementById('wsStatusBanner');
    if (banner) {
      banner.className = 'lab-status-banner';
      if (!mySub) {
        banner.classList.add('hidden');
        banner.innerHTML = '';
      } else if (mySub.status === 'graded') {
        banner.classList.add('status-graded');
        banner.innerHTML = `
          <div><strong>✓ Graded: ${mySub.score} / ${lab.maxMarks} Marks</strong>${mySub.feedback ? ` · Feedback: "${escapeHtml(mySub.feedback)}"` : ''}</div>
          <button type="button" class="lab-btn-manage" id="btnWsClaimBadge">🏅 View &amp; Claim Medal</button>
        `;
        document.getElementById('btnWsClaimBadge')?.addEventListener('click', () => openBadgeClaimModalForLab(lab, mySub));
      } else if (mySub.status === 'revision') {
        banner.classList.add('status-revision');
        banner.innerHTML = `<div><strong>↺ Revision Requested</strong>${mySub.feedback ? ` · Feedback: "${escapeHtml(mySub.feedback)}"` : ''}</div>`;
      } else {
        banner.classList.add('status-submitted');
        banner.innerHTML = `<div><strong>📝 Submitted Online</strong> · You can edit &amp; resubmit anytime until graded.</div>`;
      }
    }

    const testCasePanel = document.getElementById('wsTestCasePanel');
    const proofGuidePanel = document.getElementById('wsProofGuidePanel');
    if (fmt === 'code_algo' && (lab.sampleInput || lab.expectedOutput)) {
      testCasePanel?.classList.remove('hidden');
      document.getElementById('wsSampleInputText').textContent = lab.sampleInput || '(None specified)';
      document.getElementById('wsExpectedOutputText').textContent = lab.expectedOutput || '(See description)';
    } else {
      testCasePanel?.classList.add('hidden');
    }

    if (fmt === 'report_viva' && lab.proofNote) {
      proofGuidePanel?.classList.remove('hidden');
      document.getElementById('wsProofGuideText').textContent = lab.proofNote;
    } else {
      proofGuidePanel?.classList.add('hidden');
    }

    document.getElementById('wsFormat1Wrap')?.classList.toggle('hidden', fmt !== 'web_live');
    document.getElementById('wsFormat2Wrap')?.classList.toggle('hidden', fmt !== 'code_algo');
    document.getElementById('wsFormat3Wrap')?.classList.toggle('hidden', fmt !== 'report_viva');

    if (fmt === 'web_live') {
      const sw = lab.starterWeb || DEFAULT_WEB_STARTER;
      wsCmHtml?.setValue(mySub?.webFiles?.html ?? draft?.webHtml ?? sw.html ?? '');
      wsCmCss?.setValue(mySub?.webFiles?.css ?? draft?.webCss ?? sw.css ?? '');
      wsCmJs?.setValue(mySub?.webFiles?.js ?? draft?.webJs ?? sw.js ?? '');
      runWebSandboxPreview();
      wsCmHtml?.refresh();
      wsCmCss?.refresh();
      wsCmJs?.refresh();
    } else if (fmt === 'code_algo') {
      document.getElementById('wsCodeLangLabel').textContent = `${lab.subject || 'Code'} Editor`;
      wsCmCode?.setMode(getCodeMirrorMode(lab.subject));
      wsCmCode?.setValue(mySub?.code ?? draft?.code ?? lab.starterCode ?? SUBJECT_STARTERS[lab.subject] ?? '');
      if (wsOutputText) wsOutputText.value = mySub?.outputText ?? draft?.outputText ?? '';
      wsCodeConsole?.classList.add('hidden');
      updateWorkspaceRuntimeInfo(lab.subject);
      wsCmCode?.refresh();
    } else {
      const questions = (lab.vivaQuestions && lab.vivaQuestions.length)
        ? lab.vivaQuestions
        : ['Summarize the key takeaway of this practical.'];
      const prevViva = mySub?.vivaAnswers || draft?.vivaAnswers || [];
      const vivaHost = document.getElementById('wsVivaAnswersList');
      if (vivaHost) {
        vivaHost.innerHTML = questions.map((q, i) => `
          <div class="lab-viva-card">
            <label>Q${i + 1}: ${escapeHtml(q)}</label>
            <textarea rows="2" data-viva-idx="${i}" data-viva-q="${escapeHtml(q)}" placeholder="Type your Viva answer...">${escapeHtml(prevViva[i]?.answer || '')}</textarea>
          </div>
        `).join('');
        vivaHost.querySelectorAll('textarea').forEach(ta => ta.addEventListener('input', saveWorkspaceDraft));
      }
      if (wsReportNotes) wsReportNotes.value = mySub?.reportNotes ?? mySub?.outputText ?? draft?.reportNotes ?? '';
    }

    activeWorkspaceChecked = new Set((mySub?.checkedTasks ?? draft?.checked ?? []).map(Number));
    activeWorkspaceScreenshot = mySub?.screenshotBase64 ?? draft?.screenshot ?? '';
    renderWorkspaceTasks(lab);
    renderScreenshotPreview(activeWorkspaceScreenshot);
    document.getElementById('wsRepoLink').value = mySub?.repoLink ?? draft?.repoLink ?? '';
    document.getElementById('wsSubmitName').value = mySub?.studentName || (userProfile.name && userProfile.name !== 'RISE Scholar' ? userProfile.name : '') || userProfile.name || '';
    document.getElementById('wsSubmitRoll').value = mySub?.rollNumber || userProfile.rollNumber || '';
    document.getElementById('wsDraftStatus').textContent = mySub ? 'Loaded Submission' : 'Draft Ready';

    labWorkspaceOverlay?.classList.add('active');
    if (fmt === 'web_live') {
      wsCmHtml?.refresh();
      wsCmCss?.refresh();
      wsCmJs?.refresh();
    } else if (fmt === 'code_algo') {
      wsCmCode?.refresh();
    }
    subscribeToLabSubcollections(labId);
  }

  document.querySelectorAll('#wsWebCodeTabs .lab-wtab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#wsWebCodeTabs .lab-wtab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const target = tab.dataset.wtab;
      document.getElementById('wsWebHtmlHost')?.classList.toggle('hidden', target !== 'html');
      document.getElementById('wsWebCssHost')?.classList.toggle('hidden', target !== 'css');
      document.getElementById('wsWebJsHost')?.classList.toggle('hidden', target !== 'js');
      if (target === 'html') wsCmHtml?.refresh();
      if (target === 'css') wsCmCss?.refresh();
      if (target === 'js') wsCmJs?.refresh();
    });
  });

  [wsOutputText, wsReportNotes, document.getElementById('wsRepoLink')].forEach(el => {
    el?.addEventListener('input', saveWorkspaceDraft);
  });

  document.getElementById('btnResetWebStarter')?.addEventListener('click', () => {
    const lab = allLabs.find(l => l.id === activeWorkspaceLabId);
    if (!lab || !confirm('Reset HTML, CSS & JS back to starter template?')) return;
    const sw = lab.starterWeb || DEFAULT_WEB_STARTER;
    wsCmHtml?.setValue(sw.html || '');
    wsCmCss?.setValue(sw.css || '');
    wsCmJs?.setValue(sw.js || '');
    runWebSandboxPreview();
    saveWorkspaceDraft();
  });

  document.getElementById('btnResetCodeStarter')?.addEventListener('click', () => {
    const lab = allLabs.find(l => l.id === activeWorkspaceLabId);
    if (!lab || !confirm('Reset code back to starter template?')) return;
    wsCmCode?.setValue(lab.starterCode || SUBJECT_STARTERS[lab.subject] || '');
    saveWorkspaceDraft();
  });

  document.getElementById('btnTogglePreviewHeight')?.addEventListener('click', () => {
    wsLivePreviewFrame?.classList.toggle('expanded');
  });

  document.getElementById('btnRunWebSandbox')?.addEventListener('click', runWebSandboxPreview);

  function checkBalancedBrackets(code) {
    const stack = [];
    const pairs = { ')': '(', '}': '{', ']': '[' };
    for (const ch of code) {
      if (ch === '(' || ch === '{' || ch === '[') stack.push(ch);
      else if (pairs[ch] && stack.pop() !== pairs[ch]) return false;
    }
    return stack.length === 0;
  }

  document.getElementById('btnRunCodeCheck')?.addEventListener('click', async () => {
    const lab = allLabs.find(l => l.id === activeWorkspaceLabId);
    if (!lab || !wsCodeConsole) return;
    const code = wsCmCode?.getValue() || '';
    const subj = String(lab.subject || '');
    const runBtn = document.getElementById('btnRunCodeCheck');

    if (subj === 'Python') {
      wsCodeConsole.classList.remove('hidden');
      wsCodeConsole.textContent = '🐍 Loading Pyodide Python WASM runtime (first run only)...';
      if (runBtn) runBtn.disabled = true;
      try {
        const res = await runPythonWithPyodide(code, lab.sampleInput || '');
        const out = [
          res.stdout ? res.stdout.trimEnd() : '',
          res.stderr ? `[Python Error]\n${res.stderr.trimEnd()}` : ''
        ].filter(Boolean).join('\n') || '✓ Python script ran cleanly (no stdout output).';
        wsCodeConsole.textContent = out;
        if (wsOutputText && !res.stderr && res.stdout) {
          wsOutputText.value = res.stdout.trimEnd();
          saveWorkspaceDraft();
        }
      } catch (err) {
        wsCodeConsole.textContent = `Pyodide Error: ${err?.message || err}`;
      } finally {
        if (runBtn) runBtn.disabled = false;
      }
      return;
    }

    if (subj === 'SQL' || subj === 'DBMS / SQL') {
      wsCodeConsole.classList.remove('hidden');
      wsCodeConsole.textContent = '🗄️ Loading sql.js SQLite WASM engine...';
      if (runBtn) runBtn.disabled = true;
      try {
        const tableOut = await runSqlWithSqlJs(code);
        wsCodeConsole.textContent = tableOut;
        if (wsOutputText && !tableOut.startsWith('SQL Error')) {
          wsOutputText.value = tableOut;
          saveWorkspaceDraft();
        }
      } catch (err) {
        wsCodeConsole.textContent = `SQL Error: ${err?.message || err}`;
      } finally {
        if (runBtn) runBtn.disabled = false;
      }
      return;
    }

    // C, C++, Java — honest syntax check only, ZERO fake execution output
    const lines = code.split('\n').filter(l => l.trim().length > 0).length;
    const balanced = checkBalancedBrackets(code);
    const hasEntry = /(main\s*\(|class\s+\w+)/i.test(code);
    wsCodeConsole.textContent = [
      `[Static Syntax Check · ${subj}]`,
      `• Non-empty lines: ${lines}`,
      `• Bracket / Brace Check: ${balanced ? '✓ Balanced' : '⚠ Unmatched brackets/braces detected'}`,
      `• Entry Structure: ${hasEntry ? '✓ main() / class detected' : 'ℹ No main() detected yet'}`,
      `• Execution Note: Local compiler runtime requires a server backend (see notice above). Paste your real compiler output below before submitting.`
    ].join('\n');
    wsCodeConsole.classList.remove('hidden');
  });

  document.getElementById('wsScreenshotInput')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      activeWorkspaceScreenshot = await compressImageFile(file, 760, false);
      renderScreenshotPreview(activeWorkspaceScreenshot);
      saveWorkspaceDraft();
    } catch { showToast('Could not read image file.'); }
  });

  document.getElementById('btnClearWsScreenshot')?.addEventListener('click', () => {
    activeWorkspaceScreenshot = '';
    const inp = document.getElementById('wsScreenshotInput');
    if (inp) inp.value = '';
    renderScreenshotPreview('');
    saveWorkspaceDraft();
  });

  document.getElementById('btnSubmitLabOnline')?.addEventListener('click', async () => {
    const lab = allLabs.find(l => l.id === activeWorkspaceLabId);
    if (!lab) return;
    const uid = activeUid();
    const fmt = lab.labFormat;
    const studentName = document.getElementById('wsSubmitName').value.trim();
    const rollNumber = document.getElementById('wsSubmitRoll').value.trim();
    const rawRepo = document.getElementById('wsRepoLink').value.trim();
    const repoLink = rawRepo ? safeExternalUrl(rawRepo) : '';

    if (!studentName || !rollNumber) {
      showToast('Enter your Full Name and Roll No. in the bottom bar.');
      return;
    }
    if (rawRepo && !repoLink) {
      showToast('Please provide a valid https:// or http:// link.');
      return;
    }

    let payloadFields = {};
    if (fmt === 'web_live') {
      const html = wsCmHtml?.getValue() || '';
      const css = wsCmCss?.getValue() || '';
      const js = wsCmJs?.getValue() || '';
      if (!html.trim() && !css.trim() && !repoLink && !activeWorkspaceScreenshot) {
        showToast('Write HTML/CSS/JS code or attach proof before submitting.');
        return;
      }
      payloadFields = { webFiles: { html, css, js }, code: buildWebSandboxDocument(html, css, js, false), outputText: 'Live HTML/CSS/JS Web Practical' };
    } else if (fmt === 'code_algo') {
      const code = wsCmCode?.getValue() || '';
      const outputText = wsOutputText?.value.trim() || '';
      if (!code.trim() && !repoLink && !activeWorkspaceScreenshot) {
        showToast('Write your program/SQL code or attach proof first.');
        return;
      }
      payloadFields = { code, outputText };
    } else {
      const vivaAnswers = collectVivaAnswersFromUi();
      const reportNotes = wsReportNotes?.value.trim() || '';
      if (!reportNotes && !repoLink && !activeWorkspaceScreenshot && vivaAnswers.every(v => !v.answer.trim())) {
        showToast('Answer the Viva questions, write summary notes, or attach proof before submitting.');
        return;
      }
      payloadFields = { vivaAnswers, reportNotes, outputText: reportNotes };
    }

    userProfile.name = studentName;
    userProfile.rollNumber = rollNumber;
    localStorage.setItem('studentName', studentName);
    localStorage.setItem(STORAGE_KEYS.ROLL, rollNumber);

    const prevSub = (subsByLab[lab.id] || {})[uid] || {};
    const submissionObj = {
      uid,
      labFormat: fmt,
      studentName,
      rollNumber,
      semester: userProfile.semester,
      ...payloadFields,
      repoLink,
      screenshotBase64: activeWorkspaceScreenshot || '',
      checkedTasks: Array.from(activeWorkspaceChecked),
      status: 'submitted',
      score: prevSub.score ?? null,
      maxMarks: lab.maxMarks,
      feedback: prevSub.feedback || '',
      awardedDeltaPoints: prevSub.awardedDeltaPoints || 0,
      studentSyncedPoints: prevSub.studentSyncedPoints || 0,
      submittedAt: new Date().toISOString()
    };

    const btn = document.getElementById('btnSubmitLabOnline');
    if (btn) { btn.disabled = true; btn.textContent = 'Submitting Online...'; }

    if (!subsByLab[lab.id]) subsByLab[lab.id] = {};
    subsByLab[lab.id][uid] = submissionObj;
    writeJsonStore(STORAGE_KEYS.SUBS, subsByLab);

    try {
      await setDoc(doc(db, 'labs', lab.id, 'submissions', uid), submissionObj, { merge: true });
    } catch (err) {
      showCloudRulesNoticeIfNeeded(err);
    }

    if (btn) { btn.disabled = false; btn.textContent = 'Submit Practical Online ✦'; }
    renderLabs();
    openWorkspaceModal(lab.id);
    showToast('✓ Practical submitted online! Creator can review & score it.');
  });

  // ===== CREATOR REVIEW, REQUESTS & SCOREBOARD =====
  function switchGradingTab(tabName) {
    document.querySelectorAll('#gmTabsBar .lab-gm-tab').forEach(btn => btn.classList.toggle('active', btn.dataset.gmtab === tabName));
    document.getElementById('gmPaneSubmissions')?.classList.toggle('hidden', tabName !== 'submissions');
    document.getElementById('gmPaneRequests')?.classList.toggle('hidden', tabName !== 'requests');
    document.getElementById('gmPaneScoreboard')?.classList.toggle('hidden', tabName !== 'scoreboard');
  }

  document.querySelectorAll('#gmTabsBar .lab-gm-tab').forEach(btn => btn.addEventListener('click', () => switchGradingTab(btn.dataset.gmtab)));

  function openGradingModal(labId, initialTab = 'submissions') {
    const lab = allLabs.find(l => l.id === labId);
    if (!lab) return;
    activeGradingLabId = labId;
    activeInspectorUid = null;
    const isCreator = isLabCreator(lab);
    const meta = FORMAT_META[lab.labFormat] || FORMAT_META.web_live;

    document.getElementById('gmFormatBadgeRow').innerHTML = `<span class="fmt-pill ${meta.pillClass}">${meta.badge}</span>`;
    document.getElementById('gmLabTitle').textContent = lab.name;
    document.getElementById('gmLabMeta').textContent =
      `${lab.subject} · Max ${lab.maxMarks} Marks · ${lab.accessMode === 'selective' ? 'Selective Access' : 'Open Access'}`;
    document.getElementById('btnGmShareLink').onclick = () => copyLabShareLink(lab.id);

    document.querySelector('#gmTabsBar [data-gmtab="submissions"]')?.classList.toggle('hidden', !isCreator);
    document.querySelector('#gmTabsBar [data-gmtab="requests"]')?.classList.toggle('hidden', !isCreator);

    switchGradingTab(isCreator ? initialTab : 'scoreboard');
    renderGradingModalContents(lab);
    labGradingOverlay?.classList.add('active');
    subscribeToLabSubcollections(labId);
  }

  function renderGradingModalContents(lab) {
    const subs = getLabSubmissions(lab.id);
    const reqs = getLabRequests(lab.id);
    const ranked = getGradedRanking(lab.id);

    document.getElementById('gmSubCount').textContent = String(subs.length);
    document.getElementById('gmReqCount').textContent = String(reqs.filter(r => r.status === 'pending').length);
    document.getElementById('gmRankCount').textContent = String(ranked.length);

    if (isLabCreator(lab)) {
      renderSubmissionsTab(lab, subs);
      renderRequestsTab(lab, reqs);
    }
    renderScoreboardTab(lab, ranked);
  }

  function renderSubmissionsTab(lab, subs) {
    const listEl = document.getElementById('gmSubmissionsList');
    const inspEl = document.getElementById('gmSubmissionInspector');
    if (!listEl || !inspEl) return;

    if (subs.length === 0) {
      listEl.innerHTML = `<div class="lab-empty-inspector">No peer submissions yet.</div>`;
      inspEl.innerHTML = `<div class="lab-empty-inspector">Share your lab link with classmates. Submissions appear here for scoring.</div>`;
      return;
    }

    if (!activeInspectorUid || !subs.some(s => s.uid === activeInspectorUid)) activeInspectorUid = subs[0].uid;

    listEl.innerHTML = subs.map(s => {
      const chipCls = s.status === 'graded' ? 'is-graded' : s.status === 'revision' ? 'is-revision' : 'is-pending';
      const chipTxt = s.status === 'graded' ? `${s.score}/${lab.maxMarks}` : s.status === 'revision' ? 'Revision' : 'Pending';
      return `
        <button type="button" class="lab-sub-row-btn ${s.uid === activeInspectorUid ? 'active' : ''}" data-select-sub="${escapeHtml(s.uid)}">
          <div class="lab-sub-row-top">
            <span>${escapeHtml(s.studentName || 'Student')}</span>
            <span class="lab-score-chip ${chipCls}">${chipTxt}</span>
          </div>
          <div class="lab-sub-row-meta">Roll: ${escapeHtml(s.rollNumber || '-')} · Sem ${escapeHtml(s.semester || '-')}</div>
        </button>
      `;
    }).join('');

    listEl.querySelectorAll('[data-select-sub]').forEach(btn => {
      btn.addEventListener('click', () => { activeInspectorUid = btn.dataset.selectSub; renderSubmissionsTab(lab, subs); });
    });

    const sub = subs.find(s => s.uid === activeInspectorUid);
    if (!sub) return;

    const fmt = sub.labFormat || lab.labFormat;
    const maxM = Number(lab.maxMarks) || 25;
    const initScore = sub.score !== null && sub.score !== undefined ? sub.score : Math.round(maxM * 0.85);
    const repoHref = safeExternalUrl(sub.repoLink);

    let formatSpecificHtml = '';
    if (fmt === 'web_live') {
      const wf = sub.webFiles || {};
      const srcPreview = wf.html || wf.css || wf.js ? `<!-- HTML -->\n${wf.html || ''}\n\n/* CSS */\n${wf.css || ''}\n\n// JS\n${wf.js || ''}` : (sub.code || '');
      formatSpecificHtml = `
        <div style="margin:8px 0;"><button type="button" class="lab-run-btn" id="btnInspPreviewWeb">▶ Run Submitted Web Live Preview</button></div>
        <iframe id="inspWebFrame" class="lab-preview-iframe hidden" sandbox="allow-scripts" title="Student Web Preview" style="margin-bottom:8px;"></iframe>
        <pre class="lab-insp-code">${escapeHtml(srcPreview || '(Empty code)')}</pre>
      `;
    } else if (fmt === 'code_algo') {
      formatSpecificHtml = `
        <pre class="lab-insp-code">${escapeHtml(sub.code || '(No code submitted)')}</pre>
        ${sub.outputText ? `<div style="margin-bottom:10px;"><strong style="font-size:0.78rem;">Student Output:</strong><div style="background:var(--surface);border:1px solid var(--border);padding:8px 10px;border-radius:10px;font-size:0.8rem;margin-top:4px;white-space:pre-wrap;">${escapeHtml(sub.outputText)}</div></div>` : ''}
      `;
    } else {
      const vivaHtml = (sub.vivaAnswers || []).map((v, idx) => `
        <div class="lab-viva-card" style="margin-bottom:6px;">
          <strong style="font-size:0.79rem;">Q${idx + 1}: ${escapeHtml(v.question)}</strong>
          <div style="font-size:0.81rem;margin-top:4px;white-space:pre-wrap;">${escapeHtml(v.answer || '(No answer)')}</div>
        </div>
      `).join('');
      formatSpecificHtml = `
        ${vivaHtml ? `<div style="margin:8px 0;">${vivaHtml}</div>` : ''}
        <div style="margin-bottom:10px;"><strong style="font-size:0.78rem;">Report / Summary:</strong><div style="background:var(--surface);border:1px solid var(--border);padding:10px;border-radius:10px;font-size:0.82rem;margin-top:4px;white-space:pre-wrap;">${escapeHtml(sub.reportNotes || sub.outputText || '(No written summary)')}</div></div>
      `;
    }

    inspEl.innerHTML = `
      <div>
        <h3 style="margin:0;">${escapeHtml(sub.studentName)} <small style="font-weight:600;color:var(--text-secondary);">(${escapeHtml(sub.rollNumber || 'No Roll')})</small></h3>
        <div style="font-size:0.78rem;color:var(--text-secondary);margin-top:3px;">Steps done: ${(sub.checkedTasks || []).length}/${(lab.tasks || []).length} · Submitted: ${new Date(sub.submittedAt).toLocaleString()}</div>
      </div>

      ${formatSpecificHtml}
      ${repoHref ? `<div style="margin-bottom:10px;font-size:0.82rem;">🔗 Attachment Link: <a href="${escapeHtml(repoHref)}" target="_blank" rel="noopener noreferrer" style="font-weight:700;">${escapeHtml(repoHref)}</a></div>` : ''}
      ${sub.screenshotBase64 ? `<div style="margin-bottom:10px;"><strong style="font-size:0.78rem;">Attached Screenshot:</strong><img src="${sub.screenshotBase64}" alt="Submission Screenshot" style="display:block;max-width:100%;max-height:220px;border-radius:10px;border:1px solid var(--border);margin-top:5px;"></div>` : ''}

      <form id="formGradeSubmission" class="lab-grade-box event-form">
        <div class="lab-form-row-2">
          <div class="form-group">
            <label for="gradeScoreInput">Score (0 – ${maxM} Marks)</label>
            <input type="number" id="gradeScoreInput" min="0" max="${maxM}" step="1" value="${initScore}" required>
          </div>
          <div class="form-group">
            <label for="gradeVerdictSelect">Verdict</label>
            <select id="gradeVerdictSelect">
              <option value="graded" ${sub.status !== 'revision' ? 'selected' : ''}>✓ Graded (Approved)</option>
              <option value="revision" ${sub.status === 'revision' ? 'selected' : ''}>↺ Request Revision</option>
            </select>
          </div>
        </div>
        <div class="lab-grade-presets">
          <button type="button" class="lab-preset-btn" data-preset="${maxM}">Full (${maxM})</button>
          <button type="button" class="lab-preset-btn" data-preset="${Math.round(maxM * 0.85)}">85% (${Math.round(maxM * 0.85)})</button>
          <button type="button" class="lab-preset-btn" data-preset="${Math.round(maxM * 0.7)}">70% (${Math.round(maxM * 0.7)})</button>
          <button type="button" class="lab-preset-btn" data-preset="${Math.round(maxM * 0.5)}">50% (${Math.round(maxM * 0.5)})</button>
        </div>
        <div class="form-group">
          <label for="gradeFeedbackInput">Mentor Feedback</label>
          <textarea id="gradeFeedbackInput" rows="2" placeholder="Praise good work or note corrections...">${escapeHtml(sub.feedback || '')}</textarea>
        </div>
        <button type="submit" class="btn-submit-event" style="margin-top:2px;">Save Score &amp; Update Scoreboard ✓</button>
      </form>
    `;

    inspEl.querySelector('#btnInspPreviewWeb')?.addEventListener('click', () => {
      const frame = inspEl.querySelector('#inspWebFrame');
      if (frame) {
        const wf = sub.webFiles;
        frame.srcdoc = wf ? buildWebSandboxDocument(wf.html, wf.css, wf.js, false) : (sub.code || '');
        frame.classList.remove('hidden');
      }
    });

    inspEl.querySelectorAll('[data-preset]').forEach(pBtn => {
      pBtn.addEventListener('click', () => {
        const inp = inspEl.querySelector('#gradeScoreInput');
        if (inp) inp.value = pBtn.dataset.preset;
      });
    });

    inspEl.querySelector('#formGradeSubmission')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const scoreVal = Math.min(maxM, Math.max(0, Number(inspEl.querySelector('#gradeScoreInput').value) || 0));
      const verdict = inspEl.querySelector('#gradeVerdictSelect').value;
      const feedback = inspEl.querySelector('#gradeFeedbackInput').value.trim();
      const nextAwarded = verdict === 'graded' ? Math.max(1, Math.round(scoreVal)) : 0;

      const updatedSub = { ...sub, score: scoreVal, status: verdict, feedback, awardedDeltaPoints: nextAwarded, gradedAt: new Date().toISOString() };
      if (!subsByLab[lab.id]) subsByLab[lab.id] = {};
      subsByLab[lab.id][sub.uid] = updatedSub;
      writeJsonStore(STORAGE_KEYS.SUBS, subsByLab);

      try {
        await setDoc(doc(db, 'labs', lab.id, 'submissions', sub.uid), updatedSub, { merge: true });
        await syncPendingStudentPoints([lab]);
      } catch (err) { showCloudRulesNoticeIfNeeded(err); }

      renderLabs();
      renderGradingModalContents(lab);
      showToast(`✓ Saved score (${scoreVal}/${maxM}) for ${sub.studentName}!`);
    });
  }

  function renderRequestsTab(lab, reqs) {
    const chipsEl = document.getElementById('gmWhitelistChips');
    const listEl = document.getElementById('gmRequestsList');
    if (chipsEl) {
      const rolls = lab.allowedRolls || [];
      chipsEl.innerHTML = rolls.length === 0
        ? `<span style="font-size:0.78rem;color:var(--text-secondary);">No pre-approved roll numbers yet. Approve requests below or add one above.</span>`
        : rolls.map(r => `<span class="lab-whitelist-chip">✓ ${escapeHtml(r)}</span>`).join('');
    }

    const addBtn = document.getElementById('btnGmQuickApproveRoll');
    if (addBtn) {
      addBtn.onclick = async () => {
        const inp = document.getElementById('gmQuickAddRollInput');
        const val = inp?.value.trim();
        if (!val) return;
        const nextRolls = Array.from(new Set([...(lab.allowedRolls || []), val]));
        lab.allowedRolls = nextRolls;
        try { await updateDoc(doc(db, 'labs', lab.id), { allowedRolls: nextRolls }); } catch (err) { showCloudRulesNoticeIfNeeded(err); }
        const existingCache = readJsonStore(STORAGE_KEYS.LABS, []);
        writeJsonStore(STORAGE_KEYS.LABS, existingCache.map(l => l.id === lab.id ? { ...l, allowedRolls: nextRolls } : l));
        if (inp) inp.value = '';
        renderRequestsTab(lab, reqs);
        renderLabs();
        showToast(`✓ Added "${val}" to pre-approved list.`);
      };
    }

    if (!listEl) return;
    if (reqs.length === 0) {
      listEl.innerHTML = `<div class="lab-empty-inspector">No peer join requests yet.</div>`;
      return;
    }

    listEl.innerHTML = reqs.map(r => {
      const pillClass = r.status === 'approved' ? 'is-graded' : r.status === 'rejected' ? 'is-revision' : 'is-pending';
      return `
        <div class="lab-request-card">
          <div>
            <strong>${escapeHtml(r.name)}</strong>
            <span class="lab-score-chip ${pillClass}" style="margin-left:6px;">${escapeHtml(r.status.toUpperCase())}</span>
            <div style="font-size:0.78rem;color:var(--text-secondary);margin-top:3px;">
              Roll: ${escapeHtml(r.rollNumber || '-')} · Sem ${escapeHtml(r.semester || '-')}
              ${r.note ? ` · "${escapeHtml(r.note)}"` : ''}
            </div>
          </div>
          <div class="lab-req-actions">
            ${r.status !== 'approved' ? `<button type="button" class="lab-approve-btn" data-req-act="approved" data-req-uid="${escapeHtml(r.uid)}">✓ Approve</button>` : ''}
            ${r.status !== 'rejected' ? `<button type="button" class="lab-reject-btn" data-req-act="rejected" data-req-uid="${escapeHtml(r.uid)}">✕ Reject</button>` : ''}
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('[data-req-act]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const targetUid = btn.dataset.reqUid;
        const nextStatus = btn.dataset.reqAct;
        const targetReq = reqs.find(r => r.uid === targetUid);
        if (!targetReq) return;

        targetReq.status = nextStatus;
        if (!reqsByLab[lab.id]) reqsByLab[lab.id] = {};
        reqsByLab[lab.id][targetUid] = targetReq;
        writeJsonStore(STORAGE_KEYS.REQS, reqsByLab);

        let nextApproved = [...(lab.approvedUids || [])];
        if (nextStatus === 'approved' && !nextApproved.includes(targetUid)) nextApproved.push(targetUid);
        if (nextStatus !== 'approved') nextApproved = nextApproved.filter(id => id !== targetUid);
        lab.approvedUids = nextApproved;

        try {
          await setDoc(doc(db, 'labs', lab.id, 'requests', targetUid), { status: nextStatus }, { merge: true });
          await updateDoc(doc(db, 'labs', lab.id), { approvedUids: nextApproved });
        } catch (err) { showCloudRulesNoticeIfNeeded(err); }

        const existingCache = readJsonStore(STORAGE_KEYS.LABS, []);
        writeJsonStore(STORAGE_KEYS.LABS, existingCache.map(l => l.id === lab.id ? { ...l, approvedUids: nextApproved } : l));
        renderLabs();
        renderGradingModalContents(lab);
        showToast(nextStatus === 'approved' ? `✓ Approved ${targetReq.name}!` : `Declined ${targetReq.name}.`);
      });
    });
  }

  function renderScoreboardTab(lab, ranked) {
    const uid = activeUid();
    const myBadgeWrap = document.getElementById('gmMyBadgeCardWrap');
    const boardList = document.getElementById('gmScoreboardList');

    const myIdx = ranked.findIndex(r => r.uid === uid);
    if (myBadgeWrap) {
      if (myIdx !== -1) {
        const mySub = ranked[myIdx];
        const rank = myIdx + 1;
        const tier = rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : 'finisher';
        const imgUri = lab.badgeMode === 'single'
          ? (lab.badgeImage || createMedalSvgUri('finisher'))
          : ((lab.podiumBadges && lab.podiumBadges[tier]) || createMedalSvgUri(tier));
        myBadgeWrap.innerHTML = `
          <div class="result-badge-reward-card" style="margin-top:0;">
            <img src="${imgUri}" class="rb-badge-img" alt="Earned Lab Badge">
            <div class="rb-badge-details">
              <div class="rb-badge-eyebrow">RANK #${rank} OF ${ranked.length} · LAB REWARD</div>
              <strong>${escapeHtml(lab.name)} — ${rank <= 3 ? `Rank #${rank} Medal` : 'Merit Badge'}</strong>
              <div style="font-size:0.8rem;color:var(--text-secondary);">Verified Score: ${mySub.score}/${lab.maxMarks}</div>
            </div>
            <button type="button" class="btn-claim-badge" id="btnBoardClaimBadge">Claim &amp; Upgrade ✦</button>
          </div>
        `;
        document.getElementById('btnBoardClaimBadge')?.addEventListener('click', () => openBadgeClaimModalForLab(lab, mySub));
      } else {
        myBadgeWrap.innerHTML = '';
      }
    }

    if (!boardList) return;
    if (ranked.length === 0) {
      boardList.innerHTML = `<div class="lab-empty-inspector">No graded submissions on this scoreboard yet.</div>`;
      return;
    }

    const maxM = Number(lab.maxMarks) || 25;
    boardList.innerHTML = ranked.map((r, i) => {
      const rank = i + 1;
      const pct = Math.min(100, Math.round(((r.score || 0) / maxM) * 100));
      const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`;
      const initials = String(r.studentName || 'S').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
      const isMe = r.uid === uid;
      return `
        <div class="sb-row ${isMe ? 'sb-row-you' : ''}">
          <strong>${medal}</strong>
          <div class="sb-row-avatar" style="background:#062D27;">${escapeHtml(initials)}</div>
          <div>
            <strong>${escapeHtml(r.studentName)}</strong>
            ${isMe ? `<span class="sb-you-badge">YOU</span>` : ''}
            <div style="font-size:0.74rem;color:var(--text-secondary);">Roll ${escapeHtml(r.rollNumber || '-')}</div>
          </div>
          <strong>${r.score}/${maxM}</strong>
          <div class="sb-row-bar-wrap"><div class="sb-row-bar" style="--bar-width:${pct}%;"></div></div>
        </div>
      `;
    }).join('');
  }

  // ===== INTERACTIVE 3D LAB MEDAL CLAIM & UPGRADE =====
  function openBadgeClaimModalForLab(lab, sub) {
    if (!badgeClaimModalOverlay) return;
    const ranked = getGradedRanking(lab.id);
    const rankIdx = ranked.findIndex(r => r.uid === sub.uid);
    const userRank = rankIdx !== -1 ? rankIdx + 1 : ranked.length + 1;
    const maxM = Number(lab.maxMarks) || 25;
    const pct = Math.min(100, Math.round(((sub.score || 0) / maxM) * 100));

    let tier = 'finisher';
    let banner = '✦ LAB PRACTICAL MERIT BADGE';
    let labelSuffix = 'Lab Merit Badge';
    if (userRank === 1) { tier = 'gold'; banner = '🥇 1ST PLACE · LAB GOLD MEDAL'; labelSuffix = 'Lab Gold Medal (1st)'; }
    else if (userRank === 2) { tier = 'silver'; banner = '🥈 2ND PLACE · LAB SILVER MEDAL'; labelSuffix = 'Lab Silver Medal (2nd)'; }
    else if (userRank === 3) { tier = 'bronze'; banner = '🥉 3RD PLACE · LAB BRONZE MEDAL'; labelSuffix = 'Lab Bronze Medal (3rd)'; }

    let badgeImg = lab.badgeMode === 'single'
      ? (lab.badgeImage || createMedalSvgUri('finisher'))
      : ((lab.podiumBadges && lab.podiumBadges[tier]) || createMedalSvgUri(tier));
    const badgeName = `${lab.name} — ${labelSuffix}`;
    const canonicalQuizId = `lab_${lab.id}`;

    const stageEl = document.getElementById('badgeInteractiveStage');
    const tiltCardEl = document.getElementById('badgeTiltCard');
    const cardEl = document.getElementById('badgeCelebrationCard');
    const flipBtn = document.getElementById('btnFlipMedal');
    const shineBtn = document.getElementById('btnShineMedal');
    const claimBtn = document.getElementById('btnPopupClaimBadge');
    const afterPop = document.getElementById('claimedAfterPop');
    let isFlipped = false;

    if (cardEl) {
      cardEl.classList.remove('tier-gold', 'tier-silver', 'tier-bronze', 'tier-finisher');
      cardEl.classList.add(`tier-${tier}`);
    }
    if (tiltCardEl) { tiltCardEl.classList.remove('flipped', 'tilting'); tiltCardEl.style.transform = ''; }
    document.getElementById('popupTierBanner').textContent = banner;
    document.getElementById('popupBadgeImg').src = badgeImg;
    document.getElementById('popupBadgeName').textContent = badgeName;
    document.getElementById('popupBadgeMeta').textContent = `Rank #${userRank} · Score: ${sub.score}/${maxM} (${pct}%)`;
    document.getElementById('popupBackHolder').textContent = sub.studentName || userProfile.name;
    document.getElementById('popupBackScore').textContent = `${sub.score}/${maxM} (${pct}%)`;
    document.getElementById('popupBackRank').textContent = `Rank #${userRank} · ${new Date().getFullYear()}`;

    const alreadyClaimed = readJsonStore('myEarnedBadges', []).some(b => b.quizId === canonicalQuizId);
    stageEl?.classList.toggle('claimed-upgraded', alreadyClaimed);
    afterPop?.classList.toggle('hidden', !alreadyClaimed);
    document.getElementById('popupCongratsTitle').textContent = alreadyClaimed ? 'Medal Claimed & Upgraded!' : 'Medal Unlocked!';
    if (claimBtn) {
      claimBtn.classList.toggle('claimed', alreadyClaimed);
      claimBtn.innerHTML = alreadyClaimed ? '<span>✓ Claimed &amp; Upgraded!</span>' : '<span>Claim &amp; Upgrade Badge ✦</span>';
    }

    const toggleFlip = () => {
      if (!tiltCardEl) return;
      isFlipped = !isFlipped;
      tiltCardEl.classList.toggle('flipped', isFlipped);
      if (flipBtn) flipBtn.innerHTML = isFlipped ? '🏅 Show Front' : '🔄 Flip Back';
    };

    if (flipBtn) flipBtn.onclick = toggleFlip;
    if (stageEl) {
      stageEl.onclick = toggleFlip;
      stageEl.onmousemove = (ev) => {
        if (isFlipped || stageEl.classList.contains('upgrading')) return;
        const rect = stageEl.getBoundingClientRect();
        const dx = (ev.clientX - rect.left) / rect.width - 0.5;
        const dy = (ev.clientY - rect.top) / rect.height - 0.5;
        tiltCardEl.style.transform = `rotateY(${dx * 28}deg) rotateX(${-dy * 28}deg) scale(1.05)`;
      };
      stageEl.onmouseleave = () => { if (!isFlipped && tiltCardEl) tiltCardEl.style.transform = ''; };
    }

    if (shineBtn) {
      shineBtn.onclick = () => {
        stageEl?.classList.remove('upgrading');
        void stageEl?.offsetWidth;
        stageEl?.classList.add('upgrading');
        setTimeout(() => stageEl?.classList.remove('upgrading'), 820);
      };
    }

    const customBtn = document.getElementById('btnChangePopupBadge');
    const customInput = document.getElementById('dynamicBadgeUploaderInput');
    if (customBtn && customInput) {
      customBtn.onclick = () => customInput.click();
      customInput.onchange = async (ev) => {
        const f = ev.target.files?.[0];
        if (!f) return;
        badgeImg = await compressImageFile(f, 400, true);
        document.getElementById('popupBadgeImg').src = badgeImg;
      };
    }

    document.getElementById('btnQuickCertPng').onclick = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1100; canvas.height = 760;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FAF7F2'; ctx.fillRect(0, 0, 1100, 760);
      ctx.strokeStyle = '#064E3B'; ctx.lineWidth = 12; ctx.strokeRect(24, 24, 1052, 712);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#064E3B'; ctx.font = 'bold 20px Inter, sans-serif';
      ctx.fillText('RISE ONLINE LAB PRACTICALS', 550, 120);
      ctx.font = 'bold 48px Georgia, serif';
      ctx.fillText('Lab Excellence Certificate', 550, 195);
      ctx.font = 'italic bold 54px Georgia, serif';
      ctx.fillText(sub.studentName || userProfile.name, 550, 340);
      ctx.fillStyle = '#047857'; ctx.font = 'bold 30px Inter, sans-serif';
      ctx.fillText(badgeName, 550, 445);
      ctx.fillStyle = '#1F2937'; ctx.font = '22px Inter, sans-serif';
      ctx.fillText(`Rank #${userRank} · Score ${sub.score}/${maxM} (${pct}%)`, 550, 505);
      const a = document.createElement('a');
      a.download = `${lab.name.replace(/[^a-z0-9]+/gi, '_')}_Lab_Certificate.png`;
      a.href = canvas.toDataURL('image/png');
      a.click();
    };

    if (claimBtn) {
      claimBtn.onclick = async () => {
        stageEl?.classList.add('upgrading');
        const badgeData = {
          quizId: canonicalQuizId,
          quizName: lab.name,
          name: badgeName,
          image: badgeImg,
          earnedAt: new Date().toISOString(),
          score: sub.score,
          total: maxM,
          rank: userRank,
          totalParticipants: ranked.length,
          percentage: pct,
          tier
        };

        const badges = readJsonStore('myEarnedBadges', []);
        const idx = badges.findIndex(b => b.quizId === canonicalQuizId);
        if (idx === -1) badges.unshift(badgeData);
        else badges[idx] = { ...badges[idx], ...badgeData };
        writeJsonStore('myEarnedBadges', badges);

        if (currentUser) {
          try {
            const uRef = doc(db, 'users', currentUser.uid);
            const uSnap = await getDoc(uRef);
            const existing = (uSnap.exists() && Array.isArray(uSnap.data().badges)) ? [...uSnap.data().badges] : [];
            const dedup = new Map();
            existing.forEach(b => {
              const k = b.quizId ? `id_${b.quizId}` : (b.name || Math.random().toString());
              if (!dedup.has(k)) dedup.set(k, b);
            });
            dedup.set(`id_${canonicalQuizId}`, badgeData);
            await setDoc(uRef, { badges: Array.from(dedup.values()) }, { merge: true });
          } catch {}
        }

        setTimeout(() => {
          stageEl?.classList.remove('upgrading');
          stageEl?.classList.add('claimed-upgraded');
          claimBtn.classList.add('claimed');
          claimBtn.innerHTML = '<span>✓ Claimed &amp; Upgraded!</span>';
          afterPop?.classList.remove('hidden');
          document.getElementById('popupCongratsTitle').textContent = 'Medal Claimed & Upgraded!';
          showToast('🏅 Lab medal claimed & saved to your profile!');
        }, 620);
      };
    }

    badgeClaimModalOverlay.classList.add('active');
  }

  // ===== FIRESTORE LIVE SYNC =====
  async function preloadLabCounts(labList) {
    await Promise.all(labList.map(async (lab) => {
      try {
        const subSnap = await getDocs(collection(db, 'labs', lab.id, 'submissions'));
        if (!subSnap.empty) {
          if (!subsByLab[lab.id]) subsByLab[lab.id] = {};
          subSnap.forEach(d => { subsByLab[lab.id][d.id] = { uid: d.id, ...d.data() }; });
        }
        const reqSnap = await getDocs(collection(db, 'labs', lab.id, 'requests'));
        if (!reqSnap.empty) {
          if (!reqsByLab[lab.id]) reqsByLab[lab.id] = {};
          reqSnap.forEach(d => { reqsByLab[lab.id][d.id] = { uid: d.id, ...d.data() }; });
        }
      } catch (err) {
        showCloudRulesNoticeIfNeeded(err);
      }
    }));
    writeJsonStore(STORAGE_KEYS.SUBS, subsByLab);
    writeJsonStore(STORAGE_KEYS.REQS, reqsByLab);
    renderLabs();
    await syncPendingStudentPoints(labList);
  }

  function subscribeToLabSubcollections(labId) {
    if (unsubActiveSubs) { unsubActiveSubs(); unsubActiveSubs = null; }
    if (unsubActiveReqs) { unsubActiveReqs(); unsubActiveReqs = null; }
    try {
      unsubActiveSubs = onSnapshot(collection(db, 'labs', labId, 'submissions'), (snap) => {
        if (!subsByLab[labId]) subsByLab[labId] = {};
        snap.forEach(d => { subsByLab[labId][d.id] = { uid: d.id, ...d.data() }; });
        writeJsonStore(STORAGE_KEYS.SUBS, subsByLab);
        renderLabs();
        if (activeGradingLabId === labId && labGradingOverlay?.classList.contains('active')) {
          const lab = allLabs.find(l => l.id === labId);
          if (lab) renderGradingModalContents(lab);
        }
      }, () => {});

      unsubActiveReqs = onSnapshot(collection(db, 'labs', labId, 'requests'), (snap) => {
        if (!reqsByLab[labId]) reqsByLab[labId] = {};
        snap.forEach(d => { reqsByLab[labId][d.id] = { uid: d.id, ...d.data() }; });
        writeJsonStore(STORAGE_KEYS.REQS, reqsByLab);
        renderLabs();
        if (activeGradingLabId === labId && labGradingOverlay?.classList.contains('active')) {
          const lab = allLabs.find(l => l.id === labId);
          if (lab) renderGradingModalContents(lab);
        }
      }, () => {});
    } catch {}
  }

  mergeAllLabs();

  try {
    const qLabs = query(collection(db, 'labs'), orderBy('createdAt', 'desc'));
    onSnapshot(qLabs, (snap) => {
      remoteLabsLoaded = true;
      remoteLabs = [];
      snap.forEach(d => remoteLabs.push({ id: d.id, ...d.data() }));
      cloudRulesBanner?.classList.add('hidden');
      mergeAllLabs();
      preloadLabCounts(allLabs);
    }, (err) => {
      console.warn('Firestore labs fallback:', err);
      remoteLabsLoaded = true;
      showCloudRulesNoticeIfNeeded(err);
      mergeAllLabs();
    });
  } catch {
    remoteLabsLoaded = true;
    mergeAllLabs();
  }

  onAuthStateChanged(auth, async (user) => {
    currentUser = user;
    if (user) {
      localStorage.setItem('rise_is_logged_in', '1');
      userProfile.uid = user.uid;
      try {
        const uSnap = await getDoc(doc(db, 'users', user.uid));
        if (uSnap.exists()) {
          const data = uSnap.data() || {};
          const prof = (data.profile && typeof data.profile === 'object') ? data.profile : {};
          userProfile.name = prof.studentName || prof.name || data.studentName || data.name || user.displayName || userProfile.name;
          userProfile.rollNumber = prof.rollNumber || prof.rollNo || data.rollNumber || data.rollNo || userProfile.rollNumber;
          userProfile.semester = String(prof.semester || data.semester || userProfile.semester || '1');
          localStorage.setItem('studentName', userProfile.name);
          localStorage.setItem('studentSemester', userProfile.semester);
          if (userProfile.rollNumber) localStorage.setItem(STORAGE_KEYS.ROLL, userProfile.rollNumber);

          try {
            const mergedCache = {
              ...(JSON.parse(localStorage.getItem('rise_cached_profile') || '{}') || {}),
              studentName: userProfile.name,
              rollNumber: userProfile.rollNumber,
              semester: userProfile.semester
            };
            localStorage.setItem('rise_cached_profile', JSON.stringify(mergedCache));
          } catch {}

          const topName = document.getElementById('topbarUserName');
          if (topName && userProfile.name) topName.textContent = userProfile.name;
          const sbName = document.getElementById('sbUserName');
          if (sbName && userProfile.name) sbName.textContent = userProfile.name;
          const orgInput = document.getElementById('inputLabOrganizer');
          if (orgInput && (!orgInput.value.trim() || orgInput.value.trim() === 'RISE Scholar')) {
            orgInput.value = userProfile.name;
          }
          if (window.RISE_UI?.syncIdentityUI) window.RISE_UI.syncIdentityUI();
        }
      } catch {}
      renderLabs();
      await syncPendingStudentPoints(allLabs);
    } else {
      localStorage.removeItem('rise_is_logged_in');
    }
  });
});
