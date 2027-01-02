export type IntakeType = 'CAR_SALVAGE' | 'SCRAP_METAL';

export type ScaleConnectionMode = 'SERVER' | 'WEB_SERIAL' | 'WEBSOCKET';

export type ScaleWeighingMode = 'VEHICLE_IN_OUT' | 'SINGLE_WEIGHT';

export type WeightUnit = 'LBS' | 'KG';

export type UserRole = 'admin' | 'yard_manager' | 'scale_operator' | 'yard_employee';

export type AccountStatus = 'pending' | 'approved' | 'rejected' | 'disabled';

export type IpCameraType = 'MJPEG' | 'SNAPSHOT' | 'HLS' | 'RTSP_STREAM';
export type IpCameraAssignment = 'SCALE_DESK' | 'SELLER_FACE' | 'LICENSE_PLATE' | 'CARGO_BAY' | 'YARD_OVERVIEW' | 'OTHER';

export type IpCameraProvider = 'LOCAL' | 'ALARM_COM';

export interface IpCamera {
  id: string;
  name: string;
  ipAddress: string; // e.g. "192.168.1.150" or full URL "http://192.168.1.150:8080/video"
  port?: number;
  streamUrl: string; // resolved video or snapshot URL
  /** Raw RTSP source (e.g. rtsp://192.168.1.60:554/rtsp/live/ch00_0) — restreamed to the browser by the server. */
  rtspUrl?: string;
  snapshotUrl?: string; // e.g. "http://192.168.1.150/cgi-bin/snapshot.cgi" or "/snapshot.jpg"
  cameraType: IpCameraType;
  assignment: IpCameraAssignment;
  username?: string;
  password?: string;
  isActive: boolean;
  notes?: string;
  createdAt: string;
  provider?: IpCameraProvider; // LOCAL (default, manually configured LAN cams) or ALARM_COM (cloud bridge cams)
  adcDeviceId?: string; // alarm.com device id when provider === 'ALARM_COM'
  adcLocation?: string; // alarm.com camera location description (building front, lobby, scale…)
}

export interface UserAccount {
  id: string;
  fullName: string;
  username: string;
  email?: string;
  role: UserRole;
  status: AccountStatus;
  createdAt: string;
  updatedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  /** Set on the admin user list. The PIN itself is never included. */
  hasPin?: boolean;
}

export interface AuthSession {
  userId: string;
  token: string;
  loginTime: string;
}

export interface ScaleStatus {
  weight: number; // in current weight unit (default LBS)
  unit: WeightUnit;
  isStable: boolean;
  isZero: boolean;
  tareWeight: number;
  grossWeight: number;
  netWeight: number;
  mode: ScaleConnectionMode;
  connected: boolean;
  /** The last reading is too old to capture or trust as live. */
  stale?: boolean;
  lastReadingAt?: string;
  portName?: string;
  errorMessage?: string;
  zeroSetBy?: string;
  zeroSetAt?: string;
  tareTicketId?: string | null;
}

export interface MetalGrade {
  id: string;
  category: 'Non-Ferrous' | 'Ferrous' | 'Precious' | 'E-Waste' | 'Batteries & Auto';
  name: string;
  code: string;
  ratePerLb: number;
  description: string;
  iconName?: string;
  isPopular?: boolean;
}

/** One heading on the scrap price list. Order is display-only and does not change a grade's buy category. */
export interface MetalPriceGroup {
  id: string;
  name: string;
  sortOrder: number;
}

/** Where one grade sits inside a price-list group. */
export interface MetalPricePlacement {
  metalId: string;
  groupId: string;
  sortOrder: number;
}

/**
 * Saved arrangement of the scrap price list.
 * Missing or invalid data means "show each grade in its current category, in the stored list order".
 */
export interface MetalPriceLayout {
  version: 1;
  groups: MetalPriceGroup[];
  placements: MetalPricePlacement[];
}

export interface AutoSalvageCategoryRate {
  id: string;
  categoryName: string;
  description: string;
  ratePerTon: number;
  flatBonusWithCat: number;
  flatBonusWithEngine: number;
  flatBonusWithBattery: number;
}

