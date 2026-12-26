import { afterEach, describe, expect, it, vi } from "vitest";
import {
  WIX_SELL_YOUR_JUNK_CAR_FORM_ID,
  parseWixLeadPayload,
  readConfiguredWebhookSecret,
  webhookSecretsMatch,
} from "./wixLeadPayload";

const formId = WIX_SELL_YOUR_JUNK_CAR_FORM_ID;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Wix lead webhook payload", () => {
  it("reads the exact Sell Your Junk Car field keys from a nested Automations payload", () => {
    const parsed = parseWixLeadPayload({
      data: {
        formId,
        submissionId: "sub-exact",
        submissionTime: "2026-12-21T18:30:00.000Z",
        submissions: {
          name_1a2b: "Jane Doe",
          location_2b3c: "Lancaster, SC",
          vehicle_year_make_model_4a1c: "2004 Honda Civic",
          does_it_run_7b2d: "Yes",
          has_title_9c3e: "No",
          phone_number_5d4f: "(864) 555-0199",
          other_info_on_the_car_6e5f: "Needs a tow",
        },
      },
    });

    expect(parsed).toEqual({
      ok: true,
      lead: {
        sellerName: "Jane Doe",
        location: "Lancaster, SC",
        yearMakeModel: "2004 Honda Civic",
        runs: "Yes",
        hasTitle: "No",
        phone: "(864) 555-0199",
        otherInfo: "Needs a tow",
        externalSubmissionId: "sub-exact",
        submittedAt: "2026-12-21T18:30:00.000Z",
      },
    });
  });

  it("reads human-readable labels, including a flat JSON test body", () => {
    const parsed = parseWixLeadPayload({
      Name: "Pat Lee",
      Location: "Rock Hill",
      "Year, Make & Model": "1999 Chevy Silverado",
      "Does it run?": "No",
      "Do you have the title?": "Yes",
      "Phone Number": "8645550100",
      "Other Info on the Car": "No keys",
      submissionId: "sub-labels",
    });

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.lead).toMatchObject({
      sellerName: "Pat Lee",
      location: "Rock Hill",
      yearMakeModel: "1999 Chevy Silverado",
      runs: "No",
      hasTitle: "Yes",
      phone: "8645550100",
      otherInfo: "No keys",
      externalSubmissionId: "sub-labels",
    });
  });

  it("reads fieldValues arrays nested under payload and value wrappers", () => {
    const fromArray = parseWixLeadPayload({
      payload: {
        formId,
        id: "sub-array",
        createdDate: "2026-12-21T19:00:00.000Z",
        fieldValues: [
          { fieldKey: "vehicle_year_make_model_4a1c", label: "Year, Make & Model", value: "2012 Nissan Altima" },
          { fieldKey: "does_it_run_7b2d", label: "Does it run?", value: "Yes" },
          { fieldKey: "has_title_9c3e", label: "Do you have the title?", value: "Yes" },
          { fieldKey: "phone_number_5d4f", label: "Phone Number", value: "864-555-0110" },
        ],
      },
    });
    const fromWrapper = parseWixLeadPayload(JSON.stringify({
      submissions: {
        vehicle_year_make_model_4a1c: { value: "2015 Toyota Camry" },
        does_it_run_7b2d: { value: "Maybe" },
        has_title_9c3e: { value: "No" },
        phone_number_5d4f: { value: "8645550130" },
      },
      submissionId: "sub-wrapper",
    }));
    const fromNames = parseWixLeadPayload({
      payload: {
        data: {
          formName: "Sell Your Junk Car",
          submissionId: "sub-names",
          fields: [
            { fieldName: "Year, Make & Model", fieldValue: "2001 Ford Ranger" },
            { fieldName: "Does it run?", fieldValue: "Yes" },
            { fieldName: "Do you have the title?", fieldValue: "No" },
            { fieldName: "Phone Number", fieldValue: "8645550120" },
          ],
        },
      },
    });

    expect(fromArray.ok && fromArray.lead).toMatchObject({
      yearMakeModel: "2012 Nissan Altima",
      runs: "Yes",
      hasTitle: "Yes",
      phone: "864-555-0110",
      externalSubmissionId: "sub-array",
      submittedAt: "2026-12-21T19:00:00.000Z",
    });
    expect(fromWrapper.ok && fromWrapper.lead).toMatchObject({
      yearMakeModel: "2015 Toyota Camry",
      runs: "Unknown",
      hasTitle: "No",
      phone: "8645550130",
      externalSubmissionId: "sub-wrapper",
    });
    expect(fromNames.ok && fromNames.lead).toMatchObject({
      yearMakeModel: "2001 Ford Ranger",
      runs: "Yes",
      hasTitle: "No",
      phone: "8645550120",
      externalSubmissionId: "sub-names",
    });
  });

  it("prefers the form phone over a nested contact phone and keeps the submission id", () => {
    const parsed = parseWixLeadPayload({
      data: {
        formId,
        id: "sub-contact",
        contact: { phones: [{ phone: "1112223333" }] },
        submissions: {
          vehicle_year_make_model_4a1c: "2008 Ford F-150",
          does_it_run_7b2d: "Yes",
          has_title_9c3e: "Yes",
          phone_number_5d4f: "8645550140",
        },
      },
    });

    expect(parsed.ok && parsed.lead.phone).toBe("8645550140");
    expect(parsed.ok && parsed.lead.externalSubmissionId).toBe("sub-contact");
  });

  it("rejects a different form and a body that is missing the vehicle or phone", () => {
    expect(parseWixLeadPayload({
      formId: "00000000-0000-0000-0000-000000000000",
      submissions: { vehicle_year_make_model_4a1c: "2004 Honda Civic", phone_number_5d4f: "8645550199" },
    })).toMatchObject({ ok: false, error: "This submission is for a different form" });
    expect(parseWixLeadPayload({ phone: "8645550199" })).toMatchObject({ ok: false, error: "Year, make, and model is required" });
    expect(parseWixLeadPayload({ yearMakeModel: "2004 Honda Civic" })).toMatchObject({ ok: false, error: "Phone number is required" });
    expect(parseWixLeadPayload("not json")).toMatchObject({ ok: false, error: "Webhook body must be JSON" });
  });

  it("leaves the submission id empty when Wix does not send one", () => {
    const parsed = parseWixLeadPayload({
      yearMakeModel: "2004 Honda Civic",
      runs: "Yes",
      hasTitle: "No",
      phone: "8645550199",
    });
    expect(parsed.ok && parsed.lead.externalSubmissionId).toBeNull();
  });

  it("compares the webhook secret without throwing when the lengths differ", () => {
    expect(webhookSecretsMatch("yard-secret", "yard-secret")).toBe(true);
    expect(webhookSecretsMatch("short", "much-longer-secret")).toBe(false);
    expect(webhookSecretsMatch("yard-secret", "Yard-secret")).toBe(false);
    vi.stubEnv("WIX_LEADS_WEBHOOK_SECRET", "  yard-secret  ");
    expect(readConfiguredWebhookSecret()).toBe("yard-secret");
    vi.stubEnv("CAR_LEADS_WEBHOOK_SECRET", "  car-secret  ");
    expect(readConfiguredWebhookSecret()).toBe("car-secret");
    vi.stubEnv("CAR_LEADS_WEBHOOK_SECRET", "");
    vi.stubEnv("WIX_LEADS_WEBHOOK_SECRET", "   ");
    expect(readConfiguredWebhookSecret()).toBeNull();
    vi.stubEnv("WIX_LEADS_WEBHOOK_SECRET", "");
    expect(readConfiguredWebhookSecret()).toBeNull();
  });
});
