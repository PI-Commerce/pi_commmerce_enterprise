import { Plus } from "lucide-react";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  useSelectedBm, useSelectedWaba, useSelectedPhone,
  useAllBms, useWabasForBm,
  selectBm, selectWaba, selectPhoneNumber,
} from "@/lib/waba-store";

/**
 * BM + WABA + phone number picker strip. Writes to the shared workspace
 * session store, so every WABA-scoped surface inherits the selection.
 * `onAdd` wires the "+ Add" affordances to Embedded Signup; surfaces without
 * that entry point (e.g. Templates) omit it and get selectors only.
 */
export function WorkspaceSelectorStrip({ onAdd }: { onAdd?: () => void }) {
  const bms = useAllBms();
  const selectedBm = useSelectedBm();
  const selectedWaba = useSelectedWaba();
  const selectedPhone = useSelectedPhone();
  const bmWabas = useWabasForBm(selectedBm?.id ?? "");
  if (!selectedBm || !selectedWaba || !selectedPhone) return null;

  return (
    <div className="mt-4 flex flex-wrap items-end gap-3">
      <SelectorField
        label="Business Manager"
        addLabel="Add BM"
        onAdd={onAdd}
        minWidth={220}
      >
        <Select value={selectedBm.id} onValueChange={(v) => selectBm(v)}>
          <SelectTrigger className="h-9 text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {bms.map((b) => (
              <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </SelectorField>

      <SelectorField
        label="WhatsApp Business Account"
        addLabel="Add WABA"
        onAdd={onAdd}
        minWidth={240}
      >
        <Select value={selectedWaba.id} onValueChange={(v) => selectWaba(v)}>
          <SelectTrigger className="h-9 text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {bmWabas.map((w) => (
              <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </SelectorField>

      <SelectorField
        label="Phone number"
        addLabel="Add number"
        onAdd={onAdd}
        minWidth={240}
      >
        <Select
          value={selectedPhone.id}
          onValueChange={(v) => selectPhoneNumber(v)}
        >
          <SelectTrigger className="h-9 text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {selectedWaba.phones.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.display} · {p.displayName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </SelectorField>
    </div>
  );
}

/**
 * Small label-with-add-affordance wrapper for a dropdown. Keeps the picker
 * strip aligned and centralizes the "+ Add" button placement.
 */
function SelectorField({
  label, addLabel, onAdd, minWidth, children,
}: {
  label: string;
  addLabel: string;
  onAdd?: () => void;
  minWidth: number;
  children: React.ReactNode;
}) {
  return (
    <div style={{ minWidth }}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </p>
        {onAdd && (
          <button
            type="button"
            onClick={onAdd}
            className="inline-flex items-center gap-0.5 text-[10.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            title={addLabel}
          >
            <Plus className="h-3 w-3" />
            {addLabel}
          </button>
        )}
      </div>
      {children}
    </div>
  );
}
