import type { EquipmentItem, ServiceItem } from "@/types/scrap";
import { DEFAULT_PREUSE_CHECKLIST } from "@/utils/serviceSchedule";

export type YardMachineKind = "bobcat" | "track_hoe" | "front_end_loader";

export const BOBCAT_SCHEDULE_SOURCE = "https://res.cloudinary.com/doosan-bobcat/image/upload/v1650573392/bobcat-assets/na-approved/products/loaders/compact-track-loaders/service-schedules/ss-ctl-mf-exmf-t4-b-0118.pdf";
export const DEERE_2022_CHART = "https://en.john-deere.autoclub.eu/manual_download.php?id=2057";
export const DEERE_EARLIER_MANUAL = "https://machinecatalogic.com/john-deere-350glc-excavator-operators-manual-omt289050/";
export const DEERE_DEF_SOURCE = "https://pdf.heydownloads.com/file/pdf-operator-manual-john-deere-350g-lc-excavator.pdf";
export const CAT_250_SOURCE = "https://avsmanual.com/i.caterpillar/636884-every-250-service-it18-it18b-it28-and-it28b-integrated-toolcarriers/";
export const CAT_100_SOURCE = "https://avsmanual.com/i.caterpillar/636874-every-100-service-it18-it18b-it28-and-it28b-integrated-toolcarriers/";
export const CAT_500_SOURCE = "https://avsmanual.com/i.caterpillar/636889-every-500-service-it18-it18b-it28-and-it28b-integrated-toolcarriers/";
export const CAT_2000_SOURCE = "https://avsmanual.com/i.caterpillar/636899-every-2000-service-it18-it18b-it28-and-it28b-integrated-toolcarriers/";
export const CAT_WHEN_REQUIRED = "https://avsmanual.com/i.caterpillar/636859-when-required-it18-it18b-it28-and-it28b-integrated-toolcarriers/";
export const CAT_RECOMMENDATIONS = "https://avsmanual.com/i.caterpillar/636834-maintenance-recommendations-it18-it18b-it28-and-it28b-integrated-toolcarriers/";
export const CAT_IT28_UNOFFICIAL = "https://www.heavyparts.ai/models/caterpillar/it28";

export const MACHINE_LEARN_LINKS: Array<{ id: string; kind: YardMachineKind; title: string; url: string; summary: string }> = [
  {
    id: "8f3c1a20-6b4e-4d91-9c2a-1f7e5b8a0101",
    kind: "bobcat",
    title: "Bobcat T595 operation and maintenance manual",
    url: "https://shop.bobcat.com/t595-loader-operation-and-maintenance-digital-manual-7418334enuspdf",
    summary: "Official Bobcat T595 operation and maintenance manual.",
  },
  {
    id: "8f3c1a20-6b4e-4d91-9c2a-1f7e5b8a0102",
    kind: "bobcat",
    title: "Bobcat loader service schedules",
    url: "https://www.bobcat.com/na/en/parts-service/service/service-schedules/loaders",
    summary: "Bobcat loader service schedule index. Confirm the serial prefix before relying on an interval.",
  },
  {
    id: "8f3c1a20-6b4e-4d91-9c2a-1f7e5b8a0103",
    kind: "track_hoe",
    title: "John Deere technical publications",
    url: "https://techpubs.deere.com",
    summary: "John Deere manuals, including the 350G LC.",
  },
  {
    id: "8f3c1a20-6b4e-4d91-9c2a-1f7e5b8a0104",
    kind: "front_end_loader",
    title: "Cat IT28B manuals and resources",
    url: "https://parts.cat.com/en/catcorp/equipment/integrated-toolcarrier/IT28B-16/manuals-and-resources",
    summary: "Caterpillar IT28B manuals. Confirm intervals against the serial-number manual.",
  },
];

function item(partial: ServiceItem): ServiceItem {
  return {
    enabled: true,
    lastServiceUnknown: true,
    ...partial,
  };
}

