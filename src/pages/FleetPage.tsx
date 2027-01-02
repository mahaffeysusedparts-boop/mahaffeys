import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Navbar } from "@/components/layout/Navbar";
import { IncidentForm } from "@/components/team/IncidentForm";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Wrench, Hammer, AlertCircle } from "lucide-react";
import { FleetKPICards } from "@/components/fleet/FleetKPICards";
import { EquipmentTable } from "@/components/fleet/EquipmentTable";
import { MaintenanceLogTable } from "@/components/fleet/MaintenanceLogTable";
import { ToolTable } from "@/components/fleet/ToolTable";
import { ToolCheckoutTable } from "@/components/fleet/ToolCheckoutTable";
import { ToolCheckoutForm } from "@/components/fleet/ToolCheckoutForm";
import { getOverdueCheckouts, getOverdueEquipment } from "@/services/fleetService";
import { storageService } from "@/services/storageService";

export function FleetPage() {
  const [params] = useSearchParams();
  const linkedTab = params.get('tab');
  const [tab, setTab] = useState(linkedTab === 'tools' ? 'tools' : 'equipment');
  useEffect(() => { setTab(linkedTab === 'tools' ? 'tools' : 'equipment'); }, [linkedTab]);
  const [equipment, setEquipment] = useState(() => storageService.getEquipment());
  useEffect(() => storageService.subscribe("mahaffeys_equipment", () => setEquipment(storageService.getEquipment())), []);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const tools = storageService.getTools();
  const dueEquipment = getOverdueEquipment(7);
  const overdueEquipment = dueEquipment.filter((info) => info.isOverdue);
  const overdueCheckouts = getOverdueCheckouts();
  const failedChecks = equipment.filter((item) => item.failedPreUseCheck);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
    <Navbar />
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Wrench className="h-7 w-7" />
            Fleet & Tools
          </h1>
          <p className="text-slate-400">
            Equipment service schedules, maintenance history, and tool checkout tracking.
          </p>
        </div>
      </div>

      <FleetKPICards />

      {/* Alerts */}
      {failedChecks.length > 0 && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Failed pre-use check</AlertTitle>
          <AlertDescription>
            {failedChecks.map((item) => item.name).join(", ")} failed a daily check and {failedChecks.length === 1 ? "is" : "are"} flagged until a passing check is logged.
          </AlertDescription>
        </Alert>
      )}

      {overdueEquipment.length > 0 && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Service Overdue</AlertTitle>
          <AlertDescription>
            {overdueEquipment.length === 1 ? "1 piece of equipment is overdue for service." : `${overdueEquipment.length} pieces of equipment are overdue for service.`}
          </AlertDescription>
        </Alert>
      )}

      {overdueCheckouts.length > 0 && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Overdue Tool Checkouts</AlertTitle>
          <AlertDescription>
            {overdueCheckouts.length} tool{overdueCheckouts.length === 1 ? "" : "s"} are past their due date.
          </AlertDescription>
        </Alert>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="equipment" className="flex items-center gap-2">
            <Wrench className="h-4 w-4" />
            Equipment
          </TabsTrigger>
          <TabsTrigger value="maintenance" className="flex items-center gap-2">
            <Wrench className="h-4 w-4" />
            Maintenance
          </TabsTrigger>
          <TabsTrigger value="tools" className="flex items-center gap-2">
            <Hammer className="h-4 w-4" />
            Tools
          </TabsTrigger>
        </TabsList>

        <TabsContent value="equipment" className="space-y-4">
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setReportOpen(true)}>Report incident</Button>
            <Button onClick={() => setCheckoutOpen(true)}>
              <Hammer className="h-4 w-4 mr-2" />
              Checkout Tool
            </Button>
          </div>
          <EquipmentTable key={refreshKey} />
        </TabsContent>

        <TabsContent value="maintenance" className="space-y-4">
          <MaintenanceLogTable key={refreshKey} />
        </TabsContent>

        <TabsContent value="tools" className="space-y-4">
          <div className="flex justify-end">
            <Button onClick={() => setCheckoutOpen(true)}>
              <Hammer className="h-4 w-4 mr-2" />
              Checkout Tool
            </Button>
          </div>
          <ToolCheckoutTable onSaved={() => { setRefreshKey((k) => k + 1); }} />
          <ToolTable key={refreshKey} />
        </TabsContent>
      </Tabs>

      <ToolCheckoutForm
        open={checkoutOpen}
        onOpenChange={setCheckoutOpen}
        tools={tools}
        onSaved={() => { setRefreshKey((k) => k + 1); }}
      />
      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto bg-slate-950 text-slate-100">
          <DialogHeader><DialogTitle>Incident or near miss</DialogTitle></DialogHeader>
          <IncidentForm onSaved={() => setReportOpen(false)} />
        </DialogContent>
      </Dialog>
    </main>
    </div>
  );
}

export default FleetPage;