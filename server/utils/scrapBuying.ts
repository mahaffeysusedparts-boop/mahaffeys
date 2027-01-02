import { createHash, randomUUID } from 'node:crypto';
import { createError, type H3Event } from 'nitro/h3';
import { z } from 'zod';
import { requireUser, type PublicUser } from './auth';
import { query, withTransaction } from './db';
import { auditFor, recordAudit } from './audit';
import { lockFinancialState, putState, stateValue } from './financialState';
import { projectOneTicket } from './ticketSync';
import { readingForScale, serverScale } from './scale';
import { normalizeWeight, validateScaleReading, validatedBreakdown, validatedItemBreakdown } from '../../src/utils/weighingContract';
import { activeStages, describeSplitEdit, hasOpenSplit, splitRecord, splitTotalLbs, ticketIsSplitWeighed, type SplitStage } from '../../src/utils/splitWeigh';
import { repriceScrapLine } from '../../src/utils/weightCalculations';
import { consumeBinReview } from './binInspections';
import { applyTicketYardBinWeight } from './yardBinWeight';
import { intakeRequirementReview } from '../../src/utils/intakeRequirements';
import { applyShedPhotoToTicket } from './shedCamera';
import { intakeSellerProfileSchema, persistIntakeSeller } from './intakeCreation';
import { ensureCustomerAccount } from './customerAuth';
import { MAX_ACTIVE_INTAKES, openIntakeIds } from '../../src/utils/intakeQueue';
import { DEFAULT_INTAKE_REQUIREMENTS, normalizeIntakeRequirements, type IntakeRequirements } from '../../src/types/intakeRequirements';
import type { Ticket, MetalGrade, ScaleConfig, CashDrawerLog } from '../../src/types/scrap';
import { evaluateBuyingPaymentRules } from '../../src/utils/buyingPaymentRules';
import { canRecordBuyingPayment } from '../../src/utils/buyingAuthorization';
import type { PaymentEligibility, BuyingPolicy } from '../../src/types/buyingPayments';
import type { PoolClient } from 'pg';
import { queueScaleTicketPaid, queueTicketVoided } from './gaAnalytics';

const fail = (message: string, code = 409): never => { throw createError({ statusCode: code, statusMessage: message }); };
const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().filter((key) => (value as Record<string, unknown>)[key] !== undefined).map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
};
const equal = (a: unknown, b: unknown) => canonical(a) === canonical(b);
const weight = z.number().finite().nonnegative().max(1000000000);
const captureSchema = z.object({ id: z.string().uuid(), scaleId: z.string().max(120).nullable(), originalWeight: weight,
  originalUnit: z.enum(['LBS','KG']), normalizedLbs: weight, actorId: z.string(), capturedAt: z.string().datetime(),
  stable: z.boolean(), source: z.enum(['SCALE','MANUAL']), replacesCaptureId: z.string().uuid().optional(),
  evidencePhotoUrl: z.string().max(300).optional(), evidenceCapturedAt: z.string().datetime().optional() }).strict();
export const buyingCommandSchema = z.object({
  action: z.enum(['CREATE','ADOPT','SAVE','UPDATE_SELLER','FINALIZE','FINALIZE_AND_PAY','PAY','VOID']), id: z.string().trim().min(1).max(120),
  revision: z.number().int().nonnegative(), idempotencyKey: z.string().uuid(),
  clientId: z.string().uuid().optional(),
  seller: z.object({ phone: z.string().trim().max(80), address: z.string().trim().max(500),
    idNumber: z.string().trim().max(120), idState: z.string().trim().max(40),
    idType: z.enum(['Driver License','State ID','Passport','Military ID']), plate: z.string().trim().max(80),
    captures: z.record(z.string().max(1000000).optional()) }).strict().optional(),
  sellerProfile: intakeSellerProfileSchema.optional(),
  ticket: z.record(z.unknown()).optional(), method: z.enum(['Cash','Check']).optional(),
  reference: z.string().trim().max(120).optional(), permitReference: z.string().trim().max(200).optional(),
  documentationReference: z.string().trim().max(500).optional(),
  reason: z.string().trim().max(500).optional(), reviewed: z.boolean().optional(), disbursed: z.boolean().optional(),
  binAcknowledgment: z.object({ cycleId: z.string().uuid(), reviewRevision: z.number().int().nonnegative(), missingReviewAcknowledged: z.literal(true).optional() }).strict().optional(),
});
export const policySchema = z.object({ sourceUrl: z.string().url().refine((url) => url.startsWith('https://'), 'HTTPS policy source required'),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), effectiveThrough: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reviewer: z.string().trim().min(1).max(200), reviewReference: z.string().trim().min(1).max(500),
  grades: z.array(z.object({ gradeId: z.string().min(1).max(120), classification: z.string().trim().min(1).max(200),
    approved: z.boolean(), requirePermit: z.boolean(),
    paymentClass: z.enum(['FERROUS','NONFERROUS','ALUMINUM_CANS','COPPER','BEER_KEG','REQUIRES_SPECIAL_DOCUMENTATION']), cashAtOrAboveCents: z.number().int().nonnegative().max(100000000).nullable(),
    sellerDayCashLimitCents: z.number().int().nonnegative().max(100000000).nullable() })).min(1).max(500),
}).strict().superRefine((policy, context) => {
  if (!Number.isFinite(Date.parse(policy.effectiveFrom)) || !Number.isFinite(Date.parse(policy.effectiveThrough)) || policy.effectiveFrom > policy.effectiveThrough) context.addIssue({ code: 'custom', message: 'Invalid policy effective dates' });
  if (new Set(policy.grades.map((grade) => grade.gradeId)).size !== policy.grades.length) context.addIssue({ code: 'custom', message: 'Duplicate policy grade IDs' });
});

export async function buyingUser(event: H3Event) {
  const user = await requireUser(event);
  if (!canRecordBuyingPayment(user)) fail('Buying action is not permitted for this role', 403);
  return user;
}

async function assertStageCapture(captureInput: unknown, user: PublicUser, settings: { scales?: ScaleConfig[] }) {
  const parsed = captureSchema.safeParse(captureInput);
  if (!parsed.success) fail('New capture requires valid original reading metadata', 400);
  const capture = parsed.data;
  if (normalizeWeight(capture.originalWeight, capture.originalUnit) !== capture.normalizedLbs) fail('Capture reading metadata conflicts');
  if (Math.abs(Date.now() - Date.parse(capture.capturedAt)) > 300000) fail('Capture expired; take a fresh reading');
  const scale = settings.scales?.find((item) => item.id === capture.scaleId);
  if (capture.scaleId && !scale) fail('Unknown scale');
  if (scale && !(scale.supportedWeighingTypes ?? [scale.weighingMode === 'SINGLE_WEIGHT' ? 'PLATFORM' : 'VEHICLE_IN_OUT']).includes('VEHICLE_IN_OUT')) fail('Scale is incompatible with weighing mode');
  validateScaleReading(capture.normalizedLbs, scale?.capacityLbs, scale?.resolutionLbs);
  if (capture.normalizedLbs <= 0 || capture.replacesCaptureId) fail('Use an audited cancellation and new capture for corrections');
  if (capture.source === 'SCALE') {
    if (!scale) fail('Select a configured scale before logging a live reading');
    if (!capture.stable) fail('Wait for a stable scale reading before logging weight');
    if (scale.connectionType === 'SERVER') {
      const live = serverScale.getStatus();
      if (!live.connected || !live.updatedAt || Date.now() - Date.parse(live.updatedAt) > 5000 || !live.isStable || Math.abs(normalizeWeight(live.weight, live.unit) - capture.normalizedLbs) > (scale.resolutionLbs ?? 1)) fail('Server scale reading is stale, unstable or conflicts with capture');
    }
  }
  capture.actorId = user.id;
  return capture;
}