export const BOBCAT_STARTER_SCHEDULE: ServiceItem[] = [
  item({ id: "bobcat-grease-10", name: "Grease lift arms, links, cylinders, Bob-Tach, and pivot pins; clean cooling package", intervalHours: 10, enabled: false, sourceUrl: BOBCAT_SCHEDULE_SOURCE, sourceNote: "Daily / every 10 hours. Stays on the pre-start checklist." }),
  item({ id: "bobcat-air-check-10", name: "Air filter: check display", intervalHours: 10, enabled: false, sourceUrl: BOBCAT_SCHEDULE_SOURCE, sourceNote: "Check every 10 hours; service when indicated. Stays on the pre-start checklist." }),
  item({ id: "bobcat-tracks-50", name: "Check tracks, sprocket bolts, hoses, and controls", intervalHours: 50, sourceUrl: BOBCAT_SCHEDULE_SOURCE }),
  item({ id: "bobcat-battery-100", name: "Battery cables", intervalHours: 100, sourceUrl: BOBCAT_SCHEDULE_SOURCE }),
  item({ id: "bobcat-oil-100", name: "Engine oil and filter", intervalHours: 100, intervalDays: 365, sourceUrl: BOBCAT_SCHEDULE_SOURCE, sourceNote: "Severe-condition interval of 100 hours. Normal interval is 500 hours or 12 months." }),
  item({ id: "bobcat-belts-250", name: "Check belts", intervalHours: 250, intervalDays: 365, sourceUrl: BOBCAT_SCHEDULE_SOURCE }),
  item({ id: "bobcat-fuel-500", name: "Replace fuel filter, hydraulic charge filter and breather cap; replace drive motor fluid", intervalHours: 500, intervalDays: 365, sourceUrl: BOBCAT_SCHEDULE_SOURCE }),
  item({ id: "bobcat-hydraulic-1000", name: "Replace hydraulic/hydrostatic filter and hydraulic fluid; adjust engine valves", intervalHours: 1000, intervalDays: 365, sourceUrl: BOBCAT_SCHEDULE_SOURCE }),
  item({ id: "bobcat-coolant-1500", name: "Replace coolant", intervalHours: 1500, intervalDays: 730, sourceUrl: BOBCAT_SCHEDULE_SOURCE }),
];

export const DEERE_STARTER_SCHEDULE: ServiceItem[] = [
  item({ id: "deere-daily-10", name: "Check engine oil, coolant, and hydraulic oil; grease hydraulic coupler if equipped", intervalHours: 10, intervalDays: 1, enabled: false, sourceUrl: DEERE_2022_CHART, sourceNote: "Daily / every 10 hours. Stays on the pre-start checklist." }),
  item({ id: "deere-fuel-water-50", name: "Drain water from fuel tank and fuel/water separators", intervalHours: 50, intervalDays: 7, sourceUrl: DEERE_2022_CHART }),
  item({ id: "deere-tool-pivots", name: "Grease working tool pivots", intervalHours: 50, intervalDays: 7, enabled: false, sourceUrl: DEERE_2022_CHART, sourceNote: "Uncertain: 50 hours or weekly in the later chart, 100 hours in the earlier manual." }),
  item({ id: "deere-front-pins", name: "Grease front-end pin joints", intervalHours: 250, enabled: false, sourceUrl: DEERE_2022_CHART, sourceNote: "Uncertain: 250 hours in the later chart, 500 hours in the earlier manual." }),
  item({ id: "deere-gear-250", name: "Check gear case oil and drain water from hydraulic tank; take engine oil sample", intervalHours: 250, sourceUrl: DEERE_2022_CHART }),
  item({ id: "deere-oil-500", name: "Engine oil and filter", intervalHours: 500, sourceUrl: DEERE_2022_CHART, sourceNote: "Exact yearly limit not confirmed." }),
  item({ id: "deere-fuel-swing-500", name: "Replace primary and final fuel filters; grease swing bearing", intervalHours: 500, sourceUrl: DEERE_2022_CHART }),
  item({ id: "deere-filters-1000", name: "Replace hydraulic tank filter, pilot filter, and air cleaner elements; replace swing gear case oil; check coolant", intervalHours: 1000, sourceUrl: DEERE_EARLIER_MANUAL }),
  item({ id: "deere-travel-2000", name: "Replace travel gear case oil; check valve lash", intervalHours: 2000, sourceUrl: DEERE_EARLIER_MANUAL }),
  item({ id: "deere-def-4000", name: "Replace DEF tank breather filter", intervalHours: 4000, sourceUrl: DEERE_DEF_SOURCE }),
  item({ id: "deere-hydraulic-oil-5000", name: "Replace hydraulic oil and tank vent filter", intervalHours: 5000, sourceUrl: DEERE_EARLIER_MANUAL }),
  item({ id: "deere-coolant-6000", name: "Drain cooling system", intervalHours: 6000, enabled: false, sourceUrl: DEERE_EARLIER_MANUAL, sourceNote: "Uncertain: coolant may also have a time limit depending on the type used." }),
];

export const CAT_STARTER_SCHEDULE: ServiceItem[] = [
  item({ id: "cat-oil-250", name: "Engine oil and filter", intervalHours: 250, intervalDays: 30, sourceUrl: CAT_250_SOURCE }),
  item({ id: "cat-conditioner-250", name: "Add coolant conditioner", intervalHours: 250, sourceUrl: CAT_250_SOURCE }),
  item({ id: "cat-grease", name: "Greasing", enabled: false, sourceUrl: CAT_100_SOURCE, sourceNote: "Uncertain for each point. Daily and weekly grease stays on the pre-start checklist." }),
  item({ id: "cat-air", name: "Air filter", enabled: false, sourceUrl: CAT_WHEN_REQUIRED, sourceNote: "Service when the indicator turns red." }),
  item({ id: "cat-hydraulic-filters-500", name: "Replace both hydraulic filter elements", intervalHours: 500, intervalDays: 90, sourceUrl: CAT_500_SOURCE }),
  item({ id: "cat-coolant-2000", name: "Drain and replace coolant", intervalHours: 2000, intervalDays: 365, sourceUrl: CAT_RECOMMENDATIONS, sourceNote: "Standard coolant. Conditioner can extend this." }),
  item({ id: "cat-fuel-filters", name: "Fuel filters", intervalHours: 250, enabled: false, sourceUrl: CAT_IT28_UNOFFICIAL, sourceNote: "Uncertain. Unofficial base IT28 page says every 250 hours." }),
  item({ id: "cat-hydraulic-oil", name: "Hydraulic oil", intervalHours: 2000, intervalDays: 365, enabled: false, sourceUrl: CAT_2000_SOURCE, sourceNote: "Uncertain. The excerpt does not clearly name the oil." }),
  item({ id: "cat-transmission", name: "Transmission oil, differentials, and final drives", intervalHours: 1000, enabled: false, sourceUrl: CAT_IT28_UNOFFICIAL, sourceNote: "Uncertain. Unofficial IT28 page says every 1,000 hours." }),
];

