import type { PullYardVehicle, PullYardVehicleStatus } from '../types/scrap';
import type { LogSheetCondition, LogSheetFieldConfidence, ParsedLogSheetRow } from '../types/vehicleLogSheet';

export const LOG_SHEET_CONDITIONS: LogSheetCondition[] = ['yard', 'crush', 'hold'];
export const LOW_CONFIDENCE = 0.7;
export const REQUIRED_LOG_SHEET_FIELDS = ['stockNumber', 'year', 'make', 'model', 'condition'] as const;

const PAYMENT_ALIASES: Array<[RegExp, string]> = [
  [/\bcash\b/i, 'Cash'],
  [/\bcheck\b|\bcheque\b|\bchk\b/i, 'Check'],
  [/\bzelle\b/i, 'Zelle'],
  [/\bvenmo\b/i, 'Venmo'],
  [/\bcash\s*app\b/i, 'Cash App'],
  [/\bpaypal\b/i, 'PayPal'],
  [/\bcard\b|\bcredit\b|\bdebit\b/i, 'Card'],
  [/\bach\b|\bwire\b|\btransfer\b/i, 'Transfer'],
];

export function newLogSheetRowId() {
  return `log-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
}

export function normalizeStockNumber(value: string) {
  return value.trim().toUpperCase().replace(/\s+/g, '');
}

export function normalizeVinLast6(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-6);
}

export function parseLogSheetCondition(value: string): LogSheetCondition | '' {
  const text = value.trim().toLowerCase();
  if (!text) return '';
  if (/\b(crush|crushed|bail|scrap)\b/.test(text) || text === 'c') return 'crush';
  if (/\b(hold|held|pending|wait)\b/.test(text) || text === 'h') return 'hold';
  if (/\b(yard|available|pull|ready)\b/.test(text) || text === 'y') return 'yard';
  return '';
}

export function parseLogSheetDate(value: string): string {
  const text = value.trim();
  if (!text) return '';
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return validDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const us = text.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (us) {
    const year = Number(us[3]) < 100 ? 2000 + Number(us[3]) : Number(us[3]);
    return validDate(year, Number(us[1]), Number(us[2]));
  }
  const parsed = Date.parse(text);
  if (!Number.isNaN(parsed)) {
    const date = new Date(parsed);
    return validDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }
  return '';
}

function validDate(year: number, month: number, day: number) {
  if (year < 1980 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return '';
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return '';
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseYearMakeModel(value: string): { year: number | null; make: string; model: string } {
  const text = value.trim().replace(/\s+/g, ' ');
  const match = text.match(/\b((?:19|20)\d{2}|\d{2})\b\s+([A-Za-z][A-Za-z0-9\-]+)\s+(.+)/);
  if (!match) return { year: null, make: '', model: text };
  let year = Number(match[1]);
  if (year < 100) year += year >= 50 ? 1900 : 2000;
  return { year: year >= 1950 && year <= 2100 ? year : null, make: match[2], model: match[3].trim() };
}

export function normalizePaymentMethod(value: string) {
  const text = value.trim();
  if (!text) return '';
  for (const [pattern, label] of PAYMENT_ALIASES) if (pattern.test(text)) return label;
  return text.slice(0, 80);
}

export function sectionForVehicleMake(make: string): PullYardVehicle['section'] {
  const normalized = make.toLowerCase();
  if (['ford', 'lincoln', 'mercury'].some((brand) => normalized.includes(brand))) return 'Ford & Lincoln';
  if (['chevrolet', 'chevy', 'gmc', 'buick', 'cadillac'].some((brand) => normalized.includes(brand))) return 'GM & Chevrolet';
  if (['chrysler', 'dodge', 'jeep', 'ram'].some((brand) => normalized.includes(brand))) return 'Chrysler & Dodge';
  if (['toyota', 'nissan', 'honda', 'subaru', 'mazda', 'mitsubishi', 'hyundai', 'kia', 'lexus', 'acura', 'infiniti'].some((brand) => normalized.includes(brand))) return 'Asian Imports';
  if (['bmw', 'mercedes', 'audi', 'volkswagen', 'volvo', 'porsche', 'mini', 'jaguar', 'land rover'].some((brand) => normalized.includes(brand))) return 'European';
  return 'Domestic Trucks & SUVs';
}

export function mapLogConditionToStatus(condition: LogSheetCondition): PullYardVehicleStatus {
  if (condition === 'yard') return 'AVAILABLE';
  if (condition === 'crush') return 'CRUSHED';
  return 'PENDING';
}

export function isPublicYardVehicle(vehicle: Pick<PullYardVehicle, 'status' | 'logCondition'>) {
  return vehicle.status !== 'CRUSHED' && vehicle.logCondition !== 'hold' && vehicle.logCondition !== 'crush';
}

export function emptyLogSheetRow(page = 1): ParsedLogSheetRow {
  return reviewLogSheetRow({
    id: newLogSheetRowId(),
    page,
    stockNumber: '',
    dateIn: '',
    year: null,
    make: '',
    model: '',
    vinLast6: '',
    condition: '',
    seller: '',
    paymentMethod: '',
    confidence: 0,
    fieldConfidence: {},
    flags: [],
    include: true,
    duplicateExisting: false,
    duplicateOnSheet: false,
  });
}

export function reviewLogSheetRow(row: ParsedLogSheetRow): ParsedLogSheetRow {
  const next: ParsedLogSheetRow = {
    ...row,
    stockNumber: row.stockNumber.trim(),
    dateIn: parseLogSheetDate(row.dateIn) || row.dateIn.trim(),
    year: row.year && Number.isFinite(row.year) ? Math.trunc(row.year) : null,
    make: row.make.trim(),
    model: row.model.trim(),
    vinLast6: normalizeVinLast6(row.vinLast6),
    condition: parseLogSheetCondition(row.condition) || (LOG_SHEET_CONDITIONS.includes(row.condition as LogSheetCondition) ? row.condition as LogSheetCondition : ''),
    seller: row.seller.trim(),
    paymentMethod: normalizePaymentMethod(row.paymentMethod),
    flags: [],
  };
  if (!next.stockNumber) next.flags.push('Missing stock number');
  if (!next.year || next.year < 1950 || next.year > 2100) next.flags.push('Missing or invalid year');
  if (!next.make) next.flags.push('Missing make');
  if (!next.model) next.flags.push('Missing model');
  if (!next.condition) next.flags.push('Missing condition (Yard / Crush / Hold)');
  if (next.dateIn && !parseLogSheetDate(next.dateIn)) next.flags.push('Unreadable intake date');
  if (!next.dateIn) next.flags.push('Missing intake date');
  if (next.vinLast6 && next.vinLast6.length !== 6) next.flags.push('VIN last 6 should be 6 characters');
  if (!next.vinLast6) next.flags.push('Missing last 6 of VIN');
  if (!next.seller) next.flags.push('Missing seller / source');
  if (!next.paymentMethod) next.flags.push('Missing payment method');
  const confidences = Object.values(next.fieldConfidence).filter((value): value is number => typeof value === 'number');
  if (next.confidence > 0 && next.confidence < LOW_CONFIDENCE) next.flags.push('Low overall confidence');
  for (const [field, value] of Object.entries(next.fieldConfidence) as Array<[keyof LogSheetFieldConfidence, number | undefined]>) {
    if (typeof value === 'number' && value < LOW_CONFIDENCE) next.flags.push(`Low confidence: ${field}`);
  }
  if (!confidences.length && next.confidence === 0 && next.flags.length) next.flags.push('Needs review');
  next.flags = [...new Set(next.flags)];
  return next;
}

export function applyDuplicateFlags(rows: ParsedLogSheetRow[], existingStockNumbers: string[]): ParsedLogSheetRow[] {
  const existing = new Set(existingStockNumbers.map(normalizeStockNumber).filter(Boolean));
  const seen = new Map<string, number>();
  for (const row of rows) {
    const key = normalizeStockNumber(row.stockNumber);
    if (!key) continue;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  return rows.map((row) => {
    const reviewed = reviewLogSheetRow(row);
    const key = normalizeStockNumber(reviewed.stockNumber);
    const duplicateOnSheet = Boolean(key && (seen.get(key) ?? 0) > 1);
    const duplicateExisting = Boolean(key && existing.has(key));
    const flags = [...reviewed.flags];
    if (duplicateOnSheet) flags.push('Duplicate stock number on this sheet');
    if (duplicateExisting) flags.push('Stock number already in inventory');
    return {
      ...reviewed,
      duplicateOnSheet,
      duplicateExisting,
      flags: [...new Set(flags)],
      include: reviewed.include,
    };
  });
}

export function rowIsImportable(row: ParsedLogSheetRow) {
  return Boolean(row.include && row.stockNumber && row.year && row.make && row.model && row.condition && !row.duplicateExisting && !row.duplicateOnSheet);
}

function looksLikeHeader(line: string) {
  const text = line.toLowerCase();
  return (text.includes('stock') && (text.includes('vin') || text.includes('make') || text.includes('year')))
    || /stock\s*(number|#|no)/i.test(line);
}

function splitColumns(line: string) {
  if (line.includes('\t')) return line.split('\t').map((part) => part.trim()).filter(Boolean);
  if (line.includes('|')) return line.split('|').map((part) => part.trim()).filter(Boolean);
  if (/\s{2,}/.test(line)) return line.split(/\s{2,}/).map((part) => part.trim()).filter(Boolean);
  return line.trim().split(/\s+/);
}

function parseLooseLine(line: string, page: number): ParsedLogSheetRow | null {
  const text = line.trim();
  if (!text || looksLikeHeader(text) || text.length < 6) return null;
  const conditionMatch = text.match(/\b(yard|crush(?:ed)?|hold|held)\b/i);
  const dateMatch = text.match(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})\b/);
  const yearMatch = text.match(/\b((?:19|20)\d{2})\b/);
  const vinMatch = text.match(/\b([A-HJ-NPR-Z0-9]{6})\b/i);
  const paymentMatch = text.match(/\b(cash|check|cheque|zelle|venmo|cash\s*app|paypal|card|ach|wire|transfer)\b/i);
  const stockMatch = text.match(/\b([A-Z]{0,4}-?\d{2,8}|\d{2,8})\b/i);
  if (!stockMatch && !yearMatch && !conditionMatch) return null;

  const columns = splitColumns(text);
  let stockNumber = '';
  let dateIn = dateMatch?.[1] ?? '';
  let year: number | null = yearMatch ? Number(yearMatch[1]) : null;
  let make = '';
  let model = '';
  let vinLast6 = vinMatch?.[1] ?? '';
  let condition = parseLogSheetCondition(conditionMatch?.[1] ?? '');
  let seller = '';
  let paymentMethod = paymentMatch?.[1] ?? '';

  const tokens = text.split(/\s+/).filter(Boolean);
  const conditionIndex = tokens.findIndex((token) => Boolean(parseLogSheetCondition(token)));
  if (conditionIndex >= 4) {
    stockNumber = tokens[0];
    dateIn = parseLogSheetDate(tokens[1]) || dateIn;
    year = parseYearMakeModel(`${tokens[2]} ${tokens[3] || 'Make'} Model`).year || Number(tokens[2]) || year;
    vinLast6 = normalizeVinLast6(tokens[conditionIndex - 1] || vinLast6);
    condition = parseLogSheetCondition(tokens[conditionIndex]) || condition;
    const ymm = tokens.slice(3, conditionIndex - 1);
    make = ymm[0] || '';
    model = ymm.slice(1).join(' ');
    const tail = tokens.slice(conditionIndex + 1);
    if (tail.length === 1) seller = tail[0];
    else if (tail.length > 1) {
      paymentMethod = tail[tail.length - 1];
      seller = tail.slice(0, -1).join(' ');
    }
  } else if (columns.length >= 6) {
    stockNumber = columns[0];
    dateIn = parseLogSheetDate(columns[1]) || dateIn;
    const ymm = parseYearMakeModel(columns[2] || '');
    if (ymm.year) {
      year = ymm.year; make = ymm.make; model = ymm.model;
      vinLast6 = normalizeVinLast6(columns[3] || vinLast6);
      condition = parseLogSheetCondition(columns[4] || '') || condition;
      seller = columns[5] || '';
      paymentMethod = columns[6] || paymentMethod;
    } else {
      year = Number(columns[2]) || year;
      make = columns[3] || '';
      model = columns[4] || '';
      vinLast6 = normalizeVinLast6(columns[5] || vinLast6);
      condition = parseLogSheetCondition(columns[6] || '') || condition;
      seller = columns[7] || '';
      paymentMethod = columns[8] || paymentMethod;
    }
  }

  if (!stockNumber) stockNumber = stockMatch?.[1] ?? '';
  if ((!make || !model) && yearMatch) {
    const afterYear = text.slice(text.indexOf(yearMatch[1]) + yearMatch[1].length).trim();
    const ymm = parseYearMakeModel(`${yearMatch[1]} ${afterYear}`);
    make = make || ymm.make;
    model = model || ymm.model.split(/\b(?:yard|crush|hold|cash|check|zelle)\b/i)[0].trim();
  }

  return reviewLogSheetRow({
    id: newLogSheetRowId(),
    page,
    stockNumber,
    dateIn,
    year,
    make,
    model,
    vinLast6,
    condition,
    seller,
    paymentMethod,
    confidence: 0.86,
    fieldConfidence: {},
    flags: [],
    include: true,
    duplicateExisting: false,
    duplicateOnSheet: false,
  });
}

export function parseLogSheetLines(lines: Array<{ page: number; text: string }>): ParsedLogSheetRow[] {
  const rows: ParsedLogSheetRow[] = [];
  for (const line of lines) {
    const parsed = parseLooseLine(line.text, line.page);
    if (parsed) rows.push(parsed);
  }
  return rows;
}

export function parseVisionLogSheetPayload(payload: unknown, page: number): ParsedLogSheetRow[] {
  const rows = Array.isArray(payload) ? payload
    : payload && typeof payload === 'object' && Array.isArray((payload as { rows?: unknown }).rows) ? (payload as { rows: unknown[] }).rows
    : [];
  return rows.map((raw) => {
    const row = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    const yearValue = row.year ?? row.Year;
    const ymm = typeof row.yearMakeModel === 'string' ? parseYearMakeModel(row.yearMakeModel) : { year: null, make: '', model: '' };
    const fieldConfidence = (row.fieldConfidence && typeof row.fieldConfidence === 'object' ? row.fieldConfidence : {}) as LogSheetFieldConfidence;
    const confidence = typeof row.confidence === 'number' ? row.confidence : 0.8;
    return reviewLogSheetRow({
      id: newLogSheetRowId(),
      page: typeof row.page === 'number' ? row.page : page,
      stockNumber: String(row.stockNumber ?? row.stock ?? ''),
      dateIn: String(row.dateIn ?? row.date ?? row.intakeDate ?? ''),
      year: typeof yearValue === 'number' ? yearValue : Number(yearValue) || ymm.year,
      make: String(row.make ?? ymm.make ?? ''),
      model: String(row.model ?? ymm.model ?? ''),
      vinLast6: String(row.vinLast6 ?? row.vin ?? row.last6 ?? ''),
      condition: parseLogSheetCondition(String(row.condition ?? row.status ?? '')),
      seller: String(row.seller ?? row.source ?? row.cameFrom ?? ''),
      paymentMethod: String(row.paymentMethod ?? row.paid ?? row.payment ?? ''),
      confidence,
      fieldConfidence,
      flags: [],
      include: true,
      duplicateExisting: false,
      duplicateOnSheet: false,
    });
  }).filter((row, index) => Boolean(rows[index]) && typeof rows[index] === 'object');
}

export function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const source = fenced?.[1] ?? trimmed;
  const start = source.search(/[\[{]/);
  if (start < 0) return null;
  try { return JSON.parse(source.slice(start)); } catch {
    const end = Math.max(source.lastIndexOf('}'), source.lastIndexOf(']'));
    if (end > start) {
      try { return JSON.parse(source.slice(start, end + 1)); } catch { return null; }
    }
    return null;
  }
}

export function existingStockNumbersFromVehicles(vehicles: Array<Pick<PullYardVehicle, 'stockNumber'>>) {
  return [...new Set(vehicles.map((vehicle) => vehicle.stockNumber?.trim()).filter((value): value is string => Boolean(value)))];
}

export function logSheetDateToIso(dateIn: string) {
  const date = parseLogSheetDate(dateIn);
  return date ? `${date}T12:00:00.000Z` : new Date().toISOString();
}

export function vehicleVinFromLogRow(row: Pick<ParsedLogSheetRow, 'vinLast6' | 'stockNumber'>) {
  return row.vinLast6 ? `LAST6-${row.vinLast6}` : `NO-VIN-${normalizeStockNumber(row.stockNumber) || 'UNKNOWN'}`;
}