async function storeSplitStages(client: PoolClient, ticketId: string, cycleId: string, passId: string, stages: SplitStage[], side: 'GROSS' | 'TARE') {
  for (const [index, stage] of stages.entries()) {
    await client.query('INSERT INTO scrap_buying_captures(id,ticket_id,document,stage_label,stage_side,stage_order) VALUES($1,$2,$3::jsonb,$4,$5,$6)', [stage.capture.id, ticketId, JSON.stringify(stage.capture), stage.label, side, index + 1]);
    await client.query('INSERT INTO scrap_buying_capture_context(capture_id,cycle_id,pass_id,component_label,component_order) VALUES($1,$2,$3,$4,$5)', [stage.capture.id, cycleId, passId, stage.label, index + 1]);
  }
}

async function projectTicket(client: PoolClient, ticket: Ticket, userId: string) {
  await projectOneTicket(client, ticket, userId);
}

async function validateSave(client: PoolClient, previous: Ticket, submitted: Ticket, user: PublicUser, binAcknowledgment?: z.infer<typeof buyingCommandSchema>['binAcknowledgment']): Promise<Ticket> {
  delete submitted.yardBinNotice;
  const buying = {...previous.buying!};
  if (!Array.isArray(submitted.weightTransactions ?? []) || !Array.isArray(submitted.scrapLines ?? []) || !Array.isArray(submitted.weighingCorrections ?? [])) fail('Ticket histories must be arrays',400);
  if (submitted.id !== previous.id || submitted.ticketType !== 'SCRAP_METAL') fail('Ticket identity cannot change');
  const editable = new Set(['notes','selectedWeighingType','pendingPlatformCapture','scaleGrossInWeight','scaleGrossInAt','scaleTareOutWeight','scaleTareOutAt','pendingSplitWeigh','splitWeighed','weightTransactions','scrapLines','weighingCorrections','buying']);
  for (const key of new Set([...Object.keys(previous), ...Object.keys(submitted)])) {
    if (!editable.has(key) && !equal(previous[key as keyof Ticket], submitted[key as keyof Ticket])) fail(`Protected ticket field: ${key}`);
  }
  if (!['PLATFORM','VEHICLE_IN_OUT', undefined].includes(submitted.selectedWeighingType)) fail('Commercial split weighing is not enabled');
  const oldTx = previous.weightTransactions ?? [];
  const tx = submitted.weightTransactions ?? [];
  if (tx.length < oldTx.length || !oldTx.every((row, index) => equal(row, tx[index]))) fail('Original captures are immutable');
  const split = describeSplitEdit(previous.pendingSplitWeigh, submitted.pendingSplitWeigh);
  if (split.kind === 'invalid') fail(split.reason, 400);
  if (split.kind !== 'finish' && tx.length > oldTx.length + 1) fail('Confirm one capture at a time');
  const settings = await stateValue<{ scales?: ScaleConfig[] }>(client, 'mahaffeys_settings', {});
  if (split.kind === 'start' || split.kind === 'add' || split.kind === 'exclude' || split.kind === 'redo' || split.kind === 'abandon') {
    if (tx.length !== oldTx.length || !equal(previous.scrapLines ?? [], submitted.scrapLines ?? []) || !equal(previous.weighingCorrections ?? [], submitted.weighingCorrections ?? [])) fail('Save the part weigh on its own');
    if (previous.scaleGrossInWeight !== submitted.scaleGrossInWeight || previous.scaleTareOutWeight !== submitted.scaleTareOutWeight || previous.scaleGrossInAt !== submitted.scaleGrossInAt || previous.scaleTareOutAt !== submitted.scaleTareOutAt || !equal(previous.pendingPlatformCapture, submitted.pendingPlatformCapture)) fail('A part weigh cannot change the finished gross or tare');
    if (split.kind === 'start' && split.side === 'GROSS' && (previous.scaleGrossInWeight != null || previous.pendingPlatformCapture)) fail('Gross is already weighed');
    if (split.kind === 'start' && split.side === 'TARE' && (previous.scaleGrossInWeight == null || previous.scaleTareOutWeight != null || (previous.pendingSplitWeigh?.gross && !previous.pendingSplitWeigh.gross.finished))) fail('Weigh the loaded truck before the empty truck');
    if (split.kind === 'add' || split.kind === 'redo') {
      const checked = await assertStageCapture(split.stage.capture, user, settings);
      const pass = split.side === 'GROSS' ? submitted.pendingSplitWeigh?.gross : submitted.pendingSplitWeigh?.tare;
      const saved = pass?.stages.find((stage) => stage.capture.id === checked.id);
      if (!saved) fail('The part reading was not saved on the ticket');
      saved.capture = checked;
      saved.weightLbs = checked.normalizedLbs;
    }
    return { ...submitted, splitWeighed: ticketIsSplitWeighed(submitted) || undefined, buying };
  }
  const addedTx = tx.slice(oldTx.length);
  if (split.kind === 'finish') {
    if (!equal(previous.scrapLines ?? [], submitted.scrapLines ?? []) || !equal(previous.weighingCorrections ?? [], submitted.weighingCorrections ?? [])) fail('Use the part total before reviewing the load');
    if (submitted.pendingPlatformCapture) fail('A part weigh is not a platform batch');
    const stages = split.stages;
    const expectedType = split.side === 'GROSS' ? 'SPLIT_GROSS' : 'SPLIT_TARE';
    if (addedTx.length !== stages.length || stages.some((stage, index) => addedTx[index]?.id !== stage.capture.id || addedTx[index].type !== expectedType || addedTx[index].weightLbs !== stage.weightLbs)) fail('Each part must be recorded with the total');
    for (const row of addedTx) {
      const parsed = captureSchema.safeParse(row.capture);
      if (!parsed.success) fail('New capture requires valid original reading metadata', 400);
      const stage = stages.find((item) => item.capture.id === row.id);
      if (!stage || parsed.data.normalizedLbs !== stage.weightLbs || parsed.data.id !== stage.capture.id) fail('A part reading changed before the total was used');
      if (stage.photoUrl && !/^\/api\/uploads\/[0-9a-fA-F-]{36}$/.test(stage.photoUrl)) fail('Part photo must be a saved scale picture');
      parsed.data.actorId = user.id;
      row.capture = parsed.data;
      row.operatorName = user.fullName;
      row.splitLabel = stage.label;
      if (stage.photoUrl) row.photoUrl = stage.photoUrl;
    }
    const finishedAt = split.side === 'GROSS' ? submitted.pendingSplitWeigh?.gross?.finishedAt : submitted.pendingSplitWeigh?.tare?.finishedAt;
    if (split.side === 'GROSS') {
      if (previous.scaleGrossInWeight != null || submitted.scaleGrossInWeight !== split.totalLbs || submitted.scaleGrossInAt !== finishedAt || submitted.scaleTareOutWeight != null) fail('Gross total does not match the parts');
    } else if (previous.scaleGrossInWeight == null || previous.scaleTareOutWeight != null || submitted.scaleGrossInWeight !== previous.scaleGrossInWeight || submitted.scaleGrossInAt !== previous.scaleGrossInAt || submitted.scaleTareOutWeight !== split.totalLbs || submitted.scaleTareOutAt !== finishedAt || split.totalLbs >= previous.scaleGrossInWeight) {
      fail(previous.scaleGrossInWeight != null && split.totalLbs >= previous.scaleGrossInWeight ? 'OUT must be below IN' : 'Tare total does not match the parts');
    }
    let cycleId = buying.activeCycleId;
    if (split.side === 'GROSS') {
      if (cycleId) fail('An unresolved canonical cycle already exists');
      const number = Number((await client.query('SELECT COALESCE(MAX(number),0)+1 AS next FROM scrap_buying_cycles WHERE ticket_id=$1',[previous.id])).rows[0].next);
      cycleId = randomUUID();
      await client.query('INSERT INTO scrap_buying_cycles(id,ticket_id,number,weighing_type,status,document) VALUES($1,$2,$3,$4,$5,$6::jsonb)',[cycleId,previous.id,number,'VEHICLE_IN_OUT','AWAITING_OUT',JSON.stringify({number,mode:'VEHICLE_IN_OUT',splitWeight:true,createdAt:new Date().toISOString()})]);
      buying.activeCycleId = cycleId; buying.cycleNumber = number;
    } else {
      const cycle = (await client.query('SELECT weighing_type,status FROM scrap_buying_cycles WHERE id=$1 AND ticket_id=$2',[cycleId,previous.id])).rows[0];
      if (!cycle || cycle.weighing_type !== 'VEHICLE_IN_OUT' || cycle.status !== 'AWAITING_OUT') fail('OUT requires its own canonical loaded pass; cancel and reweigh legacy unresolved pairs');
      await client.query("UPDATE scrap_buying_cycles SET status='REVIEW' WHERE id=$1",[cycleId]);
    }
    if (!cycleId) fail('OUT requires its own canonical loaded pass; cancel and reweigh legacy unresolved pairs');
    const passId = randomUUID();
    await client.query('INSERT INTO scrap_buying_passes(id,cycle_id,purpose,document) VALUES($1,$2,$3,$4::jsonb)',[passId,cycleId,split.side === 'GROSS' ? 'LOADED' : 'TARE',JSON.stringify({totalLbs:split.totalLbs,complete:true,reviewed:false,splitWeight:true,stages:stages.map((stage) => ({label:stage.label,weightLbs:stage.weightLbs,photoUrl:stage.photoUrl}))})]);
    await storeSplitStages(client, previous.id, cycleId, passId, stages, split.side);
  }
  for (const row of split.kind === 'finish' ? [] : addedTx) {
    const parsed = captureSchema.safeParse(row.capture);
    if (!parsed.success) fail('New capture requires valid original reading metadata', 400);
    const capture = parsed.data;
    if (row.id !== capture.id || row.weightLbs !== capture.normalizedLbs || row.recordedAt !== capture.capturedAt || normalizeWeight(capture.originalWeight,capture.originalUnit) !== capture.normalizedLbs) fail('Capture reading metadata conflicts');
    if (Math.abs(Date.now() - Date.parse(capture.capturedAt)) > 300000) fail('Capture expired; take a fresh reading');
    const scale = settings.scales?.find((item) => item.id === capture.scaleId);
    if (capture.scaleId && !scale) fail('Unknown scale');
    const mode = row.type === 'SINGLE_WEIGHT' ? 'PLATFORM' : 'VEHICLE_IN_OUT';
    if (scale && !(scale.supportedWeighingTypes ?? [scale.weighingMode === 'SINGLE_WEIGHT' ? 'PLATFORM' : 'VEHICLE_IN_OUT']).includes(mode)) fail('Scale is incompatible with weighing mode');
    validateScaleReading(capture.normalizedLbs, scale?.capacityLbs, scale?.resolutionLbs);
    if (capture.normalizedLbs <= 0 || capture.replacesCaptureId) fail('Use an audited cancellation and new capture for corrections');
    if (capture.source === 'SCALE') {
      if (!scale) fail('Select a configured scale before logging a live reading');
      if (!capture.stable) fail('Wait for a stable scale reading before logging weight');
      // Browser-connected scales supply their own readings, not the host serial feed.
      if (scale.connectionType === 'SERVER') {
        const live = (capture.scaleId && readingForScale(capture.scaleId)) || serverScale.getStatus();
        if (!live.connected || !live.updatedAt || Date.now()-Date.parse(live.updatedAt) > 5000 || !live.isStable || Math.abs(normalizeWeight(live.weight,live.unit)-capture.normalizedLbs) > (scale.resolutionLbs ?? 1)) fail('Server scale reading is stale, unstable or conflicts with capture');
      }
    }
    if (mode === 'PLATFORM') {
      if (previous.pendingPlatformCapture || previous.scaleGrossInWeight != null || submitted.pendingPlatformCapture?.capture.id !== capture.id) fail('Platform capture conflicts with unfinished weighing');
      if (submitted.pendingPlatformCapture.capturedLbs !== capture.normalizedLbs) fail('Platform gross conflicts with original capture');
      validatedBreakdown(capture.normalizedLbs, submitted.pendingPlatformCapture.tareLbs, 0, 0);
      if (!['NONE','SCALE_TARE','MANUAL'].includes(submitted.pendingPlatformCapture.tareTreatment) || (submitted.pendingPlatformCapture.tareTreatment === 'NONE' && submitted.pendingPlatformCapture.tareLbs !== 0)) fail('Invalid tare treatment');
    } else if (row.type === 'SCALE_IN') {
      if (previous.pendingSplitWeigh?.gross) fail('This gross is being weighed in parts');
      if (previous.scaleGrossInWeight != null || previous.pendingPlatformCapture || submitted.scaleGrossInWeight !== capture.normalizedLbs || submitted.scaleGrossInAt !== capture.capturedAt) fail('IN capture conflicts with cycle');
    } else if (row.type === 'SCALE_OUT') {
      if (previous.pendingSplitWeigh?.tare && !previous.pendingSplitWeigh.tare.finished) fail('This tare is being weighed in parts');
      if (previous.scaleGrossInWeight == null || previous.scaleTareOutWeight != null || submitted.scaleTareOutWeight !== capture.normalizedLbs || submitted.scaleTareOutAt !== capture.capturedAt) fail('OUT requires its own unresolved IN');
      if (capture.normalizedLbs >= previous.scaleGrossInWeight) fail('OUT must be below IN');
    } else fail('Unknown capture purpose');
    capture.actorId = user.id;
    row.capture = capture;
    row.operatorName = user.fullName;
    const pictured = applyShedPhotoToTicket(submitted, row.type, capture.evidencePhotoUrl);
    if (pictured !== submitted) submitted.complianceCaptures = pictured.complianceCaptures;
    if (submitted.pendingPlatformCapture) { submitted.pendingPlatformCapture.capture = capture; submitted.pendingPlatformCapture.isManual = capture.source === 'MANUAL'; }
    await client.query('INSERT INTO scrap_buying_captures(id,ticket_id,document) VALUES($1,$2,$3::jsonb)', [capture.id,previous.id,JSON.stringify(capture)]);
    let cycleId = previous.buying?.activeCycleId;
    if (row.type !== 'SCALE_OUT') {
      if (cycleId) fail('An unresolved canonical cycle already exists');
      const number = Number((await client.query('SELECT COALESCE(MAX(number),0)+1 AS next FROM scrap_buying_cycles WHERE ticket_id=$1',[previous.id])).rows[0].next);
      cycleId = randomUUID();
      await client.query('INSERT INTO scrap_buying_cycles(id,ticket_id,number,weighing_type,status,document) VALUES($1,$2,$3,$4,$5,$6::jsonb)',[cycleId,previous.id,number,mode,mode==='PLATFORM'?'REVIEW':'AWAITING_OUT',JSON.stringify({number,mode,createdAt:new Date().toISOString()})]);
      buying.activeCycleId=cycleId;buying.cycleNumber=number;
    } else {
      const cycle = (await client.query('SELECT weighing_type,status FROM scrap_buying_cycles WHERE id=$1 AND ticket_id=$2',[cycleId,previous.id])).rows[0];
      if (!cycle || cycle.weighing_type!=='VEHICLE_IN_OUT' || cycle.status!=='AWAITING_OUT') fail('OUT requires its own canonical loaded pass; cancel and reweigh legacy unresolved pairs');
      await client.query("UPDATE scrap_buying_cycles SET status='REVIEW' WHERE id=$1",[cycleId]);
    }
    const passId = randomUUID();
    await client.query('INSERT INTO scrap_buying_passes(id,cycle_id,purpose,document) VALUES($1,$2,$3,$4::jsonb)',[passId,cycleId,row.type==='SCALE_OUT'?'TARE':'LOADED',JSON.stringify({totalLbs:capture.normalizedLbs,complete:true,reviewed:false})]);
    await client.query('INSERT INTO scrap_buying_capture_context(capture_id,cycle_id,pass_id,component_label) VALUES($1,$2,$3,$4)',[capture.id,cycleId,passId,mode==='PLATFORM'?'Platform batch':'Whole vehicle']);
  }
  const oldLines = previous.scrapLines ?? [];
  const lines = submitted.scrapLines ?? [];
  if (new Set(lines.map((line) => line.id)).size !== lines.length) fail('Duplicate payable line');
  const oldCorrections = previous.weighingCorrections ?? [];
  const corrections = submitted.weighingCorrections ?? [];
  if (corrections.length < oldCorrections.length || !oldCorrections.every((row,index) => equal(row,corrections[index]))) fail('Correction history is immutable');
  const addedCorrections = corrections.slice(oldCorrections.length);
  if (addedCorrections.length > 1) fail('Confirm one correction at a time');
  for (const correction of addedCorrections) {
    if (!correction.reason?.trim() || correction.reason.length > 500) fail('Correction reason is required');
    correction.actor = user.fullName; correction.at = new Date().toISOString();
    if (correction.action === 'REMOVE_LINE') {
      const original = oldLines.find((line) => line.id === correction.originalLine?.id);
      if (!original || !equal(original,correction.originalLine)) fail('Correction must preserve the original payable line');
    } else if (correction.action === 'CANCEL_WEIGHING') {
      if (!previous.pendingPlatformCapture && previous.scaleGrossInWeight == null) fail('No unfinished weighing to cancel');
      if (correction.originalGrossLbs !== (previous.pendingPlatformCapture?.capturedLbs ?? previous.scaleGrossInWeight) || correction.originalTareLbs !== (previous.pendingPlatformCapture?.tareLbs ?? previous.scaleTareOutWeight)) fail('Cancellation must preserve original weights');
    } else fail('Invalid correction action');
  }
  const gradeChanges: Array<{ old: typeof oldLines[number]; retained: typeof oldLines[number] }> = [];
  for (const old of oldLines) {
    const retained = lines.find((line) => line.id === old.id);
    if (retained && !equal(old, retained)) gradeChanges.push({ old, retained });
    if (!retained) {
      if (!addedCorrections.some((correction) => correction.action === 'REMOVE_LINE' && correction.originalLine?.id === old.id)) fail('Line removal requires audited correction');
      await client.query('UPDATE scrap_buying_lines SET active=FALSE WHERE id=$1 AND ticket_id=$2', [old.id, previous.id]);
      await client.query("UPDATE scrap_buying_cycles SET status='CANCELLED' WHERE id=(SELECT source_cycle_id FROM scrap_buying_lines WHERE id=$1 AND ticket_id=$2)",[old.id,previous.id]);
    }
  }
  if (gradeChanges.length > 1) fail('Change one grade at a time');
  const metals = await stateValue<MetalGrade[]>(client,'mahaffeys_metals',[]);
  if (gradeChanges.length === 1) {
    if (previous.buying?.stage !== 'DRAFT' || previous.status !== 'PENDING') fail('Finalized and paid tickets keep their recorded grades');
    const { old, retained } = gradeChanges[0];
    const metal = metals.find((grade) => grade.id === retained.metalGradeId);
    if (!metal) fail('Unknown grade');
    const repriced = repriceScrapLine(old, metal);
    const locked = ['id','grossWeight','tareWeight','netWeight','deductionPercent','deductionLbs','billableWeight','weighingMode','loadNumber','sourceCaptureIds','binReview','missingBinReview','deductionReason','tareTreatment','capturedAt'] as const;
    for (const key of locked) if (!equal(old[key], retained[key])) fail('Recorded weight cannot change when the grade changes');
    if (!equal(repriced, retained)) fail('Grade price does not match the current catalog');
    const updated = await client.query('UPDATE scrap_buying_lines SET document=$3::jsonb WHERE id=$1 AND ticket_id=$2 AND active=TRUE RETURNING id', [retained.id, previous.id, JSON.stringify(repriced)]);
    if (!updated.rows[0]) fail('That load is not an active line on this open ticket');
    Object.assign(retained, repriced);
  }
  const newLines = lines.filter((line) => !oldLines.some((old) => old.id === line.id));
  if (newLines.length > 1 || (newLines.length && addedTx.length)) fail('Review captured weights separately from capture');
  for (const line of newLines) {
    const metal = metals.find((grade) => grade.id === line.metalGradeId);
    if (!metal || line.ratePerLb !== metal.ratePerLb) fail('Buying rate changed; refresh and review');
    if (line.deductionPercent > 0 && !line.deductionReason?.trim()) fail('Deduction reason required');
    const sources = line.sourceCaptureIds ?? [];
    let gross: number; let tare: number;
    if (line.weighingMode === 'SINGLE_WEIGHT') {
      const draft = previous.pendingPlatformCapture;
      if (!draft || sources.length !== 1 || sources[0] !== draft.capture.id || submitted.pendingPlatformCapture) fail('Platform line must consume its reviewed batch exactly once');
      gross = draft.capturedLbs; tare = draft.tareLbs;
      line.tareTreatment = draft.tareTreatment;
    } else if (line.weighingMode === 'VEHICLE_IN_OUT') {
      const grossParts = previous.pendingSplitWeigh?.gross?.finished ? activeStages(previous.pendingSplitWeigh.gross) : null;
      const tareParts = previous.pendingSplitWeigh?.tare?.finished ? activeStages(previous.pendingSplitWeigh.tare) : null;
      const ids: string[] = [];
      if (grossParts) {
        if (splitTotalLbs(previous.pendingSplitWeigh?.gross) !== previous.scaleGrossInWeight) fail('Split gross total does not match IN weight');
        ids.push(...grossParts.map((stage) => stage.capture.id));
      } else {
        const inbound = oldTx.filter((row) => row.type === 'SCALE_IN' && row.recordedAt === previous.scaleGrossInAt);
        if (inbound.length !== 1) fail('Truck line needs one separately measured complete IN/OUT pair');
        ids.push(inbound[0].id);
      }
      if (tareParts) {
        if (splitTotalLbs(previous.pendingSplitWeigh?.tare) !== previous.scaleTareOutWeight) fail('Split tare total does not match OUT weight');
        ids.push(...tareParts.map((stage) => stage.capture.id));
      } else {
        const outbound = oldTx.filter((row) => row.type === 'SCALE_OUT' && row.recordedAt === previous.scaleTareOutAt);
        if (outbound.length !== 1) fail('Truck line needs one separately measured complete IN/OUT pair');
        ids.push(outbound[0].id);
      }
      if (previous.scaleGrossInWeight == null || previous.scaleTareOutWeight == null || sources.length !== ids.length || !ids.every((id) => sources.includes(id)) || submitted.scaleGrossInWeight != null || submitted.scaleTareOutWeight != null) fail('Truck line needs one separately measured complete IN/OUT pair');
      const parts = splitRecord(previous.pendingSplitWeigh);
      if (parts ? !equal(line.splitWeight, parts) : line.splitWeight) fail(parts ? 'Split weight list does not match the parts' : 'A single weigh cannot be marked split weight');
      gross = previous.scaleGrossInWeight; tare = previous.scaleTareOutWeight;
    } else fail('Legacy/unspecified or split weighing cannot create a canonical payable line');
    const resolved = await client.query('SELECT c.id,c.document FROM scrap_buying_captures c JOIN scrap_buying_capture_context x ON x.capture_id=c.id WHERE c.id=ANY($1::uuid[]) AND c.ticket_id=$2 AND x.cycle_id=$3', [sources,previous.id,previous.buying?.activeCycleId]);
    if (resolved.rows.length !== sources.length || resolved.rows.some((row) => row.document.source === 'SCALE' && !row.document.stable)) fail('Every source must belong to this canonical cycle and be stable or reviewed manual');
    let evidence: Awaited<ReturnType<typeof consumeBinReview>> | undefined;
    if (line.weighingMode === 'VEHICLE_IN_OUT') {
      if (line.deductionPercent !== 0) fail('Truck item deductions cannot combine with contamination percentages',400);
      evidence = await consumeBinReview(client,previous.buying?.activeCycleId,binAcknowledgment,user);
      line.deductionReason = undefined;
    } else if (line.binReview || line.missingBinReview) fail('Platform lines cannot consume bin reviews',400);
    const breakdown = evidence ? validatedItemBreakdown(gross,tare,evidence.binReview?.items ?? [],metal.ratePerLb) : validatedBreakdown(gross,tare,line.deductionPercent,metal.ratePerLb);
    for (const [key,value] of Object.entries(breakdown)) if (line[key as keyof typeof line] !== value) fail('Payable line calculations conflict with server result');
    Object.assign(line,breakdown,{metalName:metal.name,metalCategory:metal.category},evidence);
    await client.query('INSERT INTO scrap_buying_lines(id,ticket_id,document,source_cycle_id) VALUES($1,$2,$3::jsonb,$4)', [line.id,previous.id,JSON.stringify(line),previous.buying?.activeCycleId]);
    for (const id of sources) await client.query('INSERT INTO scrap_buying_line_sources(capture_id,line_id) VALUES($1,$2)', [id,line.id]);
    await client.query("UPDATE scrap_buying_cycles SET status='REVIEWED',document=document||$2::jsonb WHERE id=$1",[previous.buying?.activeCycleId,JSON.stringify({netLbs:breakdown.netWeight,lineId:line.id,reviewedAt:new Date().toISOString()})]);
    await client.query("UPDATE scrap_buying_passes SET document=document||'{\"reviewed\":true}'::jsonb WHERE cycle_id=$1",[previous.buying?.activeCycleId]);
    buying.activeCycleId=undefined;
  }
  const cancelled = addedCorrections.some((correction) => correction.action === 'CANCEL_WEIGHING');
  if (cancelled && (addedTx.length || newLines.length || submitted.pendingPlatformCapture || submitted.pendingSplitWeigh || submitted.scaleGrossInWeight != null || submitted.scaleTareOutWeight != null || submitted.scaleGrossInAt || submitted.scaleTareOutAt)) fail('Cancellation must clear the unfinished cycle; capture new weights in a separate command');
  if (cancelled) {
    await client.query("UPDATE scrap_buying_cycles SET status='CANCELLED' WHERE id=$1 AND ticket_id=$2",[previous.buying?.activeCycleId,previous.id]);
    buying.activeCycleId=undefined;
  }
  if (newLines.length && (submitted.scaleGrossInWeight != null || submitted.scaleTareOutWeight != null || submitted.scaleGrossInAt || submitted.scaleTareOutAt || submitted.pendingPlatformCapture || submitted.pendingSplitWeigh)) fail('A reviewed line must consume and clear its source cycle');
  if (split.kind === 'clear' && !newLines.length && !cancelled) fail('Split parts stay on the ticket until the load is added or the weigh is cancelled');
  if (addedTx.length) {
    const row = addedTx[0];
    if (newLines.length || addedCorrections.length) fail('Capture must be a separate command');
    if (row.type === 'SCALE_IN' && (submitted.scaleTareOutWeight != null || submitted.scaleTareOutAt || submitted.pendingPlatformCapture)) fail('IN cannot create OUT or platform readings');
    if (row.type === 'SCALE_OUT' && (submitted.scaleGrossInWeight !== previous.scaleGrossInWeight || submitted.scaleGrossInAt !== previous.scaleGrossInAt || submitted.pendingPlatformCapture)) fail('OUT must preserve its own IN');
    if (row.type === 'SINGLE_WEIGHT' && (submitted.scaleGrossInWeight != null || submitted.scaleTareOutWeight != null || submitted.scaleGrossInAt || submitted.scaleTareOutAt)) fail('Platform captures cannot create vehicle passes');
  }
  if ((previous.pendingPlatformCapture && !equal(previous.pendingPlatformCapture,submitted.pendingPlatformCapture)) ||
    (previous.scaleGrossInWeight != null && (previous.scaleGrossInWeight !== submitted.scaleGrossInWeight || previous.scaleGrossInAt !== submitted.scaleGrossInAt)) ||
    (previous.scaleTareOutWeight != null && (previous.scaleTareOutWeight !== submitted.scaleTareOutWeight || previous.scaleTareOutAt !== submitted.scaleTareOutAt))) {
    if (!newLines.length && !cancelled) fail('Unfinished readings cannot be reinterpreted or discarded');
  }
  if (!addedTx.length && !newLines.length && !cancelled && (!equal(previous.pendingPlatformCapture,submitted.pendingPlatformCapture) || previous.scaleGrossInWeight !== submitted.scaleGrossInWeight || previous.scaleTareOutWeight !== submitted.scaleTareOutWeight || previous.scaleGrossInAt !== submitted.scaleGrossInAt || previous.scaleTareOutAt !== submitted.scaleTareOutAt)) fail('Use a capture command for new weights');
  if ((previous.pendingPlatformCapture || previous.scaleGrossInWeight != null || hasOpenSplit(previous.pendingSplitWeigh)) && previous.selectedWeighingType !== submitted.selectedWeighingType) fail('Finish or cancel before changing mode');
  return { ...submitted, splitWeighed: ticketIsSplitWeighed(submitted) || undefined, buying };
}

