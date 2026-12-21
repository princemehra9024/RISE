// labs.js — 3-Format Online Lab Practicals (Creator-to-Peer Sync, Open/Selective Access, Grading & Badges)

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

const STORAGE_KEYS = {
  LABS: 'rise_labs_cache',
  SUBS: 'rise_lab_submissions_cache',
  REQS: 'rise_lab_requests_cache',
  LOCAL_UID: 'rise_local_uid',
  ROLL: 'rise_student_roll'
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
    desc: 'Separate index.html, styles.css & script.js editors rendered inside an interactive browser sandbox.',
    pillClass: 'fmt-pill-web',
    sectionClass: 'sec-web',
    cardClass: 'fmt-card-web',
    addLabel: '+ New Web Studio Lab'
  },
  code_algo: {
    key: 'code_algo',
    badge: 'FORMAT 2 · CODE & TEST CASES',
    title: '💻 Programming & SQL Algorithm Labs',
    desc: 'C, C++, Java, Python & DBMS/SQL practicals with Sample Input, Expected Output test cases & execution trace.',
    pillClass: 'fmt-pill-code',
    sectionClass: 'sec-code',
    cardClass: 'fmt-card-code',
    addLabel: '+ New Code & SQL Lab'
  },
  report_viva: {
    key: 'report_viva',
    badge: 'FORMAT 3 · REPORT & VIVA',
    title: '📋 Practical File, Diagram & Viva Labs',
    desc: 'Submit architectural/ER diagrams, written practical observations, GitHub/PDF links & answer Viva checkpoints.',
    pillClass: 'fmt-pill-report',
    sectionClass: 'sec-report',
    cardClass: 'fmt-card-report',
    addLabel: '+ New Report & Viva Lab'
  }
};

const DEFAULT_WEB_STARTER = {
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

const SUBJECT_STARTERS = {
  'Web Dev': `${DEFAULT_WEB_STARTER.html}\n<style>\n${DEFAULT_WEB_STARTER.css}\n</style>\n<script>\n${DEFAULT_WEB_STARTER.js}\n<\/script>`,
  'C / C++': `#include <iostream>
using namespace std;

int main() {
    int arr[] = {2, 5, 8, 12, 16};
    int target = 8;
    // Write your solution here
    cout << "Found at index 2" << endl;
    return 0;
}`,
  'DBMS / SQL': `-- RISE DBMS / SQL Practical
CREATE TABLE Students (
  roll_no VARCHAR(20) PRIMARY KEY,
  name VARCHAR(80),
  marks INT
);

SELECT roll_no, name, marks
FROM Students
WHERE marks >= 75
ORDER BY marks DESC;`,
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
      { title: 'Semantic HTML Card Structure', expected: 'Badge, heading, paragraph & action button' },
      { title: 'Responsive Emerald Card Styling', expected: 'Rounded border, shadow & contrast text' },
      { title: 'Interactive JavaScript Handler', expected: 'Button updates status message cleanly' }
    ],
    createdAt: '2026-12-20T10:00:00.000Z',
    isSeed: true
  },
  {
    id: 'demo_code_lab_1',
    labFormat: 'code_algo',
    name: 'Binary Search & SQL Joins Test Lab',
    organizer: 'Prof. Dept Mentor',
    creatorUid: 'system_demo',
    subject: 'C / C++',
    desc: 'Selective batch coding practical. Implement iterative Binary Search and record your verified compiler output against the sample test case.',
    semester: 'all',
    maxMarks: 30,
    deadline: '2026-12-31',
    accessMode: 'selective',
    allowedRolls: ['IMCA2401', 'IMCA2402'],
    approvedUids: [],
    badgeMode: 'podium',
    sampleInput: 'arr = [2, 5, 8, 12, 16], target = 8',
    expectedOutput: 'Found at index 2 (O(log n) time)',
    starterCode: SUBJECT_STARTERS['C / C++'],
    tasks: [
      { title: 'Edge Case Safe Mid Calculation', expected: 'Use l + (r - l) / 2 to avoid overflow' },
      { title: 'Verified Sample Output Log', expected: 'Matches expected index 2 cleanly' }
    ],
    createdAt: '2026-12-19T10:00:00.000Z',
    isSeed: true
  },
  {
    id: 'demo_report_lab_1',
    labFormat: 'report_viva',
    name: 'Library DBMS ER Diagram & 3NF Report Lab',
    organizer: 'DBMS Lab Coordinator',
    creatorUid: 'system_demo',
    subject: 'DBMS / SQL',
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
      { title: 'Entities, Attributes & Cardinality Diagram', expected: 'Books, Members, Issues clearly connected' },
      { title: '1NF → 2NF → 3NF Justification', expected: 'Written neatly in Work Summary' }
    ],
    createdAt: '2026-12-18T10:00:00.000Z',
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

