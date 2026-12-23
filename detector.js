// detector.js — Deep Content Analysis (PDF.js, Mammoth.js, JSZip) & Structured Lab Extraction
// Strict rule: Never invent missing metadata. Mark undetected fields for user review ("Please check").

const loadedScripts = new Map();

function loadExternalScript(src) {
  if (loadedScripts.has(src)) return loadedScripts.get(src);
  const p = new Promise((resolve, reject) => {
    const existing = Array.from(document.scripts).find(s => s.src === src);
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load parser library: ${src}`));
    document.head.appendChild(script);
  });
  loadedScripts.set(src, p);
  return p;
}

async function ensurePdfJs() {
  if (window.pdfjsLib) return window.pdfjsLib;
  await loadExternalScript('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js');
  if (!window.pdfjsLib) throw new Error('PDF.js failed to initialize.');
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  return window.pdfjsLib;
}

async function ensureMammoth() {
  if (window.mammoth) return window.mammoth;
  await loadExternalScript('https://cdn.jsdelivr.net/npm/mammoth@1.13.1/mammoth.browser.min.js');
  if (!window.mammoth) throw new Error('Mammoth.js failed to initialize.');
  return window.mammoth;
}

async function ensureJSZip() {
  if (window.JSZip) return window.JSZip;
  await loadExternalScript('https://cdn.jsdelivr.net/npm/jszip@3.10.2/dist/jszip.min.js');
  if (!window.JSZip) throw new Error('JSZip failed to initialize.');
  return window.JSZip;
}

/**
 * Extract readable text and/or bundled files from .pdf, .docx, .zip, or plain text/code files.
 */
export async function extractRawContent({ file, ext, arrayBuffer, textContent, onProgress }) {
  const lowerExt = String(ext || '').toLowerCase();

  if (lowerExt === 'pdf') {
    onProgress?.(78, 'Loading PDF.js parser...');
    const pdfjsLib = await ensurePdfJs();
    onProgress?.(85, 'Reading PDF pages...');
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer.slice(0) }).promise;
    const pageTexts = [];
    for (let i = 1; i <= pdf.numPages; i += 1) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      let lastY = null;
      let pageStr = '';
      for (const item of tc.items || []) {
        const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          pageStr += '\n';
        }
        pageStr += (item.str || '') + ' ';
        lastY = y;
      }
      pageTexts.push(pageStr.trim());
    }
    return {
      sourceKind: 'document',
      rawText: pageTexts.join('\n\n'),
      files: []
    };
  }

  if (lowerExt === 'docx') {
    onProgress?.(80, 'Loading Mammoth DOCX parser...');
    const mammoth = await ensureMammoth();
    onProgress?.(88, 'Extracting DOCX content...');
    const result = await mammoth.extractRawText({ arrayBuffer: arrayBuffer.slice(0) });
    return {
      sourceKind: 'document',
      rawText: String(result?.value || '').trim(),
      files: []
    };
  }

  if (lowerExt === 'zip') {
    onProgress?.(80, 'Unpacking ZIP with JSZip...');
    const JSZip = await ensureJSZip();
    const zip = await JSZip.loadAsync(arrayBuffer.slice(0));
    const collected = [];
    const allowedZipExts = new Set(['html', 'htm', 'css', 'js', 'c', 'cpp', 'cc', 'java', 'py', 'sql', 'md', 'txt']);
    const entries = Object.values(zip.files || {});
    for (const entry of entries) {
      if (entry.dir) continue;
      const p = entry.name || '';
      if (p.includes('__MACOSX/') || p.includes('node_modules/')) continue;
      const entryExt = p.split('.').pop()?.toLowerCase() || '';
      if (!allowedZipExts.has(entryExt)) continue;
      const content = await entry.async('string');
      collected.push({ name: p, ext: entryExt, content });
    }
    const combinedText = collected
      .filter(f => f.ext === 'md' || f.ext === 'txt')
      .map(f => f.content)
      .join('\n\n');
    return {
      sourceKind: 'zip',
      rawText: combinedText,
      files: collected
    };
  }

  return {
    sourceKind: ['txt', 'md'].includes(lowerExt) ? 'text' : 'code',
    rawText: String(textContent || ''),
    files: [{ name: file?.name || `file.${lowerExt}`, ext: lowerExt, content: String(textContent || '') }]
  };
}

/**
 * Split single-file HTML (containing inline <style> / <script>) into clean HTML/CSS/JS parts.
 */
export function splitHtmlCssJs(rawHtml) {
  let html = String(rawHtml || '');
  let css = '';
  let js = '';

  const styleMatches = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)];
  if (styleMatches.length > 0) {
    css = styleMatches.map(m => m[1].trim()).filter(Boolean).join('\n\n');
    html = html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
  }

  const scriptMatches = [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
  if (scriptMatches.length > 0) {
    js = scriptMatches.map(m => m[1].trim()).filter(Boolean).join('\n\n');
    html = html.replace(/<script\b(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/gi, '');
  }

  const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  if (bodyMatch) {
    html = bodyMatch[1].trim();
  } else {
    html = html.trim();
  }

  return { html, css, js };
}

/**
 * Score & detect code language strictly from actual content (works regardless of extension).
 * Returns null if no strong code language pattern is found.
 */
export function detectLanguageFromCodeContent(text, extHint = '') {
  const src = String(text || '');
  if (!src.trim()) return null;

  const scores = {
    'Web Dev': 0,
    'C++': 0,
    'C': 0,
    'Java': 0,
    'Python': 0,
    'SQL': 0
  };

  if (/(<!doctype\s+html|<html[\s>]|<div[\s>]|<style[\s>]|<script[\s>]|document\.(getElementById|querySelector)|addEventListener\s*\()/i.test(src)) {
    scores['Web Dev'] += 5;
  }
  if (/^\s*[\.#a-zA-Z][\w\-\s,>*:\[\]="']*\s*\{[^}]*:\s*[^;]+;/m.test(src) && extHint !== 'c' && extHint !== 'cpp' && extHint !== 'java') {
    scores['Web Dev'] += 3;
  }
  if (/#include\s*<iostream>|\bstd::|\bcout\s*<<|\bcin\s*>>|\busing\s+namespace\s+std\b/i.test(src)) {
    scores['C++'] += 6;
  }
  if (/#include\s*<stdio\.h>|\bprintf\s*\(|\bscanf\s*\(|\bmalloc\s*\(/i.test(src)) {
    scores['C'] += 5;
  }
  if (/\bpublic\s+class\s+\w+|\bpublic\s+static\s+void\s+main\s*\(|\bSystem\.out\.println\b/i.test(src)) {
    scores['Java'] += 6;
  }
  if (/\bdef\s+\w+\s*\([^)]*\)\s*:|\bif\s+__name__\s*==\s*['"]__main__['"]|\belif\b|\bimport\s+\w+/m.test(src)) {
    scores['Python'] += 5;
  }
  if (/\bprint\s*\([^)]*\)/.test(src) && !/System\.out\.print|printf/.test(src)) {
    scores['Python'] += 2;
  }
  if (/\bCREATE\s+TABLE\b|\bSELECT\b[\s\S]{1,160}\bFROM\b|\bINSERT\s+INTO\b|\bGROUP\s+BY\b|\bINNER\s+JOIN\b/i.test(src)) {
    scores['SQL'] += 6;
  }

  // Tie-breaker from extension only when content has some code structure
  const extMap = { html: 'Web Dev', htm: 'Web Dev', css: 'Web Dev', js: 'Web Dev', cpp: 'C++', cc: 'C++', c: 'C', java: 'Java', py: 'Python', sql: 'SQL' };
  if (extMap[extHint]) {
    scores[extMap[extHint]] += 2;
  }

  let bestLang = null;
  let bestScore = 0;
  for (const [lang, sc] of Object.entries(scores)) {
    if (sc > bestScore) {
      bestScore = sc;
      bestLang = lang;
    }
  }
  return bestScore >= 3 ? bestLang : null;
}

function normalizeDateString(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const dt = new Date(s + 'T00:00:00');
    return isNaN(dt.getTime()) ? null : s;
  }
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (!m) return null;
  const day = m[1].padStart(2, '0');
  const mon = m[2].padStart(2, '0');
  const yr = m[3].length === 2 ? `20${m[3]}` : m[3];
  const iso = `${yr}-${mon}-${day}`;
  const dt = new Date(iso + 'T00:00:00');
  return isNaN(dt.getTime()) ? null : iso;
}

/**
 * Parse academic practical fields strictly from extracted document/text content.
 * Leaves undetected fields as null / [] so UI marks "Please check" cleanly without inventing.
 */
export function parseDocumentMetadata(rawText) {
  const text = String(rawText || '').replace(/\r\n/g, '\n');
  // Strip single-line comment prefixes (#, //, --, *) on metadata-style lines so code headers parse cleanly
  const cleanMetaText = text.replace(/^[ \t]*(?:#+|\/\/|--|\*)[ \t]*/gm, '');
  const lines = cleanMetaText.split('\n').map(l => l.trim());

  let title = null;
  const titleMatch = cleanMetaText.match(/^(?:Lab\s*Title|Practical\s*(?:Title|Name)?|Experiment\s*(?:Title|No\.?)?|Title)\s*[:\-]\s*(.+)$/im);
  if (titleMatch) {
    title = titleMatch[1].trim();
  } else {
    const mdHeading = text.match(/^#\s+(.+)$/m);
    if (mdHeading && !/^(?:Lab\s*Title|Practical|Experiment|Title|Aim|Objective|Max\s*Marks)/i.test(mdHeading[1].trim())) {
      title = mdHeading[1].trim();
    } else {
      const candidate = lines.find(l => l.length >= 6 && l.length <= 90 && !/^(?:<!|<html|import |package |using |CREATE |SELECT |\{|\}|def |include )/i.test(l) && !/:$/.test(l) && !/^(?:Aim|Objective|Description|Max\s*Marks|Total\s*Marks|Due\s*Date|Sample\s*Input|Expected\s*Output)\s*[:\-]/i.test(l));
      if (candidate && /(?:lab|practical|experiment|program|assignment|er diagram|database|sort|search|card|page|algorithm|viva|finder|manager|app)/i.test(candidate)) {
        title = candidate;
      }
    }
  }

  let aim = null;
  const aimMatch = cleanMetaText.match(/(?:Aim|Objective|Problem\s*Statement|Description|Overview)\s*[:\-]\s*([\s\S]*?)(?=\n\s*(?:Sample\s*Input|Expected\s*Output|Input|Output|Steps?|Tasks?|Rubric|Viva|Max\s*Marks|Total\s*Marks|Due\s*Date|Starter\s*Code|Code|def |int\s+main|public\s+class|#include|<!DOCTYPE)\b|$)/i);
  if (aimMatch && aimMatch[1].trim().length >= 8) {
    aim = aimMatch[1].trim().replace(/\n{3,}/g, '\n\n').slice(0, 800);
  } else {
    // Check top doc-comment block in code files (`// Aim: ...` or `/* ... */` or `""" ... """`)
    const docComment = text.match(/^\/\*\*?([\s\S]{10,400}?)\*\//) || text.match(/^"""([\s\S]{10,400}?)"""/);
    if (docComment) {
      const cleaned = docComment[1].replace(/^\s*\*\s?/gm, '').trim();
      if (cleaned.length >= 10) aim = cleaned;
    }
  }

  let maxMarks = null;
  const marksMatch = cleanMetaText.match(/(?:Max(?:imum)?\s*Marks?|Total\s*Marks?|Marks)\s*[:\-]\s*(\d{1,3})/i)
    || cleanMetaText.match(/\((\d{1,3})\s*Marks?\)/i);
  if (marksMatch) {
    const val = Number(marksMatch[1]);
    if (val >= 5 && val <= 100) maxMarks = val;
  }

  let deadline = null;
  const dateMatch = cleanMetaText.match(/(?:Due\s*Date|Deadline|Submission\s*Date|Last\s*Date)\s*[:\-]\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/i);
  if (dateMatch) {
    deadline = normalizeDateString(dateMatch[1]);
  }

  let sampleInput = null;
  const inputMatch = cleanMetaText.match(/(?:Sample\s*Input|Test\s*Input|Input)\s*[:\-]\s*([\s\S]*?)(?=\n\s*(?:Expected\s*Output|Sample\s*Output|Output|Steps?|Tasks?|Rubric|Viva|Starter|Code)\s*[:\-]|$)/i);
  if (inputMatch && inputMatch[1].trim()) {
    sampleInput = inputMatch[1].trim().slice(0, 500);
  }

  let expectedOutput = null;
  const outputMatch = cleanMetaText.match(/(?:Expected\s*Output|Sample\s*Output|Output)\s*[:\-]\s*([\s\S]*?)(?=\n\s*(?:Steps?|Tasks?|Rubric|Viva|Starter|Code|Notes)\s*[:\-]|$)/i);
  if (outputMatch && outputMatch[1].trim()) {
    expectedOutput = outputMatch[1].trim().slice(0, 500);
  }

  // Extract Steps / Tasks / Rubric
  const tasks = [];
  const tasksSection = text.match(/(?:Tasks?|Steps?|Rubric|Procedure|Deliverables?)\s*[:\-]?\s*\n([\s\S]*?)(?=\n\s*(?:Viva|Sample\s*Input|Expected\s*Output|Starter\s*Code|Code)\s*[:\-]|$)/i);
  if (tasksSection) {
    const stepLines = tasksSection[1].split('\n').map(s => s.trim()).filter(Boolean);
    for (const sl of stepLines) {
      const m = sl.match(/^(?:\d+[\.\)]|[-*•])\s+(.+)$/);
      if (!m) continue;
      let stepText = m[1].trim();
      let stepMarks = null;
      const sm = stepText.match(/[\(\[]\s*(\d{1,3})\s*(?:marks?|pts?)\s*[\)\]]\s*$/i);
      if (sm) {
        stepMarks = Number(sm[1]);
        stepText = stepText.replace(sm[0], '').trim();
      }
      if (stepText) {
        tasks.push({ title: stepText, expected: '', marks: stepMarks });
      }
    }
  }

  // Extract Viva Questions
  const vivaQuestions = [];
  const vivaSection = text.match(/Viva(?:\s*Questions?)?\s*[:\-]?\s*\n([\s\S]*?)$/i);
  const scanSource = vivaSection ? vivaSection[1] : text;
  for (const rawLine of scanSource.split('\n')) {
    const line = rawLine.trim();
    const qm = line.match(/^(?:Q\d*[\.\):]|\d+[\.\)]|[-*•])?\s*(.+\?)$/i);
    if (qm && qm[1].length >= 12 && qm[1].length <= 220 && !/[{};<>]/.test(qm[1])) {
      if (!vivaQuestions.includes(qm[1])) vivaQuestions.push(qm[1]);
    }
  }

  // Extract fenced code block if present inside .md / .pdf / .docx
  let fencedCode = '';
  const fenceMatch = text.match(/```[\w+\-]*\n([\s\S]*?)```/);
  if (fenceMatch) {
    fencedCode = fenceMatch[1].trim();
  }

  return {
    title,
    aim,
    maxMarks,
    deadline,
    sampleInput,
    expectedOutput,
    tasks,
    vivaQuestions: vivaQuestions.slice(0, 6),
    fencedCode
  };
}