export async function currentBuyingPolicy(client?: PoolClient): Promise<BuyingPolicy | null> {
  const result = client ? await client.query('SELECT version,document FROM scrap_buying_policies ORDER BY created_at DESC LIMIT 1') : await query('SELECT version,document FROM scrap_buying_policies ORDER BY created_at DESC LIMIT 1');
  return result.rows[0] ? { ...result.rows[0].document, version: result.rows[0].version } : null;
}

async function sellerEvidence(client: PoolClient, ticket: Ticket) {
  const seller = ticket.customerId ? (await client.query('SELECT id_type,id_state,id_number,address,phone FROM customers WHERE id=$1',[ticket.customerId])).rows[0] : undefined;
  if (ticket.customerId && !seller) fail('The supplied seller profile no longer exists; correct the seller record');
  if (ticket.customerIdNumber?.trim() && (!seller?.id_number || seller.id_number.trim().toUpperCase() !== ticket.customerIdNumber.trim().toUpperCase())) fail('Seller ID conflicts with or is missing from the confirmed customer profile');
  const identity = seller?.id_type?.trim() && seller?.id_state?.trim() && seller?.id_number?.trim()
    ? {idType:seller.id_type.trim().toUpperCase(),idState:seller.id_state.trim().toUpperCase(),idNumber:seller.id_number.trim().toUpperCase()} : undefined;
  return {identity, phone:ticket.customerPhone, address:ticket.customerAddress?.trim() || seller?.address};
}

