import type { PullYardVehicle, PullYardVehicleStatus } from '../types/scrap';
import type { LogSheetCondition, LogSheetFieldConfidence, ParsedLogSheetRow } from '../types/vehicleLogSheet';

export const LOG_SHEET_CONDITIONS: LogSheetCondition[] = ['yard', 'front', 'crush', 'hold'];
export const LOW_CONFIDENCE = 0.7;
export const REQUIRED_LOG_SHEET_FIELDS = ['stockNumber', 'year', 'make', 'condition'] as const;

const MAKE_ALIASES: Record<string, string> = {
  chevy: 'Chevrolet', chevrolet: 'Chevrolet', gm: 'Chevrolet',
  catillac: 'Cadillac', cadillac: 'Cadillac', caddy: 'Cadillac',
  ford: 'Ford', lincoln: 'Lincoln', mercury: 'Mercury',
  buick: 'Buick', gmc: 'GMC', pontiac: 'Pontiac', olds: 'Oldsmobile', oldsmobile: 'Oldsmobile',
  dodge: 'Dodge', chrysler: 'Chrysler', jeep: 'Jeep', ram: 'Ram', plymouth: 'Plymouth',
  toyota: 'Toyota', honda: 'Honda', nissan: 'Nissan', mazda: 'Mazda', subaru: 'Subaru',
  hyundai: 'Hyundai', kia: 'Kia', mitsubishi: 'Mitsubishi', lexus: 'Lexus', acura: 'Acura',
  bmw: 'BMW', mercedes: 'Mercedes', audi: 'Audi', volkswagen: 'Volkswagen', vw: 'Volkswagen',
  volvo: 'Volvo', porsche: 'Porsche',
};

const IMPLIED_MAKE_MODELS: Array<{ pattern: RegExp; make: string; model: string }> = [
  { pattern: /^f-?150$/i, make: 'Ford', model: 'F-150' },
  { pattern: /^f-?250$/i, make: 'Ford', model: 'F-250' },
  { pattern: /^f-?350$/i, make: 'Ford', model: 'F-350' },
  { pattern: /^transit\s*connect$/i, make: 'Ford', model: 'Transit Connect' },
  { pattern: /^transit$/i, make: 'Ford', model: 'Transit' },
  { pattern: /^ranger$/i, make: 'Ford', model: 'Ranger' },
  { pattern: /^explorer$/i, make: 'Ford', model: 'Explorer' },
  { pattern: /^escape$/i, make: 'Ford', model: 'Escape' },
  { pattern: /^mustang$/i, make: 'Ford', model: 'Mustang' },
  { pattern: /^silverado$/i, make: 'Chevrolet', model: 'Silverado' },
  { pattern: /^s-?10$/i, make: 'Chevrolet', model: 'S10' },
  { pattern: /^colorado$/i, make: 'Chevrolet', model: 'Colorado' },
  { pattern: /^malibu$/i, make: 'Chevrolet', model: 'Malibu' },
  { pattern: /^impala$/i, make: 'Chevrolet', model: 'Impala' },
  { pattern: /^camry$/i, make: 'Toyota', model: 'Camry' },
  { pattern: /^corolla$/i, make: 'Toyota', model: 'Corolla' },
  { pattern: /^tacoma$/i, make: 'Toyota', model: 'Tacoma' },
  { pattern: /^civic$/i, make: 'Honda', model: 'Civic' },
  { pattern: /^accord$/i, make: 'Honda', model: 'Accord' },
  { pattern: /^altima$/i, make: 'Nissan', model: 'Altima' },
  { pattern: /^brougham$/i, make: 'Cadillac', model: 'Brougham' },
];

