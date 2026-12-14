import { describe, expect, it } from "vitest";
import { stateWriteDenial } from "./stateAccess";

describe("shared state role check", () => {
  it("lets managers write prices and refuses everyone else", () => {
    expect(stateWriteDenial("admin", "mahaffeys_settings")).toBeNull();
    expect(stateWriteDenial("yard_manager", "mahaffeys_metals")).toBeNull();
    expect(stateWriteDenial("scale_operator", "mahaffeys_metals")).toMatch(/cannot change/);
    expect(stateWriteDenial("yard_employee", "mahaffeys_settings")).toMatch(/cannot change/);
    expect(stateWriteDenial("yard_employee", "mahaffeys_cash_drawer")).toMatch(/cannot change/);
  });

  it("keeps scale operators on the desk and yard employees on the fleet and team board", () => {
    expect(stateWriteDenial("scale_operator", "mahaffeys_tickets")).toBeNull();
    expect(stateWriteDenial("scale_operator", "mahaffeys_scale_events")).toBeNull();
    expect(stateWriteDenial("scale_operator", "mahaffeys_scale_journal_epoch")).toBeNull();
    expect(stateWriteDenial("scale_operator", "mahaffeys_equipment")).toMatch(/cannot change/);
    expect(stateWriteDenial("yard_employee", "mahaffeys_equipment")).toBeNull();
    expect(stateWriteDenial("yard_employee", "mahaffeys_timeclock")).toBeNull();
    expect(stateWriteDenial("yard_employee", "mahaffeys_tasks")).toBeNull();
    expect(stateWriteDenial("guest", "mahaffeys_tasks")).toMatch(/cannot change/);
  });
});