async function finalizePurchase(client: PoolClient, ticket: Ticket, command: z.infer<typeof buyingCommandSchema>, user: PublicUser, preview = false): Promise<Ticket> {
        if (ticket.buying!.stage !== 'DRAFT' || ticket.buying!.activeCycleId || ticket.pendingPlatformCapture || ticket.scaleGrossInWeight != null || hasOpenSplit(ticket.pendingSplitWeigh) || !ticket.scrapLines?.length) fail('Finish every weighing cycle before final review');
        const seller = await sellerEvidence(client,ticket);
        const requirements = normalizeIntakeRequirements(await stateValue<IntakeRequirements>(client, 'mahaffeys_intake_requirements', DEFAULT_INTAKE_REQUIREMENTS));
        const evidenceReview = intakeRequirementReview(requirements, { captures: ticket.complianceCaptures, phone: seller.phone, address: seller.address, sellerIdAvailable:!!seller.identity, plate:ticket.vehicleLicensePlate, reviewed:command.reviewed === true });
        const blockers = preview ? evidenceReview.blockers.filter(label => label !== 'Explicit purchase review') : evidenceReview.blockers;
        if (blockers.length) fail(`Required before finalization: ${blockers.join(', ')}. An administrator can change yard requirements in Settings.`);
        if (ticket.scrapLines.some((line) => !line.sourceCaptureIds?.length)) fail('Legacy weighed lines must be explicitly corrected and reweighed before canonical finalization');
        const lineIds = ticket.scrapLines.map((line) => line.id);
        const stored = await client.query('SELECT id FROM scrap_buying_lines WHERE ticket_id=$1 AND active=TRUE AND id=ANY($2::text[])',[ticket.id,lineIds]);
        if (stored.rows.length !== lineIds.length) fail('Every payable line must be server-confirmed');
        const cents = ticket.scrapLines.reduce((sum,line) => sum+Math.round(line.lineTotal*100),0);
        if (!Number.isSafeInteger(cents) || cents > 99999999999999) fail('Ticket amount exceeds supported limits');
        const {requirePhotos,requirePhone,requireAddress,requireSellerId,requireVehiclePlate,requireExplicitReview,revision} = requirements;
        return { ...ticket,status:'COMPLETED',grossTotal:cents/100,finalPayout:cents/100,totalDeductions:0,
          buying:{...ticket.buying,stage:'FINALIZED',finalizedAt:new Date().toISOString(),intakeRequirementReview:{revision,requirePhotos,requirePhone,requireAddress,requireSellerId,requireVehiclePlate,requireExplicitReview,reviewed:command.reviewed === true,optionalMissing:evidenceReview.optionalMissing},sellerIdentity:seller.identity} };
}

