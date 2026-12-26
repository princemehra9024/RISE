// detector.js — Pure HTML-Only Lab Parser, Head Asset Preserver & Marks Detector
// Strictly accepts .html / .htm files, preserves full runnable HTML, and auto-detects title, aim, tasks & marks.

const HTML_EXTS = new Set(['html', 'htm']);

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripTags(htmlSnippet) {
  return decodeHtmlEntities(
    String(htmlSnippet || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/**
 * Verify that uploaded text actually contains valid HTML markup and not binary garbage.
 */
export function isValidHtmlSource(rawText) {
  const src = String(rawText || '');
  if (!src.trim()) return false;
  if (src.includes('\u0000')) return false;
  return /<(?:!doctype\s+html|html|head|body|div|section|main|header|footer|article|form|table|canvas|script|style|h[1-6]|p|button|input|ul|ol|label|span)\b[\s>\/]/i.test(src);
}

/**
 * Strictly validate HTML file content before parsing.
 */
export async function extractRawContent({ file, ext, textContent, onProgress }) {
  const lowerExt = String(ext || '').toLowerCase();
  if (!HTML_EXTS.has(lowerExt)) {
    throw new Error(`Only .html / .htm files are supported (received ".${lowerExt || 'unknown'}").`);
  }
  const rawText = String(textContent || '');
  if (!isValidHtmlSource(rawText)) {
    throw new Error(`"${file?.name || 'Uploaded file'}" does not contain valid HTML markup.`);
  }
  onProgress?.(90, 'Parsing HTML structure...');
  return {
    sourceKind: 'html',
    rawText,
    files: [{ name: file?.name || `lab.${lowerExt}`, ext: lowerExt, content: rawText }]
  };
}

/**
 * Split single-file HTML into clean runnable parts while preserving <head> external stylesheets/scripts!
 */
export function splitHtmlCssJs(rawHtml) {
  const fullSource = String(rawHtml || '');
  let html = fullSource;
  let css = '';
  let js = '';
  let headAssets = '';

  // 1. Extract all inline <style> blocks first (both <head> and <body>) so editable CSS tab stays complete
  const styleMatches = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)];
  if (styleMatches.length > 0) {
    css = styleMatches.map(m => m[1].trim()).filter(Boolean).join('\n\n');
    html = html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
  }

  // 2. Preserve <head> stylesheets, CDN scripts & inline config scripts (e.g., Tailwind config) before removing <head>
  const headMatch = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
  if (headMatch) {
    const headBody = headMatch[1];
    const keptHeadTags = [];
    for (const m of headBody.matchAll(/<link\b[^>]*\brel\s*=\s*(?:["']stylesheet["']|stylesheet\b)[^>]*>/gi)) {
      keptHeadTags.push(m[0]);
    }
    for (const m of headBody.matchAll(/<script\b[^>]*>[\s\S]*?<\/script>/gi)) {
      keptHeadTags.push(m[0]);
    }
    headAssets = keptHeadTags.join('\n  ');
    html = html.replace(/<head\b[^>]*>[\s\S]*?<\/head>/i, '');
  }

  // 3. Extract classic body inline <script> blocks (leave <script src> and <script type="module"> intact in body)
  const scriptMatches = [...html.matchAll(/<script\b(?![^>]*\bsrc\s*=)(?![^>]*\btype\s*=\s*["']module["'])[^>]*>([\s\S]*?)<\/script>/gi)];
  if (scriptMatches.length > 0) {
    js = scriptMatches.map(m => m[1].trim()).filter(Boolean).join('\n\n');
    html = html.replace(/<script\b(?![^>]*\bsrc\s*=)(?![^>]*\btype\s*=\s*["']module["'])[^>]*>[\s\S]*?<\/script>/gi, '');
  }

  // Extract clean body HTML (while keeping any body external script tags intact)
  const bodyMatch = html.match(/<body\b([^>]*)>([\s\S]*?)<\/body>/i);
  const bodyAttrs = bodyMatch ? (bodyMatch[1] || '').trim() : '';
  if (bodyMatch) {
    html = bodyMatch[2].trim();
  } else {
    html = html
      .replace(/<!doctype\s+html[^>]*>/gi, '')
      .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, '')
      .replace(/<\/?html[^>]*>/gi, '')
      .trim();
  }

  return {
    html,
    css,
    js,
    headAssets,
    bodyAttrs,
    rawHtml: fullSource
  };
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
 * Parse academic metadata & Max Marks directly from HTML structure, meta tags, attributes, comments & visible text.
 */
export function parseDocumentMetadata(rawHtml) {
  const html = String(rawHtml || '').replace(/\r\n/g, '\n');

  // 1. Detect Title
  let title = null;
  const metaTitle = html.match(/<meta\b[^>]*name\s*=\s*["'](?:rise-title|lab-title)["'][^>]*content\s*=\s*["']([^"']+)["']/i);
  const commentTitle = html.match(/<!--\s*(?:Lab\s*Title|Practical\s*Title|Title)\s*[:\-]\s*([^\n>]{3,100})-->/i);
  const docTitle = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const h1Match = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);

  if (metaTitle && metaTitle[1].trim()) title = decodeHtmlEntities(metaTitle[1].trim());
  else if (commentTitle && commentTitle[1].trim()) title = decodeHtmlEntities(commentTitle[1].trim());
  else if (docTitle && stripTags(docTitle[1]).length >= 3) title = stripTags(docTitle[1]);
  else if (h1Match && stripTags(h1Match[1]).length >= 3) title = stripTags(h1Match[1]);

  if (title) title = title.slice(0, 120);

  // 2. Detect Aim / Description
  let aim = null;
  const metaAim = html.match(/<meta\b[^>]*name\s*=\s*["'](?:rise-aim|description)["'][^>]*content\s*=\s*["']([^"']+)["']/i);
  const commentAim = html.match(/<!--\s*(?:Aim|Objective|Description)\s*[:\-]\s*([\s\S]{8,500}?)-->/i);
  const aimElMatch = html.match(/<(?:p|div)\b[^>]*(?:id|class)\s*=\s*["'][^"']*(?:aim|objective|subtitle|desc)[^"']*["'][^>]*>([\s\S]*?)<\/(?:p|div)>/i);
  const firstPMatch = html.match(/<p\b[^>]*>([\s\S]{15,350}?)<\/p>/i);

  if (metaAim && metaAim[1].trim().length >= 8) aim = decodeHtmlEntities(metaAim[1].trim());
  else if (commentAim && commentAim[1].trim().length >= 8) aim = commentAim[1].trim();
  else if (aimElMatch && stripTags(aimElMatch[1]).length >= 10) aim = stripTags(aimElMatch[1]);
  else if (firstPMatch && stripTags(firstPMatch[1]).length >= 12) aim = stripTags(firstPMatch[1]);

  if (aim) aim = aim.slice(0, 700);

  // 3. Detect Max Marks from HTML meta / attributes / comments / text / summed question points
  let maxMarks = null;
  let detectedMarksSource = null;

  const metaMarks = html.match(/<meta\b[^>]*name\s*=\s*["'](?:rise-marks|max-marks|total-marks|marks)["'][^>]*content\s*=\s*["'](\d{1,3})["']/i);
  const attrMarks = html.match(/\bdata-(?:max-marks|total-marks|marks)\s*=\s*["'](\d{1,3})["']/i);
  const commentMarks = html.match(/<!--\s*(?:Max(?:imum)?\s*Marks?|Total\s*Marks?|Marks)\s*[:=\-]\s*(\d{1,3})\s*-->/i);

  const visibleText = stripTags(
    html
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
  );

  const textMarks = visibleText.match(/(?:Max(?:imum)?\s*Marks?|Total\s*Marks?|Out\s*of)\s*[:=\-]?\s*(\d{1,3})\b/i)
    || visibleText.match(/\/\s*(\d{1,3})\s*Marks?\b/i)
    || visibleText.match(/\((\d{1,3})\s*(?:Marks?|pts?|points?)\)/i);

  const parseSafeMarks = (rawVal) => {
    const num = Number(rawVal);
    return (Number.isFinite(num) && num >= 5 && num <= 100) ? num : null;
  };

  if (metaMarks && parseSafeMarks(metaMarks[1])) {
    maxMarks = parseSafeMarks(metaMarks[1]);
    detectedMarksSource = `<meta> tag (${maxMarks} marks)`;
  } else if (attrMarks && parseSafeMarks(attrMarks[1])) {
    maxMarks = parseSafeMarks(attrMarks[1]);
    detectedMarksSource = `HTML data attribute (${maxMarks} marks)`;
  } else if (commentMarks && parseSafeMarks(commentMarks[1])) {
    maxMarks = parseSafeMarks(commentMarks[1]);
    detectedMarksSource = `HTML comment (${maxMarks} marks)`;
  } else if (textMarks && parseSafeMarks(textMarks[1])) {
    maxMarks = parseSafeMarks(textMarks[1]);
    detectedMarksSource = `HTML text (${maxMarks} marks)`;
  } else {
    // Check individual [data-points] / [data-weight] attributes on elements
    const pointAttrs = [...html.matchAll(/\bdata-(?:points|weight|step-marks)\s*=\s*["'](\d{1,2})["']/gi)];
    if (pointAttrs.length > 0) {
      const summed = pointAttrs.reduce((acc, m) => acc + Number(m[1] || 0), 0);
      if (summed >= 5 && summed <= 100) {
        maxMarks = summed;
        detectedMarksSource = `Sum of ${pointAttrs.length} HTML step attributes (${summed} marks)`;
      }
    }
  }

  // 4. Detect Due Date
  let deadline = null;
  const metaDate = html.match(/<meta\b[^>]*name\s*=\s*["'](?:rise-deadline|due-date|deadline)["'][^>]*content\s*=\s*["']([^"']+)["']/i);
  const dateText = visibleText.match(/(?:Due\s*Date|Deadline|Submission\s*Date)\s*[:\-]\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/i);
  if (metaDate) deadline = normalizeDateString(metaDate[1]);
  else if (dateText) deadline = normalizeDateString(dateText[1]);

  // 5. Extract Rubric Steps / Interactive Checkpoints from HTML if marked up
  const tasks = [];
  for (const m of html.matchAll(/<([a-z0-9]+)\b[^>]*\bdata-task\s*=\s*["']([^"']+)["']([^>]*)>/gi)) {
    const tTitle = decodeHtmlEntities(m[2]).trim();
    const mMatch = (m[0] || '').match(/\bdata-(?:points|weight|marks)\s*=\s*["'](\d{1,3})["']/i);
    if (tTitle) {
      tasks.push({
        title: tTitle.slice(0, 100),
        expected: 'Completed in interactive HTML lab',
        marks: mMatch ? Number(mMatch[1]) : null
      });
    }
  }

  // 6. Auto-detect Subject / Topic (e.g. C++, Python, Java, DBMS / SQL, Web Dev, DSA)
  let subject = null;
  const metaSubj = html.match(/<meta\b[^>]*name\s*=\s*["'](?:rise-subject|subject|course)["'][^>]*content\s*=\s*["']([^"']+)["']/i);
  const commentSubj = html.match(/<!--\s*(?:Subject|Course|Topic)\s*[:\-]\s*([^\n>]{2,60})-->/i);
  if (metaSubj && metaSubj[1].trim()) {
    subject = decodeHtmlEntities(metaSubj[1].trim()).slice(0, 60);
  } else if (commentSubj && commentSubj[1].trim()) {
    subject = decodeHtmlEntities(commentSubj[1].trim()).slice(0, 60);
  } else {
    const subjCue = `${title || ''} ${aim || ''}`.toLowerCase();
    if (/\bc\+\+|\bcpp\b/.test(subjCue)) subject = 'C++';
    else if (/\bpython\b/.test(subjCue)) subject = 'Python';
    else if (/\bjava\b(?!script)/.test(subjCue)) subject = 'Java';
    else if (/\bsql\b|\bdbms\b|\bdatabase\b|\bmysql\b/.test(subjCue)) subject = 'DBMS / SQL';
    else if (/\bdata\s*structures?\b|\bdsa\b|\bbinary\s*search\b|\blinked\s*list\b|\bsorting\b/.test(subjCue)) subject = 'Data Structures';
    else if (/\bc\s+(?:lab|program|programming|practical|pointers?)\b/.test(subjCue)) subject = 'C';
    else if (/\boperating\s*systems?\b|\bcpu\s*scheduling\b/.test(subjCue)) subject = 'Operating Systems';
    else if (/\bcomputer\s*networks?\b|\btcp\/ip\b/.test(subjCue)) subject = 'Computer Networks';
    else if (/\bhtml\b|\bcss\b|\bjavascript\b|\bdom\b|\bweb\s*dev\b/.test(subjCue)) subject = 'Web Dev';
  }

  return {
    title,
    aim,
    subject,
    maxMarks,
    detectedMarksSource,
    deadline,
    tasks: tasks.slice(0, 8)
  };
}

/**
 * Full HTML-only lab detector turning an uploaded .html / .htm file into Wizard / Live Runner fields.
 */
export function detectLabStructure({ fileName = '', ext = '', rawText = '' }) {
  const lowerExt = String(ext || '').toLowerCase();
  if (!HTML_EXTS.has(lowerExt)) {
    throw new Error(`Unsupported file ".${lowerExt || 'unknown'}". Only HTML (.html, .htm) labs are allowed.`);
  }
  if (!isValidHtmlSource(rawText)) {
    throw new Error(`"${fileName || 'Uploaded file'}" is not a valid HTML document.`);
  }

  const parsed = parseDocumentMetadata(rawText);
  const webFiles = splitHtmlCssJs(rawText);
  let resolvedSubject = parsed.subject;
  if (!resolvedSubject && fileName) {
    const fn = String(fileName).toLowerCase();
    if (/(?:cpp|c\+\+)/.test(fn)) resolvedSubject = 'C++';
    else if (/\bpython|_py|py_/.test(fn)) resolvedSubject = 'Python';
    else if (/java(?!script)/.test(fn)) resolvedSubject = 'Java';
    else if (/sql|dbms/.test(fn)) resolvedSubject = 'DBMS / SQL';
    else if (/dsa|algo|sort|search/.test(fn)) resolvedSubject = 'Data Structures';
  }

  const fields = {
    format: 'web_live',
    subject: resolvedSubject || 'C++ / Web Lab',
    title: parsed.title,
    aim: parsed.aim,
    maxMarks: parsed.maxMarks,
    detectedMarksSource: parsed.detectedMarksSource,
    deadline: parsed.deadline,
    starterCode: null,
    webFiles,
    tasks: parsed.tasks,
    vivaQuestions: []
  };

  const fieldStatus = {
    labFormat: 'auto',
    inputLabSubject: resolvedSubject ? 'auto' : 'check',
    inputLabName: parsed.title ? 'auto' : 'check',
    inputLabDesc: parsed.aim ? 'auto' : 'check',
    inputLabMaxMarks: parsed.maxMarks ? 'auto' : 'check',
    inputLabDeadline: parsed.deadline ? 'auto' : 'check',
    starterWeb: 'auto',
    rubricTasks: parsed.tasks.length > 0 ? 'auto' : 'check'
  };

  return {
    fileName,
    ext: lowerExt,
    fields,
    fieldStatus
  };
}

/**
 * Check for inconsistencies in HTML lab metadata (never throws errors).
 */
export function detectLanguageMismatch({ title = '' }) {
  const notes = [];
  if (/\b(?:python\s+only|c\+\+\s+compiler|java\s+jar|docx|pdf)\b/i.test(String(title || ''))) {
    notes.push('Labs on RISE execute HTML/CSS/JS inside an isolated HTML sandbox.');
  }
  return notes;
}
