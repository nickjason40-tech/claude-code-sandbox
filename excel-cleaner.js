'use strict';

const HTML_ENTITY_MAP = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>',
  '&quot;': '"', '&#39;': "'", '&apos;': "'",
  '&nbsp;': ' ', '&ndash;': '–', '&mdash;': '—',
  '&laquo;': '«', '&raquo;': '»', '&copy;': '©',
  '&reg;': '®', '&trade;': '™', '&hellip;': '…',
  '&bull;': '•', '&middot;': '·',
};

const ENTITY_REGEX = /&(?:#(\d+)|#x([\da-fA-F]+)|([a-zA-Z]+));/g;

function decodeEntities(str) {
  return str.replace(ENTITY_REGEX, (match, dec, hex, named) => {
    if (named) return HTML_ENTITY_MAP['&' + named + ';'] ?? match;
    const code = dec ? parseInt(dec, 10) : parseInt(hex, 16);
    return String.fromCodePoint(code);
  });
}

function stripHtmlTags(str) {
  // Replace block-level tags with newlines so content doesn't run together
  str = str.replace(/<\/?(p|div|br|li|tr|td|th|h[1-6]|blockquote|pre)[^>]*>/gi, '\n');
  // Remove all remaining tags
  str = str.replace(/<[^>]+>/g, '');
  return str;
}

function looksLikeHtml(str) {
  return /<[a-zA-Z][^>]*>/.test(str) || /&[a-zA-Z#][^;]{0,10};/.test(str);
}

function cleanCell(value, opts) {
  if (typeof value !== 'string') return value;
  if (!looksLikeHtml(value)) return value;

  let result = value;

  if (opts.stripAll) result = stripHtmlTags(result);
  if (opts.decodeEntities) result = decodeEntities(result);
  if (opts.trimWhitespace) result = result.split('\n').map(l => l.trim()).filter(l => l).join('\n').trim();
  if (opts.collapseSpaces) result = result.replace(/[ \t]+/g, ' ');

  return result;
}

// ─── State ───────────────────────────────────────────────────────────────────

let workbook = null;
let changeMap = {};   // { sheetName: [{ row, col, original, cleaned, addr }] }
let fileName = '';

// ─── DOM refs ────────────────────────────────────────────────────────────────

const dropZone       = document.getElementById('dropZone');
const fileInput      = document.getElementById('fileInput');
const optionsSection = document.getElementById('optionsSection');
const previewSection = document.getElementById('previewSection');
const actionsSection = document.getElementById('actionsSection');
const fileInfo       = document.getElementById('fileInfo');
const changeBadge    = document.getElementById('changeBadge');
const sheetSelect    = document.getElementById('sheetSelect');
const previewTable   = document.getElementById('previewTable');
const downloadBtn    = document.getElementById('downloadBtn');
const resetBtn       = document.getElementById('resetBtn');
const toast          = document.getElementById('toast');

// ─── Upload handling ─────────────────────────────────────────────────────────

dropZone.addEventListener('click', () => fileInput.click());
dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('dragover'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  const file = e.dataTransfer.files[0];
  if (file) loadFile(file);
});
fileInput.addEventListener('change', () => { if (fileInput.files[0]) loadFile(fileInput.files[0]); });

function loadFile(file) {
  fileName = file.name;
  const reader = new FileReader();
  reader.onload = e => {
    try {
      workbook = XLSX.read(e.target.result, { type: 'array', cellHTML: true });
      fileInfo.textContent = `File: ${file.name}  |  Sheets: ${workbook.SheetNames.join(', ')}  |  Size: ${(file.size / 1024).toFixed(1)} KB`;
      optionsSection.hidden = false;
      analyzeAndPreview();
      showToast('File loaded successfully');
    } catch (err) {
      showToast('Error reading file: ' + err.message);
    }
  };
  reader.readAsArrayBuffer(file);
}

// ─── Analysis ────────────────────────────────────────────────────────────────

function getOptions() {
  return {
    stripAll:        document.getElementById('optStripAll').checked,
    decodeEntities:  document.getElementById('optDecodeEntities').checked,
    trimWhitespace:  document.getElementById('optTrimWhitespace').checked,
    collapseSpaces:  document.getElementById('optCollapseSpaces').checked,
  };
}

['optStripAll', 'optDecodeEntities', 'optTrimWhitespace', 'optCollapseSpaces'].forEach(id => {
  document.getElementById(id).addEventListener('change', () => { if (workbook) analyzeAndPreview(); });
});

function analyzeAndPreview() {
  const opts = getOptions();
  changeMap = {};
  let totalChanges = 0;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const changes = [];

    for (const addr of Object.keys(sheet)) {
      if (addr.startsWith('!')) continue;
      const cell = sheet[addr];

      // Prefer HTML source if available (Excel sometimes stores HTML in .h)
      const rawValue = cell.h ?? cell.v;
      if (typeof rawValue !== 'string') continue;
      if (!looksLikeHtml(rawValue)) continue;

      const cleaned = cleanCell(rawValue, opts);
      if (cleaned !== rawValue) {
        changes.push({ addr, original: rawValue, cleaned });
        totalChanges++;
      }
    }

    if (changes.length) changeMap[sheetName] = changes;
  }

  updateBadge(totalChanges);
  buildSheetSelect();
  renderPreviewTable(sheetSelect.value || workbook.SheetNames[0]);
  previewSection.hidden = false;
  actionsSection.hidden = false;
}

