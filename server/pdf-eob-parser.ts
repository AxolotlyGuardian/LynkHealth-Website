import type { EraClaimLine, EraParseResult } from "./era-parser";
import { mapCptToProgram } from "./era-parser";

const CPT_PATTERN = /\b(99490|99491|99437|99439|99457|99458|99453|99454|99091|99484|99492|99493|99494|99424|99425|99426|99427|99473|99474|98975|98976|98977|98980|98981|99483|99487|99489|99495|99496|G0556|G0557|G0558|G0438|G0439)\b/g;

const MONEY_PATTERN = /\$?\d{1,3}(?:,\d{3})*\.\d{2}/g;

const DATE_PATTERNS = [
  /\b(\d{1,2}\/\d{1,2}\/\d{2,4})\b/,
  /\b(\d{4}-\d{2}-\d{2})\b/,
  /\b(\d{2}-\d{2}-\d{4})\b/,
  /\b(\d{8})\b/,
];

function extractMoneyValues(text: string): number[] {
  const matches = text.match(MONEY_PATTERN) || [];
  return matches.map(m => {
    const num = parseFloat(m.replace(/[$,]/g, ""));
    return isNaN(num) ? 0 : Math.round(num * 100);
  });
}

function extractDate(text: string): string {
  for (const pattern of DATE_PATTERNS) {
    const match = text.match(pattern);
    if (match) return match[1];
  }
  return "";
}

function extractPatientName(lines: string[], lineIndex: number): string {
  const patientPatterns = [
    /patient\s*(?:name)?[:\s]+([A-Za-z]+(?:\s+[A-Za-z]+)+)/i,
    /member\s*(?:name)?[:\s]+([A-Za-z]+(?:\s+[A-Za-z]+)+)/i,
    /beneficiary\s*(?:name)?[:\s]+([A-Za-z]+(?:\s+[A-Za-z]+)+)/i,
    /name[:\s]+([A-Za-z]+,?\s+[A-Za-z]+)/i,
  ];

  const searchStart = Math.max(0, lineIndex - 10);
  const searchEnd = Math.min(lines.length, lineIndex + 3);
  const searchBlock = lines.slice(searchStart, searchEnd).join("\n");

  for (const pattern of patientPatterns) {
    const match = searchBlock.match(pattern);
    if (match) return match[1].trim();
  }
  return "";
}

function extractPayerName(text: string): string {
  const patterns = [
    /payer\s*(?:name)?[:\s]+(.+)/i,
    /insurance\s*(?:company|name)?[:\s]+(.+)/i,
    /carrier[:\s]+(.+)/i,
    /(?:from|issued by)[:\s]+(.+)/i,
    /medicare/i,
    /medicaid/i,
    /aetna/i,
    /united\s*health/i,
    /cigna/i,
    /humana/i,
    /anthem/i,
    /blue\s*cross/i,
  ];

  const lines = text.split("\n").slice(0, 30);
  const header = lines.join("\n");

  for (let i = 0; i < 4; i++) {
    const match = header.match(patterns[i]);
    if (match) return match[1].trim().substring(0, 100);
  }

  for (let i = 4; i < patterns.length; i++) {
    const match = header.match(patterns[i]);
    if (match) return match[0].trim();
  }

  return "";
}

function extractProviderName(text: string): string {
  const patterns = [
    /provider\s*(?:name)?[:\s]+(.+)/i,
    /payee\s*(?:name)?[:\s]+(.+)/i,
    /pay\s*to[:\s]+(.+)/i,
    /rendering\s*provider[:\s]+(.+)/i,
  ];

  const lines = text.split("\n").slice(0, 40);
  const header = lines.join("\n");

  for (const pattern of patterns) {
    const match = header.match(pattern);
    if (match) return match[1].trim().substring(0, 100);
  }
  return "";
}