export interface CatalyticConverterCode {
  id: string;
  code: string;
  make: string;
  category: 'Domestic Large' | 'Foreign Small' | 'Exotic / High-Grade' | 'Aftermarket' | 'Diesel DPF Filter';
  ptGrams: number;
  pdGrams: number;
  rhGrams: number;
  avgMarketValue: number;
  notes?: string;
  /** Optional converter photo. Rows saved before photos omit this field. */
  imageUrl?: string;
  photoUrl?: string;
}

export interface PullPartItem {
  id: string;
  partName: string;
  category: 'Engine & Driveline' | 'Body & Panels' | 'Electrical & Lights' | 'Interior & Glass' | 'Wheels & Tires' | 'Exhaust & Fuel';
  price: number;
  coreDeposit: number;
  warrantyFee: number;
  interchangeNotes?: string;
  isPopular?: boolean;
}

export type PullYardVehicleStatus = 'PENDING' | 'AVAILABLE' | 'CRUSHED';

export interface VehicleDismantlingLog {
  catalyticConvertersRemoved: number;
  wheelsRemoved: number;
  gasDrained: boolean;
  oilDrained: boolean;
  notes?: string;
  updatedAt?: string;
}

export interface PullYardVehicle {
  id: string;
  sourceTicketId?: string;
  section: 'Domestic Trucks & SUVs' | 'Ford & Lincoln' | 'GM & Chevrolet' | 'Chrysler & Dodge' | 'Asian Imports' | 'European';
  rowNumber?: number;
  year: number;
  make: string;
  model: string;
  trim?: string;
  color: string;
  vin: string;
  /** Last 6 VIN characters from the paper inventory log, when the full VIN was not recorded. */
  vinLast6?: string;
  stockNumber?: string;
  paymentMethod?: string;
  /** Paper-log condition. Front, Hold, and Crush stay off the public pull-a-part listing. */
  logCondition?: 'yard' | 'front' | 'crush' | 'hold';
  engineSizeLiters?: number;
  engineCylinders?: number;
  engineModel?: string;
  fuelType?: string;
  dateSetInYard: string;
  status: PullYardVehicleStatus;
  /** Crush-hold expiry (title hold) — derived lazily from dateSetInYard when absent. */
  holdUntil?: string;
  /** Admin override that authorized crushing inside the hold window. */
  holdOverride?: {
    by: string;
    at: string;
    reason: string;
  };
  partsRemaining: string[];
  partChecks?: import('./vehicleActivity').VehiclePartCheck[];
  history?: import('./vehicleActivity').VehicleHistoryEvent[];
  vehicleRevision?: number;
  dismantlingLog: VehicleDismantlingLog;
  photoUrl?: string;
  purchasePrice?: number;
  originSource?: string;
  notes?: string;
}

export interface CoreReturnLog {
  id: string;
  customerName: string;
  customerIdNumber?: string;
  partName: string;
  coreDepositRefunded: number;
  returnedAt: string;
  operatorName: string;
  ticketId?: string;
}

export interface AdmissionPass {
  id: string;
  customerName: string;
  customerIdNumber: string;
  passDate: string;
  feePaid: number;
  waiverSigned: boolean;
  operatorName: string;
}

export interface ContainerDrop {
  id: string;
  containerNumber: string;
  clientName: string;
  clientAddress: string;
  clientPhone: string;
  dropDate: string;
  pickupDueDate: string;
  status: 'ON_SITE' | 'PICKUP_REQUESTED' | 'RETURNED_TO_YARD' | 'PROCESSED';
  binType: '20-Yard Roll-Off' | '40-Yard High-Side' | 'Lugger Scrap Box' | 'Gaylord Wire Bin';
  assignedDriver: string;
  materialCategory: string;
  estimatedWeightLbs: number;
  notes?: string;
}

export interface CashDrawerLog {
  id: string;
  timestamp: string;
  type: 'OPENING_FLOAT' | 'PAYOUT_DISBURSEMENT' | 'VAULT_REPLENISHMENT' | 'CLOSING_AUDIT';
  amount: number;
  ticketId?: string;
  operatorName: string;
  balanceAfter: number;
  notes?: string;
}

export interface YardBayLocation {
  id: string;
  bayName: string;
  categoryType: 'FERROUS_PILE' | 'NON_FERROUS_BIN' | 'CAR_GRID' | 'PRECIOUS_VAULT' | 'PROCESSING_ZONE';
  capacityLbs: number;
  currentLbs: number;
  estValueUsd: number;
  status: 'NORMAL' | 'NEAR_CAPACITY' | 'CRITICAL_FULL';
  gridArea: string;
  lastUpdated: string;
}