export async function paymentEligibility(_client: PoolClient, ticket: Ticket): Promise<PaymentEligibility> {
  return evaluateBuyingPaymentRules(ticket);
}

export async function previewPaymentEligibility(id: string, revision: number, user: PublicUser): Promise<PaymentEligibility> {
  if (!canRecordBuyingPayment(user)) fail('Payment is not permitted for this account',403);
  return withTransaction(async client => {
    await lockFinancialState(client);
    const ticket: Ticket | undefined = (await client.query('SELECT document FROM scrap_buying_tickets WHERE ticket_id=$1 FOR UPDATE',[id])).rows[0]?.document;
    if (!ticket?.buying) fail('Canonical buying ticket not found',404);
    if (ticket.buying.revision !== revision) fail('Ticket changed; refresh before reviewing payment methods');
    if (!['DRAFT','FINALIZED'].includes(ticket.buying.stage)) fail('This ticket is not awaiting payment');
    try {
      const prepared = ticket.buying.stage === 'DRAFT' ? await finalizePurchase(client,ticket,{action:'FINALIZE',id,revision,idempotencyKey:randomUUID()},user,true) : ticket;
      return await paymentEligibility(client,prepared);
    } catch (error) {
      if (!(error as {statusCode?:number}).statusCode) throw error;
      let identity: Awaited<ReturnType<typeof sellerEvidence>>['identity'];
      try { identity = (await sellerEvidence(client,ticket)).identity; } catch (identityError) {
        if (!(identityError as {statusCode?:number}).statusCode) throw identityError;
        identity = undefined;
      }
      const methods = await paymentEligibility(client,{...ticket,finalPayout:(ticket.scrapLines ?? []).reduce((sum,line)=>sum+Math.round(line.lineTotal*100),0)/100,buying:{...ticket.buying,sellerIdentity:identity}});
      return {...methods,allowedMethods:[],reasons:[...methods.reasons,{code:'INTAKE_NOT_READY',message:(error as {statusMessage?:string}).statusMessage ?? 'Complete seller information and weighing before payment'}]};
    }
  });
}