function updateBadge(n) {
  changeBadge.textContent = n === 1 ? '1 cell changed' : `${n} cells changed`;
}

function buildSheetSelect() {
  sheetSelect.innerHTML = '';
  const sheetsWithChanges = Object.keys(changeMap);
  const sheetsToShow = sheetsWithChanges.length ? sheetsWithChanges : workbook.SheetNames;

  for (const name of sheetsToShow) {
    const opt = document.createElement('option');
    opt.value = name;
    const count = changeMap[name]?.length ?? 0;
    opt.textContent = count ? `${name} (${count})` : name;
    sheetSelect.appendChild(opt);
  }
}

sheetSelect.addEventListener('change', () => renderPreviewTable(sheetSelect.value));

function renderPreviewTable(sheetName) {
  const changes = changeMap[sheetName] ?? [];
  const thead = previewTable.querySelector('thead');
  const tbody = previewTable.querySelector('tbody');

  thead.innerHTML = `
    <tr>
      <th>Cell</th>
      <th>Original (HTML)</th>
      <th>Cleaned</th>
    </tr>`;

  tbody.innerHTML = '';

  if (!changes.length) {
    tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;color:#94a3b8;padding:32px">No HTML found in this sheet</td></tr>';
    return;
  }

  for (const { addr, original, cleaned } of changes) {
    const tr = document.createElement('tr');
    tr.className = 'changed';
    tr.innerHTML = `
      <td class="location">${escapeHtml(addr)}</td>
      <td class="original">${escapeHtml(truncate(original, 200))}</td>
      <td class="cleaned">${escapeHtml(truncate(cleaned, 200))}</td>`;
    tbody.appendChild(tr);
  }
}

// ─── Download ────────────────────────────────────────────────────────────────

downloadBtn.addEventListener('click', () => {
  if (!workbook) return;

  const opts = getOptions();
  // Deep-clone workbook to avoid mutating the original
  const cleanedWb = XLSX.utils.book_new();

  for (const sheetName of workbook.SheetNames) {
    const srcSheet = workbook.Sheets[sheetName];
    const newSheet = JSON.parse(JSON.stringify(srcSheet));

    for (const addr of Object.keys(newSheet)) {
      if (addr.startsWith('!')) continue;
      const cell = newSheet[addr];
      const rawValue = cell.h ?? cell.v;
      if (typeof rawValue !== 'string') continue;
      if (!looksLikeHtml(rawValue)) continue;

      const cleaned = cleanCell(rawValue, opts);
      if (cleaned !== rawValue) {
        // Update both the display value and the raw value
        cell.v = cleaned;
        cell.w = cleaned;
        delete cell.h;   // remove the HTML version
        if (cell.t !== 'n' && cell.t !== 'd') cell.t = 's';
      }
    }

    XLSX.utils.book_append_sheet(cleanedWb, newSheet, sheetName);
  }

  const baseName = fileName.replace(/\.[^.]+$/, '');
  XLSX.writeFile(cleanedWb, `${baseName}_cleaned.xlsx`);
  showToast('File downloaded!');
});

// ─── Reset ───────────────────────────────────────────────────────────────────

resetBtn.addEventListener('click', () => {
  workbook = null;
  changeMap = {};
  fileName = '';
  fileInput.value = '';
  optionsSection.hidden = true;
  previewSection.hidden = true;
  actionsSection.hidden = true;
  fileInfo.textContent = '';
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function truncate(str, max) {
  return str.length > max ? str.slice(0, max) + '…' : str;
}

let toastTimer;
function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
}
