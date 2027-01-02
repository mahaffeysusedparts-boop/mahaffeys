import { describe, expect, it } from "vitest";
import { stateWriteDenial } from "./stateAccess";

describe("shared state role check", () => {
  it("lets only an administrator change prices", () => {
    expect(stateWriteDenial("admin", "mahaffeys_settings")).toBeNull();
    expect(stateWriteDenial("admin", "mahaffeys_metals")).toBeNull();
    expect(stateWriteDenial("admin", "mahaffeys_cat_codes")).toBeNull();
    expect(stateWriteDenial("yard_manager", "mahaffeys_metals")).toMatch(/administrator/);
    expect(stateWriteDenial("yard_manager", "mahaffeys_car_rates")).toMatch(/administrator/);
    expect(stateWriteDenial("yard_manager", "mahaffeys_cat_codes")).toMatch(/administrator/);
    expect(stateWriteDenial("yard_manager", "mahaffeys_settings")).toBeNull();
    expect(stateWriteDenial("scale_operator", "mahaffeys_metals")).toMatch(/administrator/);
    expect(stateWriteDenial("yard_employee", "mahaffeys_settings")).toMatch(/cannot change/);
    expect(stateWriteDenial("yard_employee", "mahaffeys_cash_drawer")).toMatch(/cannot change/);
  });

  it("keeps scale operators on the desk and yard employees on the fleet and team board", () => {
    expect(stateWriteDenial("scale_operator", "mahaffeys_tickets")).toBeNull();
    expect(stateWriteDenial("scale_operator", "mahaffeys_scale_events")).toBeNull();
    expect(stateWriteDenial("scale_operator", "mahaffeys_scale_journal_epoch")).toBeNull();
    expect(stateWriteDenial("scale_operator", "mahaffeys_equipment")).toMatch(/administrator/);
    expect(stateWriteDenial("yard_employee", "mahaffeys_equipment")).toMatch(/administrator/);
    expect(stateWriteDenial("yard_manager", "mahaffeys_equipment")).toMatch(/administrator/);
    expect(stateWriteDenial("yard_manager", "mahaffeys_maintenance_logs")).toMatch(/administrator/);
    expect(stateWriteDenial("admin", "mahaffeys_equipment")).toBeNull();
    expect(stateWriteDenial("yard_employee", "mahaffeys_timeclock")).toBeNull();
    expect(stateWriteDenial("yard_employee", "mahaffeys_tasks")).toBeNull();
    expect(stateWriteDenial("guest", "mahaffeys_tasks")).toMatch(/cannot change/);
  });
});
