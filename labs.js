// labs.js — HTML-Only Lab Runner, Live Auto-Marks Detector, Wizard & Peer Grading Orchestrator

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

import { attachDropzoneController } from './upload.js?v=9';
import { extractRawContent, detectLabStructure } from './detector.js?v=9';
import {
  DEFAULT_WEB_STARTER,
  formatDeadlineCountdown,
  createCodeMirrorWrapper,
  initCreateWizard
} from './wizard.js?v=9';

const STORAGE_KEYS = {
  LABS: 'rise_labs_cache',
  SUBS: 'rise_lab_submissions_cache',
  REQS: 'rise_lab_requests_cache',
  LOCAL_UID: 'rise_local_uid',
  ROLL: 'rise_student_roll',
  THEME: 'rise_labs_theme'
};

const DEMO_QUIZ_STARTER = {
  html: `<div class="quiz-box" data-max-marks="20">
  <div class="quiz-head">
    <span class="pill">HTML AUTO-MARKS LAB</span>
    <h2>DOM &amp; Web Foundations Check (20 Marks)</h2>
    <p>Select answers below and click <strong>Submit &amp; Calculate Marks</strong>. RISE detects your score live.</p>
  </div>

  <form id="htmlLabQuizForm">
    <div class="q-item">
      <strong>1. Which HTML tag defines the main self-contained navigation links? (5 Marks)</strong>
      <label><input type="radio" name="q1" value="a"> &lt;section&gt;</label>
      <label><input type="radio" name="q1" value="nav"> &lt;nav&gt;</label>
      <label><input type="radio" name="q1" value="c"> &lt;aside&gt;</label>
    </div>

    <div class="q-item">
      <strong>2. Which method updates visible text without parsing HTML? (5 Marks)</strong>
      <label><input type="radio" name="q2" value="textContent"> element.textContent</label>
      <label><input type="radio" name="q2" value="b"> element.innerHTML</label>
      <label><input type="radio" name="q2" value="c"> document.write</label>
    </div>

    <div class="q-item">
      <strong>3. Which attribute isolates an iframe while allowing JS execution? (5 Marks)</strong>
      <label><input type="radio" name="q3" value="a"> defer</label>
      <label><input type="radio" name="q3" value="allow-scripts"> sandbox="allow-scripts"</label>
      <label><input type="radio" name="q3" value="c"> crossorigin</label>
    </div>

    <div class="q-item">
      <strong>4. Which CSS value lets a flex/grid container center cleanly? (5 Marks)</strong>
      <label><input type="radio" name="q4" value="center"> justify-content: center</label>
      <label><input type="radio" name="q4" value="b"> float: center</label>
      <label><input type="radio" name="q4" value="c"> align: middle</label>
    </div>

    <button type="submit" class="run-score-btn">Submit &amp; Calculate Marks ✓</button>
  </form>

  <div id="finalScore" class="score-result hidden" data-rise-score="0">Your Score: 0 / 20 Marks</div>
</div>`,
  css: `body {
  margin: 0;
  padding: 20px;
  font-family: system-ui, -apple-system, sans-serif;
  background: #f5f2eb;
  color: #062d27;
}
.quiz-box {
  max-width: 600px;
  margin: 0 auto;
  background: #ffffff;
  border: 1.5px solid rgba(6, 45, 39, 0.16);
  border-radius: 18px;
  padding: 20px 22px;
  box-shadow: 0 8px 24px rgba(6, 45, 39, 0.08);
}
.pill {
  display: inline-block;
  padding: 4px 10px;
  border-radius: 999px;
  background: #e8efe5;
  color: #064e3b;
  font-size: 11px;
  font-weight: 800;
}
.quiz-head h2 { margin: 8px 0 6px; font-size: 1.25rem; }
.quiz-head p { margin: 0 0 14px; font-size: 0.88rem; color: #52665f; }
.q-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  margin-bottom: 10px;
  border-radius: 12px;
  background: #f8faf7;
  border: 1px solid rgba(6, 45, 39, 0.12);
}
.q-item label { font-size: 0.86rem; cursor: pointer; display: flex; align-items: center; gap: 8px; }
.run-score-btn {
  width: 100%;
  margin-top: 6px;
  padding: 11px 18px;
  border-radius: 999px;
  border: none;
  background: #062d27;
  color: #c6f36b;
  font-weight: 800;
  font-size: 0.92rem;
  cursor: pointer;
}
.score-result {
  margin-top: 14px;
  padding: 12px 16px;
  border-radius: 12px;
  background: #ecfdf5;
  border: 1.5px solid #10b981;
  color: #065f46;
  font-weight: 800;
  font-size: 1rem;
  text-align: center;
}
.hidden { display: none; }`,
  js: `document.getElementById('htmlLabQuizForm').addEventListener('submit', function(e) {
  e.preventDefault();
  const ans = { q1: 'nav', q2: 'textContent', q3: 'allow-scripts', q4: 'center' };
  let marks = 0;
  Object.keys(ans).forEach((k) => {
    const picked = document.querySelector('input[name="' + k + '"]:checked');
    if (picked && picked.value === ans[k]) marks += 5;
  });
  const out = document.getElementById('finalScore');
  out.classList.remove('hidden');
  out.setAttribute('data-rise-score', String(marks));
  out.textContent = 'Your Score: ' + marks + ' / 20 Marks';
  if (typeof window.riseReportScore === 'function') {
    window.riseReportScore(marks, 20, 'Interactive Quiz Score Calculated');
  }
});`
};

const SEED_LABS = [
  {
    id: 'demo_html_marks_quiz',
    labFormat: 'web_live',
    name: 'Universal HTML Lab (Interactive Demo)',
    organizer: 'RISE Lab Mentor',
    creatorUid: 'system_demo',
    subject: 'All Types · HTML Lab',
    desc: 'One universal HTML runner supporting quizzes, coding, simulators & practicals. Run & answer to see marks detected automatically on RISE, or upload any .html file above.',
    semester: 'all',
    maxMarks: 20,
    deadline: '2026-12-31',
    accessMode: 'open',
    allowedRolls: [],
    approvedUids: [],
    badgeMode: 'podium',
    starterWeb: { ...DEMO_QUIZ_STARTER },
    tasks: [
      { title: 'Run HTML Practical in Live Sandbox', expected: 'Interactive lab loads cleanly', marks: 5 },
      { title: 'Complete & Record Marks on RISE', expected: 'Detected score displayed on Lab card & scoreboard', marks: 15 }
    ],
    createdAt: '2026-12-21T10:00:00.000Z',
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
  }[ch]));
}

function safeExternalUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href;
  } catch {}
  return '';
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
    console.warn('Storage limit warning:', err);
  }
}

function getLocalUid() {
  let uid = localStorage.getItem(STORAGE_KEYS.LOCAL_UID);
  if (!uid) {
    uid = 'local_student_' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(STORAGE_KEYS.LOCAL_UID, uid);
  }
  return uid;
}

function isHtmlCapableLab(lab) {
  if (!lab || typeof lab !== 'object') return false;
  if (lab.labFormat === 'web_live') return true;
  if (lab.starterWeb && (lab.starterWeb.html || lab.starterWeb.rawHtml)) return true;
  return false;
}

