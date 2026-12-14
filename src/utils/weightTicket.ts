import { subtractPounds, sumPounds, type SplitStageLine, type SplitWeightRecord, splitWeightText } from './splitWeigh';
import { yardDate } from './yardDates';

export interface WeightTicketFields {
  driverName: string;
  companyName: string;
  truckNumber: string;
  trailerNumber: string;
  material: string;
}

export interface WeightTicketWeigh {
  grossLbs: number;
  tareLbs: number;
  netLbs: number;
  unit: 'LBS';
  splitWeight: boolean;
  stages: SplitWeightRecord;
  weighedAt: string;
}

export interface WeightTicketDocument extends WeightTicketFields, WeightTicketWeigh {
  id: string;
  ticketNumber: string;
  operatorId: string;
  operatorName: string;
  source: 'PURCHASE' | 'WEIGHT_ONLY';
  sourceTicketId?: string;
  sourceLineId?: string;
  createdAt: string;
  firstPrintedAt?: string;
  firstPrintedBy?: string;
  reprintCount: number;
  /** True once this saved ticket has been printed. Later changes are an edit log, not a new ticket. */
  printed: boolean;
}

export interface WeightTicketEdit {
  driverName?: string;
  companyName?: string;
  truckNumber?: string;
  trailerNumber?: string;
  material?: string;
}

const TEXT_FIELDS = ['driverName', 'companyName', 'truckNumber', 'trailerNumber', 'material'] as const;

function cleanText(value: unknown, label: string, max: number): string {
  const text = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (text.length > max) throw new Error(`${label} is too long`);
  return text;
}

export function netFromGrossAndTare(grossLbs: number, tareLbs: number): number {
  try {
    return subtractPounds(grossLbs, tareLbs);
  } catch (error) {
    throw new Error(error instanceof Error && error.message.includes('Tare') ? error.message : 'Gross and tare must be weights in pounds');
  }
}

function stageList(stages: SplitStageLine[] | undefined, title: string, expected: number): SplitStageLine[] | undefined {
  if (!stages?.length) return undefined;
  if (stages.length < 2) throw new Error(`${title} needs at least two parts`);
  const cleaned = stages.map((stage) => ({
    label: cleanText(stage.label, 'Part name', 40),
    weightLbs: stage.weightLbs,
    ...(stage.photoUrl ? { photoUrl: stage.photoUrl } : {}),
  }));
  if (cleaned.some((stage) => !stage.label || stage.weightLbs <= 0)) throw new Error('Each part needs a name and a weight');
  if (sumPounds(cleaned.map((stage) => stage.weightLbs)) !== expected) throw new Error(`${title} parts do not add up to the total`);
  return cleaned;
}

/** A certificate states weights only. Prices and payouts are refused. */
export function assertWeightOnly(input: object): void {
  const blocked = ['price', 'payout', 'rate', 'payment', 'amount', 'dollars', 'lineTotal', 'finalPayout'];
  for (const key of Object.keys(input)) {
    if (blocked.some((word) => key.toLowerCase().includes(word))) throw new Error('A weight ticket cannot include prices or payment');
  }
}

export function buildWeightWeigh(input: {
  grossLbs: number;
  tareLbs: number;
  weighedAt: string;
  stages?: SplitWeightRecord | null;
}): WeightTicketWeigh {
  const netLbs = netFromGrossAndTare(input.grossLbs, input.tareLbs);
  if (netLbs <= 0) throw new Error('Net weight must be greater than zero');
  if (!Number.isFinite(Date.parse(input.weighedAt))) throw new Error('The weigh needs a date and time');
  const stages: SplitWeightRecord = {};
  const grossStages = stageList(input.stages?.grossStages, 'Gross', input.grossLbs);
  const tareStages = stageList(input.stages?.tareStages, 'Tare', input.tareLbs);
  if (grossStages) stages.grossStages = grossStages;
  if (tareStages) stages.tareStages = tareStages;
  return {
    grossLbs: input.grossLbs, tareLbs: input.tareLbs, netLbs, unit: 'LBS',
    splitWeight: Boolean(grossStages || tareStages),
    stages, weighedAt: new Date(input.weighedAt).toISOString(),
  };
}

