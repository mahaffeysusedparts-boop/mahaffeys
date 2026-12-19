export type LogSheetCondition = 'yard' | 'front' | 'crush' | 'hold';

export interface LogSheetFieldConfidence {
  stockNumber?: number;
  dateIn?: number;
  year?: number;
  make?: number;
  model?: number;
  vinLast6?: number;
  condition?: number;
  seller?: number;
  paymentMethod?: number;
}

export interface ParsedLogSheetRow {
  id: string;
  page: number;
  stockNumber: string;
  dateIn: string;
  year: number | null;
  make: string;
  model: string;
  vinLast6: string;
  condition: LogSheetCondition | '';
  seller: string;
  paymentMethod: string;
  confidence: number;
  fieldConfidence: LogSheetFieldConfidence;
  flags: string[];
  include: boolean;
  duplicateExisting: boolean;
  duplicateOnSheet: boolean;
}

export interface LogSheetParseResult {
  fileName: string;
  pageCount: number;
  source: 'text-pdf' | 'vision-api' | 'vision-worker' | 'ocr';
  rows: ParsedLogSheetRow[];
  warnings: string[];
  existingStockNumbers: string[];
}

export interface LogSheetVisionStatus {
  ready: boolean;
  textPdfReady: boolean;
  visionApiConfigured: boolean;
  visionWorkerConfigured: boolean;
  ocrFallbackReady: boolean;
  message: string;
  envVars: string[];
}

export type LogSheetJobStatus = 'queued' | 'processing' | 'completed' | 'failed';

export interface LogSheetParseJob {
  jobId: string;
  status: LogSheetJobStatus;
  processedPages: number;
  totalPages: number;
  stage: string;
  result?: LogSheetParseResult;
  error?: string;
}
