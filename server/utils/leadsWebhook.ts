import { assertBodySize, createError, getQuery, getRequestHeaders, readBody } from "nitro/h3";
import type { H3Event } from "nitro/h3";
import { recordAudit } from "./audit";
import { insertLead, type LeadWrite } from "./leads";
import { parseWixLeadPayload, readConfiguredWebhookSecret, webhookSecretsMatch } from "./wixLeadPayload";
import { queueCarLead } from "./gaAnalytics";

export async function handleCarLeadsWebhook(event: H3Event) {
  await assertBodySize(event, 256 * 1024);
  const expected = readConfiguredWebhookSecret();
  if (!expected) throw createError({ statusCode: 503, statusMessage: "Leads webhook is not configured" });
  const headers = getRequestHeaders(event) as Record<string, string | string[] | undefined>;
  const provided = providedSecrets(headers, getQuery(event).secret);
  if (provided.length === 0 || provided.some((secret) => secret.length > 512) || !provided.some((secret) => webhookSecretsMatch(secret, expected))) {
    throw createError({ statusCode: 401, statusMessage: "Unauthorized" });
  }

  const parsed = parseWixLeadPayload(await readBody(event));
  if (!parsed.ok) throw createError({ statusCode: 400, statusMessage: parsed.error });

  const submittedAt = parsed.lead.submittedAt ? new Date(parsed.lead.submittedAt) : new Date();
  const write: LeadWrite = {
    sellerName: parsed.lead.sellerName,
    location: parsed.lead.location,
    yearMakeModel: parsed.lead.yearMakeModel,
    runs: parsed.lead.runs,
    hasTitle: parsed.lead.hasTitle,
    phone: parsed.lead.phone,
    otherInfo: parsed.lead.otherInfo,
    status: "NEW",
    quotedAmount: null,
    notes: null,
    source: "Wix Form",
    externalSubmissionId: parsed.lead.externalSubmissionId,
    submittedAt,
  };
  const { lead, duplicate } = await insertLead(write);
  if (!duplicate) {
    await recordAudit({
      userName: "Wix Form",
      action: "lead.webhook",
      entity: "lead",
      entityId: lead.id,
      detail: { yearMakeModel: lead.yearMakeModel, source: lead.source, sellerName: lead.sellerName },
    });
    queueCarLead(lead);
  }
  return { ok: true, duplicate, lead };
}

function providedSecrets(headers: Record<string, string | string[] | undefined>, querySecret: unknown) {
  const secrets: string[] = [];
  const header = firstHeader(headers["x-webhook-secret"]);
  if (header) secrets.push(header);
  const authorization = firstHeader(headers.authorization);
  const bearer = authorization?.match(/^Bearer\s+(\S+)\s*$/i)?.[1];
  if (bearer) secrets.push(bearer);
  const query = Array.isArray(querySecret) ? querySecret[0] : querySecret;
  if (typeof query === "string" && query.trim()) secrets.push(query.trim());
  return secrets;
}

function firstHeader(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim();
  return trimmed || undefined;
}