function extractCheckNumber(text: string): string {
  const patterns = [
    /check\s*(?:#|no|number|num)[:\s]*(\S+)/i,
    /eft\s*(?:#|no|number|trace)[:\s]*(\S+)/i,
    /payment\s*(?:#|no|number)[:\s]*(\S+)/i,
    /trace\s*(?:#|no|number)[:\s]*(\S+)/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return match[1].trim();
  }
  return "";
}

interface TableRow {
  lineText: string;
  lineIndex: number;
  cptCode: string;
  moneyValues: number[];
  date: string;
}

function findClaimRows(lines: string[]): TableRow[] {
  const rows: TableRow[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const cptMatches = line.match(CPT_PATTERN);
    if (!cptMatches) continue;

    const moneyValues = extractMoneyValues(line);
    const date = extractDate(line);

    for (const cpt of cptMatches) {
      if (moneyValues.length > 0) {
        rows.push({
          lineText: line,
          lineIndex: i,
          cptCode: cpt,
          moneyValues,
          date,
        });
      }
    }
  }

  return rows;
}

function inferAmounts(moneyValues: number[]): {
  billedCents: number;
  allowedCents: number;
  paidCents: number;
  adjustmentCents: number;
} {
  if (moneyValues.length >= 4) {
    return {
      billedCents: moneyValues[0],
      allowedCents: moneyValues[1],
      paidCents: moneyValues[2],
      adjustmentCents: moneyValues[3],
    };
  } else if (moneyValues.length === 3) {
    return {
      billedCents: moneyValues[0],
      allowedCents: moneyValues[1],
      paidCents: moneyValues[2],
      adjustmentCents: moneyValues[0] - moneyValues[2],
    };
  } else if (moneyValues.length === 2) {
    return {
      billedCents: moneyValues[0],
      allowedCents: moneyValues[1],
      paidCents: moneyValues[1],
      adjustmentCents: moneyValues[0] - moneyValues[1],
    };
  } else {
    return {
      billedCents: moneyValues[0],
      allowedCents: moneyValues[0],
      paidCents: moneyValues[0],
      adjustmentCents: 0,
    };
  }
}

export function parsePdfEob(text: string): EraParseResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const claims: EraClaimLine[] = [];

  if (!text || text.trim().length < 20) {
    errors.push("PDF text content is too short or empty to parse.");
    return {
      claims: [],
      totalClaims: 0,
      totalPaidCents: 0,
      totalBilledCents: 0,
      totalAdjustmentCents: 0,
      errors,
      warnings,
      payerName: "",
      payeeName: "",
      checkNumber: "",
    };
  }

  const payerName = extractPayerName(text);
  const payeeName = extractProviderName(text);
  const checkNumber = extractCheckNumber(text);

  const lines = text.split("\n");
  const tableRows = findClaimRows(lines);

  if (tableRows.length === 0) {
    errors.push("No CPT codes with associated dollar amounts found in this PDF. The document may not contain claim-level payment data, or the format may not be recognized.");
    return {
      claims: [],
      totalClaims: 0,
      totalPaidCents: 0,
      totalBilledCents: 0,
      totalAdjustmentCents: 0,
      errors,
      warnings,
      payerName,
      payeeName,
      checkNumber,
    };
  }

  let claimCounter = 0;
  for (const row of tableRows) {
    claimCounter++;
    const amounts = inferAmounts(row.moneyValues);
    const patientName = extractPatientName(lines, row.lineIndex);

    claims.push({
      claimId: `PDF-${claimCounter}`,
      patientName: patientName,
      payerClaimId: "",
      serviceDate: row.date,
      cptCode: row.cptCode,
      modifier: "",
      units: 1,
      billedCents: amounts.billedCents,
      paidCents: amounts.paidCents,
      allowedCents: amounts.allowedCents,
      adjustmentCents: amounts.adjustmentCents,
      adjustmentReason: "",
    });
  }

  if (claims.length > 0) {
    warnings.push("Data extracted from PDF using text pattern matching. Results should be reviewed for accuracy — 835 EDI files provide more reliable parsing.");
  }

  const totalPaidCents = claims.reduce((s, c) => s + c.paidCents, 0);
  const totalBilledCents = claims.reduce((s, c) => s + c.billedCents, 0);
  const totalAdjustmentCents = claims.reduce((s, c) => s + c.adjustmentCents, 0);
  const uniqueClaims = new Set(claims.map(c => c.claimId)).size;

  return {
    claims,
    totalClaims: uniqueClaims,
    totalPaidCents,
    totalBilledCents,
    totalAdjustmentCents,
    errors,
    warnings,
    payerName,
    payeeName,
    checkNumber,
  };
}

export function is835Content(content: string): boolean {
  const trimmed = content.replace(/^[\r\n\s]+/, "").substring(0, 500);
  if (trimmed.startsWith("ISA")) return true;
  if (/^[A-Z]{2,3}\*/.test(trimmed)) return true;
  if (/\bISA\b/.test(trimmed) && /\bGS\b/.test(trimmed) && /\bST\b/.test(trimmed)) return true;
  const segmentIndicators = ["CLP*", "SVC*", "N1*", "NM1*", "ST*835", "GS*HP"];
  let matchCount = 0;
  for (const indicator of segmentIndicators) {
    if (content.includes(indicator)) matchCount++;
  }
  if (matchCount >= 2) return true;
  return false;
}
