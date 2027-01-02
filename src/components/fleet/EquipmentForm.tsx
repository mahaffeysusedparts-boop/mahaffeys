import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, Save, X } from "lucide-react";
import { storageService } from "@/services/storageService";
import { learnService } from "@/services/learnService";
import type { EquipmentItem, ServiceItem } from "@/types/scrap";
import { CERTIFICATION_TYPE_SEEDS } from "@/utils/certStatus";
import { DEFAULT_PREUSE_CHECKLIST, starterServiceItems } from "@/utils/serviceSchedule";
import { yardDate } from "@/utils/yardDates";

interface EquipmentFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingItem?: EquipmentItem | null;
  onSaved: () => void;
}

const CATEGORIES = ["Loader", "Forklift", "Tow Truck", "Crusher", "Other"];
const STATUSES = ["Active", "Down for service", "Retired"];

export function EquipmentForm({ open, onOpenChange, editingItem, onSaved }: EquipmentFormProps) {
  const isEdit = !!editingItem;
  const [formData, setFormData] = useState<Partial<EquipmentItem>>(editingItem ?? {});
  const guides = useQuery({ queryKey: ["learn-resources"], queryFn: () => learnService.list(), enabled: open, retry: false });
  useEffect(() => {
    if (!open) return;
    if (editingItem) setFormData(editingItem);
    else setFormData({
      meterLabel: "Hours",
      meterReading: 0,
      status: "Active",
      assetType: "Yard equipment",
      nextServiceDue: "",
      serviceItems: starterServiceItems(0, yardDate(new Date())),
      preUseChecklist: DEFAULT_PREUSE_CHECKLIST,
      learnResourceIds: [],
    });
  }, [open, editingItem]);

  const handleChange = (field: keyof EquipmentItem, value: unknown) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const updateService = (serviceId: string, patch: Partial<ServiceItem>) => {
    setFormData((prev) => ({ ...prev, serviceItems: (prev.serviceItems ?? []).map((service) => service.id === serviceId ? { ...service, ...patch } : service) }));
  };

  const handleSubmit = () => {
    if (!formData.name?.trim()) return;
    const item: EquipmentItem = {
      ...(editingItem ?? {}),
      id: editingItem?.id ?? `eq-${Date.now()}`,
      name: formData.name.trim(),
      assetType: formData.assetType || "Yard equipment",
      meterLabel: formData.meterLabel || "Hours",
      meterReading: Number(formData.meterReading) || 0,
      lastServiceDate: formData.lastServiceDate,
      nextServiceDue: formData.nextServiceDue || "",
      category: formData.category,
      make: formData.make,
      model: formData.model,
      year: formData.year,
      serialOrVin: formData.serialOrVin,
      plate: formData.plate,
      status: formData.status ?? "Active",
      serviceIntervalHours: formData.serviceIntervalHours,
      serviceIntervalDays: formData.serviceIntervalDays,
      notes: formData.notes,
      serviceItems: (formData.serviceItems ?? []).filter((service) => service.name.trim()),
      learnResourceIds: formData.learnResourceIds ?? [],
      signoffTypeId: formData.signoffTypeId || undefined,
      preUseChecklist: (formData.preUseChecklist ?? []).map((line) => line.trim()).filter(Boolean),
      failedPreUseCheck: editingItem?.failedPreUseCheck,
      failedPreUseSummary: editingItem?.failedPreUseSummary,
      downReason: editingItem?.downReason,
    };
    if (item.status !== "Down for service" && item.downReason === "pre_use_check") {
      item.failedPreUseCheck = false;
      item.failedPreUseSummary = undefined;
      item.downReason = undefined;
    }
    storageService.saveEquipment(item);
    onSaved();
    onOpenChange(false);
  };

  const handleReset = () => {
    setFormData(editingItem ?? {});
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit Equipment" : "Add Equipment"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <Label>Name *</Label>
            <Input
              value={formData.name || ""}
              onChange={(e) => handleChange("name", e.target.value)}
              placeholder="e.g., Loader #3"
            />
          </div>
          <div className="grid gap-2">
            <Label>Asset Type</Label>
            <Input
              value={formData.assetType || ""}
              onChange={(e) => handleChange("assetType", e.target.value)}
              placeholder="e.g., Hydraulic Loader"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label>Category</Label>
              <Select
                value={formData.category || ""}
                onValueChange={(v) => handleChange("category", v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>Status</Label>
              <Select
                value={formData.status || "Active"}
                onValueChange={(v) => handleChange("status", v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label>Make</Label>
              <Input
                value={formData.make || ""}
                onChange={(e) => handleChange("make", e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label>Model</Label>
              <Input
                value={formData.model || ""}
                onChange={(e) => handleChange("model", e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="grid gap-2">
              <Label>Year</Label>
              <Input
                type="number"
                value={formData.year || ""}
                onChange={(e) => handleChange("year", parseInt(e.target.value) || undefined)}
              />
            </div>
            <div className="grid gap-2">
              <Label>Serial / VIN</Label>
              <Input
                value={formData.serialOrVin || ""}
                onChange={(e) => handleChange("serialOrVin", e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label>Plate</Label>
              <Input
                value={formData.plate || ""}
                onChange={(e) => handleChange("plate", e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="grid gap-2">
              <Label>Meter Label</Label>
              <Input
                value={formData.meterLabel || "Hours"}
                onChange={(e) => handleChange("meterLabel", e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label>Hour meter</Label>
              <Input
                type="number"
                value={formData.meterReading || 0}
                onChange={(e) => handleChange("meterReading", Number(e.target.value) || 0)}
              />
            </div>
            <div className="grid gap-2">
              <Label>Last Service Date</Label>
              <Input
                type="date"
                value={formData.lastServiceDate?.slice(0, 10) || ""}
                onChange={(e) => handleChange("lastServiceDate", e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label>Service Interval (Days)</Label>
              <Input
                type="number"
                value={formData.serviceIntervalDays || ""}
                onChange={(e) => handleChange("serviceIntervalDays", parseInt(e.target.value) || undefined)}
              />
            </div>
            <div className="grid gap-2">
              <Label>Service Interval (Hours)</Label>
              <Input
                type="number"
                value={formData.serviceIntervalHours || ""}
                onChange={(e) => handleChange("serviceIntervalHours", parseInt(e.target.value) || undefined)}
              />
            </div>
          </div>
          <div className="grid gap-2">
            <Label>Operator sign-off required for the daily check</Label>
            <Select value={formData.signoffTypeId || "none"} onValueChange={(value) => handleChange("signoffTypeId", value === "none" ? "" : value)}>
              <SelectTrigger><SelectValue placeholder="No sign-off" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No sign-off</SelectItem>
                {CERTIFICATION_TYPE_SEEDS.filter((type) => type.kind === "machine_signoff").map((type) => (
                  <SelectItem key={type.id} value={type.id}>{type.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label>Service items</Label>
            <div className="space-y-2">
              {(formData.serviceItems ?? []).map((service) => (
                <div key={service.id} className="grid gap-2 rounded-lg border p-2">
                  <div className="grid grid-cols-4 gap-2">
                    <Input value={service.name} onChange={(event) => updateService(service.id, { name: event.target.value })} />
                    <Input type="number" min={0} placeholder="Hours" value={service.intervalHours ?? ""} onChange={(event) => updateService(service.id, { intervalHours: event.target.value === "" ? undefined : Number(event.target.value) })} />
                    <Input type="number" min={0} placeholder="Days" value={service.intervalDays ?? ""} onChange={(event) => updateService(service.id, { intervalDays: event.target.value === "" ? undefined : Number(event.target.value) })} />
                    <Button type="button" variant="outline" onClick={() => setFormData((prev) => ({ ...prev, serviceItems: (prev.serviceItems ?? []).filter((item) => item.id !== service.id) }))}>Remove</Button>
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={service.enabled !== false} onChange={(event) => updateService(service.id, { enabled: event.target.checked })} />
                    Enabled
                  </label>
                  <Input placeholder="Manual or source link" value={service.sourceUrl ?? ""} onChange={(event) => updateService(service.id, { sourceUrl: event.target.value })} />
                </div>
              ))}
              <Button type="button" variant="outline" onClick={() => setFormData((prev) => ({ ...prev, serviceItems: [...(prev.serviceItems ?? []), { id: `svc-${Date.now()}`, name: "Service", enabled: true, lastServiceUnknown: true }] }))}>Add service item</Button>
            </div>
          </div>
          <div className="grid gap-2">
            <Label>Pre-use checklist</Label>
            <Textarea rows={4} value={(formData.preUseChecklist ?? []).join("\n")} onChange={(event) => handleChange("preUseChecklist", event.target.value.split("\n").slice(0, 20))} />
          </div>
          {!!guides.data?.resources.length && (
            <div className="grid gap-2">
              <Label>Manuals in Learn</Label>
              {guides.data.resources.map((guide) => (
                <label key={guide.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={(formData.learnResourceIds ?? []).includes(guide.id)} onChange={(event) => {
                    const ids = new Set(formData.learnResourceIds ?? []);
                    if (event.target.checked) ids.add(guide.id); else ids.delete(guide.id);
                    handleChange("learnResourceIds", [...ids]);
                  }} />
                  {guide.title}
                </label>
              ))}
            </div>
          )}
          <div className="grid gap-2">
            <Label>Notes</Label>
            <Textarea
              value={formData.notes || ""}
              onChange={(e) => handleChange("notes", e.target.value)}
              rows={3}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            <X className="h-4 w-4 mr-2" />
            Cancel
          </Button>
          <Button variant="outline" onClick={handleReset}>
            Reset
          </Button>
          <Button onClick={handleSubmit}>
            <Save className="h-4 w-4 mr-2" />
            {isEdit ? "Update" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
