import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authService } from "@/services/authService";
import { PinPad } from "./PinPad";

export function PinSignIn({ onSubmit, onCancel, busy }: {
  onSubmit: (username: string, pin: string) => void;
  onCancel: () => void;
  busy: boolean;
}) {
  const [people, setPeople] = useState<{ fullName: string; username: string }[]>([]);
  const [loadError, setLoadError] = useState("");
  const [filter, setFilter] = useState("");
  const [username, setUsername] = useState("");
  const [typedName, setTypedName] = useState(false);
  const [pin, setPin] = useState("");

  useEffect(() => {
    let active = true;
    void authService.pinDirectory()
      .then((result) => { if (active) setPeople(result.users); })
      .catch((error: unknown) => { if (active) setLoadError(error instanceof Error ? error.message : "Could not load names"); });
    return () => { active = false; };
  }, []);

  const shown = people.filter((person) => `${person.fullName} ${person.username}`.toLowerCase().includes(filter.trim().toLowerCase()));
  const selected = people.find((person) => person.username === username);

  return (
    <div className="space-y-4 border-t border-slate-800 pt-4">
      <p className="text-sm text-slate-300">Tap your name, then your PIN. This only works on the yard Wi-Fi.</p>
      {loadError && <p role="alert" className="text-sm text-amber-200">{loadError}</p>}
      {!typedName && (
        <>
          <Input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Find your name" aria-label="Find your name" className="h-12 border-slate-700 bg-slate-950 text-base text-white" />
          <div className="max-h-52 space-y-2 overflow-y-auto">
            {shown.map((person) => (
              <button
                key={person.username}
                type="button"
                onClick={() => { setUsername(person.username); setPin(""); }}
                className={`min-h-12 w-full rounded-xl border px-3 text-left text-base font-bold ${username === person.username ? "border-emerald-500 bg-emerald-950 text-white" : "border-slate-700 bg-slate-950 text-slate-100"}`}
              >
                {person.fullName}
                <span className="mt-0.5 block text-xs font-normal text-slate-400">@{person.username}</span>
              </button>
            ))}
            {!loadError && people.length === 0 && <p className="text-sm text-slate-400">Nobody has a PIN yet. Sign in with a password, then set one from your account menu.</p>}
            {!loadError && people.length > 0 && shown.length === 0 && <p className="text-sm text-slate-400">No name matches that.</p>}
          </div>
          <button type="button" onClick={() => { setTypedName(true); setUsername(""); }} className="text-sm font-semibold text-emerald-300 underline">Type a username instead</button>
        </>
      )}
      {typedName && (
        <div>
          <label className="text-xs text-slate-300" htmlFor="pin-username">Username</label>
          <Input id="pin-username" value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" className="mt-1 h-12 border-slate-700 bg-slate-950 text-base text-white" />
          <button type="button" onClick={() => setTypedName(false)} className="mt-2 text-sm font-semibold text-emerald-300 underline">Pick from the list</button>
        </div>
      )}
      {(selected || typedName) && <PinPad value={pin} onChange={setPin} label={selected ? selected.fullName : "PIN"} />}
      <Button type="button" disabled={busy || !username.trim() || pin.length < 4} onClick={() => onSubmit(username.trim(), pin)} className="h-14 w-full rounded-xl bg-emerald-600 text-base font-extrabold text-white hover:bg-emerald-500">
        {busy ? "Signing in…" : "Sign in with PIN"}
      </Button>
      <Button type="button" variant="ghost" onClick={onCancel} className="h-12 w-full text-slate-300 hover:bg-slate-800 hover:text-white">Use password instead</Button>
    </div>
  );
}