async function pay(client: PoolClient, ticket: Ticket, command: z.infer<typeof buyingCommandSchema>, user: PublicUser) {
  if (!canRecordBuyingPayment(user)) fail('Payment is not permitted for this account',403);
  if (ticket.buying?.stage === 'PAID') return ticket;
  if (ticket.buying?.stage !== 'FINALIZED' || !command.disbursed || !command.method) fail('Finalize the purchase and confirm actual cash handover or check issuance before recording payment');
  const eligibility = await paymentEligibility(client,ticket);
  if (!eligibility.allowedMethods.includes(command.method)) fail(eligibility.reasons.map(reason => reason.message).join(' ') || `This category and amount require ${eligibility.allowedMethods[0]}. Refresh the payment method before paying.`);
  if (command.method === 'Check' && !command.reference?.trim()) fail('Enter the actual issued check number');
  const id = randomUUID(); const now = new Date().toISOString();
  const payment = { id,amount:ticket.finalPayout,method:command.method,checkReference:command.method === 'Check' ? command.reference : undefined,
    paidAt:now,paidBy:user.fullName,paidById:user.id,policyVersion:eligibility.policyVersion,paymentRuleVersion:eligibility.paymentRuleVersion };
  if (payment.checkReference) {
    payment.checkReference = payment.checkReference.trim();
    const duplicate = await client.query('SELECT ticket_id FROM scrap_buying_payments WHERE UPPER(BTRIM(check_reference))=UPPER($1) AND ticket_id<>$2',[payment.checkReference,ticket.id]);
    if (duplicate.rows.length) fail('This actual check number has already been used');
    const legacy = await stateValue<Ticket[]>(client,'mahaffeys_tickets',[]);
    if (legacy.some((row)=>row.id!==ticket.id && row.checkNumber?.trim().toUpperCase()===payment.checkReference!.toUpperCase())) fail('This check reference already appears in canonical or historical ticket evidence');
  }
  let drawerEntry: CashDrawerLog | undefined;
  if (command.method === 'Cash') {
    const drawer = await stateValue<CashDrawerLog[]>(client,'mahaffeys_cash_drawer',[]);
    const balance = [...drawer].sort((a,b) => b.timestamp.localeCompare(a.timestamp))[0]?.balanceAfter ?? 0;
    if (!Number.isFinite(balance)) fail('Recorded drawer balance is invalid; correct the drawer record before payment');
    drawerEntry = { id:`payment-${id}`,ticketId:ticket.id,timestamp:now,type:'PAYOUT_DISBURSEMENT',amount:-ticket.finalPayout,
      operatorName:user.fullName,balanceAfter:Math.round((balance-ticket.finalPayout)*100)/100,notes:`Canonical payment ${id}` };
    await putState(client,'mahaffeys_cash_drawer',[...drawer,drawerEntry],user.id);
  }
  await client.query(`INSERT INTO scrap_buying_payments(ticket_id,id,amount,method,check_reference,drawer_entry_id,policy_version,document)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,[ticket.id,id,ticket.finalPayout,command.method,payment.checkReference ?? null,drawerEntry?.id ?? null,eligibility.policyVersion ?? null,JSON.stringify({...payment,drawerEntry})]);
  return { ...ticket,payoutMethod:command.method,checkNumber:payment.checkReference,buying:{...ticket.buying!,stage:'PAID' as const,payment} };
}

export async function executeBuyingCommand(command: z.infer<typeof buyingCommandSchema>, user: PublicUser) {
  if (!canRecordBuyingPayment(user)) fail('Buying action is not permitted for this account',403);
  const hash = createHash('sha256').update(canonical(command)).digest('hex');
  let changed = false;
  const committed = await withTransaction(async (client) => {
    await lockFinancialState(client);
    const retry = await client.query('SELECT request_hash,result FROM scrap_buying_events WHERE actor_id=$1 AND idempotency_key=$2',[user.id,command.idempotencyKey]);
    if (retry.rows[0]) { if (retry.rows[0].request_hash !== hash) fail('Idempotency key was reused for another request'); return retry.rows[0].result as Ticket; }
    const result = await client.query('SELECT document FROM scrap_buying_tickets WHERE ticket_id=$1 FOR UPDATE',[command.id]);
    const previous: Ticket | undefined = result.rows[0]?.document;
    let next: Ticket;
    let yardBinNotice: string[] = [];
    if (command.action === 'CREATE' || command.action === 'ADOPT') {
      if (previous) { if (command.action === 'ADOPT') return previous; fail('Ticket already exists'); }
      const tickets = await stateValue<Ticket[]>(client,'mahaffeys_tickets',[]);
      const legacy = tickets.find((ticket) => ticket.id === command.id);
      if (command.action === 'ADOPT') {
        if (!legacy || legacy.ticketType !== 'SCRAP_METAL' || legacy.status !== 'PENDING') fail('Only open legacy scrap drafts can be adopted; historical completed payment meaning remains unchanged');
        next = { ...legacy };
      } else {
        if (legacy) fail('Ticket number already exists');
        const seller = z.object({customerName:z.string().trim().min(1).max(200),customerId:z.string().max(120).optional(),customerPhone:z.string().max(80).optional(),customerAddress:z.string().max(1000).optional(),customerIdNumber:z.string().max(120).optional(),vehicleLicensePlate:z.string().max(80).optional(),notes:z.string().max(2000).optional(),complianceCaptures:z.record(z.string().max(1000000).optional()).optional()}).safeParse(command.ticket);
        if (!seller.success) fail('Invalid seller draft',400);
        const canonicalTickets = (await client.query('SELECT document FROM scrap_buying_tickets')).rows.map(row => row.document as Ticket);
        if (openIntakeIds(canonicalTickets, tickets).length >= MAX_ACTIVE_INTAKES) fail('The intake queue is full. No new intake was accepted; retain this draft until a slot is available.');
        if (command.sellerProfile && command.sellerProfile.selectedId !== seller.data.customerId) fail('Seller selection conflicts with ticket identity',400);
        const profile = command.sellerProfile ? await persistIntakeSeller(client, command.sellerProfile) : {};
        if (!command.sellerProfile && seller.data.customerId && !(await client.query('SELECT id FROM customers WHERE id=$1',[seller.data.customerId])).rows[0]) fail('Seller profile no longer exists',409);
        next = { ...seller.data,...profile,id:command.id,ticketType:'SCRAP_METAL',createdAt:new Date().toISOString(),status:'PENDING',scrapLines:[],grossTotal:0,totalDeductions:0,finalPayout:0,payoutMethod:'Cash',operatorName:user.fullName };
      }
      next.buying = {version:1,revision:1,stage:'DRAFT'};
      await client.query('INSERT INTO scrap_buying_tickets(ticket_id,revision,stage,document,created_by) VALUES($1,1,$2,$3::jsonb,$4)',[next.id,'DRAFT',JSON.stringify(next),user.id]);
    } else {
      if (!previous?.buying) fail('Canonical buying ticket not found',404);
      if (['PAY','FINALIZE_AND_PAY'].includes(command.action) && previous.buying.stage === 'PAID') return previous;
      if (previous.buying.revision !== command.revision) fail('Ticket changed on another workstation. Refresh before continuing.');
      next = { ...previous };
      if (command.action === 'SAVE') {
        if (previous.buying.stage !== 'DRAFT' || !command.ticket) fail('Only draft buying tickets can be edited');
        next = await validateSave(client,previous,command.ticket as unknown as Ticket,user,command.binAcknowledgment);
      } else if (command.action === 'UPDATE_SELLER') {
        if (previous.buying.stage !== 'DRAFT' || !command.seller) fail('Only draft seller information can be corrected');
        const seller = command.seller;
        if (seller.idNumber && !seller.idState) fail('Confirm the ID issuing jurisdiction',400);
        let customerId = previous.customerId;
        if (customerId) {
          const current = (await client.query('SELECT phone,address,id_number,id_state,id_type,vehicle_license_plate,id_photo_url,scrap_permit_photo_url FROM customers WHERE id=$1 FOR UPDATE',[customerId])).rows[0];
          if (!current) fail('Seller profile no longer exists',404);
          const nextPhoto = seller.captures.idPhotoUrl || current.id_photo_url || null;
          const nextPermit = seller.captures.scrapPermitPhotoUrl || current.scrap_permit_photo_url || null;
          const unchanged = (current.phone ?? '') === seller.phone
            && (current.address ?? '') === seller.address
            && (current.id_number ?? '') === seller.idNumber
            && (current.id_state ?? '') === seller.idState.toUpperCase()
            && (current.id_type ?? '') === seller.idType
            && (current.vehicle_license_plate ?? '') === seller.plate.toUpperCase()
            && (current.id_photo_url ?? '') === (nextPhoto ?? '')
            && (current.scrap_permit_photo_url ?? '') === (nextPermit ?? '');
          if (!unchanged) {
            const updated = await client.query(`UPDATE customers SET phone=$2,address=$3,id_number=$4,id_state=$5,id_type=$6,
            vehicle_license_plate=$7,id_photo_url=COALESCE($8,id_photo_url),scrap_permit_photo_url=COALESCE($9,scrap_permit_photo_url),phone_digits=REGEXP_REPLACE(COALESCE($2, ''), '[^0-9]', '', 'g'),updated_at=NOW() WHERE id=$1 RETURNING id`,
            [customerId,seller.phone,seller.address,seller.idNumber,seller.idState.toUpperCase(),seller.idType,seller.plate.toUpperCase(),seller.captures.idPhotoUrl ?? null,seller.captures.scrapPermitPhotoUrl ?? null]);
            if (!updated.rows[0]) fail('Seller profile no longer exists',404);
          }
          await ensureCustomerAccount(customerId, seller.phone, client.query.bind(client));
        } else {
          customerId = `cust-${randomUUID()}`;
          await client.query(`INSERT INTO customers(id,full_name,phone,address,id_number,id_state,id_type,vehicle_license_plate,id_photo_url,scrap_permit_photo_url,customer_code,phone_digits)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'MUP-' || UPPER(SUBSTRING(MD5($1) FROM 1 FOR 8)), REGEXP_REPLACE(COALESCE($3, ''), '[^0-9]', '', 'g'))`,
          [customerId,previous.customerName,seller.phone,seller.address,seller.idNumber,seller.idState.toUpperCase(),seller.idType,seller.plate.toUpperCase(),seller.captures.idPhotoUrl ?? null,seller.captures.scrapPermitPhotoUrl ?? null]);
          await ensureCustomerAccount(customerId, seller.phone, client.query.bind(client));
        }
        next = { ...previous, customerId, customerPhone:seller.phone, customerAddress:seller.address,
          customerIdNumber:seller.idNumber, vehicleLicensePlate:seller.plate.toUpperCase(), complianceCaptures:seller.captures };
      } else if (command.action === 'FINALIZE' || command.action === 'FINALIZE_AND_PAY') {
        next = await finalizePurchase(client,previous,command,user);
        if (command.action === 'FINALIZE_AND_PAY') next = await pay(client,next,command,user);
      } else if (command.action === 'PAY') next = await pay(client,previous,command,user);
      else if (command.action === 'VOID') {
        if (previous.buying.stage === 'VOIDED') fail('This ticket is already voided');
        if (previous.buying.stage === 'PAID' && !['admin','yard_manager'].includes(user.role)) fail('Only a yard manager or administrator can void a paid purchase',403);
        if (previous.buying.stage==='FINALIZED' && !['admin','yard_manager'].includes(user.role)) fail('Only a manager can cancel a finalized unpaid purchase',403);
        if (!command.reason?.trim()) fail('Void reason required');
        // Voiding the purchase does not undo actual cash handover or check issuance.
        next = {...previous,status:'VOIDED',voidedAt:new Date().toISOString(),voidedBy:user.fullName,voidReason:command.reason.trim(),buying:{...previous.buying,stage:'VOIDED'}};
      }
      next.buying = {...next.buying!,revision:previous.buying.revision+1};
      if (command.action === 'SAVE' || command.action === 'VOID') {
        yardBinNotice = await applyTicketYardBinWeight(client, next, new Set((previous.scrapLines ?? []).map((line) => line.id)), user.id);
      }
      await client.query('UPDATE scrap_buying_tickets SET revision=$2,stage=$3,document=$4::jsonb,updated_at=NOW() WHERE ticket_id=$1',[next.id,next.buying.revision,next.buying.stage,JSON.stringify(next)]);
    }
    const returned = yardBinNotice.length ? { ...next, yardBinNotice } : next;
    await projectTicket(client, next, user.id);
    await client.query('INSERT INTO scrap_buying_events(id,ticket_id,revision,actor_id,idempotency_key,request_hash,action,result) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)',[randomUUID(),returned.id,returned.buying!.revision,user.id,command.idempotencyKey,hash,command.action,JSON.stringify(returned)]);
    changed = true;
    return returned;
  });
  const action = command.action === 'CREATE' ? 'purchase.created'
    : command.action === 'VOID' ? 'purchase.voided'
    : ['PAY', 'FINALIZE_AND_PAY'].includes(command.action) ? 'purchase.paid' : null;
  if (changed && action) await recordAudit(auditFor(user, { action, entity: 'purchase', entityId: committed.id }));
  if (changed && ['PAY', 'FINALIZE_AND_PAY'].includes(command.action)) queueScaleTicketPaid(committed);
  if (changed && command.action === 'VOID') queueTicketVoided(committed);
  return committed;
}