/**
 * Full detection pipeline turning unpacked file payload into Wizard fields & explicit status markers.
 */
export function detectLabStructure({ fileName = '', ext = '', rawText = '', files = [] }) {
  const lowerExt = String(ext || '').toLowerCase();
  const parsed = parseDocumentMetadata(rawText);

  // Determine webFiles if ZIP or HTML/CSS/JS
  let webFiles = null;
  let primaryCode = '';
  let detectedSubject = null;
  let detectedFormat = null;

  if (files.length > 0 && lowerExt === 'zip') {
    const htmlF = files.find(f => f.ext === 'html' || f.ext === 'htm');
    const cssF = files.find(f => f.ext === 'css');
    const jsF = files.find(f => f.ext === 'js');
    if (htmlF || cssF || jsF) {
      const split = htmlF ? splitHtmlCssJs(htmlF.content) : { html: '', css: '', js: '' };
      webFiles = {
        html: split.html,
        css: cssF ? cssF.content.trim() : split.css,
        js: jsF ? jsF.content.trim() : split.js
      };
      detectedFormat = 'web_live';
      detectedSubject = 'Web Dev';
    } else {
      const codeF = files.find(f => ['cpp', 'cc', 'c', 'java', 'py', 'sql'].includes(f.ext));
      if (codeF) {
        primaryCode = codeF.content;
        detectedSubject = detectLanguageFromCodeContent(primaryCode, codeF.ext);
        detectedFormat = 'code_algo';
      }
    }
  } else if (files.length === 1 && !['pdf', 'docx', 'txt', 'md'].includes(lowerExt)) {
    const single = files[0];
    const lang = detectLanguageFromCodeContent(single.content, lowerExt);
    if (lang === 'Web Dev') {
      detectedFormat = 'web_live';
      detectedSubject = 'Web Dev';
      if (lowerExt === 'css') webFiles = { html: '', css: single.content, js: '' };
      else if (lowerExt === 'js') webFiles = { html: '', css: '', js: single.content };
      else webFiles = splitHtmlCssJs(single.content);
    } else if (lang) {
      detectedFormat = 'code_algo';
      detectedSubject = lang;
      primaryCode = single.content;
    }
  } else {
    // Document or text/markdown (.pdf, .docx, .txt, .md)
    const inspectText = parsed.fencedCode || rawText;
    const codeLang = detectLanguageFromCodeContent(inspectText, lowerExt);

    if (codeLang === 'Web Dev') {
      detectedFormat = 'web_live';
      detectedSubject = 'Web Dev';
      if (parsed.fencedCode) webFiles = splitHtmlCssJs(parsed.fencedCode);
    } else if (codeLang) {
      detectedFormat = 'code_algo';
      detectedSubject = codeLang;
      primaryCode = parsed.fencedCode || (lowerExt === 'txt' ? rawText : '');
    } else {
      // Check text cues for Report/Viva vs Algorithm/Web question paper
      const combinedCue = `${parsed.title || ''} ${rawText}`.toLowerCase();
      if (/(?:\ber diagram\b|\bviva\b|\bdiagram\b|\bcase study\b|\bnormalization\b|\breport\b|\blab manual\b)/.test(combinedCue) && !parsed.sampleInput && !parsed.expectedOutput) {
        detectedFormat = 'report_viva';
        detectedSubject = /\bsql\b|\bdbms\b|\ber diagram\b|\bnormalization\b/.test(combinedCue)
          ? 'SQL'
          : 'System Design / Theory';
      } else if (parsed.sampleInput || parsed.expectedOutput || /\bc\+\+|\bpython\b|\bjava\b|\bquery\b|\bsql\b|\balgorithm\b/.test(combinedCue)) {
        detectedFormat = 'code_algo';
        if (/\bpython\b/.test(combinedCue)) detectedSubject = 'Python';
        else if (/\bjava\b/.test(combinedCue)) detectedSubject = 'Java';
        else if (/\bc\+\+\b/.test(combinedCue)) detectedSubject = 'C++';
        else if (/\bsql\b|\bmysql\b|\bsqlite\b/.test(combinedCue)) detectedSubject = 'SQL';
        else if (/\bc\s+program\b|\bprintf\b/.test(combinedCue)) detectedSubject = 'C';
      } else if (/\bhtml\b|\bcss\b|\bjavascript\b|\bwebpage\b|\bdom\b/.test(combinedCue)) {
        detectedFormat = 'web_live';
        detectedSubject = 'Web Dev';
      } else {
        detectedFormat = 'report_viva';
      }
    }
  }

  // Fallback format classification when code file wasn't matched
  if (!detectedFormat) {
    detectedFormat = parsed.vivaQuestions.length > 0 && !parsed.sampleInput && !primaryCode
      ? 'report_viva'
      : (webFiles ? 'web_live' : 'code_algo');
  }

  const fields = {
    format: detectedFormat,
    subject: detectedSubject,
    title: parsed.title,
    aim: parsed.aim,
    maxMarks: parsed.maxMarks,
    deadline: parsed.deadline,
    sampleInput: parsed.sampleInput,
    expectedOutput: parsed.expectedOutput,
    starterCode: primaryCode || null,
    webFiles: webFiles || null,
    tasks: parsed.tasks,
    vivaQuestions: parsed.vivaQuestions
  };

  // Explicit per-field status ('auto' vs 'check') — NEVER fake undetected values
  const fieldStatus = {
    labFormat: detectedFormat ? 'auto' : 'check',
    inputLabSubject: detectedSubject ? 'auto' : 'check',
    inputLabName: parsed.title ? 'auto' : 'check',
    inputLabDesc: parsed.aim ? 'auto' : 'check',
    inputLabMaxMarks: parsed.maxMarks ? 'auto' : 'check',
    inputLabDeadline: parsed.deadline ? 'auto' : 'check',
    inputLabSampleInput: parsed.sampleInput ? 'auto' : 'check',
    inputLabExpectedOutput: parsed.expectedOutput ? 'auto' : 'check',
    starterCode: (primaryCode || webFiles) ? 'auto' : 'check',
    starterWeb: webFiles ? 'auto' : 'check',
    rubricTasks: parsed.tasks.length > 0 ? 'auto' : 'check',
    vivaQuestions: parsed.vivaQuestions.length > 0 ? 'auto' : 'check'
  };

  return {
    fileName,
    ext: lowerExt,
    fields,
    fieldStatus
  };
}