export type YardMapItemType = 'CAR' | 'SCRAP_BIN' | 'BUILDING' | 'ZONE' | 'ROAD' | 'WALL' | 'FENCE' | 'CREEK' | 'NOTE';
export type YardMapLinkType = 'YARD_BAY' | 'VEHICLE';

export interface YardMapItem {
  id: string;
  type: YardMapItemType;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  color: string;
  noteText?: string;
  createdAt?: string;
  updatedAt?: string;
  deletedAt?: string;
  materialGradeId?: string;
  currentLbs?: number;
  /** Net billable pounds posted by scale weigh-ins. The server owns this; map saves cannot rewrite it. */
  postedNetLbs?: number;
  capacityLbs?: number;
  linkedEntityType?: YardMapLinkType;
  linkedEntityId?: string;
}

export interface Customer {
  id: string;
  fullName: string;
  phone: string;
  idType: 'Driver License' | 'State ID' | 'Passport' | 'Military ID';
  idNumber: string;
  idState: string;
  address: string;
  vehicleLicensePlate?: string;
  vehicleState?: string;
  notes?: string;
  createdAt: string;
  totalPayouts: number;
  totalWeightLbs: number;
  idPhotoUrl?: string;
  /** Optional scrap-metal seller/dealer permit image. Never required for intake. */
  scrapPermitUrl?: string;
  capturedPlates?: string[];
  isCommercial: boolean;
  companyName?: string;
  businessAddress?: string;
  customerCode?: string;
  hasAccount?: boolean;
  hasIdPhoto?: boolean;
  hasScrapPermit?: boolean;
}

export interface ComplianceCaptures {
  personPhotoUrl?: string;
  idPhotoUrl?: string;
  /** Optional scrap permit photo. Intake succeeds without it. */
  scrapPermitPhotoUrl?: string;
  idReadStatus?: 'READ' | 'PARTIAL' | 'UNREADABLE' | 'REVIEWED' | 'MANUAL';
  idReadWarning?: string;
  vehiclePhotoUrl?: string;
  doorJambVinPhotoUrl?: string;
  licensePlatePhotoUrl?: string;
  loadPhotoUrl?: string;
  signatureUrl?: string;
  nmvtisReported?: boolean;
  nmvtisReportedAt?: string;
  nmvtisBatchId?: string;
  nmvtisSubmissionConfirmedAt?: string;
  nmvtisSubmissionConfirmedBy?: string;
  nmvtisSubmissionNote?: string;
}

export interface ScrapTicketLine {
  id: string;
  /** Explicitly distinguishes a single small-load capture from legacy vehicle lines. */
  weighingMode?: ScaleWeighingMode;
  sourceCaptureIds?: string[];
  tareTreatment?: import('./scrapBuying').TareTreatment;
  deductionReason?: string;
  binReview?: import('./binDeductions').BinReview;
  missingBinReview?: import('./binDeductions').MissingBinReview;
  loadNumber?: number;
  capturedAt?: string;
  metalGradeId: string;
  metalName: string;
  metalCategory: string;
  grossWeight: number;
  tareWeight: number;
  netWeight: number;
  deductionPercent: number;
  deductionLbs: number;
  billableWeight: number;
  ratePerLb: number;
  lineTotal: number;
  /** Parts that were added together when the truck did not fit on the scale. */
  splitWeight?: import('../utils/splitWeigh').SplitWeightRecord;
}

export type VisionScanPurpose = 'vehicle' | 'plate' | 'scrap';
export type VisionScanStatus = 'processing' | 'review_required' | 'confirmed' | 'failed';

export interface VisionScan {
  id: string;
  purpose: VisionScanPurpose;
  status: VisionScanStatus;
  confidence: number;
  createdAt: string;
  processedAt?: string;
  errorMessage?: string;
  imageUrl: string;
  result: {
    rawOcrText: string;
    normalizedVin?: string;
    vinValid?: boolean;
    vinWarnings: string[];
    plateText?: string;
    decode?: { year?: number; make?: string; model?: string; bodyClass?: string; fuelType?: string; manufacturer?: string };
    materials: Array<{ label: string; confidence: number }>;
    contaminationFlags: Array<{ label: string; confidence: number }>;
    candidates: Array<{ field: string; text: string; confidence: number; source: string }>;
  };
}