function createMedalSvgUri(tier) {
  const styles = {
    gold: { rim: '#D97706', faceA: '#FEF08A', faceB: '#F59E0B', ribA: '#064E3B', ribB: '#10B981', label: '1ST', text: '#78350F' },
    silver: { rim: '#64748B', faceA: '#F8FAFC', faceB: '#CBD5E1', ribA: '#1E293B', ribB: '#475569', label: '2ND', text: '#334155' },
    bronze: { rim: '#9A3412', faceA: '#FED7AA', faceB: '#CD7F32', ribA: '#7C2D12', ribB: '#B45309', label: '3RD', text: '#431407' },
    finisher: { rim: '#059669', faceA: '#ECFDF5', faceB: '#10B981', ribA: '#064E3B', ribB: '#C4F135', label: 'LAB', text: '#064E3B' }
  };
  const s = styles[tier] || styles.finisher;
  const uid = 'm_' + tier;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
    <defs>
      <linearGradient id="${uid}_r" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${s.ribA}"/><stop offset="100%" stop-color="${s.ribB}"/></linearGradient>
      <linearGradient id="${uid}_f" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${s.faceA}"/><stop offset="100%" stop-color="${s.faceB}"/></linearGradient>
    </defs>
    <polygon points="34,6 54,6 64,46 44,46" fill="url(#${uid}_r)"/>
    <polygon points="66,6 86,6 76,46 56,46" fill="url(#${uid}_r)" opacity="0.92"/>
    <circle cx="60" cy="70" r="40" fill="${s.rim}"/>
    <circle cx="60" cy="70" r="34" fill="url(#${uid}_f)"/>
    <circle cx="60" cy="70" r="27" fill="none" stroke="${s.rim}" stroke-width="1.5" stroke-dasharray="3 3" opacity="0.6"/>
    <text x="60" y="76" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="900" font-size="18" fill="${s.text}">${s.label}</text>
  </svg>`;
  return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
}

function compressImageFile(file, maxDim = 640, cropSquare = false) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        if (cropSquare) {
          canvas.width = maxDim;
          canvas.height = maxDim;
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          canvas.getContext('2d').drawImage(img, sx, sy, minSide, minSide, 0, 0, maxDim, maxDim);
        } else {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        }
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Build isolated HTML sandbox srcdoc preserving <head> assets + injecting live console & auto-marks bridge.
 */
function buildWebSandboxDocument(starterWebOrHtml, cssPart = '', jsPart = '', enableConsoleAndMarksHook = true) {
  const isObj = starterWebOrHtml && typeof starterWebOrHtml === 'object';
  const html = isObj ? (starterWebOrHtml.html || '') : (starterWebOrHtml || '');
  const css = isObj ? (starterWebOrHtml.css || '') : (cssPart || '');
  const js = isObj ? (starterWebOrHtml.js || '') : (jsPart || '');
  const headAssets = isObj ? (starterWebOrHtml.headAssets || '') : '';
  const bodyAttrs = isObj && starterWebOrHtml.bodyAttrs ? ' ' + starterWebOrHtml.bodyAttrs : '';

  const bridgeScript = enableConsoleAndMarksHook
    ? `<script>
        (function(){
          try { window.localStorage.setItem('__rise_t','1'); window.localStorage.removeItem('__rise_t'); } catch (_e) {
            var mem = {};
            var makeStore = function(){ return { getItem: function(k){ return Object.prototype.hasOwnProperty.call(mem,k) ? mem[k] : null; }, setItem: function(k,v){ mem[String(k)] = String(v); }, removeItem: function(k){ delete mem[k]; }, clear: function(){ mem = {}; }, key: function(i){ return Object.keys(mem)[i] || null; }, get length(){ return Object.keys(mem).length; } }; };
            try { Object.defineProperty(window, 'localStorage', { value: makeStore() }); } catch(_){}
            try { Object.defineProperty(window, 'sessionStorage', { value: makeStore() }); } catch(_){}
          }

          var oLog = console.log, oErr = console.error;
          function checkTextForScore(txt, srcLabel) {
            var s = String(txt || '').replace(/\\s+/g, ' ').trim();
            if (!s) return;
            var rm = s.match(/(?:score|marks|points|result|grade)\\s*(?:is|=|:)?\\s*(\\d+(?:\\.\\d+)?)\\s*(?:\\/|out\\s+of)\\s*(\\d+(?:\\.\\d+)?)/i)
              || s.match(/\\b(?:scored|earned|passed|got)\\s*(\\d+(?:\\.\\d+)?)\\s*(?:\\/|out\\s+of)\\s*(\\d+(?:\\.\\d+)?)/i);
            if (rm) sendScore(Number(rm[1]), Number(rm[2]), srcLabel, s.slice(0, 80));
          }
          console.log = function(){ var msg = Array.from(arguments).join(' '); parent.postMessage({ type: 'rise-lab-console', level: 'log', text: msg }, '*'); checkTextForScore(msg, 'console.log'); oLog.apply(console, arguments); };
          console.error = function(){ parent.postMessage({ type: 'rise-lab-console', level: 'error', text: Array.from(arguments).join(' ') }, '*'); oErr.apply(console, arguments); };
          window.alert = function(msg){ var text = String(msg || ''); parent.postMessage({ type: 'rise-lab-console', level: 'log', text: '[Alert] ' + text }, '*'); checkTextForScore(text, 'HTML alert()'); };
          window.addEventListener('error', function(ev){ parent.postMessage({ type: 'rise-lab-console', level: 'error', text: ev.message }, '*'); });

          var lastSentKey = '';
          var hasInteracted = false;
          var baselineSignature = null;

          function sendScore(score, maxMarks, source, detail) {
            var s = Number(score);
            if (!Number.isFinite(s) || s < 0) return;
            var m = Number(maxMarks);
            var cleanMax = (Number.isFinite(m) && m > 0) ? m : null;
            var key = s + '/' + (cleanMax || '') + '|' + (source || '');
            if (key === lastSentKey) return;
            lastSentKey = key;
            parent.postMessage({
              type: 'rise-lab-marks',
              score: s,
              maxMarks: cleanMax,
              source: source || 'html-dom',
              detail: detail || ''
            }, '*');
          }

          window.riseReportScore = function(score, maxMarks, detail) {
            sendScore(score, maxMarks, 'riseReportScore()', detail || 'Reported via JS API');
          };

          window.addEventListener('message', function(ev) {
            var d = ev && ev.data;
            if (!d || typeof d !== 'object') return;
            if (d.type === 'rise-lab-score' || d.type === 'quiz-score' || d.type === 'lab-score') {
              var sc = d.score !== undefined ? d.score : (d.marks !== undefined ? d.marks : d.obtainedMarks);
              var mx = d.maxMarks !== undefined ? d.maxMarks : (d.totalMarks !== undefined ? d.totalMarks : d.total);
              if (sc !== undefined) sendScore(sc, mx, 'postMessage', d.detail || 'Reported via postMessage');
            }
          });

          function readAttrMarks() {
            var containerMaxEl = document.querySelector('[data-max-marks], [data-total-marks]');
            var fallbackMax = containerMaxEl ? Number(containerMaxEl.getAttribute('data-max-marks') || containerMaxEl.getAttribute('data-total-marks')) : null;
            var nodes = document.querySelectorAll('[data-rise-score], [data-obtained-marks], [data-score], [data-marks]');
            for (var i = nodes.length - 1; i >= 0; i--) {
              var el = nodes[i];
              var rawVal = el.getAttribute('data-rise-score')
                || el.getAttribute('data-obtained-marks')
                || el.getAttribute('data-score')
                || el.getAttribute('data-marks');
              var num = Number(rawVal);
              if (!Number.isFinite(num)) continue;
              var visible = el.offsetParent !== null || window.getComputedStyle(el).display !== 'none';
              var elMax = Number(el.getAttribute('data-max-marks') || el.getAttribute('data-total-marks')) || fallbackMax;
              if (hasInteracted || (visible && num > 0 && el.hasAttribute('data-rise-score'))) {
                return { score: num, maxMarks: elMax, source: 'HTML data attribute', detail: el.textContent.trim().slice(0, 80) };
              }
            }
            return null;
          }

          function readScoreSelectors() {
            var selectors = '#finalScore, #final-score, #score, #totalScore, #total-score, #marks, #obtainedMarks, #marksObtained, #resultScore, #grade, .final-score, .score-value, .marks-obtained, .result-score, .quiz-result';
            var els = document.querySelectorAll(selectors);
            for (var i = 0; i < els.length; i++) {
              var el = els[i];
              var visible = el.offsetParent !== null || window.getComputedStyle(el).display !== 'none';
              if (!visible) continue;
              var selfTxt = (el.textContent || '').trim();
              var parentTxt = (el.parentElement ? el.parentElement.textContent : selfTxt).trim();
              var txt = /score|marks|points|result|grade|\\/|out\\s+of/i.test(selfTxt) ? selfTxt : parentTxt;
              if (!txt) continue;
              var ratio = txt.match(/(\\d+(?:\\.\\d+)?)\\s*(?:\\/|out\\s+of)\\s*(\\d+(?:\\.\\d+)?)/i);
              if (ratio) {
                var s = Number(ratio[1]), m = Number(ratio[2]);
                if (hasInteracted || s > 0) return { score: s, maxMarks: m, source: 'Score element', detail: txt.slice(0, 80) };
              }
              var single = txt.match(/(?:score|marks|points|result)?\\s*(?:is|=|:)?\\s*(\\d+(?:\\.\\d+)?)/i);
              if (single && (hasInteracted || Number(single[1]) > 0)) {
                return { score: Number(single[1]), maxMarks: null, source: 'Score element', detail: txt.slice(0, 80) };
              }
            }
            return null;
          }

          function readBodyResultPatterns() {
            if (!document.body || !hasInteracted) return null;
            var txt = (document.body.innerText || '').replace(/\\s+/g, ' ');
            var m1 = txt.match(/(?:your\\s+|final\\s+|obtained\\s+)?(?:score|marks(?:\\s+obtained)?|result)\\s*(?:is|=|:)?\\s*(\\d+(?:\\.\\d+)?)\\s*(?:\\/|out\\s+of)\\s*(\\d+(?:\\.\\d+)?)/i);
            if (m1) return { score: Number(m1[1]), maxMarks: Number(m1[2]), source: 'Result text scan', detail: m1[0].slice(0, 80) };

            var m2 = txt.match(/\\b(?:you\\s+scored|earned|achieved|got)\\s*(\\d+(?:\\.\\d+)?)\\s*(?:\\/|out\\s+of)\\s*(\\d+(?:\\.\\d+)?)\\b/i);
            if (m2) return { score: Number(m2[1]), maxMarks: Number(m2[2]), source: 'Result text scan', detail: m2[0].slice(0, 80) };

            var m3 = txt.match(/(\\d+(?:\\.\\d+)?)\\s*(?:\\/|out\\s+of)\\s*(\\d+(?:\\.\\d+)?)\\s*(?:marks?|pts?|points?|correct|passed)\\b/i);
            if (m3) return { score: Number(m3[1]), maxMarks: Number(m3[2]), source: 'Result text scan', detail: m3[0].slice(0, 80) };

            var m4 = txt.match(/(?:your\\s+score|final\\s+score|marks\\s+obtained|score\\s+earned|total\\s+points)\\s*(?:is|=|:)\\s*(\\d+(?:\\.\\d+)?)(?!\\s*%|\\s*\\/)/i);
            if (m4) return { score: Number(m4[1]), maxMarks: null, source: 'Score text scan', detail: m4[0].slice(0, 80) };

            var m5 = txt.match(/(?:accuracy|result|final\\s+score|score)\\s*[:=]?\\s*(\\d{1,3})\\s*%/i);
            if (m5) {
              var pctVal = Math.min(100, Math.max(0, Number(m5[1])));
              return { score: pctVal, maxMarks: 100, source: 'Percentage scan', detail: m5[0].slice(0, 80) };
            }
            return null;
          }

          function scanMarksNow() {
            var hit = readAttrMarks() || readScoreSelectors() || readBodyResultPatterns();
            if (!hit) return;
            var sig = hit.score + '/' + (hit.maxMarks || '') + '|' + (hit.detail || '');
            if (!hasInteracted && baselineSignature === null) {
              baselineSignature = sig;
              if (hit.score === 0) return;
            }
            if (hasInteracted && baselineSignature && sig === baselineSignature && hit.score === 0) return;
            sendScore(hit.score, hit.maxMarks, hit.source, hit.detail);
          }

          var scanTimer = null;
          function scheduleScan(markInteracted) {
            if (markInteracted) hasInteracted = true;
            clearTimeout(scanTimer);
            scanTimer = setTimeout(scanMarksNow, 110);
          }

          ['click', 'change', 'submit', 'input'].forEach(function(evtName) {
            document.addEventListener(evtName, function() { scheduleScan(true); }, true);
          });

          window.addEventListener('DOMContentLoaded', function() {
            baselineSignature = null;
            setTimeout(function() { scanMarksNow(); }, 180);
            if (document.body && typeof MutationObserver !== 'undefined') {
              var mo = new MutationObserver(function() {
                if (hasInteracted) scheduleScan(false);
              });
              mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
            }
          });
        })();
      <\/script>`
    : '';

  const safeJs = String(js || '').replace(/<\/script>/gi, '<\\/script>');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  ${bridgeScript}
  ${headAssets}
  <style>${css}</style>
</head>
<body${bodyAttrs}>
${html}
<script>
${safeJs}
<\/script>
</body>
</html>`;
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

  let filterAccess = 'all';
  let searchTerm = '';

  let pendingDeepLinkLabId = new URLSearchParams(window.location.search).get('lab') || '';
  let pendingMainDetected = null;
  let pendingMainFileSummary = null;
  let pendingQuickLabId = '';

  let podiumBadgesState = {
    gold: createMedalSvgUri('gold'),
    silver: createMedalSvgUri('silver'),
    bronze: createMedalSvgUri('bronze')
  };

  let activeRequestLabId = null;
  let activeWorkspaceLabId = null;
  let activeWorkspaceScreenshot = '';
  let activeWorkspaceChecked = new Set();
  let activeDetectedMarks = null;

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

  if (skeletonEl) {
    skeletonEl.classList.remove('hidden');
    setTimeout(() => skeletonEl.classList.add('hidden'), 2200);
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

  // ===== FRIENDLY CLOUD SYNC NOTICE =====
  let cloudBannerDismissed = false;
  function showCloudRulesNoticeIfNeeded(err) {
    if (cloudBannerDismissed) return;
    if (!err) return;
    const msgEl = document.getElementById('labsSyncNoticeText');
    if (msgEl) {
      msgEl.textContent = currentUser
        ? "Couldn't sync shared labs with the server right now. Your labs and scores are saved safely on this device."
        : 'Sign in with your campus account to sync labs across devices — working in local device mode for now.';
    }
    cloudRulesBanner?.classList.remove('hidden');
  }

  document.getElementById('btnDismissCloudBanner')?.addEventListener('click', () => {
    cloudBannerDismissed = true;
    cloudRulesBanner?.classList.add('hidden');
  });

  document.getElementById('btnRetryLabsSync')?.addEventListener('click', async () => {
    const btn = document.getElementById('btnRetryLabsSync');
    if (btn) { btn.disabled = true; btn.textContent = 'Retrying...'; }
    try {
      const snap = await getDocs(query(collection(db, 'labs'), orderBy('createdAt', 'desc')));
      remoteLabsLoaded = true;
      remoteLabs = [];
      snap.forEach(d => remoteLabs.push({ id: d.id, ...d.data() }));
      cloudRulesBanner?.classList.add('hidden');
      mergeAllLabs();
      await preloadLabCounts(allLabs);
      showToast('✓ Cloud sync restored!');
    } catch (err) {
      showCloudRulesNoticeIfNeeded(err);
      showToast('Still unable to reach cloud sync — keeping local device copy.');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Retry Sync'; }
    }
  });

  function activeUid() {
    return currentUser?.uid || userProfile.uid;
  }

  function copyLabShareLink(labId) {
    const url = `${window.location.origin}${window.location.pathname}?lab=${encodeURIComponent(labId)}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url)
        .then(() => showToast('✓ Direct HTML Lab invite link copied!'))
        .catch(() => window.prompt('Share this direct HTML Lab link:', url));
    } else {
      window.prompt('Share this direct HTML Lab link:', url);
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

  // ===== AUTO-SYNC GRADED POINTS TO STUDENT PROFILE =====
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
        showToast(`🎉 +${totalToAdd} HTML Lab points synced to your RISE profile!`);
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

  // ===== RENDER HTML LAB CARD & STATS =====
  function computeCardProgress(lab, mySub, uid) {
    const totalTasks = Math.max(1, (lab.tasks || []).length);
    const maxM = Math.max(1, Number(lab.maxMarks) || 25);
    if (mySub) {
      if (mySub.status === 'graded') {
        const pct = Math.min(100, Math.round(((mySub.score || 0) / maxM) * 100));
        return { pct, label: `Score: ${mySub.score} / ${maxM} Marks (${pct}%)` };
      }
      if (mySub.status === 'submitted') {
        if (mySub.detectedScore !== undefined && mySub.detectedScore !== null) {
          const pct = Math.min(100, Math.round((mySub.detectedScore / maxM) * 100));
          return { pct, label: `Detected: ${mySub.detectedScore} / ${maxM} (${pct}%)` };
        }
        return { pct: 100, label: 'Submitted Online · Pending Review' };
      }
    }
    const draft = lab.isPreview ? null : readJsonStore(`rise_lab_draft_${lab.id}_${uid}`, null);
    if (draft?.detectedScore !== undefined && draft?.detectedScore !== null) {
      const pct = Math.min(100, Math.round((draft.detectedScore / maxM) * 100));
      return { pct, label: `Detected: ${draft.detectedScore} / ${maxM} Marks (${pct}%)` };
    }
    const rawDoneSteps = mySub ? (mySub.checkedTasks || []).length : (draft?.checked?.length || 0);
    const doneSteps = Math.min(totalTasks, Math.max(0, rawDoneSteps));
    const pct = Math.min(100, Math.round((doneSteps / totalTasks) * 100));
    return { pct, label: `Progress: ${doneSteps}/${totalTasks} steps (${pct}%)` };
  }

  function renderLabCardHtml(lab) {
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
    const maxM = Number(lab.maxMarks) || 25;

    let statusStripHtml = '';
    if (mySub) {
      if (mySub.status === 'graded') {
        const tag = mySub.autoDetected ? '✓ Auto-Detected Score' : '✓ Graded Score';
        statusStripHtml = `<div class="lab-user-status-strip status-graded"><span>${tag}: ${mySub.score}/${maxM} Marks</span><span>View Medal ↗</span></div>`;
      } else if (mySub.status === 'revision') {
        statusStripHtml = `<div class="lab-user-status-strip status-revision"><span>↺ Revision Requested</span><span>Edit &amp; Resubmit</span></div>`;
      } else {
        statusStripHtml = `<div class="lab-user-status-strip status-submitted"><span>📝 Submitted Online</span><span>Waiting Review</span></div>`;
      }
    } else if (!isCreator && isSelective && !lab.isPreview) {
      if (accessState === 'approved') {
        statusStripHtml = `<div class="lab-user-status-strip status-approved"><span>✓ Approved Seat</span><span>Run HTML Lab</span></div>`;
      } else if (accessState === 'pending') {
        statusStripHtml = `<div class="lab-user-status-strip status-pending"><span>⏳ Join Request Pending</span><span>Creator Review</span></div>`;
      } else if (accessState === 'rejected') {
        statusStripHtml = `<div class="lab-user-status-strip status-revision"><span>✕ Request Declined</span><span>Re-apply with Roll No.</span></div>`;
      }
    }

    let primaryBtnHtml = '';
    if (accessState === 'creator' || accessState === 'approved') {
      const label = mySub ? '▶ Open & Run HTML Lab →' : (isCreator ? '▶ Run & Preview Lab →' : '▶ Run HTML Lab →');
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

    return `
      <div class="event-card lab-card fmt-card-web">
        <div class="ec-header">
          <div class="lab-card-badges">
            <span class="lab-access-pill ${isSelective ? 'is-selective' : 'is-open'}">
              ${isSelective ? '🔒 Selective' : '🌐 Open'}
            </span>
            <span class="lab-subject-pill">${escapeHtml(lab.subject || 'HTML Lab')}</span>
          </div>
          <span class="lab-countdown-pill ${cd.cls}">${escapeHtml(cd.text)}</span>
        </div>

        <h3 class="ec-title">${escapeHtml(lab.name)}</h3>
        <p class="ec-desc">${escapeHtml(lab.desc)}</p>

        <div class="lab-meta-grid">
          <span class="lab-meta-item"><span>Marks</span><strong>${maxM}</strong></span>
          <span class="lab-meta-item"><span>Steps</span><strong>${(lab.tasks || []).length}</strong></span>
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

  async function persistNewHtmlLab(newLabPayload) {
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

    mergeAllLabs();
    return { createdId, syncedRemote, cachedLab };
  }

  // ===== INITIALIZE 4-STEP HTML LAB WIZARD =====
  const wizardCtrl = initCreateWizard({
    getUserProfile: () => userProfile,
    getActiveUid: () => activeUid(),
    podiumBadgesState,
    createMedalSvgUri,
    compressImageFile,
    showToast,
    onPublishLab: async (newLabPayload) => {
      const { createdId, syncedRemote } = await persistNewHtmlLab(newLabPayload);
      closeAllModals();
      showToast(syncedRemote ? '✓ HTML Lab published & launched!' : '✓ HTML Lab saved & running live!');
      openWorkspaceModal(createdId, 'live');
    }
  });

  // ===== MAIN PAGE HTML-ONLY DROPZONE (Upload -> Auto-Build -> Run Live Lab Immediately!) =====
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
      setProgress(92, 'Detecting HTML lab & marks...');
      pendingMainDetected = detectLabStructure({
        fileName: file.name,
        ext,
        rawText: unpacked.rawText
      });

      const f = pendingMainDetected.fields;
      const baseNameTitle = file.name.replace(/\.(html?|HTM?)$/i, '').replace(/[_-]+/g, ' ').trim() || 'Uploaded HTML Lab';
      const resolvedTitle = f.title || baseNameTitle;
      const explicitMax = Boolean(f.maxMarks);
      const resolvedMarks = f.maxMarks || 25;
      const resolvedTasks = (f.tasks && f.tasks.length > 0)
        ? f.tasks.map(t => ({
            title: t.title,
            expected: t.expected || 'Completed in HTML lab',
            marks: t.marks || Math.max(1, Math.round(resolvedMarks / f.tasks.length))
          }))
        : [
            { title: `Run ${file.name} in Live Sandbox`, expected: 'HTML lab executes cleanly', marks: Math.ceil(resolvedMarks * 0.5) },
            { title: 'Auto-Detect & Record Earned Marks', expected: 'Score detected from running HTML lab', marks: Math.max(1, resolvedMarks - Math.ceil(resolvedMarks * 0.5)) }
          ];

      const instantLabPayload = {
        labFormat: 'web_live',
        name: resolvedTitle,
        organizer: (userProfile.name && userProfile.name !== 'RISE Scholar') ? userProfile.name : (localStorage.getItem('studentName') || 'Student Mentor'),
        creatorUid: activeUid(),
        subject: f.subject || 'HTML Live Lab',
        maxMarks: resolvedMarks,
        _defaultMaxMarks: !explicitMax,
        _autoCreatedFromHtml: true,
        sourceFileName: file.name,
        detectedMarksSource: f.detectedMarksSource || '',
        deadline: f.deadline || '',
        desc: f.aim || `Uploaded HTML file (${file.name}). Run & interact with the practical below to auto-detect marks and show your score on RISE.`,
        semester: 'all',
        accessMode: 'open',
        allowedRolls: [],
        approvedUids: [],
        tasks: resolvedTasks,
        badgeMode: 'podium',
        podiumBadges: { ...podiumBadgesState },
        badgeImage: null,
        starterWeb: f.webFiles,
        createdAt: new Date().toISOString()
      };

      setProgress(97, 'Launching live HTML lab...');
      const { createdId } = await persistNewHtmlLab(instantLabPayload);
      pendingQuickLabId = createdId;

      pendingMainFileSummary = {
        name: file.name,
        size: file.size,
        status: f.detectedMarksSource ? `Detected ${resolvedMarks} Marks ✓` : `Ready (${resolvedMarks} Marks)`
      };

      document.getElementById('btnRunMainUploadNow')?.classList.remove('hidden');
      document.getElementById('btnOpenWizardWithUpload')?.classList.remove('hidden');
      showToast(`✓ Running "${resolvedTitle}" (${resolvedMarks} Marks detected) as live HTML lab!`);
      openWorkspaceModal(createdId, 'live');
    },
    onFileCleared: () => {
      pendingMainDetected = null;
      pendingMainFileSummary = null;
      pendingQuickLabId = '';
      document.getElementById('btnRunMainUploadNow')?.classList.add('hidden');
      document.getElementById('btnOpenWizardWithUpload')?.classList.add('hidden');
    }
  });

  document.getElementById('btnRunMainUploadNow')?.addEventListener('click', () => {
    if (pendingQuickLabId && allLabs.some(l => l.id === pendingQuickLabId)) {
      openWorkspaceModal(pendingQuickLabId, 'live');
    } else if (pendingMainDetected) {
      wizardCtrl?.openWizard({
        detectedPayload: pendingMainDetected,
        fileSummary: pendingMainFileSummary
      });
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

  // ===== MERGE & RENDER HTML LABS =====
  function mergeAllLabs() {
    const localLabs = readJsonStore(STORAGE_KEYS.LABS, []);
    const map = new Map();
    if (!remoteLabsLoaded || remoteLabs.length === 0) {
      SEED_LABS.forEach(l => map.set(l.id, l));
    }
    remoteLabs.filter(isHtmlCapableLab).forEach(l => map.set(l.id, l));
    localLabs.filter(isHtmlCapableLab).forEach(l => {
      if (!map.has(l.id)) map.set(l.id, l);
    });
    allLabs = Array.from(map.values())
      .map(l => ({ ...l, labFormat: 'web_live' }))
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
    if (state === 'creator' || state === 'approved') openWorkspaceModal(found.id, 'live');
    else if (state === 'pending') showToast(`Access request for "${found.name}" is pending creator approval.`);
    else openRequestAccessModal(found.id);
  }

  function renderLabs() {
    if (!labsSectionsHost) return;
    const uid = activeUid();
    updateHeroStats();

    const setEl = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
    setEl('countFormatAll', allLabs.length);

    const applyFilters = (lab) => {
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

    const filteredLabs = allLabs.filter(applyFilters);
    const cardsHtml = filteredLabs.map(lab => renderLabCardHtml(lab)).join('');
    const createTileHtml = `
      <div class="lab-card-create-slot" id="btnGridCreateHtmlLab" role="button" tabindex="0">
        <div class="add-icon-wrap">+</div>
        <strong>+ Create / Upload HTML Lab</strong>
        <span>Upload an <code>.html</code> / <code>.htm</code> file or build a new live HTML practical with auto marks detection.</span>
      </div>
    `;

    labsSectionsHost.innerHTML = `
      <div class="lab-section-grid">${cardsHtml}${createTileHtml}</div>
    `;

    const slot = document.getElementById('btnGridCreateHtmlLab');
    if (slot) {
      slot.addEventListener('click', () => wizardCtrl?.openWizard());
      slot.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          wizardCtrl?.openWizard();
        }
      });
    }

    labsSectionsHost.querySelectorAll('[data-open-ws]').forEach(btn => btn.addEventListener('click', () => openWorkspaceModal(btn.dataset.openWs, 'live')));
    labsSectionsHost.querySelectorAll('[data-req-lab]').forEach(btn => btn.addEventListener('click', () => openRequestAccessModal(btn.dataset.reqLab)));
    labsSectionsHost.querySelectorAll('[data-manage-lab]').forEach(btn => btn.addEventListener('click', () => openGradingModal(btn.dataset.manageLab, 'submissions')));
    labsSectionsHost.querySelectorAll('[data-board-lab]').forEach(btn => btn.addEventListener('click', () => openGradingModal(btn.dataset.boardLab, 'scoreboard')));
    labsSectionsHost.querySelectorAll('[data-share-lab]').forEach(btn => btn.addEventListener('click', () => copyLabShareLink(btn.dataset.shareLab)));
    labsSectionsHost.querySelectorAll('[data-del-lab]').forEach(btn => btn.addEventListener('click', () => handleDeleteLab(btn.dataset.delLab)));
  }

  async function handleDeleteLab(labId) {
    const lab = allLabs.find(l => l.id === labId);
    if (!lab || !confirm(`Delete HTML lab "${lab.name}"?`)) return;
    try { await deleteDoc(doc(db, 'labs', labId)); } catch (err) { console.warn('Delete note:', err); }
    const existingCache = readJsonStore(STORAGE_KEYS.LABS, []);
    writeJsonStore(STORAGE_KEYS.LABS, existingCache.filter(l => l.id !== labId));
    remoteLabs = remoteLabs.filter(l => l.id !== labId);
    if (pendingQuickLabId === labId) pendingQuickLabId = '';
    mergeAllLabs();
    showToast('HTML Lab removed.');
  }

  // ===== SELECTIVE REQUEST ACCESS =====
  function openRequestAccessModal(labId) {
    const lab = allLabs.find(l => l.id === labId);
    if (!lab) return;
    activeRequestLabId = labId;
    document.getElementById('reqLabTitleLabel').textContent =
      `Selective HTML Lab: "${lab.name}". Send your Roll No. to request creator approval${lab.allowedRolls?.length ? ' (or auto-enter if pre-approved)' : ''}.`;
    document.getElementById('reqStudentName').value = userProfile.name || '';
    document.getElementById('reqStudentRoll').value = userProfile.rollNumber || '';
    document.getElementById('reqStudentSem').value = String(userProfile.semester || '1');
    document.getElementById('reqNote').value = '';
    labRequestModalOverlay?.classList.add('active');
  }

  document.getElementById('formRequestLabAccess')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const submitBtn = form?.querySelector('button[type="submit"]');
    if (submitBtn && submitBtn.disabled) return;
    const lab = allLabs.find(l => l.id === activeRequestLabId);
    if (!lab) return;
    if (submitBtn) submitBtn.disabled = true;
    try {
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
      showToast('✓ Pre-approved roll matched! Running HTML Lab...');
      openWorkspaceModal(lab.id, 'live');
    } else {
      showToast('✓ Join request sent to creator!');
    }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  // ===== SPACIOUS HTML LIVE RUNNER & AUTO-MARKS DETECTOR WORKSPACE =====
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
        repoLink: document.getElementById('wsRepoLink')?.value || '',
        checked: Array.from(activeWorkspaceChecked),
        screenshot: activeWorkspaceScreenshot || '',
        detectedScore: activeDetectedMarks ? activeDetectedMarks.score : null,
        detectedMax: activeDetectedMarks ? activeDetectedMarks.maxMarks : null
      };
      writeJsonStore(key, draft);
      const badge = document.getElementById('wsDraftStatus');
      if (badge) badge.textContent = 'Draft saved ✓';
    }, 100);
  }

  const wsCmHtml = createCodeMirrorWrapper(document.getElementById('wsWebHtmlEditor'), 'xml', saveWorkspaceDraft);
  const wsCmCss = createCodeMirrorWrapper(document.getElementById('wsWebCssEditor'), 'css', saveWorkspaceDraft);
  const wsCmJs = createCodeMirrorWrapper(document.getElementById('wsWebJsEditor'), 'javascript', saveWorkspaceDraft);

  function updateDetectedMarksCardUi(lab, scoreVal, maxVal, sourceLabel = '', detailText = '') {
    const card = document.getElementById('wsDetectedMarksCard');
    const badge = document.getElementById('wsDetectedMarksBadge');
    const scoreEl = document.getElementById('wsDetectedMarksScore');
    const pctEl = document.getElementById('wsDetectedMarksPct');
    const barEl = document.getElementById('wsDetectedMarksBar');
    const metaEl = document.getElementById('wsDetectedMarksMeta');
    const saveBtn = document.getElementById('btnSaveDetectedScore');
    const labMax = Math.max(1, Number(lab?.maxMarks) || 25);

    if (scoreVal === null || scoreVal === undefined) {
      card?.classList.remove('is-detected');
      if (badge) badge.textContent = 'Listening...';
      if (scoreEl) scoreEl.textContent = `— / ${labMax}`;
      if (pctEl) pctEl.textContent = '0%';
      const hdrPill = document.getElementById('wsHeaderMarksPill');
      if (hdrPill) hdrPill.textContent = `🎯 Marks: — / ${labMax}`;
      if (barEl) barEl.style.width = '0%';
      if (metaEl) metaEl.textContent = `Interact with the running HTML lab to automatically detect your score (Max: ${labMax} Marks) and show it on RISE.`;
      saveBtn?.classList.add('hidden');
      return;
    }

    const effMax = Math.max(1, Number(maxVal) || labMax);
    const pct = Math.min(100, Math.max(0, Math.round((scoreVal / effMax) * 100)));
    card?.classList.add('is-detected');
    if (badge) badge.textContent = '✓ Marks Detected';
    if (scoreEl) scoreEl.textContent = `${scoreVal} / ${effMax} Marks`;
    if (pctEl) pctEl.textContent = `${pct}%`;
    const hdrPill = document.getElementById('wsHeaderMarksPill');
    if (hdrPill) hdrPill.textContent = `✓ ${scoreVal} / ${effMax} Marks (${pct}%)`;
    if (barEl) barEl.style.width = `${pct}%`;
    if (metaEl) {
      metaEl.textContent = `Detected via ${sourceLabel || 'HTML Lab'}${detailText ? `: "${detailText}"` : ''}. Score is shown live on your RISE Lab Card & Hero Scoreboard.`;
    }
    saveBtn?.classList.remove('hidden');
  }

  function updateWorkspaceStatusBanner(lab, mySub) {
    const banner = document.getElementById('wsStatusBanner');
    if (!banner) return;
    const maxM = Number(lab.maxMarks) || 25;
    banner.className = 'lab-status-banner';
    if (!mySub) {
      banner.classList.add('hidden');
      banner.innerHTML = '';
      return;
    }
    if (mySub.status === 'graded') {
      const label = mySub.autoDetected ? '✓ Auto-Detected Score' : '✓ Graded Score';
      banner.classList.add('status-graded');
      banner.innerHTML = `
        <div><strong>${label}: ${mySub.score} / ${maxM} Marks</strong>${mySub.feedback ? ` · ${escapeHtml(mySub.feedback)}` : ''}</div>
        <button type="button" class="lab-btn-manage" id="btnWsClaimBadge">🏅 View &amp; Claim Medal</button>
      `;
      document.getElementById('btnWsClaimBadge')?.addEventListener('click', () => openBadgeClaimModalForLab(lab, mySub));
    } else if (mySub.status === 'revision') {
      banner.classList.add('status-revision');
      banner.innerHTML = `<div><strong>↺ Revision Requested</strong>${mySub.feedback ? ` · ${escapeHtml(mySub.feedback)}` : ''}</div>`;
    } else {
      banner.classList.add('status-submitted');
      banner.innerHTML = `<div><strong>📝 Submitted Online</strong> · You can keep running &amp; updating anytime.</div>`;
    }
  }

  async function applyDetectedMarksToLab(lab, rawScore, rawMax, sourceLabel, detailText, announce = true) {
    if (!lab) return;
    const uid = activeUid();
    let targetMax = Math.max(1, Number(lab.maxMarks) || 25);

    if (rawMax && Number(rawMax) >= 1 && (lab._defaultMaxMarks || Number(rawMax) === targetMax)) {
      targetMax = Math.round(Number(rawMax));
      if (lab.maxMarks !== targetMax) {
        lab.maxMarks = targetMax;
        lab._defaultMaxMarks = false;
        const localCache = readJsonStore(STORAGE_KEYS.LABS, []);
        writeJsonStore(STORAGE_KEYS.LABS, localCache.map(item => item.id === lab.id ? { ...item, maxMarks: targetMax, _defaultMaxMarks: false } : item));
        const metaEl = document.getElementById('wsLabMeta');
        if (metaEl) metaEl.textContent = `Created by ${lab.organizer || 'Mentor'} · ${lab.subject || 'HTML Live Lab'} · Max ${targetMax} Marks${lab.deadline ? ` · Due ${lab.deadline}` : ''}`;
      }
    }

    const scaledScore = (rawMax && Number(rawMax) > 0 && Number(rawMax) !== targetMax)
      ? Math.round((Number(rawScore) / Number(rawMax)) * targetMax)
      : Math.round(Number(rawScore));
    const finalScore = Math.max(0, Math.min(targetMax, scaledScore));

    activeDetectedMarks = {
      score: finalScore,
      maxMarks: targetMax,
      rawScore: Number(rawScore),
      rawMax: rawMax ? Number(rawMax) : targetMax,
      source: sourceLabel || 'HTML Lab'
    };

    updateDetectedMarksCardUi(lab, finalScore, targetMax, sourceLabel, detailText);

    const html = wsCmHtml?.getValue() || lab.starterWeb?.html || '';
    const css = wsCmCss?.getValue() || lab.starterWeb?.css || '';
    const js = wsCmJs?.getValue() || lab.starterWeb?.js || '';
    const prevSub = (subsByLab[lab.id] || {})[uid] || {};
    const studentName = (document.getElementById('wsSubmitName')?.value || userProfile.name || 'RISE Scholar').trim();
    const rollNumber = (document.getElementById('wsSubmitRoll')?.value || userProfile.rollNumber || '').trim();

    const subObj = {
      uid,
      labFormat: 'web_live',
      studentName,
      rollNumber,
      semester: userProfile.semester,
      webFiles: { html, css, js, headAssets: lab.starterWeb?.headAssets || '' },
      code: buildWebSandboxDocument({ html, css, js, headAssets: lab.starterWeb?.headAssets || '' }, '', '', false),
      outputText: `Auto-Detected HTML Score: ${finalScore} / ${targetMax} (${sourceLabel || 'HTML Lab'})`,
      repoLink: safeExternalUrl(document.getElementById('wsRepoLink')?.value || '') || '',
      screenshotBase64: activeWorkspaceScreenshot || '',
      checkedTasks: Array.from(activeWorkspaceChecked),
      status: 'graded',
      autoDetected: true,
      detectedScore: finalScore,
      detectedSource: sourceLabel || 'HTML Lab',
      score: finalScore,
      maxMarks: targetMax,
      feedback: `Auto-detected from running HTML lab (${finalScore}/${targetMax} Marks)`,
      awardedDeltaPoints: Math.max(1, finalScore),
      studentSyncedPoints: prevSub.studentSyncedPoints || 0,
      submittedAt: new Date().toISOString(),
      gradedAt: new Date().toISOString()
    };

    if (!subsByLab[lab.id]) subsByLab[lab.id] = {};
    subsByLab[lab.id][uid] = subObj;
    writeJsonStore(STORAGE_KEYS.SUBS, subsByLab);

    try {
      await setDoc(doc(db, 'labs', lab.id, 'submissions', uid), subObj, { merge: true });
      await syncPendingStudentPoints([lab]);
    } catch (err) {
      showCloudRulesNoticeIfNeeded(err);
    }

    updateWorkspaceStatusBanner(lab, subObj);
    saveWorkspaceDraft();
    renderLabs();
    if (announce) {
      showToast(`🏆 Detected Marks: ${finalScore} / ${targetMax} — shown on RISE!`);
    }
  }

  window.addEventListener('message', (event) => {
    if (!wsLivePreviewFrame || event.source !== wsLivePreviewFrame.contentWindow) return;
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'rise-lab-console' && wsWebConsole) {
      wsWebConsole.classList.remove('hidden');
      const prefix = msg.level === 'error' ? '[Error] ' : '> ';
      wsWebConsole.textContent += (wsWebConsole.textContent ? '\n' : '') + prefix + msg.text;
    }

    if (msg.type === 'rise-lab-marks') {
      const lab = allLabs.find(l => l.id === activeWorkspaceLabId);
      if (!lab) return;
      if (wsWebConsole) {
        wsWebConsole.classList.remove('hidden');
        const txt = `🏆 [Marks Detected] ${msg.score}${msg.maxMarks ? ` / ${msg.maxMarks}` : ''} (${msg.source || 'HTML'})`;
        wsWebConsole.textContent += (wsWebConsole.textContent ? '\n' : '') + txt;
      }
      applyDetectedMarksToLab(lab, msg.score, msg.maxMarks, msg.source, msg.detail, true);
    }
  });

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

  function setWorkspaceViewMode(mode = 'live') {
    const isCode = mode === 'code';
    document.getElementById('wsModeLiveBtn')?.classList.toggle('active', !isCode);
    document.getElementById('wsModeCodeBtn')?.classList.toggle('active', isCode);
    document.getElementById('wsWebCodeTabs')?.classList.toggle('hidden', !isCode);
    document.getElementById('wsCodeEditorsPanel')?.classList.toggle('hidden', !isCode);
    if (isCode) {
      wsCmHtml?.refresh();
      wsCmCss?.refresh();
      wsCmJs?.refresh();
    }
  }

  function runWebSandboxPreview() {
    if (!wsLivePreviewFrame) return;
    const lab = allLabs.find(l => l.id === activeWorkspaceLabId);
    if (wsWebConsole) wsWebConsole.textContent = '';
    const html = wsCmHtml?.getValue() || '';
    const css = wsCmCss?.getValue() || '';
    const js = wsCmJs?.getValue() || '';
    const headAssets = lab?.starterWeb?.headAssets || '';
    const bodyAttrs = lab?.starterWeb?.bodyAttrs || '';
    wsLivePreviewFrame.srcdoc = buildWebSandboxDocument({ html, css, js, headAssets, bodyAttrs }, '', '', true);
    if (wsWebConsole) {
      wsWebConsole.textContent = '▶ HTML Lab running in isolated sandbox — watching for marks...';
      wsWebConsole.classList.remove('hidden');
    }
    const pill = document.getElementById('wsSandboxStatePill');
    if (pill) pill.textContent = 'Running Live ✓';
  }

  function openWorkspaceModal(labId, initialMode = 'live') {
    const lab = allLabs.find(l => l.id === labId);
    if (!lab) return;
    const accState = getUserAccessState(lab);
    if (accState === 'locked' || accState === 'rejected' || accState === 'pending') {
      showToast('Selective Lab — submit request & get creator approval first.');
      return;
    }

    activeWorkspaceLabId = labId;
    const uid = activeUid();
    const mySub = (subsByLab[labId] || {})[uid];
    const draft = readJsonStore(`rise_lab_draft_${labId}_${uid}`, null);

    document.getElementById('wsLabTitle').textContent = lab.name;
    document.getElementById('wsLabMeta').textContent =
      `Created by ${lab.organizer || 'Mentor'} · ${lab.subject || 'HTML Live Lab'} · Max ${lab.maxMarks} Marks${lab.deadline ? ` · Due ${lab.deadline}` : ''}`;
    document.getElementById('wsLabDesc').textContent = lab.desc || '';

    document.getElementById('wsBadgesRow').innerHTML = `
      <span class="fmt-pill fmt-pill-web">HTML-ONLY LAB</span>
      <span class="lab-access-pill ${lab.accessMode === 'selective' ? 'is-selective' : 'is-open'}">
        ${lab.accessMode === 'selective' ? '🔒 Selective Lab' : '🌐 Open Lab'}
      </span>
      <span class="lab-subject-pill">${escapeHtml(lab.subject || 'HTML Live Lab')}</span>
    `;

    document.getElementById('btnWsShareLink').onclick = () => copyLabShareLink(lab.id);
    updateWorkspaceStatusBanner(lab, mySub);

    const sw = lab.starterWeb || DEFAULT_WEB_STARTER;
    wsCmHtml?.setValue(mySub?.webFiles?.html ?? draft?.webHtml ?? sw.html ?? '');
    wsCmCss?.setValue(mySub?.webFiles?.css ?? draft?.webCss ?? sw.css ?? '');
    wsCmJs?.setValue(mySub?.webFiles?.js ?? draft?.webJs ?? sw.js ?? '');

    if (mySub?.score !== null && mySub?.score !== undefined) {
      activeDetectedMarks = { score: mySub.score, maxMarks: lab.maxMarks, source: mySub.detectedSource || 'Saved Score' };
      updateDetectedMarksCardUi(lab, mySub.score, lab.maxMarks, mySub.detectedSource || 'Saved on RISE', mySub.feedback || '');
    } else if (draft?.detectedScore !== null && draft?.detectedScore !== undefined) {
      activeDetectedMarks = { score: draft.detectedScore, maxMarks: draft.detectedMax || lab.maxMarks, source: 'Session' };
      updateDetectedMarksCardUi(lab, draft.detectedScore, draft.detectedMax || lab.maxMarks, 'Previous Run', '');
    } else {
      activeDetectedMarks = null;
      updateDetectedMarksCardUi(lab, null, lab.maxMarks);
    }

    activeWorkspaceChecked = new Set((mySub?.checkedTasks ?? draft?.checked ?? []).map(Number));
    activeWorkspaceScreenshot = mySub?.screenshotBase64 ?? draft?.screenshot ?? '';
    renderWorkspaceTasks(lab);
    renderScreenshotPreview(activeWorkspaceScreenshot);
    document.getElementById('wsRepoLink').value = mySub?.repoLink ?? draft?.repoLink ?? '';
    document.getElementById('wsSubmitName').value = mySub?.studentName || (userProfile.name && userProfile.name !== 'RISE Scholar' ? userProfile.name : '') || userProfile.name || '';
    document.getElementById('wsSubmitRoll').value = mySub?.rollNumber || userProfile.rollNumber || '';
    document.getElementById('wsDraftStatus').textContent = mySub ? 'Loaded Submission' : 'Draft Ready';

    setWorkspaceViewMode(initialMode);
    const wsGrid = document.querySelector('#labWorkspaceOverlay .lab-workspace-grid');
    if (wsGrid) wsGrid.classList.remove('is-focus-runner');
    wsLivePreviewFrame?.classList.remove('expanded');
    const focusBtn = document.getElementById('btnWsFocusMode');
    if (focusBtn) focusBtn.textContent = '⛶ Full Runner';
    labWorkspaceOverlay?.classList.add('active');
    runWebSandboxPreview();
    if (initialMode === 'code') {
      wsCmHtml?.refresh();
      wsCmCss?.refresh();
      wsCmJs?.refresh();
    }
    subscribeToLabSubcollections(labId);
  }

  document.getElementById('wsModeLiveBtn')?.addEventListener('click', () => {
    setWorkspaceViewMode('live');
    runWebSandboxPreview();
  });
  document.getElementById('wsModeCodeBtn')?.addEventListener('click', () => setWorkspaceViewMode('code'));

  document.getElementById('btnSaveDetectedScore')?.addEventListener('click', () => {
    const lab = allLabs.find(l => l.id === activeWorkspaceLabId);
    if (!lab || !activeDetectedMarks) return;
    applyDetectedMarksToLab(lab, activeDetectedMarks.score, activeDetectedMarks.maxMarks, activeDetectedMarks.source, 'Manually confirmed to RISE', true);
  });

  document.getElementById('btnQuickCompleteLab')?.addEventListener('click', () => {
    const lab = allLabs.find(l => l.id === activeWorkspaceLabId);
    if (!lab) return;
    const maxM = Math.max(1, Number(lab.maxMarks) || 25);
    const pts = activeDetectedMarks ? activeDetectedMarks.score : maxM;
    applyDetectedMarksToLab(lab, pts, maxM, 'Practical Completed', 'Verified completion on RISE', true);
  });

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

  document.getElementById('wsRepoLink')?.addEventListener('input', saveWorkspaceDraft);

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

  document.getElementById('btnTogglePreviewHeight')?.addEventListener('click', () => {
    wsLivePreviewFrame?.classList.toggle('expanded');
  });

  document.getElementById('btnWsFocusMode')?.addEventListener('click', () => {
    const grid = document.querySelector('#labWorkspaceOverlay .lab-workspace-grid');
    const btn = document.getElementById('btnWsFocusMode');
    if (!grid) return;
    const isFocus = grid.classList.toggle('is-focus-runner');
    wsLivePreviewFrame?.classList.toggle('expanded', isFocus);
    if (btn) btn.textContent = isFocus ? '◧ Show Info Panel' : '⛶ Full Runner';
  });

  document.getElementById('btnRunWebSandbox')?.addEventListener('click', runWebSandboxPreview);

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

    const html = wsCmHtml?.getValue() || '';
    const css = wsCmCss?.getValue() || '';
    const js = wsCmJs?.getValue() || '';
    if (!html.trim() && !css.trim() && !repoLink && !activeWorkspaceScreenshot) {
      showToast('Upload or write HTML code before submitting.');
      return;
    }

    userProfile.name = studentName;
    userProfile.rollNumber = rollNumber;
    localStorage.setItem('studentName', studentName);
    localStorage.setItem(STORAGE_KEYS.ROLL, rollNumber);

    const prevSub = (subsByLab[lab.id] || {})[uid] || {};
    const hasAutoMarks = activeDetectedMarks && Number.isFinite(activeDetectedMarks.score);
    const resolvedScore = hasAutoMarks ? activeDetectedMarks.score : (prevSub.score ?? null);
    const resolvedStatus = (resolvedScore !== null && resolvedScore !== undefined) ? 'graded' : 'submitted';

    const submissionObj = {
      uid,
      labFormat: 'web_live',
      studentName,
      rollNumber,
      semester: userProfile.semester,
      webFiles: { html, css, js, headAssets: lab.starterWeb?.headAssets || '' },
      code: buildWebSandboxDocument({ html, css, js, headAssets: lab.starterWeb?.headAssets || '' }, '', '', false),
      outputText: hasAutoMarks
        ? `HTML Lab Score: ${activeDetectedMarks.score} / ${lab.maxMarks} Marks (${activeDetectedMarks.source})`
        : 'Live HTML Practical Submitted',
      repoLink,
      screenshotBase64: activeWorkspaceScreenshot || '',
      checkedTasks: Array.from(activeWorkspaceChecked),
      status: resolvedStatus,
      autoDetected: Boolean(hasAutoMarks),
      detectedScore: hasAutoMarks ? activeDetectedMarks.score : (prevSub.detectedScore ?? null),
      detectedSource: hasAutoMarks ? activeDetectedMarks.source : (prevSub.detectedSource || ''),
      score: resolvedScore,
      maxMarks: lab.maxMarks,
      feedback: prevSub.feedback || (hasAutoMarks ? `Auto-detected (${activeDetectedMarks.score}/${lab.maxMarks} Marks)` : ''),
      awardedDeltaPoints: resolvedScore !== null ? Math.max(1, Math.round(resolvedScore)) : (prevSub.awardedDeltaPoints || 0),
      studentSyncedPoints: prevSub.studentSyncedPoints || 0,
      submittedAt: new Date().toISOString()
    };

    const btn = document.getElementById('btnSubmitLabOnline');
    if (btn && btn.disabled) return;
    if (btn) { btn.disabled = true; btn.textContent = 'Saving HTML Lab...'; }

    if (!subsByLab[lab.id]) subsByLab[lab.id] = {};
    subsByLab[lab.id][uid] = submissionObj;
    writeJsonStore(STORAGE_KEYS.SUBS, subsByLab);

    try {
      await setDoc(doc(db, 'labs', lab.id, 'submissions', uid), submissionObj, { merge: true });
      if (resolvedStatus === 'graded') await syncPendingStudentPoints([lab]);
    } catch (err) {
      showCloudRulesNoticeIfNeeded(err);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Submit Practical Online ✦'; }
    }
    updateWorkspaceStatusBanner(lab, submissionObj);
    renderLabs();
    showToast(hasAutoMarks
      ? `✓ Saved HTML Lab & Detected Score (${resolvedScore}/${lab.maxMarks} Marks)!`
      : '✓ HTML Practical submitted online!');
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

    document.getElementById('gmFormatBadgeRow').innerHTML = `<span class="fmt-pill fmt-pill-web">HTML-ONLY LAB</span>`;
    document.getElementById('gmLabTitle').textContent = lab.name;
    document.getElementById('gmLabMeta').textContent =
      `${lab.subject || 'HTML Live Lab'} · Max ${lab.maxMarks} Marks · ${lab.accessMode === 'selective' ? 'Selective Access' : 'Open Access'}`;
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
      inspEl.innerHTML = `<div class="lab-empty-inspector">Share your HTML lab link with classmates. Submissions &amp; auto-detected marks appear here.</div>`;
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

    const maxM = Number(lab.maxMarks) || 25;
    const initScore = sub.score !== null && sub.score !== undefined ? sub.score : Math.round(maxM * 0.85);
    const repoHref = safeExternalUrl(sub.repoLink);
    const wf = sub.webFiles || {};
    const srcPreview = wf.html || wf.css || wf.js
      ? `<!-- HTML -->\n${wf.html || ''}\n\n/* CSS */\n${wf.css || ''}\n\n// JS\n${wf.js || ''}`
      : (sub.code || '');

    inspEl.innerHTML = `
      <div>
        <h3 style="margin:0;">${escapeHtml(sub.studentName)} <small style="font-weight:600;color:var(--text-secondary);">(${escapeHtml(sub.rollNumber || 'No Roll')})</small></h3>
        <div style="font-size:0.78rem;color:var(--text-secondary);margin-top:3px;">Steps done: ${(sub.checkedTasks || []).length}/${(lab.tasks || []).length} · Submitted: ${new Date(sub.submittedAt).toLocaleString()}</div>
      </div>

      ${sub.outputText ? `<div style="margin:8px 0;padding:8px 11px;border-radius:10px;background:var(--accent-soft);font-size:0.8rem;font-weight:700;">🎯 ${escapeHtml(sub.outputText)}</div>` : ''}
      <div style="margin:8px 0;"><button type="button" class="lab-run-btn" id="btnInspPreviewWeb">▶ Run Submitted HTML Live Preview</button></div>
      <iframe id="inspWebFrame" class="lab-preview-iframe hidden" sandbox="allow-scripts" title="Student HTML Preview" style="margin-bottom:8px;"></iframe>
      <pre class="lab-insp-code">${escapeHtml(srcPreview || '(Empty HTML)')}</pre>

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
        frame.srcdoc = wf ? buildWebSandboxDocument(wf, '', '', false) : (sub.code || '');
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
              <div class="rb-badge-eyebrow">RANK #${rank} OF ${ranked.length} · HTML LAB REWARD</div>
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
      boardList.innerHTML = `<div class="lab-empty-inspector">No scored submissions on this scoreboard yet.</div>`;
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
    let banner = '✦ HTML LAB MERIT BADGE';
    let labelSuffix = 'HTML Lab Merit Badge';
    if (userRank === 1) { tier = 'gold'; banner = '🥇 1ST PLACE · HTML LAB GOLD MEDAL'; labelSuffix = 'Lab Gold Medal (1st)'; }
    else if (userRank === 2) { tier = 'silver'; banner = '🥈 2ND PLACE · HTML LAB SILVER MEDAL'; labelSuffix = 'Lab Silver Medal (2nd)'; }
    else if (userRank === 3) { tier = 'bronze'; banner = '🥉 3RD PLACE · HTML LAB BRONZE MEDAL'; labelSuffix = 'Lab Bronze Medal (3rd)'; }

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
      ctx.fillText('RISE HTML LAB PRACTICALS', 550, 120);
      ctx.font = 'bold 48px Georgia, serif';
      ctx.fillText('HTML Lab Excellence Certificate', 550, 195);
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
    const uid = activeUid();
    await Promise.all(labList.map(async (lab) => {
      try {
        if (currentUser) {
          const subSnap = await getDocs(collection(db, 'labs', lab.id, 'submissions'));
          if (!subSnap.empty) {
            if (!subsByLab[lab.id]) subsByLab[lab.id] = {};
            subSnap.forEach(d => { subsByLab[lab.id][d.id] = { uid: d.id, ...d.data() }; });
          }
          if (isLabCreator(lab)) {
            const reqSnap = await getDocs(collection(db, 'labs', lab.id, 'requests'));
            if (!reqSnap.empty) {
              if (!reqsByLab[lab.id]) reqsByLab[lab.id] = {};
              reqSnap.forEach(d => { reqsByLab[lab.id][d.id] = { uid: d.id, ...d.data() }; });
            }
          } else {
            const myReqSnap = await getDoc(doc(db, 'labs', lab.id, 'requests', uid));
            if (myReqSnap.exists()) {
              if (!reqsByLab[lab.id]) reqsByLab[lab.id] = {};
              reqsByLab[lab.id][uid] = { uid, ...myReqSnap.data() };
            }
          }
        }
      } catch (err) {
        console.warn('Cloud count sync note:', err?.code || err?.message || err);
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
    if (!currentUser) return;
    const labObj = allLabs.find(l => l.id === labId);
    const uid = activeUid();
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

      const reqRef = (labObj && isLabCreator(labObj))
        ? collection(db, 'labs', labId, 'requests')
        : doc(db, 'labs', labId, 'requests', uid);

      unsubActiveReqs = onSnapshot(reqRef, (snap) => {
        if (!reqsByLab[labId]) reqsByLab[labId] = {};
        if (typeof snap.forEach === 'function') {
          snap.forEach(d => { reqsByLab[labId][d.id] = { uid: d.id, ...d.data() }; });
        } else if (snap.exists && snap.exists()) {
          reqsByLab[labId][uid] = { uid, ...snap.data() };
        }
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

  let labsSnapshotTimer = setTimeout(() => {
    if (!remoteLabsLoaded) {
      remoteLabsLoaded = true;
      mergeAllLabs();
      showCloudRulesNoticeIfNeeded(new Error('timeout'));
    }
  }, 5500);

  try {
    const qLabs = query(collection(db, 'labs'), orderBy('createdAt', 'desc'));
    onSnapshot(qLabs, (snap) => {
      clearTimeout(labsSnapshotTimer);
      remoteLabsLoaded = true;
      remoteLabs = [];
      snap.forEach(d => remoteLabs.push({ id: d.id, ...d.data() }));
      cloudRulesBanner?.classList.add('hidden');
      mergeAllLabs();
      preloadLabCounts(allLabs);
    }, (err) => {
      clearTimeout(labsSnapshotTimer);
      console.warn('Firestore labs fallback:', err);
      remoteLabsLoaded = true;
      showCloudRulesNoticeIfNeeded(err);
      mergeAllLabs();
    });
  } catch {
    clearTimeout(labsSnapshotTimer);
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
