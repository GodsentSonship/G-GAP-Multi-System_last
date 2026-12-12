import { downloadXlsxWorkbook, readSpreadsheetSheets } from './spreadsheet';

export interface ParsedLegacyDebtorRow {
  rowNumber: number;
  customerName: string;
  phone: string;
  email: string;
  address: string;
  partyType: 'individual' | 'organization';
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  totalAmount: number;
  paidAmount: number;
  remainingBalance: number;
  description: string;
  sourceSystem: string;
  debtLimit?: number;
  notes: string;
}

function normalizeHeaderKey(key: string): string {
  return String(key || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function pickField(record: Record<string, unknown>, candidates: string[]): unknown {
  const entries = Object.entries(record);
  for (const cand of candidates) {
    const target = normalizeHeaderKey(cand);
    const match = entries.find(([k]) => normalizeHeaderKey(k) === target);
    if (match && String(match[1] ?? '').trim() !== '') {
      return match[1];
    }
  }
  return undefined;
}

function parseMoneyCell(val: unknown): number | null {
  if (val === undefined || val === null || val === '') return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? Math.round(val * 100) / 100 : null;
  }
  const cleaned = String(val)
    .replace(/[A-Za-z₵$€£,\s]/g, '')
    .trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : null;
}

function parseDateCell(val: unknown, fallback: string): string {
  if (val === undefined || val === null || val === '') return fallback;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof val === 'number' && Number.isFinite(val) && val > 25000 && val < 90000) {
    // Excel serial date
    const utcMs = Math.round((val - 25569) * 86400 * 1000);
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const slashMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (slashMatch) {
    const [, first, second, yr] = slashMatch;
    const p1 = Number(first);
    const p2 = Number(second);
    const isMdy = p2 > 12;
    const mon = isMdy ? p1 : p2;
    const d = isMdy ? p2 : p1;
    if (mon >= 1 && mon <= 12 && d >= 1 && d <= 31) {
      return `${yr}-${String(mon).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return fallback;
}

export function downloadDebtorsTemplateXlsx(currency = 'GHS'): void {
  const today = new Date();
  const fmt = (daysOffset: number) => {
    const d = new Date(today.getTime() + daysOffset * 86400000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const sampleRows = [
    {
      'Customer Name': 'Apex Trading Ltd',
      Phone: '0244123456',
      Email: 'accounts@apextrading.example',
      Address: 'Circle Odawna, Accra',
      'Customer Type': 'organization',
      'Old Invoice / Ref #': 'OLD-INV-1042',
      'Issue Date (YYYY-MM-DD)': fmt(-75),
      'Due Date (YYYY-MM-DD)': fmt(-45),
      [`Total Amount (${currency})`]: 2500,
      [`Amount Paid (${currency})`]: 500,
      'Description / Reason': 'Carried forward banner & brochure balance',
      'Source System': 'Old System',
      [`Debt Limit (${currency})`]: 5000,
      Notes: 'Part-paid before migration',
    },
    {
      'Customer Name': 'Kwame Boateng',
      Phone: '0209876543',
      Email: '',
      Address: 'Madina Market, Accra',
      'Customer Type': 'individual',
      'Old Invoice / Ref #': 'OLD-INV-1089',
      'Issue Date (YYYY-MM-DD)': fmt(-25),
      'Due Date (YYYY-MM-DD)': fmt(-10),
      [`Total Amount (${currency})`]: 680,
      [`Amount Paid (${currency})`]: 0,
      'Description / Reason': 'Opening balance — branded shirts order',
      'Source System': 'Excel Ledger',
      [`Debt Limit (${currency})`]: 1000,
      Notes: '',
    },
  ];

  downloadXlsxWorkbook(
    [
      {
        name: 'Old_System_Debtors',
        rows: sampleRows,
        columnWidths: [26, 16, 26, 24, 15, 20, 20, 20, 20, 18, 34, 18, 16, 24],
      },
    ],
    'GGAP-Debtors-Upload-Template.xlsx'
  );
}

export async function parseDebtorsSpreadsheetFile(
  file: File,
  defaultSourceSystem = 'Old System'
): Promise<{ rows: ParsedLegacyDebtorRow[]; errors: string[] }> {
  const sheets = await readSpreadsheetSheets(file);
  const firstNonEmpty = sheets.find((s) => s.rows.length > 0) || sheets[0];
  if (!firstNonEmpty || firstNonEmpty.rows.length === 0) {
    return { rows: [], errors: ['The uploaded file contains no data rows.'] };
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const rows: ParsedLegacyDebtorRow[] = [];
  const errors: string[] = [];

  firstNonEmpty.rows.forEach((raw, idx) => {
    const rowNumber = idx + 2;
    const customerName = String(
      pickField(raw, [
        'Customer Name',
        'Debtor Name',
        'Client Name',
        'Customer',
        'Debtor',
        'Name',
        'Company',
      ]) || ''
    ).trim();

    if (!customerName) {
      errors.push(`Row ${rowNumber}: Missing Customer Name.`);
      return;
    }

    const totalParsed = parseMoneyCell(
      pickField(raw, [
        'Total Amount',
        'Original Amount',
        'Opening Balance',
        'Balance Owed',
        'Amount Owed',
        'Debt Amount',
        'Balance',
        'Total',
        'Amount',
      ])
    );
    const paidParsed =
      parseMoneyCell(pickField(raw, ['Amount Paid', 'Paid Amount', 'Paid', 'Deposit'])) ?? 0;

    if (totalParsed === null || totalParsed <= 0) {
      errors.push(`Row ${rowNumber} (${customerName}): Total / Opening Balance must be greater than 0.`);
      return;
    }
    if (paidParsed < 0 || paidParsed >= totalParsed) {
      errors.push(
        `Row ${rowNumber} (${customerName}): Amount Paid (${paidParsed}) must be >= 0 and less than Total (${totalParsed}).`
      );
      return;
    }

    const rawType = String(
      pickField(raw, ['Customer Type', 'Party Type', 'Account Type', 'Type']) || ''
    )
      .trim()
      .toLowerCase();
    const partyType: 'individual' | 'organization' =
      rawType.includes('org') || rawType.includes('comp') || rawType.includes('biz')
        ? 'organization'
        : 'individual';

    const issueDate = parseDateCell(
      pickField(raw, ['Issue Date', 'Invoice Date', 'Date', 'Created Date']),
      todayStr
    );
    const dueDate = parseDateCell(
      pickField(raw, ['Due Date', 'Payment Due', 'Maturity Date']),
      issueDate
    );

    const limitParsed = parseMoneyCell(pickField(raw, ['Debt Limit', 'Credit Limit', 'Limit']));
    const phone = String(
      pickField(raw, ['Phone', 'Phone Number', 'Mobile', 'Telephone', 'Tel']) || ''
    ).trim();
    const email = String(pickField(raw, ['Email', 'Email Address', 'E-mail']) || '').trim();
    const address = String(pickField(raw, ['Address', 'Location', 'City']) || '').trim();
    const invoiceNumber = String(
      pickField(raw, [
        'Old Invoice / Ref #',
        'Old Invoice #',
        'Invoice Number',
        'Invoice No',
        'Reference',
        'Ref',
        'Voucher No',
      ]) || ''
    ).trim();
    const description = String(
      pickField(raw, ['Description / Reason', 'Description', 'Reason', 'Item', 'Particulars']) || ''
    ).trim();
    const sourceSystem = String(
      pickField(raw, ['Source System', 'Old System', 'Source', 'Origin']) || defaultSourceSystem
    ).trim();
    const notes = String(pickField(raw, ['Notes', 'Remarks', 'Comment']) || '').trim();

    rows.push({
      rowNumber,
      customerName,
      phone,
      email,
      address,
      partyType,
      invoiceNumber,
      issueDate,
      dueDate,
      totalAmount: totalParsed,
      paidAmount: paidParsed,
      remainingBalance: Math.round((totalParsed - paidParsed) * 100) / 100,
      description: description || `Opening balance brought forward (${sourceSystem || defaultSourceSystem})`,
      sourceSystem: sourceSystem || defaultSourceSystem,
      debtLimit: limitParsed !== null && limitParsed >= 0 ? limitParsed : undefined,
      notes,
    });
  });

  return { rows, errors };
}