export interface CarIntakeRecord {
  vin: string;
  year: number;
  make: string;
  model: string;
  trim?: string;
  series?: string;
  color: string;
  mileage?: number;
  /** Earliest date the vehicle may legally be crushed (title/crush hold). */
  holdUntil?: string;
  /** Admin override that authorized crushing inside the hold window. */
  holdOverride?: {
    by: string;
    at: string;
    reason: string;
  };
  bodyClass?: string;
  vehicleType?: string;
  driveType?: string;
  doors?: number;
  engineCylinders?: number;
  engineSizeLiters?: number;
  engineModel?: string;
  engineHorsepower?: number;
  fuelType?: string;
  secondaryFuelType?: string;
  electrificationLevel?: string;
  transmissionStyle?: string;
  transmissionSpeeds?: number;
  manufacturer?: string;
  plantCountry?: string;
  plantCity?: string;
  plantState?: string;
  vinDecodedAt?: string;
  vinDecoderSource?: 'NHTSA vPIC';
  titleStatus: 'Clean Title' | 'Salvage Title' | 'Bill of Sale' | 'Missing Title (Affidavit)' | 'Junk / Scrap Certificate';
  titleNumber?: string;
  
  hasCatalyticConverter: boolean;
  catCondition: 'Original OEM' | 'Aftermarket' | 'Missing / Removed';
  catCodeSerial?: string;
  hasEngineAndTrans: boolean;
  hasBattery: boolean;
  hasAluminumRims: boolean;
  fluidsDrained: boolean;
  
  yardStatus?: PullYardVehicleStatus;
  
  pricingMode: 'TONNAGE' | 'FLAT_RATE';
  vehicleWeightLbs: number;
  ratePerTon: number;
  flatRate: number;
  catBonus: number;
  engineBonus: number;
  batteryBonus: number;
  deductions: number;
  totalPayout: number;

  purchasePrice?: number;
  originSource?: string;
  customerAddress?: string;
  notes?: string;
  photoUrl?: string;

  complianceCaptures?: ComplianceCaptures;
  confirmedVisionScanIds?: string[];
}

export interface Ticket {
  id: string;
  ticketType: IntakeType;
  createdAt: string;
  status: 'COMPLETED' | 'VOIDED' | 'DRAFT' | 'PENDING';
  
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  customerAddress?: string;
  customerIdNumber?: string;
  vehicleLicensePlate?: string;
  
  scrapLines?: ScrapTicketLine[];
  carRecord?: CarIntakeRecord;
  complianceCaptures?: ComplianceCaptures;

  // Two-part scrap intake: live vehicle weighing state persisted on the ticket.
  // scaleGrossInWeight is set when the operator logs the IN weight; the intake
  // then waits (possibly across other transactions) until the OUT weight is
  // logged and the resulting net is committed as a scrap line.
  scaleGrossInWeight?: number;
  scaleGrossInAt?: string;
  scaleTareOutWeight?: number;
  scaleTareOutAt?: string;
  /** Parts still being weighed, or the finished parts for the open load. */
  pendingSplitWeigh?: import('../utils/splitWeigh').PendingSplitWeigh;
  /** True when this ticket has a load that was weighed in parts. */
  splitWeighed?: boolean;
  weightTransactions?: WeightTransaction[];

  grossTotal: number;
  totalDeductions: number;
  finalPayout: number;
  payoutMethod: 'Cash' | 'Check' | 'ACH Direct Transfer' | 'Yard Credit';
  checkNumber?: string;
  notes?: string;
  operatorName: string;

  pendingPlatformCapture?: import('./scrapBuying').PlatformCaptureDraft;
  selectedWeighingType?: import('./scrapBuying').WeighingType;
  weighingCorrections?: import('./scrapBuying').WeighingCorrection[];
  buying?: import('./buyingPayments').BuyingState;

  /** Audit trail stamped when a transaction is voided at any stage of intake. */
  voidedAt?: string;
  voidedBy?: string;
  voidReason?: string;

  /** Shown on the weigh-in screen for this save. Not stored on the ticket. */
  yardBinNotice?: string[];