/**
 * Warn if Title, Subject, and Code content disagree cleanly without throwing errors.
 */
export function detectLanguageMismatch({ title = '', subject = '', code = '', webFiles = null }) {
  const notes = [];
  const t = String(title || '').toLowerCase();
  const s = String(subject || '');
  const webCombined = webFiles ? `${webFiles.html || ''} ${webFiles.css || ''} ${webFiles.js || ''}` : '';
  const codeLang = detectLanguageFromCodeContent(code || webCombined, '');

  if (codeLang && s && codeLang !== s) {
    if (!(s === 'Data Structures' && ['C', 'C++', 'Java', 'Python'].includes(codeLang))) {
      notes.push(`Subject is "${s}", while starter code looks like "${codeLang}".`);
    }
  }

  const titleHints = [
    { re: /\bpython\b/i, lang: 'Python' },
    { re: /\bjava\b(?!script)/i, lang: 'Java' },
    { re: /\bc\+\+/i, lang: 'C++' },
    { re: /\bsql\b|\bmysql\b|\bdbms\b/i, lang: 'SQL' },
    { re: /\bhtml\b|\bcss\b|\bjavascript\b/i, lang: 'Web Dev' }
  ];
  for (const h of titleHints) {
    if (h.re.test(t) && s && s !== h.lang) {
      if (!(h.lang === 'SQL' && s === 'System Design / Theory')) {
        notes.push(`Title mentions "${h.lang}", while Subject is "${s}".`);
      }
      break;
    }
  }

  return notes;
}
