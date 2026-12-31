import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type {
  Business,
  FiscalPeriodClosePreview,
  FiscalPeriodClosingRecord,
} from '../types/ggap';
import { resolveBusinessInvoiceTheme } from './invoicePdf';

export type FiscalCloseWordData = FiscalPeriodClosingRecord | FiscalPeriodClosePreview;

function isClosedRecord(r: FiscalCloseWordData): r is FiscalPeriodClosingRecord {
  return 'reportRef' in r;
}

function rgbToHex(rgb: [number, number, number]): string {
  return rgb
    .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

function money(val: number, currency = 'GHS'): string {
  const n = Number(val || 0);
  const abs = Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return n < 0 ? `-${currency} ${abs}` : `${currency} ${abs}`;
}

const THIN_BORDER = {
  top: { style: BorderStyle.SINGLE, size: 4, color: 'D1D5DB' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: 'D1D5DB' },
  left: { style: BorderStyle.SINGLE, size: 4, color: 'D1D5DB' },
  right: { style: BorderStyle.SINGLE, size: 4, color: 'D1D5DB' },
};

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

function makeCell(
  content: string | Paragraph[],
  opts?: {
    widthPct?: number;
    fill?: string;
    bold?: boolean;
    color?: string;
    size?: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    borders?: typeof THIN_BORDER | typeof NO_BORDERS;
    margins?: { top?: number; bottom?: number; left?: number; right?: number };
  }
): TableCell {
  const children = Array.isArray(content)
    ? content
    : [
        new Paragraph({
          alignment: opts?.align || AlignmentType.LEFT,
          spacing: { before: 0, after: 0 },
          children: [
            new TextRun({
              text: content,
              bold: opts?.bold,
              color: opts?.color || '111827',
              size: opts?.size ?? 17,
              font: 'Calibri',
            }),
          ],
        }),
      ];

  return new TableCell({
    width: opts?.widthPct ? { size: opts.widthPct, type: WidthType.PERCENTAGE } : undefined,
    shading: opts?.fill ? { type: ShadingType.CLEAR, color: 'auto', fill: opts.fill } : undefined,
    borders: opts?.borders || THIN_BORDER,
    margins: opts?.margins || { top: 65, bottom: 65, left: 95, right: 95 },
    children,
  });
}

function makeSectionHeading(title: string, primaryHex: string, darkHex: string, subtitle?: string): Paragraph {
  return new Paragraph({
    spacing: { before: 260, after: 110 },
    border: {
      left: { style: BorderStyle.SINGLE, size: 18, color: primaryHex, space: 8 },
      bottom: { style: BorderStyle.SINGLE, size: 6, color: 'E5E7EB', space: 4 },
    },
    shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F3F4F6' },
    children: [
      new TextRun({
        text: `  ${title.toUpperCase()}`,
        bold: true,
        color: darkHex,
        size: 20,
        font: 'Calibri',
      }),
      ...(subtitle
        ? [
            new TextRun({
              text: `    (${subtitle})`,
              color: '6B7280',
              size: 16,
              font: 'Calibri',
            }),
          ]
        : []),
    ],
  });
}

function makeTable(
  headers: string[],
  widthsPct: number[],
  aligns: Array<(typeof AlignmentType)[keyof typeof AlignmentType]>,
  rows: string[][],
  darkHex: string,
  softTintHex: string,
  opts?: { boldLastRow?: boolean; emptyText?: string; rowTextColors?: Array<string | undefined> }
): Table {
  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map((h, i) =>
      makeCell(h, {
        widthPct: widthsPct[i],
        fill: darkHex,
        bold: true,
        color: 'FFFFFF',
        size: 16,
        align: aligns[i],
      })
    ),
  });

  if (rows.length === 0) {
    return new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        headerRow,
        new TableRow({
          children: [
            new TableCell({
              columnSpan: headers.length,
              borders: THIN_BORDER,
              margins: { top: 80, bottom: 80, left: 100, right: 100 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: opts?.emptyText || 'No records for this section.',
                      italics: true,
                      color: '6B7280',
                      size: 17,
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    });
  }

  const bodyRows = rows.map((r, rIdx) => {
    const isLastBold = Boolean(opts?.boldLastRow && rIdx === rows.length - 1);
    const fill = isLastBold ? softTintHex : rIdx % 2 === 1 ? 'F9FAFB' : 'FFFFFF';
    const textColor = opts?.rowTextColors?.[rIdx] || '111827';
    return new TableRow({
      children: r.map((cell, cIdx) =>
        makeCell(String(cell ?? ''), {
          widthPct: widthsPct[cIdx],
          fill,
          bold: isLastBold,
          color: textColor,
          size: 16,
          align: aligns[cIdx],
        })
      ),
    });
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headerRow, ...bodyRows],
  });
}

export async function downloadFiscalCloseDocx(opts: {
  record: FiscalCloseWordData;
  business?: Business | null;
  allBusinesses?: Business[];
  notes?: string;
  generatedBy?: string;
}): Promise<void> {
  const { record, business, allBusinesses, notes, generatedBy } = opts;
  const closed = isClosedRecord(record);
  const reportRef = closed ? record.reportRef : 'PRE-CLOSE-AUDIT';
  const statusLabel = closed ? record.status.toUpperCase() : 'AUDIT PREVIEW';
  const reportNotes = closed ? record.notes : notes || '';
  const actorLabel = closed ? record.closedBy : generatedBy || 'Pre-Close Review';
  const reportDate = (closed ? record.closedAt : record.auditReport.generatedAt || new Date().toISOString()).slice(0, 10);
  const currency = business?.currency || record.auditReport.currency || 'GHS';
  const theme = resolveBusinessInvoiceTheme(business || undefined, allBusinesses);

  const primaryHex = rgbToHex(theme.rgb);
  const darkHex = rgbToHex(theme.dark);
  const softTintHex = rgbToHex(theme.softTintStrong);
  const bizName = business?.name || record.businessName || "G'GAP Group";
  const fs = record.financialSummary;
  const crit = record.auditReport.summary.critical;
  const warn = record.auditReport.summary.warning;
  const profitCashDiff = Number((fs.totalCollections - fs.netProfit).toFixed(2));
  const liabPlusEquity = Number((fs.totalLiabilities + fs.totalEquity).toFixed(2));
  const eqDiff = Number((fs.totalAssets - liabPlusEquity).toFixed(2));
  const eqBalanced = Math.abs(eqDiff) < 0.05;

  const contactLine = [business?.address, business?.phone, business?.email, business?.taxId ? `TIN: ${business.taxId}` : '']
    .filter(Boolean)
    .join('  ·  ');

  const children: Array<Paragraph | Table> = [];

  // Title Header Banner Table
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: NO_BORDERS,
      rows: [
        new TableRow({
          children: [
            makeCell(
              [
                new Paragraph({
                  spacing: { before: 0, after: 40 },
                  children: [
                    new TextRun({
                      text: bizName.toUpperCase(),
                      bold: true,
                      color: darkHex,
                      size: 30,
                      font: 'Calibri',
                    }),
                  ],
                }),
                ...(contactLine
                  ? [
                      new Paragraph({
                        spacing: { before: 0, after: 0 },
                        children: [
                          new TextRun({
                            text: contactLine,
                            color: '6B7280',
                            size: 16,
                            font: 'Calibri',
                          }),
                        ],
                      }),
                    ]
                  : []),
              ],
              { widthPct: 64, borders: NO_BORDERS, margins: { top: 40, bottom: 80, left: 0, right: 120 } }
            ),
            makeCell(
              [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 20, after: 20 },
                  children: [
                    new TextRun({
                      text: record.periodType === 'annual' ? 'ANNUAL YEAR-END CLOSE' : 'PERIOD CLOSE REPORT',
                      bold: true,
                      color: 'FFFFFF',
                      size: 15,
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 0, after: 20 },
                  children: [
                    new TextRun({
                      text: reportRef,
                      bold: true,
                      color: 'FFFFFF',
                      size: 20,
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 0, after: 20 },
                  children: [
                    new TextRun({
                      text: statusLabel,
                      color: 'F3F4F6',
                      size: 14,
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
              { widthPct: 36, fill: primaryHex, borders: NO_BORDERS, margins: { top: 70, bottom: 70, left: 80, right: 80 } }
            ),
          ],
        }),
      ],
    })
  );

  children.push(
    new Paragraph({
      spacing: { before: 80, after: 140 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: primaryHex, space: 1 } },
      children: [],
    })
  );

  // Metadata Grid
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeCell(
              [
                new Paragraph({
                  spacing: { after: 20 },
                  children: [
                    new TextRun({ text: closed ? 'CLOSED PERIOD' : 'AUDITED PERIOD', bold: true, color: primaryHex, size: 14, font: 'Calibri' }),
                  ],
                }),
                new Paragraph({
                  children: [
                    new TextRun({ text: `${record.periodLabel} (${record.startDate} to ${record.endDate})`, color: darkHex, size: 18, font: 'Calibri' }),
                  ],
                }),
              ],
              { widthPct: 50, fill: 'F8FAFC' }
            ),
            makeCell(
              [
                new Paragraph({
                  spacing: { after: 20 },
                  children: [
                    new TextRun({ text: closed ? 'NEW PERIOD STARTED' : 'NEXT PERIOD', bold: true, color: primaryHex, size: 14, font: 'Calibri' }),
                  ],
                }),
                new Paragraph({
                  children: [
                    new TextRun({ text: `${record.nextPeriodLabel} (effective ${record.nextPeriodStartDate})`, color: darkHex, size: 18, font: 'Calibri' }),
                  ],
                }),
              ],
              { widthPct: 50, fill: 'F8FAFC' }
            ),
          ],
        }),
        new TableRow({
          children: [
            makeCell(
              [
                new Paragraph({
                  spacing: { after: 20 },
                  children: [
                    new TextRun({ text: closed ? 'CLOSED BY / DATE' : 'PREPARED BY / DATE', bold: true, color: primaryHex, size: 14, font: 'Calibri' }),
                  ],
                }),
                new Paragraph({
                  children: [
                    new TextRun({ text: `${actorLabel} · ${reportDate}`, color: darkHex, size: 18, font: 'Calibri' }),
                  ],
                }),
              ],
              { widthPct: 50, fill: 'F8FAFC' }
            ),
            makeCell(
              [
                new Paragraph({
                  spacing: { after: 20 },
                  children: [
                    new TextRun({ text: 'SYSTEM AUDIT HEALTH SCORE', bold: true, color: primaryHex, size: 14, font: 'Calibri' }),
                  ],
                }),
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `${record.auditReport.healthScore} / 100 (${crit} critical · ${warn} warnings · ${record.auditReport.summary.pass} passed)`,
                      bold: true,
                      color: crit > 0 ? 'B91C1C' : warn > 0 ? '92400E' : '15803D',
                      size: 18,
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
              { widthPct: 50, fill: 'F8FAFC' }
            ),
          ],
        }),
      ],
    })
  );

  // Reopened banner if applicable
  if (closed && record.status === 'reopened') {
    children.push(
      new Paragraph({
        spacing: { before: 120, after: 80 },
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'FEF2F2' },
        border: { left: { style: BorderStyle.SINGLE, size: 18, color: 'DC2626', space: 8 } },
        children: [
          new TextRun({
            text: `PERIOD REOPENED by ${record.reopenedBy || 'Admin'} on ${(record.reopenedAt || '').slice(0, 10)}. `,
            bold: true,
            color: 'B91C1C',
            size: 17,
            font: 'Calibri',
          }),
          new TextRun({
            text: `Reason: ${record.reopenReason || '—'}`,
            color: '7F1D1D',
            size: 17,
            font: 'Calibri',
          }),
        ],
      })
    );
  }

  // Executive Verdict & Summary
  const verdictText =
    crit > 0
      ? 'FIX CRITICAL ISSUES FIRST'
      : warn > 0
        ? 'REVIEW WARNINGS BEFORE CLOSING'
        : 'READY TO CLOSE';
  const verdictFill = crit > 0 ? 'FEF2F2' : warn > 0 ? 'FFFBEB' : 'ECFDF5';
  const verdictColor = crit > 0 ? 'B91C1C' : warn > 0 ? '92400E' : '15803D';
  const summaryText =
    record.auditReport.executiveSummary ||
    (crit > 0
      ? `${crit} critical issue(s) need attention before closing ${record.periodLabel}. Fix the urgent items below so carried-forward balances stay accurate.`
      : warn > 0
        ? `No critical blockers were found, but ${warn} warning(s) should be reviewed before closing ${record.periodLabel}.`
        : `All major checks passed cleanly. ${record.periodLabel} is ready to close and carry balances forward into ${record.nextPeriodLabel}.`);

  children.push(
    new Paragraph({ spacing: { before: 140, after: 60 }, children: [] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeCell(
              [
                new Paragraph({
                  spacing: { after: 30 },
                  children: [
                    new TextRun({
                      text: `AUDIT VERDICT: ${verdictText}`,
                      bold: true,
                      color: verdictColor,
                      size: 17,
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({
                  children: [
                    new TextRun({
                      text: summaryText,
                      color: '1F2937',
                      size: 17,
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
              {
                fill: verdictFill,
                borders: {
                  top: { style: BorderStyle.SINGLE, size: 6, color: verdictColor },
                  bottom: { style: BorderStyle.SINGLE, size: 6, color: verdictColor },
                  left: { style: BorderStyle.SINGLE, size: 18, color: verdictColor },
                  right: { style: BorderStyle.SINGLE, size: 6, color: verdictColor },
                },
                margins: { top: 90, bottom: 90, left: 130, right: 120 },
              }
            ),
          ],
        }),
      ],
    })
  );

  // KPI Cards Row
  children.push(
    new Paragraph({ spacing: { before: 120, after: 40 }, children: [] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            ['TOTAL REVENUE', money(fs.totalRevenue, currency), `${fs.invoiceCount} invoices`],
            ['NET PROFIT / (LOSS)', money(fs.netProfit, currency), `${fs.profitMarginPct}% margin`],
            ['CLOSING LIQUIDITY', money(fs.closingCashBankMomo, currency), 'Cash + MoMo + Bank'],
            ['RETAINED EARNINGS B/F', money(fs.retainedEarningsAfter, currency), `Prev: ${money(fs.retainedEarningsBefore, currency)}`],
          ].map(([label, val, sub]) =>
            makeCell(
              [
                new Paragraph({
                  spacing: { after: 20 },
                  children: [new TextRun({ text: label, bold: true, color: '6B7280', size: 13, font: 'Calibri' })],
                }),
                new Paragraph({
                  spacing: { after: 20 },
                  children: [new TextRun({ text: val, bold: true, color: darkHex, size: 20, font: 'Calibri' })],
                }),
                new Paragraph({
                  children: [new TextRun({ text: sub, color: primaryHex, size: 14, font: 'Calibri' })],
                }),
              ],
              { widthPct: 25, fill: 'FFFFFF', margins: { top: 80, bottom: 80, left: 90, right: 90 } }
            )
          ),
        }),
      ],
    })
  );

  // Plain-English Key Checks (Profit vs Cash Bridge & Balance Sheet Equation)
  children.push(
    new Paragraph({ spacing: { before: 120, after: 40 }, children: [] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeCell(
              [
                new Paragraph({
                  spacing: { after: 25 },
                  children: [new TextRun({ text: 'PROFIT VS. CASH BRIDGE', bold: true, color: darkHex, size: 15, font: 'Calibri' })],
                }),
                new Paragraph({
                  spacing: { after: 20 },
                  children: [
                    new TextRun({
                      text: `Net Profit: ${money(fs.netProfit, currency)}  |  Collected: ${money(fs.totalCollections, currency)}  |  Gap: ${money(profitCashDiff, currency)}`,
                      bold: true,
                      color: primaryHex,
                      size: 15,
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({
                  children: [
                    new TextRun({
                      text:
                        profitCashDiff >= 0
                          ? 'More cash was collected than net profit—typically from unpaid expenses, credit purchases, or older debts being collected now.'
                          : 'Profit is higher than cash collected—typically because customers still owe on credit invoices or funds went into stock, assets, or loan repayments.',
                      color: '4B5563',
                      size: 15,
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
              { widthPct: 50, fill: 'F9FAFB' }
            ),
            makeCell(
              [
                new Paragraph({
                  spacing: { after: 25 },
                  children: [
                    new TextRun({
                      text: `BALANCE SHEET EQUATION — ${eqBalanced ? 'BALANCED' : `DIFF: ${money(eqDiff, currency)}`}`,
                      bold: true,
                      color: eqBalanced ? '15803D' : '92400E',
                      size: 15,
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({
                  spacing: { after: 20 },
                  children: [
                    new TextRun({
                      text: `Assets (${money(fs.totalAssets, currency)}) = Liabilities (${money(fs.totalLiabilities, currency)}) + Equity (${money(fs.totalEquity, currency)})`,
                      bold: true,
                      color: darkHex,
                      size: 15,
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({
                  children: [
                    new TextRun({
                      text: eqBalanced
                        ? 'Everything you own matches everything you owe plus owners’ equity.'
                        : 'Check unposted vouchers or the Trial Balance finding in Section 7.',
                      color: '4B5563',
                      size: 15,
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
              { widthPct: 50, fill: eqBalanced ? 'ECFDF5' : 'FFFBEB' }
            ),
          ],
        }),
      ],
    })
  );

  // 1. Income Statement
  children.push(
    makeSectionHeading('1. Income Statement (Profit & Loss Summary)', primaryHex, darkHex, `${record.startDate} to ${record.endDate}`),
    makeTable(
      ['Line Item', 'Volume / Plain-English Note', 'Amount'],
      [48, 30, 22],
      [AlignmentType.LEFT, AlignmentType.LEFT, AlignmentType.RIGHT],
      [
        ['Gross Sales Revenue', `${fs.invoiceCount} invoice(s) — total billed`, money(fs.totalRevenue, currency)],
        ['Cash / MoMo / Bank Collections', `${fs.paymentCount} receipt(s) — money received`, money(fs.totalCollections, currency)],
        ['Cost of Materials & Purchases', 'Direct costs', money(-fs.totalPurchases, currency)],
        ['Gross Profit', 'Before overheads & salaries', money(fs.grossProfit, currency)],
        ['Total Operating Expenses', `${fs.expenseCount} expense(s)`, money(-fs.totalExpenses, currency)],
        ['Payroll Gross Salaries & Wages', `${fs.payrollRunCount} payroll run(s)`, money(-fs.totalPayrollGross, currency)],
        ['Bad Debt Written Off', 'Uncollectible invoices', money(-fs.totalBadDebt, currency)],
        ['Net Profit / (Loss) → Retained Earnings (3100)', `${fs.profitMarginPct}% net margin`, money(fs.netProfit, currency)],
      ],
      darkHex,
      softTintHex,
      { boldLastRow: true }
    )
  );

  // 2. Balance Sheet
  children.push(
    makeSectionHeading('2. Statement of Financial Position (Carried Forward)', primaryHex, darkHex, `Opening of ${record.nextPeriodLabel}`),
    makeTable(
      ['Balance Sheet Category', 'Classification', 'Closing / B/F Balance'],
      [50, 26, 24],
      [AlignmentType.LEFT, AlignmentType.LEFT, AlignmentType.RIGHT],
      [
        ['Cash, Mobile Money & Bank Accounts', 'Current Asset', money(fs.closingCashBankMomo, currency)],
        ['Customer Receivables (Debtors)', 'Current Asset', money(fs.totalReceivables, currency)],
        ['Inventory & Stock on Hand', 'Current Asset', money(fs.totalInventoryValue, currency)],
        ['Staff Loans Receivable', 'Current Asset', money(fs.totalStaffLoans, currency)],
        ['Fixed Assets (Net Book Value)', 'Non-Current Asset', money(fs.totalFixedAssetsNet, currency)],
        ['TOTAL ASSETS CARRIED FORWARD', 'Asset Total', money(fs.totalAssets, currency)],
        ['Supplier Unreceived / Payables', 'Current Liability', money(fs.totalPayables, currency)],
        ['PAYE & SSNIT Tax Obligations', 'Statutory Liability', money(fs.totalTaxOutstanding, currency)],
        ['Staff Savings Balances', 'Liability', money(fs.totalStaffSavings, currency)],
        ['Business Loans Outstanding', 'Liability', money(fs.totalLoansOutstanding, currency)],
        ['TOTAL LIABILITIES CARRIED FORWARD', 'Liability Total', money(fs.totalLiabilities, currency)],
        ['Retained Earnings (After Close)', 'Equity', money(fs.retainedEarningsAfter, currency)],
        ['NET EQUITY CARRIED FORWARD (Assets − Liabilities)', 'Total Equity', money(fs.totalEquity, currency)],
      ],
      darkHex,
      softTintHex,
      { boldLastRow: true }
    )
  );

  // 3. GL Closing & Carry-Forward
  children.push(
    makeSectionHeading('3. General Ledger Closing & Opening Balances B/F', primaryHex, darkHex, `${record.ledgerSnapshots.length} accounts`),
    makeTable(
      ['Code', 'Account Name', 'Type', 'Closing Bal.', 'Opening B/F', 'Action'],
      [10, 31, 11, 16, 16, 16],
      [AlignmentType.LEFT, AlignmentType.LEFT, AlignmentType.LEFT, AlignmentType.RIGHT, AlignmentType.RIGHT, AlignmentType.CENTER],
      record.ledgerSnapshots.map((a) => [
        a.code,
        a.name,
        a.type.toUpperCase(),
        money(a.closingBalance, currency),
        money(a.broughtForwardBalance, currency),
        a.action === 'closed_to_retained_earnings' ? 'Closed → 3100' : 'Carried Fwd',
      ]),
      darkHex,
      softTintHex,
      { emptyText: 'No ledger accounts configured for this business.' }
    )
  );

  // 4. Money Accounts
  children.push(
    makeSectionHeading('4. Money Accounts (Cash, MoMo & Bank) B/F', primaryHex, darkHex, `${record.moneyAccountSnapshots.length} account(s)`),
    makeTable(
      ['Account Name', 'Type', 'Provider', 'Account No.', 'Balance B/F'],
      [29, 12, 19, 21, 19],
      [AlignmentType.LEFT, AlignmentType.LEFT, AlignmentType.LEFT, AlignmentType.LEFT, AlignmentType.RIGHT],
      record.moneyAccountSnapshots.map((m) => [
        m.name,
        m.kind.toUpperCase(),
        m.provider || '—',
        m.accountNumber || '—',
        money(m.broughtForwardBalance, currency),
      ]),
      darkHex,
      softTintHex,
      { emptyText: 'No money accounts recorded.' }
    )
  );

  // 5. Debtors & Suppliers
  children.push(
    makeSectionHeading('5. Customer Debtors Carried Forward', primaryHex, darkHex, `${record.debtorSnapshots.length} account(s)`),
    makeTable(
      ['Customer Name', 'Phone', 'Unpaid Invoices', 'Balance B/F'],
      [44, 22, 14, 20],
      [AlignmentType.LEFT, AlignmentType.LEFT, AlignmentType.CENTER, AlignmentType.RIGHT],
      record.debtorSnapshots.map((d) => [
        d.customerName,
        d.phone || '—',
        String(d.unpaidInvoices),
        money(d.balance, currency),
      ]),
      darkHex,
      softTintHex,
      { emptyText: 'Zero unpaid customer receivables carried forward.' }
    )
  );

  if (record.supplierSnapshots.length > 0) {
    children.push(
      new Paragraph({ spacing: { before: 120, after: 40 }, children: [new TextRun({ text: 'Supplier Activity & Unreceived Balances B/F', bold: true, color: darkHex, size: 17, font: 'Calibri' })] }),
      makeTable(
        ['Supplier Name', 'Phone', 'Paid Total', 'Unreceived B/F'],
        [42, 20, 19, 19],
        [AlignmentType.LEFT, AlignmentType.LEFT, AlignmentType.RIGHT, AlignmentType.RIGHT],
        record.supplierSnapshots.map((s) => [
          s.supplierName,
          s.phone || '—',
          money(s.paidAmount, currency),
          money(s.unreceivedAmount, currency),
        ]),
        darkHex,
        softTintHex
      )
    );
  }

  // 6. Inventory, Fixed Assets, Loans & Statutory Taxes
  children.push(
    makeSectionHeading('6. Inventory, Fixed Assets, Loans & Statutory Taxes', primaryHex, darkHex),
    makeTable(
      ['Item / SKU', 'Qty on Hand', 'Unit Cost', 'Total Value'],
      [46, 18, 18, 18],
      [AlignmentType.LEFT, AlignmentType.RIGHT, AlignmentType.RIGHT, AlignmentType.RIGHT],
      record.inventorySnapshots.map((s) => [
        `${s.name} (${s.sku})`,
        `${s.quantityOnHand} ${s.unit}`,
        money(s.unitCost, currency),
        money(s.totalValue, currency),
      ]),
      darkHex,
      softTintHex,
      { emptyText: 'No stock items recorded.' }
    )
  );

  if (record.fixedAssetSnapshots.length > 0) {
    children.push(
      new Paragraph({ spacing: { before: 120, after: 40 }, children: [new TextRun({ text: 'Fixed Assets Net Book Value B/F', bold: true, color: darkHex, size: 17, font: 'Calibri' })] }),
      makeTable(
        ['Asset Tag / Name', 'Category', 'Cost', 'Accum. Dep.', 'Net Book Value'],
        [34, 16, 16, 16, 18],
        [AlignmentType.LEFT, AlignmentType.LEFT, AlignmentType.RIGHT, AlignmentType.RIGHT, AlignmentType.RIGHT],
        record.fixedAssetSnapshots.map((a) => [
          `${a.assetTag} — ${a.name}`,
          a.category,
          money(a.purchaseCost, currency),
          money(a.accumulatedDepreciation, currency),
          money(a.netBookValue, currency),
        ]),
        darkHex,
        softTintHex
      )
    );
  }

  children.push(
    new Paragraph({ spacing: { before: 120, after: 40 }, children: [new TextRun({ text: 'Statutory Taxes (PAYE & SSNIT) & Business Loans', bold: true, color: darkHex, size: 17, font: 'Calibri' })] }),
    makeTable(
      ['Obligation / Facility', 'Status / Note', 'Total / Principal', 'Settled / Paid', 'Outstanding B/F'],
      [29, 17, 18, 18, 18],
      [AlignmentType.LEFT, AlignmentType.LEFT, AlignmentType.RIGHT, AlignmentType.RIGHT, AlignmentType.RIGHT],
      [
        ['GRA PAYE Tax', record.taxSnapshots.payeOutstanding > 0 ? 'Balance Due' : 'Settled', money(record.taxSnapshots.payeLiability, currency), money(record.taxSnapshots.payePaid, currency), money(record.taxSnapshots.payeOutstanding, currency)],
        ['SSNIT Pensions (18.5%)', record.taxSnapshots.ssnitOutstanding > 0 ? 'Balance Due' : 'Settled', money(record.taxSnapshots.ssnitLiability, currency), money(record.taxSnapshots.ssnitPaid, currency), money(record.taxSnapshots.ssnitOutstanding, currency)],
        ...record.loanSnapshots.map((l) => [
          `Loan: ${l.lender}`,
          l.loanType.replace(/_/g, ' '),
          money(l.principal, currency),
          money(Math.max(0, l.principal - l.balanceRemaining), currency),
          money(l.balanceRemaining, currency),
        ]),
      ],
      darkHex,
      softTintHex
    )
  );

  // 7. Full System Audit Report (Rich Diagnostic Cards)
  children.push(
    makeSectionHeading(
      `7. Full System Audit Report — Health Score: ${record.auditReport.healthScore}/100`,
      primaryHex,
      darkHex,
      `${crit} critical · ${warn} warnings · ${record.auditReport.summary.info} tips · ${record.auditReport.summary.pass} passed`
    )
  );

  record.auditReport.findings.forEach((f) => {
    const fColor =
      f.severity === 'critical'
        ? 'B91C1C'
        : f.severity === 'warning'
          ? '92400E'
          : f.severity === 'pass'
            ? '15803D'
            : '374151';
    const fFill =
      f.severity === 'critical'
        ? 'FEF2F2'
        : f.severity === 'warning'
          ? 'FFFBEB'
          : f.severity === 'pass'
            ? 'ECFDF5'
            : 'F9FAFB';

    const cardParagraphs: Paragraph[] = [
      new Paragraph({
        spacing: { before: 0, after: 40 },
        children: [
          new TextRun({ text: `[${f.severity.toUpperCase()}]  `, bold: true, color: fColor, size: 16, font: 'Calibri' }),
          new TextRun({ text: f.category, color: '6B7280', size: 15, font: 'Calibri' }),
          ...(f.metric
            ? [new TextRun({ text: `   ·   ${f.metric}`, bold: true, color: darkHex, size: 15, font: 'Calibri' })]
            : []),
        ],
      }),
      new Paragraph({
        spacing: { before: 0, after: 40 },
        children: [new TextRun({ text: f.title, bold: true, color: darkHex, size: 18, font: 'Calibri' })],
      }),
      new Paragraph({
        spacing: { before: 0, after: 35 },
        children: [
          new TextRun({ text: 'What We Found: ', bold: true, color: '374151', size: 16, font: 'Calibri' }),
          new TextRun({ text: f.detail, color: '1F2937', size: 16, font: 'Calibri' }),
        ],
      }),
    ];

    if (f.whyItMatters) {
      cardParagraphs.push(
        new Paragraph({
          spacing: { before: 0, after: 35 },
          children: [
            new TextRun({ text: 'Why It Matters: ', bold: true, color: '374151', size: 16, font: 'Calibri' }),
            new TextRun({ text: f.whyItMatters, color: '1F2937', size: 16, font: 'Calibri' }),
          ],
        })
      );
    }

    if (f.affectedRecords && f.affectedRecords.length > 0) {
      cardParagraphs.push(
        new Paragraph({
          spacing: { before: 0, after: 35 },
          children: [
            new TextRun({ text: 'Affected Records: ', bold: true, color: '374151', size: 16, font: 'Calibri' }),
            new TextRun({ text: f.affectedRecords.join(', '), color: '1F2937', size: 15, font: 'Consolas' }),
          ],
        })
      );
    }

    cardParagraphs.push(
      new Paragraph({
        spacing: { before: 20, after: f.steps?.length ? 20 : 0 },
        children: [
          new TextRun({
            text: f.severity === 'pass' ? 'Status Note: ' : 'How To Correct It:',
            bold: true,
            color: fColor,
            size: 16,
            font: 'Calibri',
          }),
          ...(f.steps?.length
            ? []
            : [new TextRun({ text: ` ${f.solution}`, color: '1F2937', size: 16, font: 'Calibri' })]),
        ],
      })
    );

    if (f.steps?.length) {
      f.steps.forEach((step, idx) => {
        cardParagraphs.push(
          new Paragraph({
            spacing: { before: 10, after: 10 },
            indent: { left: 260 },
            children: [
              new TextRun({ text: `${idx + 1}. `, bold: true, color: darkHex, size: 16, font: 'Calibri' }),
              new TextRun({ text: step, color: '1F2937', size: 16, font: 'Calibri' }),
            ],
          })
        );
      });
    }

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              makeCell(cardParagraphs, {
                fill: fFill,
                borders: {
                  top: { style: BorderStyle.SINGLE, size: 4, color: 'E5E7EB' },
                  bottom: { style: BorderStyle.SINGLE, size: 4, color: 'E5E7EB' },
                  left: { style: BorderStyle.SINGLE, size: 16, color: fColor },
                  right: { style: BorderStyle.SINGLE, size: 4, color: 'E5E7EB' },
                },
                margins: { top: 85, bottom: 85, left: 120, right: 110 },
              }),
            ],
          }),
        ],
      }),
      new Paragraph({ spacing: { before: 0, after: 90 }, children: [] })
    );
  });

  // Management Notes
  if (reportNotes) {
    children.push(
      makeSectionHeading('Management Closing Notes', primaryHex, darkHex),
      new Paragraph({
        spacing: { before: 40, after: 120 },
        children: [new TextRun({ text: reportNotes, color: '1F2937', size: 17, font: 'Calibri' })],
      })
    );
  }

  // Journal Summary
  children.push(
    new Paragraph({
      spacing: { before: 140, after: 180 },
      children: [
        new TextRun({
          text: closed
            ? `Journal Summary: ${record.autoPostedJournalsCount} operational entries auto-posted · ${record.closingJournalEntryIds.length} closing journal voucher(s) posted · ${record.openingJournalEntryIds.length} opening balance b/f voucher(s) created for ${record.nextPeriodLabel}.`
            : `Unposted Operational Records Pending Review: ${record.unpostedCounts.total} total (${record.unpostedCounts.invoices} invoices, ${record.unpostedCounts.payments} receipts, ${record.unpostedCounts.expenses} expenses, ${record.unpostedCounts.payrollRuns} payroll runs).`,
          italics: true,
          color: '6B7280',
          size: 16,
          font: 'Calibri',
        }),
      ],
    })
  );

  // Certification / Sign-Off Block
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: NO_BORDERS,
      rows: [
        new TableRow({
          children: [
            makeCell(
              [
                new Paragraph({
                  spacing: { after: 30 },
                  children: [
                    new TextRun({
                      text: closed ? 'CERTIFICATION' : 'PRE-CLOSE AUDIT DECLARATION',
                      bold: true,
                      color: darkHex,
                      size: 17,
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({
                  children: [
                    new TextRun({
                      text: closed
                        ? `This certifies that ${record.periodLabel} (${record.startDate} to ${record.endDate}) has been audited and closed, with all permanent account balances brought forward into ${record.nextPeriodLabel}.`
                        : `Pre-close audit report for ${record.periodLabel} (${record.startDate} to ${record.endDate}). Review and resolve any critical or warning findings above before closing the period and beginning ${record.nextPeriodLabel}.`,
                      color: '4B5563',
                      size: 16,
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
              { widthPct: 62, borders: NO_BORDERS, margins: { top: 60, bottom: 40, left: 0, right: 160 } }
            ),
            makeCell(
              [
                new Paragraph({
                  spacing: { before: 260, after: 30 },
                  alignment: AlignmentType.CENTER,
                  border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: darkHex, space: 1 } },
                  children: [],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { after: 15 },
                  children: [
                    new TextRun({
                      text: business?.signatoryName || actorLabel || 'Authorized Signatory',
                      bold: true,
                      color: darkHex,
                      size: 17,
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: business?.signatoryTitle || 'CEO / Administrator',
                      color: '6B7280',
                      size: 15,
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
              { widthPct: 38, borders: NO_BORDERS, margins: { top: 60, bottom: 40, left: 80, right: 0 } }
            ),
          ],
        }),
      ],
    })
  );

  const doc = new Document({
    creator: bizName,
    title: `${bizName} — ${record.periodLabel} Year-End & Period Close Report`,
    description: `Comprehensive Year-End & Period Close Audit Report (${reportRef})`,
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, bottom: 720, left: 720, right: 720 },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `${bizName} — ${record.periodLabel} (${reportRef})`,
                    color: '9CA3AF',
                    size: 14,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                border: { top: { style: BorderStyle.SINGLE, size: 4, color: 'E5E7EB', space: 4 } },
                children: [
                  new TextRun({
                    text: `${bizName} · Year-End Close & Audit Pack · Ref: ${reportRef} · Page `,
                    color: '9CA3AF',
                    size: 14,
                    font: 'Calibri',
                  }),
                  new TextRun({ children: [PageNumber.CURRENT], color: '6B7280', size: 14, font: 'Calibri' }),
                  new TextRun({ text: ' of ', color: '9CA3AF', size: 14, font: 'Calibri' }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], color: '6B7280', size: 14, font: 'Calibri' }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeSlug = `${reportRef}_${record.periodLabel}`.replace(/[^a-zA-Z0-9_-]+/g, '_');
  a.href = url;
  a.download = `${safeSlug}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
