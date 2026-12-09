import { Delete } from "lucide-react";

const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "back"] as const;

export function PinPad({ value, onChange, label = "PIN" }: { value: string; onChange: (next: string) => void; label?: string }) {
  const press = (key: (typeof keys)[number]) => {
    if (key === "clear") onChange("");
    else if (key === "back") onChange(value.slice(0, -1));
    else onChange((value + key).slice(0, 6));
  };
  return (
    <div className="mx-auto w-full max-w-xs">
      <p className="mb-2 text-center text-xs font-bold uppercase tracking-widest text-slate-400">{label}</p>
      <p aria-live="polite" className="mb-3 min-h-10 text-center font-mono text-3xl tracking-[0.45em] text-white">
        {value ? "•".repeat(value.length) : <span className="text-slate-600">••••</span>}
      </p>
      <div className="grid grid-cols-3 gap-2">
        {keys.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => press(key)}
            className="flex h-16 items-center justify-center rounded-2xl border border-slate-700 bg-slate-900 text-2xl font-black text-white active:scale-95 active:bg-emerald-800"
            aria-label={key === "back" ? "Delete last digit" : key === "clear" ? "Clear PIN" : key}
          >
            {key === "back" ? <Delete className="h-6 w-6" /> : key === "clear" ? "C" : key}
          </button>
        ))}
      </div>
    </div>
  );
}
