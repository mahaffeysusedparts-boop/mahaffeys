import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authService } from "@/services/authService";
import { PinPad } from "./PinPad";

export function MyPinDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [step, setStep] = useState<"enter" | "confirm">("enter");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) { setPassword(""); setPin(""); setAgain(""); setStep("enter"); }
  }, [open]);

  const save = async (next: string | null) => {
    if (!password) { toast.error("Enter your password first"); return; }
    if (next !== null && next !== pin) { toast.error("Those PINs do not match"); return; }
    setBusy(true);
    try {
      await authService.setMyPin(password, next);
      toast.success(next ? "PIN saved" : "PIN removed");
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the PIN");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!busy) onOpenChange(value); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl border-slate-700 bg-slate-950 text-white">
        <DialogHeader>
          <DialogTitle>My PIN</DialogTitle>
          <DialogDescription className="text-slate-300">Your password still works everywhere. The PIN is for the yard network. Enter your password so a PIN sign-in cannot change it.</DialogDescription>
        </DialogHeader>
        <div>
          <Label htmlFor="my-pin-password">Password</Label>
          <Input id="my-pin-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" className="mt-1 h-12 border-slate-700 bg-slate-900 text-base text-white" />
        </div>
        {step === "enter" ? <PinPad value={pin} onChange={setPin} label="New PIN" /> : <PinPad value={again} onChange={setAgain} label="Enter the PIN again" />}
        <div className="flex flex-col gap-2">
          {step === "enter" ? (
            <Button disabled={pin.length < 4} onClick={() => setStep("confirm")} className="h-12 bg-emerald-600 text-white hover:bg-emerald-500">Continue</Button>
          ) : (
            <Button disabled={busy || again.length < 4} onClick={() => void save(again)} className="h-12 bg-emerald-600 text-white hover:bg-emerald-500">{busy ? "Saving…" : "Save PIN"}</Button>
          )}
          <Button variant="outline" disabled={busy} onClick={() => void save(null)} className="h-12 border-slate-600 text-slate-100">Remove my PIN</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function StaffPinDialog({ open, onOpenChange, preset }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preset?: { id: string; fullName: string; hasPin?: boolean } | null;
}) {
  const [people, setPeople] = useState<{ id: string; fullName: string; username: string; hasPin: boolean }[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPin("");
    setSelectedId(preset?.id ?? "");
    if (preset?.id) return;
    void authService.pinRoster().then((result) => setPeople(result.users)).catch((error: unknown) => toast.error(error instanceof Error ? error.message : "Could not load people"));
  }, [open, preset?.id]);

  const selected = preset ?? people.find((person) => person.id === selectedId);
  const save = async (next: string | null) => {
    if (!selected) return;
    setBusy(true);
    try {
      await authService.setUserPin(selected.id, next);
      toast.success(next ? `PIN saved for ${selected.fullName}` : `PIN removed for ${selected.fullName}`);
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the PIN");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!busy) onOpenChange(value); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl border-slate-700 bg-slate-950 text-white">
        <DialogHeader>
          <DialogTitle>{selected ? `PIN for ${selected.fullName}` : "Set someone's PIN"}</DialogTitle>
          <DialogDescription className="text-slate-300">They can sign in with this PIN on the yard network. Their password does not change.</DialogDescription>
        </DialogHeader>
        {!preset && (
          <div className="max-h-40 space-y-2 overflow-y-auto">
            {people.map((person) => (
              <button key={person.id} type="button" onClick={() => { setSelectedId(person.id); setPin(""); }} className={`min-h-12 w-full rounded-xl border px-3 text-left ${selectedId === person.id ? "border-emerald-500 bg-emerald-950" : "border-slate-700"}`}>
                <span className="font-bold">{person.fullName}</span>
                <span className="ml-2 text-xs text-slate-400">{person.hasPin ? "PIN set" : "No PIN"}</span>
              </button>
            ))}
          </div>
        )}
        {selected && <PinPad value={pin} onChange={setPin} />}
        <div className="flex flex-col gap-2">
          <Button disabled={busy || !selected || pin.length < 4} onClick={() => void save(pin)} className="h-12 bg-emerald-600 text-white hover:bg-emerald-500">{busy ? "Saving…" : "Save PIN"}</Button>
          <Button variant="outline" disabled={busy || !selected} onClick={() => void save(null)} className="h-12 border-slate-600 text-slate-100">Remove PIN</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