export const MACHINE_PREUSE_CHECKLISTS: Record<YardMachineKind, string[]> = {
  bobcat: [
    ...DEFAULT_PREUSE_CHECKLIST,
    "Grease lift arms, links, cylinders, Bob-Tach, and pivot pins",
    "Clean cooling package",
    "Air filter display",
  ],
  track_hoe: [
    ...DEFAULT_PREUSE_CHECKLIST,
    "Engine oil, coolant, and hydraulic oil",
    "Grease hydraulic coupler if equipped",
  ],
  front_end_loader: [
    ...DEFAULT_PREUSE_CHECKLIST,
    "Engine oil and coolant",
    "Air filter indicator",
    "Grease fittings",
  ],
};

export function yardMachineKind(machine: Pick<EquipmentItem, "name" | "make" | "model" | "signoffTypeId" | "assetType">): YardMachineKind | null {
  if (machine.signoffTypeId === "bobcat") return "bobcat";
  if (machine.signoffTypeId === "track_hoe") return "track_hoe";
  if (machine.signoffTypeId === "front_end_loader") return "front_end_loader";
  const hay = `${machine.name} ${machine.make ?? ""} ${machine.model ?? ""} ${machine.assetType ?? ""}`.toLowerCase();
  if (/\bbobcat\b|\bt595\b/.test(hay)) return "bobcat";
  if (/track hoe|350g|excavator/.test(hay)) return "track_hoe";
  if (/front end loader|it28|cat loader/.test(hay)) return "front_end_loader";
  return null;
}

export function starterScheduleFor(kind: YardMachineKind): ServiceItem[] {
  if (kind === "bobcat") return BOBCAT_STARTER_SCHEDULE.map((entry) => ({ ...entry }));
  if (kind === "track_hoe") return DEERE_STARTER_SCHEDULE.map((entry) => ({ ...entry }));
  return CAT_STARTER_SCHEDULE.map((entry) => ({ ...entry }));
}

function looksLikeGenericStarter(items: ServiceItem[] | undefined): boolean {
  if (!items?.length) return true;
  const names = new Set(["Oil & filter", "Grease", "Air filter", "Hydraulic", "Fuel filter", "Tracks / tires"]);
  return items.every((entry) => names.has(entry.name) && !entry.intervalHours && !entry.intervalDays);
}

function checklistIsDefault(lines: string[] | undefined): boolean {
  if (!lines?.length) return true;
  return lines.length === DEFAULT_PREUSE_CHECKLIST.length && lines.every((line, index) => line === DEFAULT_PREUSE_CHECKLIST[index]);
}

/** Adds the starter schedule once. Existing hours, history, and custom items stay. */
export function applyStarterSchedule(machine: EquipmentItem): EquipmentItem {
  if (machine.scheduleSeeded) return machine;
  const kind = yardMachineKind(machine);
  if (!kind) return machine;
  const starter = starterScheduleFor(kind);
  const existing = machine.serviceItems ?? [];
  const keepCustom = looksLikeGenericStarter(existing) ? [] : existing.filter((entry) => !starter.some((seed) => seed.id === entry.id));
  const merged = [...starter, ...keepCustom];
  const learnIds = new Set(machine.learnResourceIds ?? []);
  for (const link of MACHINE_LEARN_LINKS.filter((entry) => entry.kind === kind)) learnIds.add(link.id);
  return {
    ...machine,
    serviceItems: merged,
    scheduleSeeded: true,
    signoffTypeId: machine.signoffTypeId || kind,
    preUseChecklist: checklistIsDefault(machine.preUseChecklist) ? MACHINE_PREUSE_CHECKLISTS[kind] : machine.preUseChecklist,
    learnResourceIds: [...learnIds],
  };
}

export function applyStarterSchedules(equipment: EquipmentItem[]): { equipment: EquipmentItem[]; changed: boolean } {
  let changed = false;
  const next = equipment.map((machine) => {
    const seeded = applyStarterSchedule(machine);
    if (seeded !== machine) changed = true;
    return seeded;
  });
  return { equipment: next, changed };
}
