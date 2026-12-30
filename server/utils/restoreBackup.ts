import { createError } from 'nitro/h3';
import { canonicalBackupTables, supplementalBackupTables, weightTicketBackupTables, yardBinWeightBackupTables } from './buyingPriceSchema';
import { materialBinBackupTables } from './materialBinSchema';
import { restoreSupplementalTables } from './supplementalBackup';
import { createHash } from 'node:crypto';
import { openBackupZip, readBackupEntry, readBackupFile } from './backups';
import { withTransaction } from './db';
import { legacyFinancialFields, lockFinancialState, putState, stableFinancialJSON, stateValue } from './financialState';

const reject = (message: string): never => {throw createError({statusCode:409,statusMessage:message});};
const rowHash = (row: unknown) => createHash('sha256').update(stableFinancialJSON(row)).digest('hex');
const wireRows = (rows:Array<Record<string,unknown>>) => JSON.parse(JSON.stringify(rows.map((row)=>Object.fromEntries(Object.entries(row).map(([key,value])=>[key,Buffer.isBuffer(value)?{base64:value.toString('base64')}:value]))))) as Array<Record<string,unknown>>;
const mutableKeys:Record<string,string> = {customers:'id',scrap_buying_tickets:'ticket_id',scrap_buying_cycles:'id',scrap_buying_passes:'id',price_sheet_drafts:'id',price_sheet_active:'singleton',users:'id',user_pins:'user_id',learn_resources:'id',learn_seed_markers:'seed_key'};
const supplemental = new Set<string>(supplementalBackupTables);

export function decodeBackupCell(dataType: string, value: unknown): unknown {
  if (dataType === 'bytea' && value && typeof value === 'object' && 'base64' in value && typeof (value as {base64?: unknown}).base64 === 'string') {
    return Buffer.from((value as {base64: string}).base64, 'base64');
  }
  return value;
}

type Snapshot = {meta:{format:string;checksum:string};state:Record<string,unknown>;tables:Record<string,Array<Record<string,unknown>>>};
type BlobReader = (name: string) => Promise<Buffer>;

async function loadZipSnapshot(fileName: string): Promise<{ backup: Snapshot; readBlob: BlobReader }> {
  const opened = await openBackupZip(fileName);
  if (!opened) throw createError({statusCode:404,statusMessage:'Backup file not found'});
  const hash = createHash('sha256');
  const tables: Snapshot['tables'] = {};
  let state: Record<string, unknown> | null = null;
  for (const entry of opened.entries) {
    const bytes = await readBackupEntry(fileName, entry);
    hash.update(Buffer.from(entry.name));
    hash.update(bytes);
    if (entry.name === 'state.json') state = JSON.parse(bytes.toString('utf8')) as Record<string, unknown>;
    else if (entry.name.startsWith('tables/') && entry.name.endsWith('.json')) {
      tables[entry.name.slice('tables/'.length, -'.json'.length)] = JSON.parse(bytes.toString('utf8')) as Array<Record<string, unknown>>;
    }
  }
  if (opened.comment.format !== 'mahaffeys-app-state-v3' || !opened.comment.checksum || hash.digest('hex') !== opened.comment.checksum || !state) {
    reject('Backup checksum failed; nothing was restored');
  }
  return {
    backup: { meta: { format: 'mahaffeys-app-state-v3', checksum: opened.comment.checksum ?? '' }, state, tables },
    readBlob: (name) => {
      const entry = opened.entries.find((item) => item.name === name);
      if (!entry) reject(`Backup is missing ${name}`);
      return readBackupEntry(fileName, entry);
    },
  };
}