  /** True after an administrator corrected this ticket after it was finalized or paid. */
  adminEdited?: boolean;
  /** Append-only administrator corrections. Original payment evidence stays on the ticket. */
  adminEditHistory?: TicketAdminEdit[];
  /**
   * Difference between the corrected purchase total and the amount actually paid.
   * The original payout is never silently rewritten.
   */
  payoutSettlement?: TicketPayoutSettlement;
}

export interface TicketFieldChange {
  field: string;
  before: unknown;
  after: unknown;
}

export interface TicketAdminEdit {
  id: string;
  at: string;
  by: string;
  byId: string;
  reason: string;
  revision: number;
  changes: TicketFieldChange[];
}

export interface TicketPayoutSettlement {
  originalPaid: number;
  correctedPayout: number;
  /** Positive: yard still owes the seller. Negative: yard overpaid. */
  difference: number;
  status: 'BALANCED' | 'OWED_TO_SELLER' | 'OVERPAID_BY_YARD' | 'SETTLED';
  settledAt?: string;
  settledBy?: string;
  settledAmount?: number;
}

export interface WeightTransaction {
  id: string;
  type: 'SCALE_IN' | 'SCALE_OUT' | 'SINGLE_WEIGHT' | 'SPLIT_GROSS' | 'SPLIT_TARE';
  weightLbs: number;
  recordedAt: string;
  operatorName?: string;
  capture?: import('./scrapBuying').WeightCapture;
  /** Name of one part when this reading is a split-weigh stage. */
  splitLabel?: string;
  photoUrl?: string;
  /** Platform that captured this reading — audit trail for multi-scale yards. */
  scaleName?: string;
}

export type NMVTISReportStatus = 'PENDING' | 'EXPORTED' | 'SUBMISSION_CONFIRMED' | 'DISCREPANCY';

export interface NMVTISReportLog {
  id: string;
  batchId: string;
  exportedAt: string;
  ticketCount: number;
  ticketIds: string[];
  status: NMVTISReportStatus;
  exportedBy: string;
  downloadUrl?: string;
  /** Operator who confirmed the batch was actually submitted to NMVTIS (not just downloaded). */
  submissionConfirmedBy?: string;
  /** ISO timestamp of the explicit submission-confirmation action. */
  submissionConfirmedAt?: string;
  /** Human-readable note recorded at confirmation time (e.g. confirmation number). */
  submissionNote?: string;
  /** Lifecycle schema marker; missing on stored logs from before the confirmation workflow. */
  lifecycleVersion?: 1;
  /** True when this log predates the submission-confirmation workflow and its real submission state is unknown. */
  legacyExported?: boolean;
}

export type ScaleAccentColor = 'emerald' | 'amber' | 'sky' | 'violet' | 'rose';

export const SCALE_ACCENT_COLORS: ScaleAccentColor[] = ['emerald', 'amber', 'sky', 'violet', 'rose'];

export interface ScaleConfig {
  id: string;
  name: string;
  location: string;
  connectionType: ScaleConnectionMode;
  portName?: string;
  baudRate?: number;
  webSocketUrl?: string;
  isDefault: boolean;
  /** Preset color used to tag this platform across readouts and the journal. */
  accentColor?: ScaleAccentColor;
  /** Older saved scales omit this and remain vehicle/two-weight platforms. */
  weighingMode?: ScaleWeighingMode;
  supportedWeighingTypes?: import('./scrapBuying').WeighingType[];
  capacityLbs?: number;
  resolutionLbs?: number;
  evidenceCameras?: import('./scaleEvidence').ScaleEvidenceCameraMappings;
}

/**
 * Weight Activity Journal entry — automatically logged whenever a load goes
 * on or comes off any platform (no ticket required). One event per settled
 * weight change, not per poll tick.
 */
export interface ScaleWeightEvent {
  id: string;
  scaleId: string | null;   // null = legacy/unconfigured scale
  scaleName: string;
  direction: 'ADDED' | 'REMOVED';
  deltaLbs: number;         // magnitude of the change
  grossAfterLbs: number;    // platform reading after the change
  detectedAt: string;       // ISO timestamp
  /** Frame from the scale's load camera, saved when this reading locked. */
  evidencePhotoUrl?: string;
  evidenceCapturedAt?: string;
}

/** Server-side snapshot of one platform in the all-scales registry (Scale Wall). */
export interface ScaleRegistryEntry {
  scaleId: string;
  name: string;
  location: string;
  connectionType: string;
  connected: boolean;
  weight: number;
  unit: WeightUnit;
  isStable: boolean;
  lastSeenAt?: string;
}

