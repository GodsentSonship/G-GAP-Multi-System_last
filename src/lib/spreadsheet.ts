import { strToU8, zipSync } from 'fflate';
import readXlsxFile from 'read-excel-file/browser';

export interface SpreadsheetSheetInput {
  name: string;
  rows: Record<string, unknown>[];
  columnWidths?: number[];
}

export interface ParsedSpreadsheetSheet {
  sheetName: string;
  rows: Record<string, unknown>[];
}

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeXmlText(val: unknown): string {
  return String(val ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeSheetName(name: string, idx: number, used: Set<string>): string {
  let clean = String(name || `Sheet${idx + 1}`)
    .replace(/[\[\]:*?\/\\]/g, ' ')
    .trim()
    .slice(0, 31);
  if (!clean) clean = `Sheet${idx + 1}`;
  let candidate = clean;
  let counter = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` ${counter++}`;
    candidate = `${clean.slice(0, 31 - suffix.length)}${suffix}`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function colIndexToLetter(colIdx: number): string {
  let n = colIdx + 1;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function buildWorksheetXml(sheet: SpreadsheetSheetInput): string {
  const headers: string[] = [];
  const seenHeaders = new Set<string>();
  for (const row of sheet.rows) {
    for (const key of Object.keys(row)) {
      if (UNSAFE_KEYS.has(key)) continue;
      if (!seenHeaders.has(key)) {
        seenHeaders.add(key);
        headers.push(key);
      }
    }
  }

  let colsXml = '';
  if (sheet.columnWidths && sheet.columnWidths.length > 0) {
    const colEls = sheet.columnWidths
      .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.max(6, Math.min(120, w))}" customWidth="1"/>`)
      .join('');
    colsXml = `<cols>${colEls}</cols>`;
  }

  const rowXmls: string[] = [];
  if (headers.length > 0) {
    const headerCells = headers
      .map((h, cIdx) => {
        const ref = `${colIndexToLetter(cIdx)}1`;
        return `<c r="${ref}" s="1" t="inlineStr"><is><t>${sanitizeXmlText(h)}</t></is></c>`;
      })
      .join('');
    rowXmls.push(`<row r="1">${headerCells}</row>`);

    sheet.rows.forEach((row, rIdx) => {
      const excelRow = rIdx + 2;
      const cells = headers
        .map((h, cIdx) => {
          const val = row[h];
          if (val === undefined || val === null || val === '') return '';
          const ref = `${colIndexToLetter(cIdx)}${excelRow}`;
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}"><v>${val}</v></c>`;
          }
          if (typeof val === 'boolean') {
            return `<c r="${ref}" t="b"><v>${val ? 1 : 0}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"><is><t>${sanitizeXmlText(val)}</t></is></c>`;
        })
        .filter(Boolean)
        .join('');
      if (cells) {
        rowXmls.push(`<row r="${excelRow}">${cells}</row>`);
      }
    });
  }

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    colsXml +
    `<sheetData>${rowXmls.join('')}</sheetData>` +
    `</worksheet>`
  );
}

export function buildXlsxBytes(sheets: SpreadsheetSheetInput[]): Uint8Array {
  const safeSheets = sheets.length > 0 ? sheets : [{ name: 'Sheet1', rows: [] }];
  const usedNames = new Set<string>();
  const resolvedNames = safeSheets.map((s, i) => sanitizeSheetName(s.name, i, usedNames));

  const files: Record<string, Uint8Array> = {};

  const sheetOverrides = safeSheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');

  files['[Content_Types].xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      sheetOverrides +
      `</Types>`
  );

  files['_rels/.rels'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      `</Relationships>`
  );

  const wbRels = safeSheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('');

  files['xl/_rels/workbook.xml.rels'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      wbRels +
      `<Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      `</Relationships>`
  );

  files['xl/styles.xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<fonts count="2">` +
      `<font><sz val="11"/><name val="Calibri"/></font>` +
      `<font><b/><sz val="11"/><name val="Calibri"/></font>` +
      `</fonts>` +
      `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
      `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="2">` +
      `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
      `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
      `</cellXfs>` +
      `</styleSheet>`
  );

  const sheetsXml = resolvedNames
    .map(
      (n, i) => `<sheet name="${sanitizeXmlText(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
    )
    .join('');

  files['xl/workbook.xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheets>${sheetsXml}</sheets>` +
      `</workbook>`
  );

  safeSheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(buildWorksheetXml(s));
  });

  return zipSync(files, { level: 6 });
}

export function downloadXlsxWorkbook(sheets: SpreadsheetSheetInput[], fileName: string): void {
  const bytes = buildXlsxBytes(sheets);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function parseCsvMatrix(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const clean = text.replace(/^\uFEFF/, '');

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

function matrixToRecords(matrix: unknown[][]): Record<string, unknown>[] {
  if (!matrix || matrix.length < 2) return [];
  const headerRow = matrix[0] || [];
  const headers = headerRow.map((h, i) => {
    const raw = String(h ?? '').trim();
    if (!raw || UNSAFE_KEYS.has(raw)) return `column_${i + 1}`;
    return raw;
  });

  const records: Record<string, unknown>[] = [];
  for (let r = 1; r < matrix.length; r += 1) {
    const line = matrix[r] || [];
    const obj: Record<string, unknown> = {};
    let hasValue = false;
    for (let c = 0; c < headers.length; c += 1) {
      const key = headers[c];
      const val = c < line.length ? line[c] : '';
      const normalized = val === null || val === undefined ? '' : val;
      if (String(normalized).trim() !== '') hasValue = true;
      obj[key] = normalized;
    }
    if (hasValue) records.push(obj);
  }
  return records;
}

export async function readSpreadsheetSheets(file: File): Promise<ParsedSpreadsheetSheet[]> {
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Spreadsheet file is too large (max 15 MB).');
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv')) {
    const text = await file.text();
    const matrix = parseCsvMatrix(text);
    const stem = file.name.replace(/\.csv$/i, '') || 'Sheet1';
    return [{ sheetName: stem, rows: matrixToRecords(matrix) }];
  }
  if (lower.endsWith('.xls') && !lower.endsWith('.xlsx')) {
    throw new Error('Legacy binary .xls files are not supported. Please save as .xlsx or .csv and upload again.');
  }
  const sheets = await readXlsxFile(file);
  return sheets.map((s) => ({
    sheetName: s.sheet,
    rows: matrixToRecords(s.data as unknown[][]),
  }));
}