export function weightTicketFields(input: Partial<WeightTicketFields>): WeightTicketFields {
  return {
    driverName: cleanText(input.driverName, 'Driver', 120),
    companyName: cleanText(input.companyName, 'Company', 160),
    truckNumber: cleanText(input.truckNumber, 'Truck', 40),
    trailerNumber: cleanText(input.trailerNumber, 'Trailer', 40),
    material: cleanText(input.material, 'Material', 160),
  };
}

export function applyWeightTicketEdit(ticket: WeightTicketDocument, edit: WeightTicketEdit): { next: WeightTicketDocument; changes: string[] } {
  const next = { ...ticket, ...weightTicketFields({ ...ticket, ...edit }) };
  const changes = TEXT_FIELDS.filter((field) => next[field] !== ticket[field]);
  if (!changes.length) throw new Error('Nothing on the ticket was changed');
  return { next, changes: [...changes] };
}

/** Weights stay as they were weighed. A wrong weight is a new ticket, not a quiet rewrite. */
export function weightsAreLocked(before: WeightTicketWeigh, after: WeightTicketWeigh): boolean {
  return before.grossLbs === after.grossLbs && before.tareLbs === after.tareLbs && before.netLbs === after.netLbs
    && before.splitWeight === after.splitWeight && JSON.stringify(before.stages) === JSON.stringify(after.stages);
}

export function weightTicketMatches(ticket: Pick<WeightTicketDocument, 'ticketNumber' | 'driverName' | 'companyName' | 'truckNumber' | 'weighedAt'>, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [ticket.ticketNumber, ticket.driverName, ticket.companyName, ticket.truckNumber, yardDate(ticket.weighedAt)].join(' ').toLowerCase().includes(needle);
}

export interface WeightTicketCopy {
  copy: 'CUSTOMER COPY' | 'YARD COPY';
  reprint: boolean;
  lines: string[];
}

/** Two printed copies unless the yard turns the office copy off. The saved ticket always remains. */
export function weightTicketCopies(ticket: WeightTicketDocument, yard: { name: string; address: string; cityStateZip: string; phone: string }, printYardCopy: boolean): WeightTicketCopy[] {
  const when = new Date(ticket.weighedAt);
  const lines = [
    yard.name || "Mahaffey's Used Cars & Parts",
    [yard.address, yard.cityStateZip].filter(Boolean).join(', '),
    yard.phone ? `Phone ${yard.phone}` : '',
    `Weight ticket ${ticket.ticketNumber}`,
    `Date ${when.toLocaleString('en-US', { timeZone: 'America/New_York' })}`,
    `Weighmaster ${ticket.operatorName}`,
    ticket.driverName ? `Driver ${ticket.driverName}` : 'Driver',
    ticket.companyName ? `Company ${ticket.companyName}` : 'Company',
    ticket.truckNumber ? `Truck ${ticket.truckNumber}` : 'Truck',
    ticket.trailerNumber ? `Trailer ${ticket.trailerNumber}` : 'Trailer',
    ticket.material ? `Material ${ticket.material}` : 'Material',
    `Gross ${ticket.grossLbs.toLocaleString()} ${ticket.unit}`,
    `Tare ${ticket.tareLbs.toLocaleString()} ${ticket.unit}`,
    `Net ${ticket.netLbs.toLocaleString()} ${ticket.unit}`,
    ...splitWeightText(ticket.stages),
    'Weighmaster signature',
    'Driver signature',
    'This ticket states weight only. The yard is not buying this load.',
  ].filter(Boolean);
  const copies: Array<WeightTicketCopy['copy']> = printYardCopy ? ['CUSTOMER COPY', 'YARD COPY'] : ['CUSTOMER COPY'];
  return copies.map((copy) => ({ copy, reprint: ticket.reprintCount > 0, lines }));
}