export function newLogSheetRowId() {
  return `log-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
}

export function normalizeStockNumber(value: string) {
  return value.trim().toUpperCase().replace(/\s+/g, '');
}

export function isBlankVin(value: string) {
  const text = value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return !text || text === 'NA' || text === 'NONE' || text === 'NOVIN';
}

export function normalizeVinLast6(value: string) {
  if (isBlankVin(value)) return '';
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-6);
}

export function expandLogSheetYear(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const year = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(year)) return null;
  const whole = Math.trunc(year);
  if (whole >= 1950 && whole <= 2100) return whole;
  if (whole >= 0 && whole <= 99) return whole >= 50 ? 1900 + whole : 2000 + whole;
  return null;
}

export function parseLogSheetCondition(value: string): LogSheetCondition | '' {
  const text = value.trim().toLowerCase();
  if (!text) return '';
  if (/\b(crush|crushed|bail|scrap)\b/.test(text) || text === 'c') return 'crush';
  if (/\b(hold|held|wait)\b/.test(text) || text === 'h') return 'hold';
  if (/\b(front|frt)\b/.test(text)) return 'front';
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

function canonicalMake(value: string) {
  const key = value.trim().toLowerCase().replace(/[^a-z]/g, '');
  return MAKE_ALIASES[key] || value.trim();
}

export function normalizeMakeModel(makeModel: string, makeHint = '', modelHint = ''): { make: string; model: string } {
  const combined = (makeModel || `${makeHint} ${modelHint}`).trim().replace(/\s+/g, ' ');
  if (!combined) return { make: canonicalMake(makeHint), model: modelHint.trim() };
  const implied = IMPLIED_MAKE_MODELS.find((entry) => entry.pattern.test(combined));
  if (implied) return { make: implied.make, model: implied.model };

  const tokens = combined.split(' ');
  const lastMake = canonicalMake(tokens[tokens.length - 1] || '');
  if (tokens.length >= 2 && MAKE_ALIASES[tokens[tokens.length - 1].toLowerCase().replace(/[^a-z]/g, '')]) {
    return { make: lastMake, model: tokens.slice(0, -1).join(' ') };
  }
  const firstMakeKey = tokens[0]?.toLowerCase().replace(/[^a-z]/g, '') || '';
  if (MAKE_ALIASES[firstMakeKey]) {
    return { make: MAKE_ALIASES[firstMakeKey], model: tokens.slice(1).join(' ') };
  }
  if (tokens.length === 1) {
    const onlyImplied = IMPLIED_MAKE_MODELS.find((entry) => entry.pattern.test(tokens[0]));
    if (onlyImplied) return { make: onlyImplied.make, model: onlyImplied.model };
    return { make: canonicalMake(tokens[0]), model: '' };
  }
  return { make: canonicalMake(tokens[0]), model: tokens.slice(1).join(' ') };
}

export function parseYearMakeModel(value: string): { year: number | null; make: string; model: string } {
  const text = value.trim().replace(/\s+/g, ' ');
  const match = text.match(/\b((?:19|20)\d{2}|\d{2})\b\s+(.+)/);
  if (!match) {
    const normalized = normalizeMakeModel(text);
    return { year: null, make: normalized.make, model: normalized.model };
  }
  const year = expandLogSheetYear(match[1]);
  const normalized = normalizeMakeModel(match[2]);
  return { year, make: normalized.make, model: normalized.model };
}

export function normalizePaymentMethod(value: string) {
  return value.trim().slice(0, 80);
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
  if (vehicle.status !== 'AVAILABLE') return false;
  return vehicle.logCondition !== 'front' && vehicle.logCondition !== 'hold' && vehicle.logCondition !== 'crush';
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
  const normalized = normalizeMakeModel(`${row.make} ${row.model}`.trim(), row.make, row.model);
  const next: ParsedLogSheetRow = {
    ...row,
    stockNumber: row.stockNumber.trim(),
    dateIn: parseLogSheetDate(row.dateIn) || row.dateIn.trim(),
    year: expandLogSheetYear(row.year),
    make: normalized.make || row.make.trim(),
    model: normalized.model,
    vinLast6: normalizeVinLast6(row.vinLast6),
    condition: parseLogSheetCondition(row.condition) || (LOG_SHEET_CONDITIONS.includes(row.condition as LogSheetCondition) ? row.condition as LogSheetCondition : ''),
    seller: row.seller.trim(),
    paymentMethod: normalizePaymentMethod(row.paymentMethod),
    flags: [],
  };
  if (!next.stockNumber) next.flags.push('Missing stock number');
  if (!next.year) next.flags.push('Missing or invalid year');
  if (!next.make) next.flags.push('Missing make');
  if (!next.condition) next.flags.push('Missing condition (Yard / Front / Crush / Hold)');
  if (next.dateIn && !parseLogSheetDate(next.dateIn)) next.flags.push('Unreadable intake date');
  if (!next.dateIn) next.flags.push('Missing intake date');
  if (next.vinLast6 && next.vinLast6.length !== 6) next.flags.push('VIN last 6 should be 6 characters');
  if (!next.seller) next.flags.push('Missing seller / source');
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
  return Boolean(row.include && row.stockNumber && row.year && row.make && row.condition && !row.duplicateExisting && !row.duplicateOnSheet);
}

function looksLikeHeader(line: string) {
  const text = line.toLowerCase();
  return (text.includes('sticker') && (text.includes('vin') || text.includes('make') || text.includes('condition')))
    || (text.includes('stock') && (text.includes('vin') || text.includes('make') || text.includes('year')))
    || /stock\s*(number|#|no)|sticker\s*#|make\s*\/\s*model|pymt|pur from/i.test(line);
}

function splitColumns(line: string) {
  if (line.includes('\t')) return line.split('\t').map((part) => part.trim());
  if (line.includes('|')) return line.split('|').map((part) => part.trim());
  if (/\s{2,}/.test(line)) return line.split(/\s{2,}/).map((part) => part.trim());
  return line.trim().split(/\s+/);
}

function parseRealSheetColumns(columns: string[], page: number): ParsedLogSheetRow | null {
  if (columns.length < 4) return null;
  const stockNumber = columns[0] || '';
  const dateIn = columns[1] || '';
  const yearToken = (columns[2] || '').trim();
  const looksLikeRealSheet = /^\d{2}$/.test(yearToken) || (columns.length >= 8 && Boolean(parseLogSheetCondition(columns[5] || '')));
  if (!looksLikeRealSheet || !/^\d{2}(?:\d{2})?$/.test(yearToken)) return null;
  const year = expandLogSheetYear(yearToken);
  if (!stockNumber || !year) return null;
  let vinLast6 = '';
  let condition: LogSheetCondition | '' = '';
  let seller = '';
  let paymentMethod = '';
  let makeModel = columns[3] || '';
  if (columns.length >= 8) {
    makeModel = columns[3] || '';
    vinLast6 = columns[4] || '';
    condition = parseLogSheetCondition(columns[5] || '');
    seller = columns[6] || '';
    paymentMethod = columns.slice(7).join(' ');
  } else {
    const rest = columns.slice(4);
    const conditionIndex = rest.findIndex((part) => Boolean(parseLogSheetCondition(part)));
    if (conditionIndex >= 0) {
      vinLast6 = rest.slice(0, conditionIndex).join(' ');
      condition = parseLogSheetCondition(rest[conditionIndex] || '');
      seller = rest[conditionIndex + 1] || '';
      paymentMethod = rest.slice(conditionIndex + 2).join(' ');
    } else {
      vinLast6 = rest[0] || '';
      seller = rest[1] || '';
      paymentMethod = rest.slice(2).join(' ');
    }
  }
  const normalized = normalizeMakeModel(makeModel);
  return reviewLogSheetRow({
    id: newLogSheetRowId(),
    page,
    stockNumber,
    dateIn,
    year,
    make: normalized.make,
    model: normalized.model,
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

function parseLooseLine(line: string, page: number): ParsedLogSheetRow | null {
  const text = line.trim();
  if (!text || looksLikeHeader(text) || text.length < 4) return null;
  const columns = splitColumns(text).filter((part, index, all) => part || all.length >= 8);
  const realSheet = parseRealSheetColumns(columns.filter(Boolean).length >= 4 ? columns : splitColumns(text), page);
  if (realSheet && (realSheet.stockNumber && (realSheet.year || realSheet.make))) return realSheet;

  const conditionMatch = text.match(/\b(yard|front|crush(?:ed)?|hold|held)\b/i);
  const dateMatch = text.match(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})\b/);
  const yearMatch = text.match(/\b((?:19|20)\d{2}|\d{2})\b/);
  const stockMatch = text.match(/\b([A-Z]{0,4}-?\d{2,8}|\d{2,8})\b/i);
  if (!stockMatch && !yearMatch && !conditionMatch) return null;

  const tokens = text.split(/\s+/).filter(Boolean);
  const conditionIndex = tokens.findIndex((token) => Boolean(parseLogSheetCondition(token)));
  let stockNumber = stockMatch?.[1] ?? '';
  let dateIn = dateMatch?.[1] ?? '';
  let year = expandLogSheetYear(yearMatch?.[1] ?? '') ;
  let make = '';
  let model = '';
  let vinLast6 = '';
  let condition = parseLogSheetCondition(conditionMatch?.[1] ?? '');
  let seller = '';
  let paymentMethod = '';

  if (conditionIndex >= 4) {
    stockNumber = tokens[0];
    dateIn = parseLogSheetDate(tokens[1]) || dateIn;
    year = expandLogSheetYear(tokens[2]) || year;
    vinLast6 = tokens[conditionIndex - 1] || '';
    condition = parseLogSheetCondition(tokens[conditionIndex]) || condition;
    const ymm = normalizeMakeModel(tokens.slice(3, conditionIndex - 1).join(' '));
    make = ymm.make;
    model = ymm.model;
    const tail = tokens.slice(conditionIndex + 1);
    if (tail.length === 1) seller = tail[0];
    else if (tail.length > 1) {
      paymentMethod = tail.slice(-1)[0] === tail[tail.length - 1] && /^(ck|cash|chk)\b/i.test(tail[tail.length - 2] || '')
        ? `${tail[tail.length - 2]} ${tail[tail.length - 1]}`
        : tail[tail.length - 1];
      seller = paymentMethod.includes(' ') ? tail.slice(0, -2).join(' ') : tail.slice(0, -1).join(' ');
    }
  }

  if (!make) {
    const ymm = parseYearMakeModel(text);
    make = ymm.make;
    model = ymm.model;
    year = year || ymm.year;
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
    const yearValue = row.year ?? row.yr ?? row.Year;
    const makeModel = String(row.makeModel ?? row['make/model'] ?? '');
    const ymm = makeModel ? parseYearMakeModel(makeModel) : typeof row.yearMakeModel === 'string' ? parseYearMakeModel(row.yearMakeModel) : { year: null, make: '', model: '' };
    const normalized = normalizeMakeModel(makeModel || `${row.make ?? ymm.make ?? ''} ${row.model ?? ymm.model ?? ''}`);
    const fieldConfidence = (row.fieldConfidence && typeof row.fieldConfidence === 'object' ? row.fieldConfidence : {}) as LogSheetFieldConfidence;
    const confidence = typeof row.confidence === 'number' ? row.confidence : 0.8;
    return reviewLogSheetRow({
      id: newLogSheetRowId(),
      page: typeof row.page === 'number' ? row.page : page,
      stockNumber: String(row.stockNumber ?? row.sticker ?? row.stock ?? ''),
      dateIn: String(row.dateIn ?? row.date ?? row.intakeDate ?? ''),
      year: expandLogSheetYear(typeof yearValue === 'number' || typeof yearValue === 'string' ? yearValue : ymm.year),
      make: normalized.make || String(row.make ?? ymm.make ?? ''),
      model: normalized.model || String(row.model ?? ymm.model ?? ''),
      vinLast6: String(row.vinLast6 ?? row.vin ?? row.last6 ?? ''),
      condition: parseLogSheetCondition(String(row.condition ?? row.status ?? '')),
      seller: String(row.seller ?? row.purFrom ?? row.source ?? row.cameFrom ?? ''),
      paymentMethod: String(row.paymentMethod ?? row.pymt ?? row.paid ?? row.payment ?? ''),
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

export function scoreParsedLogSheetRows(rows: ParsedLogSheetRow[]) {
  return rows.reduce((score, row) => score + (row.stockNumber ? 2 : 0) + (row.year ? 1 : 0) + (row.make ? 1 : 0) + (row.condition ? 1 : 0), 0);
}
