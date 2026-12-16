import { expect, it } from "vitest";
import { paidTicket } from "./paidTickets";
import { previousReportWindow } from "./reportWindow";
import { yardDate, yardDayStart } from "./yardDates";

it("counts a payout on the day it was paid, including a voided payout and a car purchase", () => {
  expect(paidTicket({
    status: "COMPLETED",
    createdAt: "2026-01-01T15:00:00.000Z",
    finalPayout: 80,
    buying: { stage: "FINALIZED" },
  })).toBeNull();
  expect(paidTicket({
    status: "VOIDED",
    createdAt: "2026-01-01T15:00:00.000Z",
    finalPayout: 40,
    buying: { stage: "VOIDED", payment: { paidAt: "2026-01-02T18:00:00.000Z", method: "Cash" } },
  })).toMatchObject({ amount: 40, at: "2026-01-02T18:00:00.000Z", method: "Cash", voided: true });
  expect(paidTicket({
    status: "PENDING",
    ticketType: "CAR_SALVAGE",
    createdAt: "2026-01-03T15:00:00.000Z",
    finalPayout: 250,
    payoutMethod: "Check",
  })).toMatchObject({ amount: 250, at: "2026-01-03T15:00:00.000Z", method: "Check", voided: false });
  expect(paidTicket({
    status: "VOIDED",
    ticketType: "CAR_SALVAGE",
    createdAt: "2026-01-03T15:00:00.000Z",
    finalPayout: 250,
  })).toBeNull();
});

it("compares year to date with the same dates last year", () => {
  const previous = previousReportWindow("365", new Date("2026-03-02T16:00:00.000Z"));
  expect(yardDate(new Date(previous.start))).toBe("2025-01-01");
  expect(yardDate(new Date(previous.end - 1))).toBe("2025-03-02");
  expect(previous.end).toBe(yardDayStart("2025-03-03"));
  const leap = previousReportWindow("365", new Date("2028-02-29T17:00:00.000Z"));
  expect(yardDate(new Date(leap.end - 1))).toBe("2027-02-28");
});