export interface YardSettings {
  yardName: string;
  address: string;
  cityStateZip: string;
  phone: string;
  email: string;
  licenseNumber: string;
  receiptHeader: string;
  receiptFooter: string;
  defaultWeightUnit: WeightUnit;
  serialBaudRate: number;
  webSocketUrl: string;
  operatorName: string;
  nmvtisReportingId?: string;
  cashDrawerFloatLimit?: number;
  admissionFeeUsd?: number;
  publicHours?: string;
  safetyRequirements?: string;
  customDomain?: string;
  shipmentVarianceTolerancePct?: number;
  scales: ScaleConfig[];
  currentScaleId: string | null;
  /** Weight Activity Journal — logs every load that goes on/off a platform. */
  scaleEventLoggingEnabled?: boolean; // default: on
  scaleEventThresholdLbs?: number;    // default: 20

  /** Bank details printed on voucher checks. Syncs like all settings; masked in list views. */
  bankInfo?: {
    bankName: string;
    routingNumber: string;
    accountNumber: string;
    checkStartNumber: number;
  };

  /** NMVTIS reporting cadence — day of month + interval between batches. */
  nmvtisReportingDayOfMonth?: number; // default: 1
  nmvtisCadenceMonths?: number;       // default: 1

  /** Title/crush hold applied to salvage vehicles at intake. */
  crushHoldEnabled?: boolean;         // default: on
  crushHoldDays?: number;             // default: 30

  /** Per-role page access overrides (page keys from utils/pageAccess). */
  rolePageAccess?: Partial<Record<UserRole, string[]>>;
  /** Print a yard office copy with every weight ticket. The saved ticket is kept either way. Defaults on. */
  printWeightTicketYardCopy?: boolean;
  /** Normalized crop used when receipts zoom H-Shed scale photos. Saved uploads stay full-frame. */
  scaleReceiptCrop?: { x: number; y: number; width: number; height: number };
}

export type ShipmentStatus = 'STAGED' | 'IN_TRANSIT' | 'DELIVERED' | 'SETTLED' | 'DISCREPANCY' | 'VOIDED';

export interface MillShipper {
  id: string;
  name: string;
  contactName?: string;
  phone?: string;
  notes?: string;
  createdAt: string;
}

export type ShipmentPriceUnit = 'LB' | 'TON';

export interface ShipmentSettlementGradeLine {
  gradeLineId: string;
  gradeName: string;
  actualNetWeightLbs: number;
  actualRatePerLb: number;
  priceUnit: ShipmentPriceUnit;
  deductions: number;
}

export interface ShipmentSettlement {
  scaleTicketNumber: string;
  actualNetWeightLbs: number;
  actualRatePerLb: number;
  deductions: number;
  amountPaid: number;
  settledAt: string;
  gradeLines?: ShipmentSettlementGradeLine[];
}

export interface ShipmentGradeLine {
  id: string;
  gradeName: string;
  netWeightLbs: number;
  soldPricePerLb: number;
  priceUnit?: ShipmentPriceUnit;
}

export interface OutboundShipment {
  id: string;
  loadNumber: string;
  millId?: string;
  millName: string;
  materialCategory: string;
  gradeLines?: ShipmentGradeLine[];
  trailerNumber?: string;
  driverName?: string;
  grossWeightLbs: number;
  tareWeightLbs: number;
  netWeightLbs: number;
  expectedRatePerLb: number;
  expectedRevenue: number;
  status: ShipmentStatus;
  createdAt: string;
  departedAt?: string;
  deliveredAt?: string;
  settlement?: ShipmentSettlement;
  voidRecord?: {
    reason: string;
    voidedAt: string;
    voidedBy: string;
    voidedById: string;
    previousStatus: Exclude<ShipmentStatus, 'VOIDED'>;
  };
}

export interface MetalRateChangeLog {
  id: string;
  metalGradeId: string;
  metalName: string;
  ratePerLb: number;
  changedAt: string;
}

export interface TimeClockEntry {
  id: string;
  userId: string;
  userName: string;
  clockInAt: string;
  clockOutAt?: string;
  breakStartedAt?: string;
  breakMinutes: number;
}

