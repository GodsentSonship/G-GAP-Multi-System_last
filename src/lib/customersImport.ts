import { downloadXlsxWorkbook, readSpreadsheetSheets } from './spreadsheet';

export interface ParsedLegacyCustomerRow {
  rowNumber: number;
  customerName: string;
  partyType: 'individual' | 'organization';
  customerType: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  previousBalance: number;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  debtLimit?: number;
  sourceSystem: string;
  description: string;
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

function parseMoneyCell(val: unknown): { value: number; valid: boolean } {
  if (val === undefined || val === null || String(val).trim() === '') {
    return { value: 0, valid: true };
  }
  if (typeof val === 'number') {
    return Number.isFinite(val) ? { value: Math.round(val * 100) / 100, valid: true } : { value: 0, valid: false };
  }
  const cleaned = String(val)
    .replace(/[A-Za-z₵$€£,\s]/g, '')
    .trim();
  if (!cleaned) return { value: 0, valid: true };
  const num = Number(cleaned);
  return Number.isFinite(num) ? { value: Math.round(num * 100) / 100, valid: true } : { value: 0, valid: false };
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

export function downloadCustomersTemplateXlsx(currency = 'GHS'): void {
  const today = new Date();
  const fmt = (daysOffset: number) => {
    const d = new Date(today.getTime() + daysOffset * 86400000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const sampleRows = [
    {
      'Customer Name': 'Trinity Chapel International',
      'Customer Type': 'church',
      'Contact Person': 'Pastor Samuel Mensah',
      Phone: '0244123456',
      Email: 'office@trinitychapel.example',
      'Address / Location': 'Kaneshie, Accra',
      [`Previous Balance (${currency})`]: 1850,
      'Old Invoice / Ref #': 'OLD-CUST-101',
      'Issue Date (YYYY-MM-DD)': fmt(-45),
      'Due Date (YYYY-MM-DD)': fmt(-15),
      [`Debt Limit (${currency})`]: 3000,
      'Source System': 'Old System',
      Notes: 'Unpaid conference flyers balance carried forward',
    },
    {
      'Customer Name': 'Abena Osei Ventures',
      'Customer Type': 'business',
      'Contact Person': 'Abena Osei',
      Phone: '0209876543',
      Email: 'abena@oseiventures.example',
      'Address / Location': 'Adum, Kumasi',
      [`Previous Balance (${currency})`]: 0,
      'Old Invoice / Ref #': '',
      'Issue Date (YYYY-MM-DD)': '',
      'Due Date (YYYY-MM-DD)': '',
      [`Debt Limit (${currency})`]: 1000,
      'Source System': 'Old System',
      Notes: 'Regular client with zero owing balance',
    },
  ];

  downloadXlsxWorkbook(
    [
      {
        name: 'Old_System_Customers',
        rows: sampleRows,
        columnWidths: [28, 15, 22, 16, 26, 24, 22, 20, 20, 20, 18, 16, 30],
      },
    ],
    'GGAP-Old-Customers-Upload-Template.xlsx'
  );
}

export async function parseCustomersSpreadsheetFile(
  file: File,
  defaultSourceSystem = 'Old System'
): Promise<{ rows: ParsedLegacyCustomerRow[]; errors: string[] }> {
  const sheets = await readSpreadsheetSheets(file);
  const firstNonEmpty = sheets.find((s) => s.rows.length > 0) || sheets[0];
  if (!firstNonEmpty || firstNonEmpty.rows.length === 0) {
    return { rows: [], errors: ['The uploaded file contains no customer rows.'] };
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const rows: ParsedLegacyCustomerRow[] = [];
  const errors: string[] = [];

  firstNonEmpty.rows.forEach((raw, idx) => {
    const rowNumber = idx + 2;
    const customerName = String(
      pickField(raw, [
        'Customer Name',
        'Client Name',
        'Customer',
        'Client',
        'Full Name',
        'Name',
        'Company Name',
        'Company',
      ]) || ''
    ).trim();

    if (!customerName) {
      errors.push(`Row ${rowNumber}: Missing Customer Name.`);
      return;
    }

    const balCheck = parseMoneyCell(
      pickField(raw, [
        'Previous Balance',
        'Opening Balance',
        'Old Balance',
        'Balance Owed',
        'Balance Due',
        'Amount Owed',
        'Debt Amount',
        'Total Owed',
        'Balance',
        'Previous Debt',
        'Debt',
        'Arrears',
      ])
    );

    if (!balCheck.valid || balCheck.value < 0) {
      errors.push(
        `Row ${rowNumber} (${customerName}): Previous balance must be 0 or a positive number.`
      );
      return;
    }

    const rawType = String(
      pickField(raw, ['Customer Type', 'Party Type', 'Category', 'Account Type', 'Type']) || 'individual'
    )
      .trim()
      .toLowerCase();
    let customerType = 'individual';
    if (rawType.includes('church') || rawType.includes('ministry')) customerType = 'church';
    else if (rawType.includes('school') || rawType.includes('college') || rawType.includes('univ')) customerType = 'school';
    else if (rawType.includes('ngo') || rawType.includes('charity') || rawType.includes('foundation')) customerType = 'ngo';
    else if (rawType.includes('gov') || rawType.includes('assembly') || rawType.includes('ministry')) customerType = 'government';
    else if (rawType.includes('bus') || rawType.includes('org') || rawType.includes('comp') || rawType.includes('ltd')) customerType = 'business';

    const partyType: 'individual' | 'organization' =
      customerType === 'individual' ? 'individual' : 'organization';

    const limitCheck = parseMoneyCell(pickField(raw, ['Debt Limit', 'Credit Limit', 'Limit']));
    const phone = String(
      pickField(raw, ['Phone', 'Phone Number', 'Mobile', 'Telephone', 'Tel', 'Contact']) || ''
    ).trim();
    const email = String(pickField(raw, ['Email', 'Email Address', 'E-mail']) || '').trim();
    const address = String(
      pickField(raw, ['Address / Location', 'Address', 'Location', 'Town', 'City']) || ''
    ).trim();
    const contactPerson = String(
      pickField(raw, ['Contact Person', 'Representative', 'Contact Name']) || ''
    ).trim();
    const invoiceNumber = String(
      pickField(raw, [
        'Old Invoice / Ref #',
        'Old Invoice #',
        'Invoice Number',
        'Invoice No',
        'Reference',
        'Ref',
        'Ref #',
      ]) || ''
    ).trim();
    const issueDate = parseDateCell(
      pickField(raw, ['Issue Date', 'Balance Date', 'Date', 'Created Date']),
      todayStr
    );
    const dueDate = parseDateCell(
      pickField(raw, ['Due Date', 'Payment Due', 'Maturity Date']),
      issueDate
    );
    const sourceSystem = String(
      pickField(raw, ['Source System', 'Old System', 'Source', 'Origin']) || defaultSourceSystem
    ).trim();
    const description = String(
      pickField(raw, ['Description / Reason', 'Description', 'Reason', 'Particulars']) || ''
    ).trim();
    const notes = String(pickField(raw, ['Notes', 'Remarks', 'Comment']) || '').trim();

    rows.push({
      rowNumber,
      customerName,
      partyType,
      customerType,
      contactPerson,
      phone,
      email,
      address,
      previousBalance: balCheck.value,
      invoiceNumber,
      issueDate,
      dueDate,
      debtLimit: limitCheck.valid && limitCheck.value > 0 ? limitCheck.value : undefined,
      sourceSystem: sourceSystem || defaultSourceSystem,
      description:
        description ||
        `Previous balance brought forward (${sourceSystem || defaultSourceSystem})`,
      notes,
    });
  });

  return { rows, errors };
}