export async function restoreServerBackup(fileName: string,userId: string) {
  let backup: Snapshot;
  let readBlob: BlobReader | undefined;
  if (fileName.endsWith('.zip')) {
    const loaded = await loadZipSnapshot(fileName);
    backup = loaded.backup;
    readBlob = loaded.readBlob;
  } else {
    const file = await readBackupFile(fileName,128*1024*1024);
    if (!file || typeof file.content !== 'string' || !file.content) throw createError({statusCode:404,statusMessage:'Backup file not found'});
    if (file.sizeBytes>128*1024*1024) reject('Snapshot is too large for in-app restore. Use the yard’s database recovery procedure.');
    backup = JSON.parse(file.content) as Snapshot;
    const checksum = createHash('sha256').update(JSON.stringify({state:backup.state,tables:backup.tables})).digest('hex');
    if (checksum!==backup.meta.checksum) reject('Backup checksum failed; nothing was restored');
  }
  const requiredTables = canonicalBackupTables.filter((table) => !supplemental.has(table));
  if (!backup.meta?.format?.startsWith('mahaffeys-app-state-v') || !backup.state || !backup.tables || requiredTables.some((table)=>!Array.isArray(backup.tables[table]))) reject('Restore requires a complete server snapshot containing buying, customer and price-sheet tables. Workstation JSON exports are not financial/database backups.');
  const tablesToRestore = canonicalBackupTables.filter((table) => Array.isArray(backup.tables[table]));
  return withTransaction(async (client) => {
    await lockFinancialState(client);
    await client.query('SELECT pg_advisory_xact_lock(114682)');
    const slot = await client.query('SELECT pg_try_advisory_xact_lock(114681) AS acquired');
    if (!slot.rows[0].acquired) reject('Wait for active PDF extraction to finish before restoring');
    for (const table of tablesToRestore) {
      if (mutableKeys[table]) continue;
      const current = wireRows((await client.query(`SELECT * FROM "${table}"`)).rows);
      const hashes = new Set(backup.tables[table].map(rowHash));
      if (current.some((row)=>!hashes.has(rowHash(row)))) reject(`Restore would lose or change immutable ${table} evidence. Use a newer snapshot; confirmed payments/audit history cannot be rolled back.`);
    }
    const currentTickets = await stateValue<Array<Record<string,unknown>>>(client,'mahaffeys_tickets',[]);
    const restoredTickets = backup.state.mahaffeys_tickets;
    for (const current of currentTickets.filter((ticket)=>!ticket.buying && ['COMPLETED','VOIDED'].includes(String(ticket.status)))) {
      const restored = Array.isArray(restoredTickets)?restoredTickets.find((ticket)=>ticket.id===current.id):null;
      if (!restored || restored.status!==current.status || legacyFinancialFields.some((key)=>stableFinancialJSON(current[key])!==stableFinancialJSON(restored[key])) || current.checkNumber!==restored.checkNumber) reject('Restore would reopen or change historical completed/voided financial evidence. Reconcile against real cash/check records first.');
    }
    const drawer = await stateValue<Array<Record<string,unknown>>>(client,'mahaffeys_cash_drawer',[]);
    const restoredDrawer = Array.isArray(backup.state.mahaffeys_cash_drawer)?backup.state.mahaffeys_cash_drawer:[];
    const drawerHashes = new Set(restoredDrawer.map(rowHash));
    if (drawer.some((row)=>!drawerHashes.has(rowHash(row)))) reject('Restore would remove recorded cash-drawer evidence. Use a newer snapshot.');
    for (const table of weightTicketBackupTables) {
      const saved = backup.tables[table];
      if (!Array.isArray(saved)) continue;
      const current = wireRows((await client.query(`SELECT * FROM "${table}"`)).rows);
      const hashes = new Set(saved.map(rowHash));
      if (current.some((row)=>!hashes.has(rowHash(row)))) reject(`Restore would lose or change saved ${table}. Weight tickets are kept.`);
    }
    for (const table of yardBinWeightBackupTables) {
      const saved = backup.tables[table];
      if (!Array.isArray(saved)) continue;
      const current = wireRows((await client.query(`SELECT * FROM "${table}"`)).rows);
      const hashes = new Set(saved.map(rowHash));
      if (current.some((row)=>!hashes.has(rowHash(row)))) reject(`Restore would lose or change saved ${table}. Yard bin weights are kept.`);
    }
    for (const table of materialBinBackupTables) {
      const saved = backup.tables[table];
      if (!Array.isArray(saved)) continue;
      const current = wireRows((await client.query(`SELECT * FROM "${table}"`)).rows);
      const hashes = new Set(saved.map(rowHash));
      if (current.some((row)=>!hashes.has(rowHash(row)))) reject(`Restore would lose or change saved ${table}. Material bin weights are kept.`);
    }
    // Users, learn guides, and uploads are restored by the supplemental pass so an
    // older snapshot can omit them and a user row can point at its approver.
    const handledBySupplemental = new Set(['users', 'learn_resources', 'media_uploads']);
    await restoreSupplementalTables(client, backup.tables, readBlob);
    for (const table of [...tablesToRestore.filter((table) => !handledBySupplemental.has(table)), ...weightTicketBackupTables.filter((table)=>Array.isArray(backup.tables[table])), ...yardBinWeightBackupTables.filter((table)=>Array.isArray(backup.tables[table])), ...materialBinBackupTables.filter((table)=>Array.isArray(backup.tables[table]))]) {
      const columns = (await client.query('SELECT column_name,data_type FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=$1',[table])).rows;
      const validColumns = new Set(columns.map((row)=>row.column_name));
      const columnTypes = new Map(columns.map((row)=>[row.column_name, row.data_type]));
      const jsonColumns = new Set(columns.filter((row)=>['json','jsonb'].includes(row.data_type)).map((row)=>row.column_name));
      for (const row of backup.tables[table]) {
        const keys=Object.keys(row);
        if (!keys.length || keys.some((key)=>!validColumns.has(key))) reject(`Invalid ${table} snapshot columns`);
        const values = [];
        for (const key of keys) {
          let cell = row[key];
          const dataType = String(columnTypes.get(key));
          if (dataType === 'bytea' && cell && typeof cell === 'object' && typeof (cell as {blob?: unknown}).blob === 'string') {
            if (!readBlob) reject('Backup photo reference cannot be read');
            cell = await readBlob((cell as {blob: string}).blob);
          }
          const decoded = decodeBackupCell(dataType, cell);
          values.push(jsonColumns.has(key) ? JSON.stringify(decoded) : decoded);
        }
        const conflictKey = mutableKeys[table];
        const conflict = conflictKey?`ON CONFLICT("${conflictKey}") DO UPDATE SET ${keys.filter((key)=>key!==conflictKey).map((key)=>`"${key}"=EXCLUDED."${key}"`).join(',')}`:'ON CONFLICT DO NOTHING';
        await client.query(`INSERT INTO "${table}" (${keys.map((key)=>`"${key}"`).join(',')}) VALUES(${keys.map((_,index)=>`$${index+1}`).join(',')}) ${conflict}`,values);
      }
    }
    const inconsistent = await client.query(`SELECT p.ticket_id FROM scrap_buying_payments p JOIN scrap_buying_tickets t ON t.ticket_id=p.ticket_id
      WHERE t.stage<>'PAID' OR t.document->'buying'->'payment'->>'id' IS DISTINCT FROM p.id::text OR COALESCE((t.document->'buying'->'payment'->>'amount')::numeric, (t.document->>'finalPayout')::numeric)<>p.amount`);
    if (inconsistent.rows.length) reject('Snapshot payment/ticket evidence is inconsistent; nothing was restored');
    for (const [key,value] of Object.entries(backup.state)) {
      if (!key.startsWith('mahaffeys_')) reject('Unexpected snapshot state key');
      let restored = value;
      if (key==='mahaffeys_tickets') {
        const canonical = (await client.query('SELECT ticket_id,document FROM scrap_buying_tickets')).rows;
        const ids = new Set(canonical.map((row)=>row.ticket_id));
        restored = [...(Array.isArray(value)?value:[]).filter((row)=>!ids.has(row.id)),...canonical.map((row)=>row.document)];
      } else if (key==='mahaffeys_cash_drawer') {
        const payments = (await client.query('SELECT drawer_entry_id,document FROM scrap_buying_payments WHERE drawer_entry_id IS NOT NULL')).rows;
        const ids = new Set(payments.map((row)=>row.drawer_entry_id));
        restored = [...(Array.isArray(value)?value:[]).filter((row)=>!ids.has(row.id)),...payments.map((row)=>row.document.drawerEntry)].sort((a,b)=>String(a.timestamp).localeCompare(String(b.timestamp)));
      }
      await putState(client,key,restored,userId);
    }
    return {restored:true,tableCount:canonicalBackupTables.length};
  });
}