export type ChecklistShift = 'OPENING' | 'CLOSING';
export interface ChecklistItem { id: string; label: string; completed: boolean; completedAt?: string; completedBy?: string; }
export interface ChecklistRun { id: string; shift: ChecklistShift; date: string; items: ChecklistItem[]; }

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'DONE';
export type TaskPriority = 'LOW' | 'NORMAL' | 'HIGH';
export interface YardTask { id: string; title: string; assigneeName?: string; priority: TaskPriority; status: TaskStatus; dueDate?: string; createdAt: string; }

export interface ServiceItem {
  id: string;
  name: string;
  intervalHours?: number;
  intervalDays?: number;
  lastServiceHours?: number;
  lastServiceDate?: string;
  /** Disabled items stay on the schedule but do not raise due flags. */
  enabled?: boolean;
  /** Manual, page note, or source URL for this service. */
  sourceUrl?: string;
  sourceNote?: string;
  /** True until someone records when this service was last done. */
  lastServiceUnknown?: boolean;
}

export interface EquipmentItem {
  id: string;
  name: string;
  assetType: string;
  meterLabel: string;
  meterReading: number;
  lastServiceDate?: string;
  /** Blank until a service date is set. A blank date is not overdue. */
  nextServiceDue?: string;
  // New optional fields for Fleet & Tools
  category?: 'Loader' | 'Forklift' | 'Tow Truck' | 'Crusher' | 'Other';
  make?: string;
  model?: string;
  year?: number;
  serialOrVin?: string;
  plate?: string;
  status?: 'Active' | 'Down for service' | 'Retired';
  serviceIntervalHours?: number;
  serviceIntervalDays?: number;
  notes?: string;
  serviceItems?: ServiceItem[];
  /** Learn resource ids for this machine's manuals. */
  learnResourceIds?: string[];
  /** Certification type that authorizes a pre-use check (bobcat, track_hoe, front_end_loader). */
  signoffTypeId?: string;
  preUseChecklist?: string[];
  failedPreUseCheck?: boolean;
  failedPreUseSummary?: string;
  /** Set when a failed pre-use check is what marked the machine down. */
  downReason?: 'pre_use_check';
  /** When the hour meter was last recorded. */
  lastHourReadingAt?: string;
  lastHourReadingBy?: string;
  /** Starter schedule for this machine has already been applied. */
  scheduleSeeded?: boolean;
}

export interface MaintenancePart {
  description: string;
  partNumber: string;
  qty: number;
}

export type HourReadingSource = 'quick_entry' | 'pre_start' | 'service' | 'admin_correction' | 'meter_replacement';

export interface HourReading {
  id: string;
  equipmentId: string;
  reading: number;
  recordedAt: string;
  recordedBy: string;
  recordedByName: string;
  source: HourReadingSource;
  reason?: string;
  previousReading?: number;
  voided?: boolean;
  voidReason?: string;
}

export interface MaintenanceLogEntry {
  id: string;
  equipmentId: string;
  completedAt: string;
  notes: string;
  meterReading?: number;
  // New optional fields
  performedBy?: string;
  taskType?: 'Oil change' | 'Filter' | 'Inspection' | 'Repair' | 'Other';
  cost?: number;
  vendor?: string;
  downtimeHours?: number;
  serviceItemId?: string;
  /** Services checked off in this entry. Only these reset. */
  serviceItemIds?: string[];
  parts?: MaintenancePart[];
  recordedBy?: string;
  recordedById?: string;
  photoIds?: string[];
  voided?: boolean;
  voidReason?: string;
  voidedBy?: string;
  voidedAt?: string;
}

export type ToolStatus = 'Available' | 'Out' | 'Missing' | 'Retired';

export interface ToolItem {
  id: string;
  code: string; // short code for QR label (e.g., "IW-01")
  name: string;
  category: string; // e.g., "Impact Wrench", "Jack Stand", "Battery Pack"
  status: ToolStatus;
  homeLocation: string; // e.g., "Tool Crib A", "Bay 3"
  conditionNotes?: string;
  serialNumber?: string;
  purchaseDate?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ToolCheckout {
  id: string;
  toolId: string;
  checkedOutBy: string; // employee name
  checkedOutById?: string; // user id if available
  checkedOutAt: string;
  dueBackAt?: string; // ISO string, optional
  checkedInAt?: string;
  checkedInBy?: string;
  conditionOnCheckout?: string;
  conditionOnCheckin?: string;
  notes?: string;
}