document.addEventListener('DOMContentLoaded', () => {
  // ===== STATE =====
  let currentUser = null;
  let userProfile = {
    uid: getLocalUid(),
    name: localStorage.getItem('studentName') || 'RISE Scholar',
    rollNumber: localStorage.getItem(STORAGE_KEYS.ROLL) || '',
    semester: String(localStorage.getItem('studentSemester') || '1')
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

  let podiumBadgesState = {
    gold: createMedalSvgUri('gold'),
    silver: createMedalSvgUri('silver'),
    bronze: createMedalSvgUri('bronze')
  };
  let singleBadgeBase64 = null;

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
  const cloudRulesBanner = document.getElementById('cloudRulesBanner');
  const labModalOverlay = document.getElementById('labModalOverlay');
  const labRequestModalOverlay = document.getElementById('labRequestModalOverlay');
  const labWorkspaceOverlay = document.getElementById('labWorkspaceOverlay');
  const labGradingOverlay = document.getElementById('labGradingOverlay');
  const badgeClaimModalOverlay = document.getElementById('badgeClaimModalOverlay');

  const formAddLab = document.getElementById('formAddLab');
  const labTasksBuilder = document.getElementById('labTasksBuilder');
  const labVivaBuilder = document.getElementById('labVivaBuilder');

  const wsLivePreviewFrame = document.getElementById('wsLivePreviewFrame');
  const wsWebConsole = document.getElementById('wsWebConsole');
  const wsCodeEditor = document.getElementById('wsCodeEditor');
  const wsCodeConsole = document.getElementById('wsCodeConsole');
  const wsOutputText = document.getElementById('wsOutputText');
  const wsWebHtmlEditor = document.getElementById('wsWebHtmlEditor');
  const wsWebCssEditor = document.getElementById('wsWebCssEditor');
  const wsWebJsEditor = document.getElementById('wsWebJsEditor');
  const wsReportNotes = document.getElementById('wsReportNotes');

  function showToast(msg) {
    const el = document.getElementById('labToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.add('hidden'), 3600);
  }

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

  function mergeAllLabs() {
    const localLabs = readJsonStore(STORAGE_KEYS.LABS, []);
    const map = new Map();
    if (!remoteLabsLoaded || (remoteLabs.length === 0 && localLabs.length === 0)) {
      SEED_LABS.forEach(l => map.set(l.id, l));
    }
    remoteLabs.forEach(l => map.set(l.id, l));
    localLabs.forEach(l => {
      if (!map.has(l.id)) map.set(l.id, l);
    });
    allLabs = Array.from(map.values())
      .map(l => ({ ...l, labFormat: normalizeLabFormat(l) }))
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

    renderLabs();
    handleDeepLinkIfPending();
  }

  function handleDeepLinkIfPending() {
    if (!pendingDeepLinkLabId) return;
    const found = allLabs.find(l => l.id === pendingDeepLinkLabId);
    if (!found) return;
    pendingDeepLinkLabId = '';
    try {
      const cleanUrl = window.location.pathname;
      window.history.replaceState({}, '', cleanUrl);
    } catch {}
    const state = getUserAccessState(found);
    if (state === 'creator' || state === 'approved') {
      openWorkspaceModal(found.id);
    } else if (state === 'pending') {
      showToast(`Your access request for "${found.name}" is pending creator approval.`);
    } else {
      openRequestAccessModal(found.id);
    }
  }

  // ===== SANDBOX CONSOLE LISTENER FOR WEB DEV PREVIEW =====
  window.addEventListener('message', (event) => {
    if (!wsLivePreviewFrame || event.source !== wsLivePreviewFrame.contentWindow) return;
    if (event.data && event.data.type === 'rise-lab-console' && wsWebConsole) {
      wsWebConsole.classList.remove('hidden');
      const prefix = event.data.level === 'error' ? '[Error] ' : '> ';
      wsWebConsole.textContent += (wsWebConsole.textContent ? '\n' : '') + prefix + event.data.text;
    }
  });

  // ===== ACCESS & PERMISSION HELPERS =====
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

  // ===== CREATE LAB MODAL: 3-FORMAT SWITCHING & BUILDERS =====
  function initPodiumPreviews() {
    podiumBadgesState = {
      gold: createMedalSvgUri('gold'),
      silver: createMedalSvgUri('silver'),
      bronze: createMedalSvgUri('bronze')
    };
    const pg = document.getElementById('labPreviewGold');
    const ps = document.getElementById('labPreviewSilver');
    const pb = document.getElementById('labPreviewBronze');
    if (pg) pg.src = podiumBadgesState.gold;
    if (ps) ps.src = podiumBadgesState.silver;
    if (pb) pb.src = podiumBadgesState.bronze;
  }
  initPodiumPreviews();

  function addTaskBuilderRow(title = '', expected = '') {
    if (!labTasksBuilder) return;
    const idx = labTasksBuilder.children.length + 1;
    const row = document.createElement('div');
    row.className = 'lab-task-item-edit';
    row.innerHTML = `
      <input type="text" class="lt-title-inp" placeholder="Step ${idx} (e.g. Implement solution)" value="${escapeHtml(title)}" required>
      <input type="text" class="lt-exp-inp" placeholder="Expected result / grading criteria" value="${escapeHtml(expected)}">
      <button type="button" class="lab-task-remove-btn" title="Remove step">&times;</button>
    `;
    row.querySelector('.lab-task-remove-btn').addEventListener('click', () => {
      if (labTasksBuilder.children.length <= 1) {
        showToast('At least 1 rubric step is required.');
        return;
      }
      row.remove();
    });
    labTasksBuilder.appendChild(row);
  }

  function addVivaBuilderRow(questionText = '') {
    if (!labVivaBuilder) return;
    const idx = labVivaBuilder.children.length + 1;
    const row = document.createElement('div');
    row.className = 'lab-task-item-edit';
    row.style.gridTemplateColumns = '1fr auto';
    row.innerHTML = `
      <input type="text" class="lv-q-inp" placeholder="Viva Question ${idx}..." value="${escapeHtml(questionText)}" required>
      <button type="button" class="lab-task-remove-btn" title="Remove question">&times;</button>
    `;
    row.querySelector('.lab-task-remove-btn').addEventListener('click', () => {
      if (labVivaBuilder.children.length <= 1) {
        showToast('Keep at least 1 viva checkpoint question.');
        return;
      }
      row.remove();
    });
    labVivaBuilder.appendChild(row);
  }

  function resetCreateBuilders() {
    if (labTasksBuilder) {
      labTasksBuilder.innerHTML = '';
      addTaskBuilderRow('Core Implementation / Deliverable', 'Clean, well-structured work');
      addTaskBuilderRow('Verification & Final Output', 'Expected result verified');
    }
    if (labVivaBuilder) {
      labVivaBuilder.innerHTML = '';
      addVivaBuilderRow('Explain the core logic or architecture behind your practical.');
      addVivaBuilderRow('What edge case or real-world optimization applies here?');
    }
  }
  resetCreateBuilders();

  document.getElementById('btnAddLabTask')?.addEventListener('click', () => addTaskBuilderRow());
  document.getElementById('btnAddVivaQuestion')?.addEventListener('click', () => addVivaBuilderRow());

  function setCreateLabFormat(fmtKey) {
    const fmt = FORMAT_META[fmtKey] ? fmtKey : 'web_live';
    const inpFmt = document.getElementById('inputLabFormat');
    if (inpFmt) inpFmt.value = fmt;

    document.querySelectorAll('#labFormatPicker .lab-fmt-option').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.format === fmt);
    });

    document.getElementById('createWebStarterWrap')?.classList.toggle('hidden', fmt !== 'web_live');
    document.getElementById('createCodeStarterWrap')?.classList.toggle('hidden', fmt !== 'code_algo');
    document.getElementById('createReportVivaWrap')?.classList.toggle('hidden', fmt !== 'report_viva');

    // Disable hidden required viva inputs when not Format 3 so form submit never gets blocked
    labVivaBuilder?.querySelectorAll('.lv-q-inp').forEach(inp => {
      inp.required = (fmt === 'report_viva');
    });

    const subjSel = document.getElementById('inputLabSubject');
    if (subjSel) {
      if (fmt === 'web_live') {
        subjSel.value = 'Web Dev';
      } else if (fmt === 'code_algo') {
        if (subjSel.value === 'Web Dev' || subjSel.value === 'System Design / Theory') {
          subjSel.value = 'C / C++';
        }
      } else if (fmt === 'report_viva') {
        if (subjSel.value === 'Web Dev') {
          subjSel.value = 'System Design / Theory';
        }
      }
    }
  }

  document.querySelectorAll('#labFormatPicker .lab-fmt-option').forEach(btn => {
    btn.addEventListener('click', () => setCreateLabFormat(btn.dataset.format));
  });

  // Create Web Starter HTML / CSS / JS tabs
  document.querySelectorAll('#createWebStarterTabs .lab-ctab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#createWebStarterTabs .lab-ctab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const target = tab.dataset.ctab;
      document.getElementById('inputWebStarterHtml')?.classList.toggle('hidden', target !== 'html');
      document.getElementById('inputWebStarterCss')?.classList.toggle('hidden', target !== 'css');
      document.getElementById('inputWebStarterJs')?.classList.toggle('hidden', target !== 'js');
    });
  });

  function fillCreateWebTemplate() {
    document.getElementById('inputWebStarterHtml').value = DEFAULT_WEB_STARTER.html;
    document.getElementById('inputWebStarterCss').value = DEFAULT_WEB_STARTER.css;
    document.getElementById('inputWebStarterJs').value = DEFAULT_WEB_STARTER.js;
  }

  document.getElementById('btnResetCreateWebTemplate')?.addEventListener('click', fillCreateWebTemplate);
  document.getElementById('btnFillSampleStarter')?.addEventListener('click', () => {
    const subj = document.getElementById('inputLabSubject')?.value || 'C / C++';
    const inp = document.getElementById('inputLabStarterCode');
    if (inp) inp.value = SUBJECT_STARTERS[subj] || SUBJECT_STARTERS['C / C++'];
  });

  function openCreateLabModal(preselectedFormat = 'web_live') {
    const orgInput = document.getElementById('inputLabOrganizer');
    if (orgInput && !orgInput.value.trim()) orgInput.value = userProfile.name || '';
    if (!document.getElementById('inputWebStarterHtml').value.trim()) fillCreateWebTemplate();
    if (!document.getElementById('inputLabStarterCode').value.trim()) {
      document.getElementById('inputLabStarterCode').value = SUBJECT_STARTERS['C / C++'];
    }
    setCreateLabFormat(preselectedFormat);
    labModalOverlay?.classList.add('active');
  }

  document.getElementById('btnHeroCreateLab')?.addEventListener('click', () => openCreateLabModal('web_live'));

  // Unified Format Showcase / Switcher Cards
  document.querySelectorAll('#labsFormatFilterBar [data-format]').forEach(card => {
    card.addEventListener('click', (e) => {
      const createBtn = e.target.closest('[data-create-format]');
      if (createBtn) {
        e.stopPropagation();
        openCreateLabModal(createBtn.dataset.createFormat);
        return;
      }
      setFormatFilter(card.dataset.format);
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setFormatFilter(card.dataset.format);
      }
    });
  });

  // Semester Toggle inside Create Lab Modal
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
    });
  });

  labSemChipsWrap?.querySelectorAll('.sc-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      labSemChipsWrap.querySelectorAll('.sc-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      if (inputLabSemester) inputLabSemester.value = chip.dataset.sem || '1';
    });
  });

  // Access Mode Picker (Open vs Selective)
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
    });
  });

  // Badge Mode Toggle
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
      } catch (err) { console.warn('Medal compress skipped:', err); }
    });
  });

  document.getElementById('inputLabSingleBadge')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    const content = document.getElementById('labSingleBadgeContent');
    if (!file || !content) return;
    try {
      singleBadgeBase64 = await compressImageFile(file, 400, true);
      content.innerHTML = `<img src="${singleBadgeBase64}" class="badge-preview-img" alt="Lab Badge Preview"><span class="upload-subtext" style="color:#065f46;font-weight:700;">✓ Custom Badge Ready</span>`;
    } catch (err) { console.warn('Single badge upload skipped:', err); }
  });

  // Publish Lab Form Submit
  formAddLab?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btnPublishLab');
    if (btn) { btn.disabled = true; btn.textContent = 'Publishing Lab...'; }

    const labFormat = document.getElementById('inputLabFormat').value || 'web_live';
    const name = document.getElementById('inputLabName').value.trim();
    const organizer = document.getElementById('inputLabOrganizer').value.trim() || userProfile.name;
    const subject = document.getElementById('inputLabSubject').value;
    const maxMarks = Math.min(100, Math.max(5, Number(document.getElementById('inputLabMaxMarks').value) || 25));
    const deadline = document.getElementById('inputLabDeadline').value || '';
    const desc = document.getElementById('inputLabDesc').value.trim();
    const semester = inputLabSemester?.value || 'all';
    const accessMode = inputLabAccessMode?.value || 'open';
    const allowedRollsRaw = document.getElementById('inputLabAllowedRolls')?.value || '';
    const allowedRolls = accessMode === 'selective'
      ? allowedRollsRaw.split(',').map(s => s.trim()).filter(Boolean)
      : [];

    const tasks = Array.from(labTasksBuilder.querySelectorAll('.lab-task-item-edit')).map(row => ({
      title: row.querySelector('.lt-title-inp').value.trim(),
      expected: row.querySelector('.lt-exp-inp').value.trim()
    })).filter(t => t.title);

    const badgeMode = inputLabBadgeMode?.value || 'podium';

    const newLabPayload = {
      labFormat,
      name,
      organizer,
      creatorUid: activeUid(),
      subject,
      maxMarks,
      deadline,
      desc,
      semester,
      accessMode,
      allowedRolls,
      approvedUids: [],
      tasks: tasks.length ? tasks : [{ title: 'Complete Practical Task', expected: 'Verified result' }],
      badgeMode,
      podiumBadges: badgeMode === 'podium' ? { ...podiumBadgesState } : null,
      badgeImage: badgeMode === 'single' ? (singleBadgeBase64 || createMedalSvgUri('finisher')) : null,
      createdAt: new Date().toISOString()
    };

    if (labFormat === 'web_live') {
      newLabPayload.starterWeb = {
        html: document.getElementById('inputWebStarterHtml').value || '',
        css: document.getElementById('inputWebStarterCss').value || '',
        js: document.getElementById('inputWebStarterJs').value || ''
      };
    } else if (labFormat === 'code_algo') {
      newLabPayload.sampleInput = document.getElementById('inputLabSampleInput').value.trim();
      newLabPayload.expectedOutput = document.getElementById('inputLabExpectedOutput').value.trim();
      newLabPayload.starterCode = document.getElementById('inputLabStarterCode').value || SUBJECT_STARTERS[subject] || '';
    } else {
      newLabPayload.proofNote = document.getElementById('inputLabProofNote').value.trim();
      newLabPayload.vivaQuestions = Array.from(labVivaBuilder.querySelectorAll('.lv-q-inp'))
        .map(inp => inp.value.trim())
        .filter(Boolean);
    }

    let createdId = 'local_lab_' + Date.now();
    let syncedRemote = false;

    try {
      const ref = await addDoc(collection(db, 'labs'), newLabPayload);
      createdId = ref.id;
      syncedRemote = true;
    } catch (err) {
      console.warn('Firestore labs write blocked or offline:', err);
      showCloudRulesNoticeIfNeeded(err);
    }

    const cachedLab = { id: createdId, ...newLabPayload, _localOwner: true };
    const existingCache = readJsonStore(STORAGE_KEYS.LABS, []);
    writeJsonStore(STORAGE_KEYS.LABS, [cachedLab, ...existingCache.filter(l => l.id !== createdId)]);

    if (!syncedRemote) {
      mergeAllLabs();
    }

    if (btn) { btn.disabled = false; btn.textContent = 'Publish Lab Practical for Peers ✦'; }
    formAddLab.reset();
    resetCreateBuilders();
    initPodiumPreviews();
    singleBadgeBase64 = null;
    if (inputLabAccessMode) inputLabAccessMode.value = 'open';
    accessCards.forEach(c => c.classList.toggle('active', c.dataset.access === 'open'));
    selectiveRollsWrap?.classList.add('hidden');

    closeAllModals();
    showToast(syncedRemote ? '✓ Published live for all campus peers!' : '✓ Saved locally (see Cloud Sync notice to share across accounts).');
  });

  // ===== FILTER & SEARCH LISTENERS =====
  function setFormatFilter(fmtKey) {
    filterFormat = fmtKey || 'all';
    document.querySelectorAll('#labsFormatFilterBar [data-format]').forEach(t => {
      t.classList.toggle('active', t.dataset.format === filterFormat);
    });
    renderLabs();
  }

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

  // ===== RENDER 3 SEPARATED FORMAT SECTIONS & LAB CARDS =====
  function renderLabs() {
    if (!labsSectionsHost) return;
    const uid = activeUid();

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

    const formatOrder = filterFormat === 'all'
      ? ['web_live', 'code_algo', 'report_viva']
      : [filterFormat];

    labsSectionsHost.innerHTML = formatOrder.map(fmtKey => {
      const meta = FORMAT_META[fmtKey];
      const labsInFmt = allLabs.filter(l => l.labFormat === fmtKey && applySecondaryFilters(l));
      const cardsHtml = labsInFmt.map(lab => renderLabCardHtml(lab, meta)).join('');
      const createTileHtml = `
        <div class="lab-card-create-slot" data-sec-create="${fmtKey}" role="button" tabindex="0">
          <div class="add-icon-wrap">+</div>
          <strong>${escapeHtml(meta.addLabel)}</strong>
          <span>${escapeHtml(meta.desc)}</span>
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
      btn.addEventListener('click', () => openCreateLabModal(btn.dataset.secCreate));
      if (btn.classList.contains('lab-card-create-slot')) {
        btn.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openCreateLabModal(btn.dataset.secCreate);
          }
        });
      }
    });
    labsSectionsHost.querySelectorAll('[data-open-ws]').forEach(btn => {
      btn.addEventListener('click', () => openWorkspaceModal(btn.dataset.openWs));
    });
    labsSectionsHost.querySelectorAll('[data-req-lab]').forEach(btn => {
      btn.addEventListener('click', () => openRequestAccessModal(btn.dataset.reqLab));
    });
    labsSectionsHost.querySelectorAll('[data-manage-lab]').forEach(btn => {
      btn.addEventListener('click', () => openGradingModal(btn.dataset.manageLab, 'submissions'));
    });
    labsSectionsHost.querySelectorAll('[data-board-lab]').forEach(btn => {
      btn.addEventListener('click', () => openGradingModal(btn.dataset.boardLab, 'scoreboard'));
    });
    labsSectionsHost.querySelectorAll('[data-share-lab]').forEach(btn => {
      btn.addEventListener('click', () => copyLabShareLink(btn.dataset.shareLab));
    });
    labsSectionsHost.querySelectorAll('[data-del-lab]').forEach(btn => {
      btn.addEventListener('click', () => handleDeleteLab(btn.dataset.delLab));
    });
  }

  function renderLabCardHtml(lab, meta) {
    const uid = activeUid();
    const isCreator = isLabCreator(lab);
    const accessState = getUserAccessState(lab);
    const isSelective = lab.accessMode === 'selective';
    const subs = getLabSubmissions(lab.id);
    const reqs = getLabRequests(lab.id);
    const pendingReqCount = reqs.filter(r => r.status === 'pending').length;
    const mySub = (subsByLab[lab.id] || {})[uid];

    const semLabel = !lab.semester || lab.semester === 'all' ? 'All Semesters' : `Sem ${escapeHtml(lab.semester)}`;
    const deadlineText = lab.deadline ? escapeHtml(lab.deadline) : 'Flexible';

    let statusStripHtml = '';
    if (mySub) {
      if (mySub.status === 'graded') {
        statusStripHtml = `<div class="lab-user-status-strip status-graded"><span>✓ Graded: ${mySub.score}/${lab.maxMarks} Marks</span><span>View Result ↗</span></div>`;
      } else if (mySub.status === 'revision') {
        statusStripHtml = `<div class="lab-user-status-strip status-revision"><span>↺ Revision Requested</span><span>Edit &amp; Resubmit</span></div>`;
      } else {
        statusStripHtml = `<div class="lab-user-status-strip status-submitted"><span>📝 Submitted Online</span><span>Waiting Review</span></div>`;
      }
    } else if (!isCreator && isSelective) {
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
      const label = mySub ? 'Open My Submission →' : (isCreator ? 'Preview Workspace →' : 'Join & Solve Online →');
      primaryBtnHtml = `<button type="button" class="lab-btn-primary" data-open-ws="${escapeHtml(lab.id)}">${label}</button>`;
    } else if (accessState === 'pending') {
      primaryBtnHtml = `<button type="button" class="lab-btn-primary is-waiting" disabled>⏳ Approval Pending</button>`;
    } else {
      primaryBtnHtml = `<button type="button" class="lab-btn-primary is-request" data-req-lab="${escapeHtml(lab.id)}">🔒 Request Seat</button>`;
    }

    const manageBtnHtml = isCreator
      ? `<button type="button" class="lab-btn-manage" data-manage-lab="${escapeHtml(lab.id)}">Manage &amp; Score (${subs.length}${pendingReqCount ? ` · ${pendingReqCount} req` : ''})</button>`
      : `<button type="button" class="lab-btn-secondary" data-board-lab="${escapeHtml(lab.id)}">🏆 Scoreboard</button>`;

    const shareBtnHtml = `<button type="button" class="lab-btn-icon" data-share-lab="${escapeHtml(lab.id)}" title="Copy Invite Link for Peers">🔗</button>`;
    const deleteBtnHtml = (isCreator && !lab.isSeed)
      ? `<button type="button" class="lab-btn-icon is-danger" data-del-lab="${escapeHtml(lab.id)}" title="Delete Lab">🗑</button>`
      : '';

    const initials = String(lab.organizer || 'R').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
    const extraCountLabel = lab.labFormat === 'report_viva'
      ? `Viva: <strong>${(lab.vivaQuestions || []).length}Q</strong>`
      : `Steps: <strong>${(lab.tasks || []).length}</strong>`;

    return `
      <div class="event-card lab-card ${meta.cardClass}">
        <div class="ec-header">
          <div class="lab-card-badges">
            <span class="lab-access-pill ${isSelective ? 'is-selective' : 'is-open'}">
              ${isSelective ? '🔒 Selective' : '🌐 Open'}
            </span>
            <span class="lab-subject-pill">${escapeHtml(lab.subject || 'Practical')}</span>
          </div>
          <span class="ec-date">${semLabel}</span>
        </div>

        <h3 class="ec-title">${escapeHtml(lab.name)}</h3>
        <p class="ec-desc">${escapeHtml(lab.desc)}</p>

        <div class="lab-meta-grid">
          <span class="lab-meta-item">Marks: <strong>${Number(lab.maxMarks) || 25}</strong></span>
          <span class="lab-meta-item">${extraCountLabel}</span>
          <span class="lab-meta-item">Peers: <strong>${subs.length}</strong></span>
          <span class="lab-meta-item">Due: <strong>${deadlineText}</strong></span>
        </div>

        ${statusStripHtml}

        <div class="ec-footer" style="margin-top:8px;">
          <div class="ec-org">
            <div class="ec-org-av" style="background:var(--primary); color:var(--accent);">${escapeHtml(initials)}</div>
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

  // ===== SELECTIVE REQUEST ACCESS FLOW =====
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

    if (rollNumber) {
      userProfile.rollNumber = rollNumber;
      localStorage.setItem(STORAGE_KEYS.ROLL, rollNumber);
    }
    if (name) {
      userProfile.name = name;
      localStorage.setItem('studentName', name);
    }

    const autoApproved = isRollPreApproved(lab, rollNumber, name);
    const reqObj = {
      uid,
      name,
      rollNumber,
      semester,
      note,
      status: autoApproved ? 'approved' : 'pending',
      requestedAt: new Date().toISOString()
    };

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
    } catch (err) {
      console.warn('Request write note:', err);
      showCloudRulesNoticeIfNeeded(err);
    }

    closeAllModals();
    renderLabs();
    if (autoApproved) {
      showToast('✓ Pre-approved roll matched! Entering lab workspace...');
      openWorkspaceModal(lab.id);
    } else {
      showToast('✓ Join request sent to creator! Wait for approval.');
    }
  });

  // ===== SPACIOUS 3-FORMAT LAB WORKSPACE =====
  function collectVivaAnswersFromUi() {
    return Array.from(document.querySelectorAll('#wsVivaAnswersList [data-viva-idx]')).map(ta => ({
      question: ta.dataset.vivaQ || '',
      answer: ta.value || ''
    }));
  }

  function saveWorkspaceDraft() {
    if (!activeWorkspaceLabId) return;
    const key = `rise_lab_draft_${activeWorkspaceLabId}_${activeUid()}`;
    const draft = {
      webHtml: wsWebHtmlEditor?.value || '',
      webCss: wsWebCssEditor?.value || '',
      webJs: wsWebJsEditor?.value || '',
      code: wsCodeEditor?.value || '',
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
  }

  function renderWorkspaceTasks(lab) {
    const list = document.getElementById('wsTasksList');
    const prog = document.getElementById('wsTaskProgress');
    const tasks = lab.tasks || [];
    if (!list) return;

    list.innerHTML = tasks.map((t, idx) => {
      const done = activeWorkspaceChecked.has(idx);
      return `
        <label class="lab-ws-task-check ${done ? 'is-done' : ''}">
          <input type="checkbox" data-ws-task="${idx}" ${done ? 'checked' : ''}>
          <div>
            <span class="lab-ws-task-title">${escapeHtml(t.title)}</span>
            ${t.expected ? `<span class="lab-ws-task-expected">Expected: ${escapeHtml(t.expected)}</span>` : ''}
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
    const html = wsWebHtmlEditor?.value || '';
    const css = wsWebCssEditor?.value || '';
    const js = wsWebJsEditor?.value || '';
    wsLivePreviewFrame.srcdoc = buildWebSandboxDocument(html, css, js, true);
    if (wsWebConsole) {
      wsWebConsole.textContent = '✓ Live HTML + CSS + JS preview rendered in sandbox.';
      wsWebConsole.classList.remove('hidden');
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

    // Share Link inside Workspace Header
    document.getElementById('btnWsShareLink').onclick = () => copyLabShareLink(lab.id);

    // Current Status / Grade Banner
    const banner = document.getElementById('wsStatusBanner');
    if (banner) {
      banner.className = 'lab-status-banner';
      if (!mySub) {
        banner.classList.add('hidden');
        banner.innerHTML = '';
      } else if (mySub.status === 'graded') {
        banner.classList.add('status-graded');
        banner.innerHTML = `
          <div>
            <strong>✓ Graded: ${mySub.score} / ${lab.maxMarks} Marks</strong>
            ${mySub.feedback ? ` · Feedback: "${escapeHtml(mySub.feedback)}"` : ''}
          </div>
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

    // Left format-specific info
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

    // Show matching Right Format View
    document.getElementById('wsFormat1Wrap')?.classList.toggle('hidden', fmt !== 'web_live');
    document.getElementById('wsFormat2Wrap')?.classList.toggle('hidden', fmt !== 'code_algo');
    document.getElementById('wsFormat3Wrap')?.classList.toggle('hidden', fmt !== 'report_viva');

    if (fmt === 'web_live') {
      const sw = lab.starterWeb || DEFAULT_WEB_STARTER;
      if (wsWebHtmlEditor) wsWebHtmlEditor.value = mySub?.webFiles?.html ?? draft?.webHtml ?? sw.html ?? '';
      if (wsWebCssEditor) wsWebCssEditor.value = mySub?.webFiles?.css ?? draft?.webCss ?? sw.css ?? '';
      if (wsWebJsEditor) wsWebJsEditor.value = mySub?.webFiles?.js ?? draft?.webJs ?? sw.js ?? '';
      runWebSandboxPreview();
    } else if (fmt === 'code_algo') {
      document.getElementById('wsCodeLangLabel').textContent = `${lab.subject || 'Code'} Editor`;
      if (wsCodeEditor) wsCodeEditor.value = mySub?.code ?? draft?.code ?? lab.starterCode ?? '';
      if (wsOutputText) wsOutputText.value = mySub?.outputText ?? draft?.outputText ?? '';
      wsCodeConsole?.classList.add('hidden');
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

    // Attachments & Checklists
    activeWorkspaceChecked = new Set((mySub?.checkedTasks ?? draft?.checked ?? []).map(Number));
    activeWorkspaceScreenshot = mySub?.screenshotBase64 ?? draft?.screenshot ?? '';
    renderWorkspaceTasks(lab);
    renderScreenshotPreview(activeWorkspaceScreenshot);
    document.getElementById('wsRepoLink').value = mySub?.repoLink ?? draft?.repoLink ?? '';
    document.getElementById('wsSubmitName').value = mySub?.studentName || userProfile.name || '';
    document.getElementById('wsSubmitRoll').value = mySub?.rollNumber || userProfile.rollNumber || '';
    document.getElementById('wsDraftStatus').textContent = mySub ? 'Loaded Submission' : 'Draft Ready';

    labWorkspaceOverlay?.classList.add('active');
    subscribeToLabSubcollections(labId);
  }

  // Format 1 Web Tab Switching
  document.querySelectorAll('#wsWebCodeTabs .lab-wtab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#wsWebCodeTabs .lab-wtab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const target = tab.dataset.wtab;
      wsWebHtmlEditor?.classList.toggle('hidden', target !== 'html');
      wsWebCssEditor?.classList.toggle('hidden', target !== 'css');
      wsWebJsEditor?.classList.toggle('hidden', target !== 'js');
    });
  });

  // Tab indentation on all workspace code editors
  [wsWebHtmlEditor, wsWebCssEditor, wsWebJsEditor, wsCodeEditor].forEach(ed => {
    ed?.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const s = ed.selectionStart;
        const end = ed.selectionEnd;
        ed.value = ed.value.slice(0, s) + '  ' + ed.value.slice(end);
        ed.selectionStart = ed.selectionEnd = s + 2;
        saveWorkspaceDraft();
      }
    });
  });

  [wsWebHtmlEditor, wsWebCssEditor, wsWebJsEditor, wsCodeEditor, wsOutputText, wsReportNotes, document.getElementById('wsRepoLink')].forEach(el => {
    el?.addEventListener('input', saveWorkspaceDraft);
  });

  document.getElementById('btnResetWebStarter')?.addEventListener('click', () => {
    const lab = allLabs.find(l => l.id === activeWorkspaceLabId);
    if (!lab || !confirm('Reset HTML, CSS & JS back to starter template?')) return;
    const sw = lab.starterWeb || DEFAULT_WEB_STARTER;
    if (wsWebHtmlEditor) wsWebHtmlEditor.value = sw.html || '';
    if (wsWebCssEditor) wsWebCssEditor.value = sw.css || '';
    if (wsWebJsEditor) wsWebJsEditor.value = sw.js || '';
    runWebSandboxPreview();
    saveWorkspaceDraft();
  });

  document.getElementById('btnResetCodeStarter')?.addEventListener('click', () => {
    const lab = allLabs.find(l => l.id === activeWorkspaceLabId);
    if (!lab || !confirm('Reset code back to starter template?')) return;
    if (wsCodeEditor) wsCodeEditor.value = lab.starterCode || '';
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

  document.getElementById('btnRunCodeCheck')?.addEventListener('click', () => {
    const lab = allLabs.find(l => l.id === activeWorkspaceLabId);
    if (!lab || !wsCodeEditor) return;
    const code = wsCodeEditor.value || '';
    const lines = code.split('\n').filter(l => l.trim().length > 0).length;
    const balanced = checkBalancedBrackets(code);
    const hasEntry = /(main\s*\(|SELECT\s+|CREATE\s+TABLE|def\s+|class\s+|function\s+)/i.test(code);
    if (wsCodeConsole) {
      wsCodeConsole.textContent = [
        `[RISE Practical Check · ${lab.subject}]`,
        `• Non-empty lines: ${lines}`,
        `• Bracket / Delimiter Balance: ${balanced ? '✓ Balanced' : '⚠ Unmatched brackets detected'}`,
        `• Code Structure: ${hasEntry ? '✓ Entry point / SQL / Function detected' : 'ℹ Custom snippet'}`
      ].join('\n');
      wsCodeConsole.classList.remove('hidden');
    }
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

  // Submit Practical Online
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
      const html = wsWebHtmlEditor?.value || '';
      const css = wsWebCssEditor?.value || '';
      const js = wsWebJsEditor?.value || '';
      if (!html.trim() && !css.trim() && !repoLink && !activeWorkspaceScreenshot) {
        showToast('Write HTML/CSS/JS code or attach proof before submitting.');
        return;
      }
      payloadFields = {
        webFiles: { html, css, js },
        code: buildWebSandboxDocument(html, css, js, false),
        outputText: 'Live HTML/CSS/JS Web Practical'
      };
    } else if (fmt === 'code_algo') {
      const code = wsCodeEditor?.value || '';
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
      console.warn('Submission write fallback to cache:', err);
      showCloudRulesNoticeIfNeeded(err);
    }

    if (btn) { btn.disabled = false; btn.textContent = 'Submit Practical Online ✦'; }
    renderLabs();
    openWorkspaceModal(lab.id);
    showToast('✓ Practical submitted online! Creator can review & score it.');
  });

  // ===== CREATOR REVIEW, REQUESTS & SCORING MODAL =====
  function switchGradingTab(tabName) {
    document.querySelectorAll('#gmTabsBar .lab-gm-tab').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.gmtab === tabName);
    });
    document.getElementById('gmPaneSubmissions')?.classList.toggle('hidden', tabName !== 'submissions');
    document.getElementById('gmPaneRequests')?.classList.toggle('hidden', tabName !== 'requests');
    document.getElementById('gmPaneScoreboard')?.classList.toggle('hidden', tabName !== 'scoreboard');
  }

  document.querySelectorAll('#gmTabsBar .lab-gm-tab').forEach(btn => {
    btn.addEventListener('click', () => switchGradingTab(btn.dataset.gmtab));
  });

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

    const subTabBtn = document.querySelector('#gmTabsBar [data-gmtab="submissions"]');
    const reqTabBtn = document.querySelector('#gmTabsBar [data-gmtab="requests"]');
    if (subTabBtn) subTabBtn.classList.toggle('hidden', !isCreator);
    if (reqTabBtn) reqTabBtn.classList.toggle('hidden', !isCreator);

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
      inspEl.innerHTML = `<div class="lab-empty-inspector">Share this lab link with classmates. When they submit online, their work appears here for scoring.</div>`;
      return;
    }

    if (!activeInspectorUid || !subs.some(s => s.uid === activeInspectorUid)) {
      activeInspectorUid = subs[0].uid;
    }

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
      btn.addEventListener('click', () => {
        activeInspectorUid = btn.dataset.selectSub;
        renderSubmissionsTab(lab, subs);
      });
    });

    const sub = subs.find(s => s.uid === activeInspectorUid);
    if (!sub) return;

    const fmt = sub.labFormat || lab.labFormat;
    const maxM = Number(lab.maxMarks) || 25;
    const initScore = sub.score !== null && sub.score !== undefined ? sub.score : Math.round(maxM * 0.85);
    const repoHref = safeExternalUrl(sub.repoLink);

    let formatSpecificInspectorHtml = '';
    if (fmt === 'web_live') {
      const wf = sub.webFiles || {};
      const srcPreview = wf.html || wf.css || wf.js
        ? `<!-- HTML -->\n${wf.html || ''}\n\n/* CSS */\n${wf.css || ''}\n\n// JS\n${wf.js || ''}`
        : (sub.code || '');
      formatSpecificInspectorHtml = `
        <div style="margin:8px 0;">
          <button type="button" class="lab-run-btn" id="btnInspPreviewWeb">▶ Run Submitted Web Live Preview</button>
        </div>
        <iframe id="inspWebFrame" class="lab-preview-iframe hidden" sandbox="allow-scripts" title="Student Web Preview" style="margin-bottom:8px;"></iframe>
        <pre class="lab-insp-code">${escapeHtml(srcPreview || '(Empty code)')}</pre>
      `;
    } else if (fmt === 'code_algo') {
      formatSpecificInspectorHtml = `
        <pre class="lab-insp-code">${escapeHtml(sub.code || '(No code submitted)')}</pre>
        ${sub.outputText ? `
          <div style="margin-bottom:10px;">
            <strong style="font-size:0.78rem;color:var(--primary);">Student Terminal / Output:</strong>
            <div style="background:var(--surface);border:1px solid var(--border);padding:8px 10px;border-radius:10px;font-size:0.8rem;margin-top:4px;white-space:pre-wrap;">${escapeHtml(sub.outputText)}</div>
          </div>
        ` : ''}
      `;
    } else {
      const vivaHtml = (sub.vivaAnswers || []).map((v, idx) => `
        <div class="lab-viva-card" style="margin-bottom:6px;">
          <strong style="font-size:0.79rem;color:var(--primary);">Q${idx + 1}: ${escapeHtml(v.question)}</strong>
          <div style="font-size:0.81rem;margin-top:4px;color:var(--text-primary);white-space:pre-wrap;">${escapeHtml(v.answer || '(No answer)')}</div>
        </div>
      `).join('');
      formatSpecificInspectorHtml = `
        ${vivaHtml ? `<div style="margin:8px 0;">${vivaHtml}</div>` : ''}
        <div style="margin-bottom:10px;">
          <strong style="font-size:0.78rem;color:var(--primary);">Report / Observation Summary:</strong>
          <div style="background:var(--surface);border:1px solid var(--border);padding:10px;border-radius:10px;font-size:0.82rem;margin-top:4px;white-space:pre-wrap;">${escapeHtml(sub.reportNotes || sub.outputText || '(No written summary)')}</div>
        </div>
      `;
    }

    inspEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
        <div>
          <h3 style="margin:0;color:var(--primary);">${escapeHtml(sub.studentName)} <small style="font-weight:600;color:var(--text-secondary);">(${escapeHtml(sub.rollNumber || 'No Roll')})</small></h3>
          <div style="font-size:0.78rem;color:var(--text-secondary);margin-top:3px;">
            Steps done: ${(sub.checkedTasks || []).length}/${(lab.tasks || []).length} · Submitted: ${new Date(sub.submittedAt).toLocaleString()}
          </div>
        </div>
      </div>

      ${formatSpecificInspectorHtml}
      ${repoHref ? `<div style="margin-bottom:10px;font-size:0.82rem;">🔗 Attachment Link: <a href="${escapeHtml(repoHref)}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:700;">${escapeHtml(repoHref)}</a></div>` : ''}
      ${sub.screenshotBase64 ? `
        <div style="margin-bottom:10px;">
          <strong style="font-size:0.78rem;color:var(--primary);">Attached Screenshot / Diagram:</strong>
          <img src="${sub.screenshotBase64}" alt="Submission Screenshot" style="display:block;max-width:100%;max-height:220px;border-radius:10px;border:1px solid var(--border);margin-top:5px;">
        </div>
      ` : ''}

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
        frame.srcdoc = wf
          ? buildWebSandboxDocument(wf.html, wf.css, wf.js, false)
          : (sub.code || '');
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

      const updatedSub = {
        ...sub,
        score: scoreVal,
        status: verdict,
        feedback,
        awardedDeltaPoints: nextAwarded,
        gradedAt: new Date().toISOString()
      };

      if (!subsByLab[lab.id]) subsByLab[lab.id] = {};
      subsByLab[lab.id][sub.uid] = updatedSub;
      writeJsonStore(STORAGE_KEYS.SUBS, subsByLab);

      try {
        await setDoc(doc(db, 'labs', lab.id, 'submissions', sub.uid), updatedSub, { merge: true });
        // If current user graded themselves in preview, sync right away cleanly; other students auto-sync on load
        await syncPendingStudentPoints([lab]);
      } catch (err) {
        console.warn('Grade save note:', err);
        showCloudRulesNoticeIfNeeded(err);
      }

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
        ? `<span style="font-size:0.78rem;color:var(--text-secondary);">No pre-approved roll numbers yet. Anyone requesting joins via Approve below.</span>`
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
        try {
          await updateDoc(doc(db, 'labs', lab.id), { allowedRolls: nextRolls });
        } catch (err) {
          console.warn('Whitelist cache update:', err);
          showCloudRulesNoticeIfNeeded(err);
        }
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
        if (nextStatus === 'approved') {
          if (!nextApproved.includes(targetUid)) nextApproved.push(targetUid);
        } else {
          nextApproved = nextApproved.filter(id => id !== targetUid);
        }
        lab.approvedUids = nextApproved;

        try {
          await setDoc(doc(db, 'labs', lab.id, 'requests', targetUid), { status: nextStatus }, { merge: true });
          await updateDoc(doc(db, 'labs', lab.id), { approvedUids: nextApproved });
        } catch (err) {
          console.warn('Request update note:', err);
          showCloudRulesNoticeIfNeeded(err);
        }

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
              <strong style="color:var(--primary);">${escapeHtml(lab.name)} — ${rank <= 3 ? `Rank #${rank} Medal` : 'Merit Badge'}</strong>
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
          <div class="sb-row-avatar" style="background:var(--primary);">${escapeHtml(initials)}</div>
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
          } catch (err) { console.warn('Badge profile sync note:', err); }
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

  // Initial local render
  mergeAllLabs();

  // Live Firestore labs listener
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
      console.warn('Firestore labs listener fallback to local cache:', err);
      showCloudRulesNoticeIfNeeded(err);
      mergeAllLabs();
    });
  } catch {
    mergeAllLabs();
  }

  // Auth listener (keeps zero-blink rise_is_logged_in synced)
  onAuthStateChanged(auth, async (user) => {
    currentUser = user;
    if (user) {
      localStorage.setItem('rise_is_logged_in', '1');
      userProfile.uid = user.uid;
      try {
        const uSnap = await getDoc(doc(db, 'users', user.uid));
        if (uSnap.exists()) {
          const data = uSnap.data();
          userProfile.name = data.name || user.displayName || userProfile.name;
          userProfile.rollNumber = data.rollNumber || data.rollNo || userProfile.rollNumber;
          userProfile.semester = String(data.semester || userProfile.semester || '1');
          localStorage.setItem('studentName', userProfile.name);
          localStorage.setItem('studentSemester', userProfile.semester);
          if (userProfile.rollNumber) localStorage.setItem(STORAGE_KEYS.ROLL, userProfile.rollNumber);
        }
      } catch (err) { console.warn('Profile load note:', err); }
      renderLabs();
      await syncPendingStudentPoints(allLabs);
    } else {
      localStorage.removeItem('rise_is_logged_in');
    }
  });
});
