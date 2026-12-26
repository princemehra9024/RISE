// upload.js — HTML-Only Lab File Upload Validation, Drag & Drop Controller & Progress Reader

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

// Strict HTML-only capability: no other file extensions are accepted
export const ALLOWED_EXTENSIONS = ['html', 'htm'];

/**
 * Format byte size cleanly for UI display.
 * @param {number} bytes
 * @returns {string}
 */
export function formatFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Extract lowercase extension without leading dot.
 * @param {string} fileName
 * @returns {string}
 */
export function getFileExtension(fileName) {
  const parts = String(fileName || '').trim().toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() : '';
}

/**
 * Validate uploaded file strictly: ONLY .html / .htm under 10 MB allowed.
 * @param {{ name: string, size: number, type?: string }} file
 * @returns {{ valid: boolean, ext: string, error: string }}
 */
export function validateLabFile(file) {
  if (!file || !file.name) {
    return { valid: false, ext: '', error: 'No HTML file selected.' };
  }
  const ext = getFileExtension(file.name);
  if (!ext || !ALLOWED_EXTENSIONS.includes(ext)) {
    return {
      valid: false,
      ext,
      error: `Unsupported file ".${ext || 'unknown'}". Only HTML files (.html, .htm) are accepted — no other file types are supported.`
    };
  }
  if ((Number(file.size) || 0) <= 0) {
    return { valid: false, ext, error: `HTML file "${file.name}" is empty (0 bytes).` };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      ext,
      error: `HTML file "${file.name}" (${formatFileSize(file.size)}) exceeds the 10 MB maximum limit.`
    };
  }
  return { valid: true, ext, error: '' };
}

/**
 * Read an HTML File cleanly as ArrayBuffer + UTF-8 text with progress callbacks.
 * @param {File} file
 * @param {(pct: number) => void} [onProgress]
 * @returns {Promise<{ arrayBuffer: ArrayBuffer, textContent: string }>}
 */
export function readLabFileBytes(file, onProgress) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (ev) => {
      if (ev.lengthComputable && typeof onProgress === 'function') {
        const pct = Math.min(90, Math.round((ev.loaded / ev.total) * 90));
        onProgress(pct);
      }
    };
    reader.onload = (ev) => {
      const arrayBuffer = ev.target?.result;
      if (!(arrayBuffer instanceof ArrayBuffer)) {
        reject(new Error('Could not read HTML file buffer.'));
        return;
      }
      let textContent = '';
      try {
        textContent = new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(arrayBuffer));
      } catch {
        textContent = '';
      }
      if (typeof onProgress === 'function') onProgress(100);
      resolve({ arrayBuffer, textContent });
    };
    reader.onerror = () => reject(new Error(`Failed reading "${file.name}".`));
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Attach reusable drag-and-drop & file picker controller to an HTML upload dropzone.
 */
export function attachDropzoneController({
  zoneEl,
  inputEl,
  fileCardEl,
  fileNameEl,
  fileSizeEl,
  statusEl,
  progressFillEl,
  progressTextEl,
  errorEl,
  removeBtnEl,
  onFileProcessed,
  onFileCleared
}) {
  if (!zoneEl || !inputEl) return null;

  let currentToken = 0;

  const setProgress = (pct, statusMsg) => {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    if (progressFillEl) progressFillEl.style.width = `${clamped}%`;
    if (progressTextEl) progressTextEl.textContent = `${clamped}%`;
    if (statusEl && statusMsg) statusEl.textContent = statusMsg;
  };

  const showError = (msg) => {
    if (errorEl) {
      errorEl.textContent = msg;
      errorEl.classList.toggle('hidden', !msg);
    }
  };

  const clearState = (notify = true) => {
    currentToken += 1;
    inputEl.value = '';
    if (fileCardEl) fileCardEl.classList.add('hidden');
    showError('');
    setProgress(0, 'Ready');
    if (notify && typeof onFileCleared === 'function') onFileCleared();
  };

  const handleFile = async (file) => {
    if (!file) return;
    showError('');
    const check = validateLabFile(file);
    if (!check.valid) {
      if (fileCardEl) fileCardEl.classList.add('hidden');
      showError(check.error);
      inputEl.value = '';
      return;
    }

    const token = ++currentToken;
    if (fileCardEl) fileCardEl.classList.remove('hidden');
    if (fileNameEl) fileNameEl.textContent = file.name;
    if (fileSizeEl) fileSizeEl.textContent = formatFileSize(file.size);
    setProgress(15, 'Reading HTML file...');

    try {
      const { arrayBuffer, textContent } = await readLabFileBytes(file, (pct) => {
        if (token === currentToken) setProgress(Math.min(70, pct), 'Reading HTML...');
      });
      if (token !== currentToken) return;
      setProgress(85, 'Detecting HTML lab & marks...');
      if (typeof onFileProcessed === 'function') {
        await onFileProcessed({
          file,
          ext: check.ext,
          arrayBuffer,
          textContent,
          setProgress: (pct, msg) => {
            if (token === currentToken) setProgress(pct, msg);
          },
          showError
        });
      }
      if (token === currentToken) {
        setProgress(100, 'Ready ✓');
      }
    } catch (err) {
      if (token !== currentToken) return;
      if (fileCardEl) fileCardEl.classList.add('hidden');
      setProgress(0, 'Failed');
      showError(err?.message || 'Only valid HTML (.html / .htm) files can be run as labs.');
    }
  };

  zoneEl.addEventListener('click', () => inputEl.click());
  zoneEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      inputEl.click();
    }
  });

  zoneEl.addEventListener('dragover', (e) => {
    e.preventDefault();
    zoneEl.classList.add('is-dragover');
  });
  zoneEl.addEventListener('dragleave', () => zoneEl.classList.remove('is-dragover'));
  zoneEl.addEventListener('drop', (e) => {
    e.preventDefault();
    zoneEl.classList.remove('is-dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  });

  inputEl.addEventListener('change', () => {
    const file = inputEl.files?.[0];
    if (file) handleFile(file);
    inputEl.value = '';
  });

  removeBtnEl?.addEventListener('click', (e) => {
    e.stopPropagation();
    clearState(true);
  });

  return {
    handleFile,
    clearState,
    showFileSummary: ({ name, size, status = 'Ready ✓' }) => {
      showError('');
      if (fileCardEl) fileCardEl.classList.remove('hidden');
      if (fileNameEl) fileNameEl.textContent = name;
      if (fileSizeEl) fileSizeEl.textContent = formatFileSize(size);
      setProgress(100, status);
    }
  };
}
