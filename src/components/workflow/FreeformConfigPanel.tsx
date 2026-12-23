import { Link } from "@tanstack/react-router";
import {
  getFlowForms,
  selectableFlows,
  subscribeFlowForms,
} from "@/lib/flow-forms-seed";
import { useSelectedWaba } from "@/lib/waba-store";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  X,
  Copy,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Plus,
  UploadCloud,
  ExternalLink,
  Variable,
} from "lucide-react";
import { LocationCard } from "@/components/whatsapp/LocationCard";
import { LOCATION_FIELDS, type WaLocationKey } from "@/lib/wa-location";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import type {
  FreeformNodeConfig,
  FreeformNodeKind,
  ButtonsBlock,
} from "@/lib/freeform-types";
import {
  FREEFORM_NODE_LABELS,
  META_LIMITS,
  coordinateFieldError,
  validateFreeformNode,
} from "@/lib/freeform-types";
import type { FreeformNodeData } from "./FreeformNodes";
import {
  SEED_PRODUCTS,
  SEED_SETS,
  formatPrice,
  productsBySet,
} from "@/lib/catalog-seed";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/**
 * Freeform config panel. Layout mirrors the campaign builder's ConfigPanel:
 *
 *  - Header: NODE_KIND label (small, uppercase) + node title (bold).
 *  - Validation banner: green when valid, red with the current error otherwise.
 *  - Body: NameField (required, shown on canvas), DescriptionField (short
 *  ≤12-char label rendered as `serial • description` under the node title),
 *  then kind-specific fields with Meta-compliant char limits.
 *  - Footer: Duplicate + Delete on the left, Save on the right.
 *
 * The campaign ConfigPanel is used for API/Conditional; this panel only handles
 * freeform-owned kinds.
 */

const DESCRIPTION_MAX = 12;

type StepVariable = { key: string; source: string };

export function FreeformConfigPanel({
  node,
  onClose,
  onChange,
  onDelete,
  onDuplicate,
  stepVariables = [],
}: {
  node: { id: string; data: FreeformNodeData } | null;
  onClose: () => void;
  onChange: (patch: Partial<FreeformNodeData>) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  /** Outputs of the other steps in this flow, for fields that can use them. */
  stepVariables?: StepVariable[];
}) {
  if (!node) return null;
  const { data } = node;
  const isSystem = data.kind === "start" || data.kind === "end";
  const valid = data.valid !== false;

  return (
    <div className="absolute inset-y-0 right-0 z-30 flex w-[400px] flex-col border-l border-border bg-background shadow-[-8px_0_30px_-12px_rgba(0,0,0,0.15)]">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
            {FREEFORM_NODE_LABELS[data.kind]}
          </p>
          <h2 className="mt-0.5 truncate text-base font-semibold">
            {data.title || FREEFORM_NODE_LABELS[data.kind]}
          </h2>
        </div>
        <button
          onClick={onClose}
          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Validation banner */}
      <div
        className={cn(
          "flex items-center gap-2 border-b px-5 py-2 text-[11.5px]",
          valid
            ? "border-success/20 bg-success/5 text-success"
            : "border-destructive/20 bg-destructive/5 text-destructive",
        )}
      >
        {valid ? (
          <CheckCircle2 className="h-3.5 w-3.5" />
        ) : (
          <AlertCircle className="h-3.5 w-3.5" />
        )}
        {valid
          ? "Configuration valid"
          : (data.error ?? "Required fields missing")}
      </div>

      {/* Body */}
      <div className="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-5 py-5">
        <NameField data={data} onChange={onChange} />
        {!isSystem && <DescriptionField data={data} onChange={onChange} />}
        {isSystem ? (
          <div className="flex items-start gap-2.5 rounded-lg bg-muted px-3.5 py-3 text-[13px] text-muted-foreground">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              {data.kind === "start"
                ? "Entry point of the workflow. The name above is how this node is referenced in Analytics."
                : "Terminal node of the workflow. The name above is how this node is referenced in Analytics."}
            </p>
          </div>
        ) : (
          <KindFields
            kind={data.kind}
            config={data.config ?? {}}
            stepVariables={stepVariables}
            onConfigChange={(patch) => {
              const nextCfg = { ...(data.config ?? {}), ...patch };
              const { valid: v, error } = validateFreeformNode(
                data.kind,
                nextCfg,
              );
              onChange({ config: nextCfg, valid: v, error });
            }}
          />
        )}
      </div>

      {/* Footer */}
      {!isSystem && (
        <div className="flex items-center justify-between border-t border-border px-5 py-3">
          <div className="flex items-center gap-1">
            {!data.locked && (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onDuplicate}
                  className="h-8 gap-1 px-2 text-xs"
                >
                  <Copy className="h-3.5 w-3.5" /> Duplicate
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 gap-1 px-2 text-xs text-destructive hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete this node?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This removes{" "}
                        <span className="font-medium text-foreground">
                          {data.title}
                        </span>{" "}
                        and disconnects its edges. This action cannot be undone.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={onDelete}
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      >
                        Delete node
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </>
            )}
          </div>
          <Button size="sm" disabled={!valid} className="h-8 text-xs">
            Save
          </Button>
        </div>
      )}
    </div>
  );
}

/* --------------------------- Name / Description --------------------------- */

function NameField({
  data,
  onChange,
}: {
  data: FreeformNodeData;
  onChange: (p: Partial<FreeformNodeData>) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        Name <span className="text-destructive">*</span>
      </Label>
      <Input
        value={data.title ?? ""}
        placeholder={FREEFORM_NODE_LABELS[data.kind]}
        onChange={(e) => onChange({ title: e.target.value })}
        className="h-9 text-sm font-medium"
      />
      <p className="text-[11px] text-muted-foreground">
        Shown on the canvas and used as the reference label in Analytics.
      </p>
    </div>
  );
}

function DescriptionField({
  data,
  onChange,
}: {
  data: FreeformNodeData;
  onChange: (p: Partial<FreeformNodeData>) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        <span>Description</span>
        {data.serial && (
          <span className="font-mono normal-case tracking-normal text-muted-foreground/80">
            {data.serial}
          </span>
        )}
      </Label>
      <Input
        value={data.description ?? ""}
        maxLength={DESCRIPTION_MAX}
        placeholder="Short label (≤12 chars)"
        onChange={(e) =>
          onChange({ description: e.target.value.slice(0, DESCRIPTION_MAX) })
        }
        className="h-9 text-sm"
      />
      <p className="text-[11px] text-muted-foreground">
        Appears under the node as{" "}
        <span className="font-mono">
          {data.serial
            ? `${data.serial} • ${data.description || "…"}`
            : "serial • description"}
        </span>
        .
      </p>
    </div>
  );
}

/* --------------------------- Kind fields --------------------------- */

function KindFields({
  kind,
  config,
  stepVariables,
  onConfigChange,
}: {
  kind: FreeformNodeKind;
  config: FreeformNodeConfig;
  stepVariables: StepVariable[];
  onConfigChange: (patch: Partial<FreeformNodeConfig>) => void;
}) {
  switch (kind) {
    case "text":
      return <TextFields config={config} onConfigChange={onConfigChange} />;
    case "image":
    case "video":
    case "document":
      return (
        <MediaFields
          kind={kind}
          config={config}
          onConfigChange={onConfigChange}
        />
      );
    case "list":
      return <ListFields config={config} onConfigChange={onConfigChange} />;
    case "location":
      return (
        <LocationFields
          config={config}
          stepVariables={stepVariables}
          onConfigChange={onConfigChange}
        />
      );
    case "location_request":
      return (
        <LocationRequestFields
          config={config}
          onConfigChange={onConfigChange}
        />
      );
    case "product":
      return <ProductFields config={config} onConfigChange={onConfigChange} />;
    case "product_list":
      return (
        <ProductListFields config={config} onConfigChange={onConfigChange} />
      );
    case "delay":
      return <DelayFields config={config} onConfigChange={onConfigChange} />;
    default:
      return null;
  }
}

/** Node config field behind each part of a location. */
const LOCATION_CONFIG_KEY = {
  latitude: "latitude",
  longitude: "longitude",
  name: "locationName",
  address: "locationAddress",
} as const satisfies Record<WaLocationKey, keyof FreeformNodeConfig>;

/** Send location. Meta's message holds only the place itself, so there is no
 *  caption or buttons block here. Any field can use an earlier step's output. */
function LocationFields({
  config,
  stepVariables,
  onConfigChange,
}: {
  config: FreeformNodeConfig;
  stepVariables: StepVariable[];
  onConfigChange: (p: Partial<FreeformNodeConfig>) => void;
}) {
  return (
    <Section title="Location">
      {LOCATION_FIELDS.map((f) => {
        const cfgKey = LOCATION_CONFIG_KEY[f.key];
        const value = config[cfgKey] ?? "";
        const isCoordinate = f.key === "latitude" || f.key === "longitude";
        const error =
          (f.key === "latitude" || f.key === "longitude") && value.trim()
            ? coordinateFieldError(f.key, value)
            : null;
        return (
          <Field key={f.key} label={f.label} required={isCoordinate}>
            <div className="flex items-center gap-1">
              <Input
                value={value}
                aria-label={f.label}
                aria-invalid={!!error}
                onChange={(e) => onConfigChange({ [cfgKey]: e.target.value })}
                placeholder={f.placeholder}
                className="h-9 text-sm"
              />
              {stepVariables.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-9 w-9 shrink-0"
                      aria-label={`Use a step output for ${f.label.toLowerCase()}`}
                      title="Use an earlier step's output"
                    >
                      <Variable className="h-3.5 w-3.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    className="max-h-64 overflow-y-auto"
                  >
                    {stepVariables.map((v) => (
                      <DropdownMenuItem
                        key={v.key}
                        className="font-mono text-[12px]"
                        // A coordinate is a single value, so replace it. Text
                        // can mix words and variables, so append.
                        onSelect={() =>
                          onConfigChange({
                            [cfgKey]: isCoordinate
                              ? `{{${v.key}}}`
                              : `${value}{{${v.key}}}`,
                          })
                        }
                      >
                        {v.key}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
            {error && <p className="text-[11px] text-destructive">{error}</p>}
          </Field>
        );
      })}
      <p className="text-[11px] text-muted-foreground">
        Type a value, or a name like{" "}
        <span className="font-mono">{"{{store_lat}}"}</span> to map it in the
        journey. WhatsApp doesn't allow a caption or buttons on a location.
      </p>
      <LocationCard
        location={{
          latitude: config.latitude,
          longitude: config.longitude,
          name: config.locationName,
          address: config.locationAddress,
        }}
        namePlaceholder="Place name (optional)"
        addressPlaceholder="Address (optional)"
        showMapsLink
        className="rounded-lg border border-border"
      />
    </Section>
  );
}

/** Request location. WhatsApp supplies the button and its label. */
function LocationRequestFields({
  config,
  onConfigChange,
}: {
  config: FreeformNodeConfig;
  onConfigChange: (p: Partial<FreeformNodeConfig>) => void;
}) {
  return (
    <Section title="Message">
      <CharField
        label="Body"
        required
        value={config.body ?? ""}
        onChange={(v) => onConfigChange({ body: v })}
        placeholder="Tell the customer why you need their location…"
        max={META_LIMITS.locationRequestBody}
        multiline
        rows={5}
      />
      <p className="text-[11px] text-muted-foreground">
        WhatsApp adds a "Send location" button and sets its label. Later steps
        can use the latitude and longitude the customer shares. The place name
        and address are only filled if the customer picks a named place.
      </p>
    </Section>
  );
}

/** Delay. Pure wait  -  no WhatsApp send happens. Takes a positive integer
 *  value + a unit (minutes / hours / days). Advances to the next node after
 *  the wait elapses. */
function DelayFields({
  config,
  onConfigChange,
}: {
  config: FreeformNodeConfig;
  onConfigChange: (p: Partial<FreeformNodeConfig>) => void;
}) {
  return (
    <Section title="Wait">
      <div className="grid grid-cols-[1fr_140px] gap-2">
        <div>
          <Label className="text-[12px]">Value</Label>
          <Input
            type="number"
            min={1}
            value={config.delayValue ?? ""}
            onChange={(e) =>
              onConfigChange({
                delayValue: Number(e.target.value) || undefined,
              })
            }
            placeholder="e.g. 2"
            className="h-9"
          />
        </div>
        <div>
          <Label className="text-[12px]">Unit</Label>
          <Select
            value={config.delayUnit ?? "hours"}
            onValueChange={(v) =>
              onConfigChange({
                delayUnit: v as NonNullable<FreeformNodeConfig["delayUnit"]>,
              })
            }
          >
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="minutes">Minutes</SelectItem>
              <SelectItem value="hours">Hours</SelectItem>
              <SelectItem value="days">Days</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <p className="mt-2 text-[11.5px] text-muted-foreground">
        No message is sent. The lead sits at this step and advances to the next
        node once the wait elapses.
      </p>
    </Section>
  );
}

function TextFields({
  config,
  onConfigChange,
}: {
  config: FreeformNodeConfig;
  onConfigChange: (p: Partial<FreeformNodeConfig>) => void;
}) {
  return (
    <>
      <Section title="Message">
        <CharField
          label="Body"
          required
          value={config.text ?? ""}
          onChange={(v) => onConfigChange({ text: v })}
          placeholder="Message the lead will see…"
          max={META_LIMITS.textBody}
          multiline
          rows={5}
        />
      </Section>
      <ButtonsBlockEditor
        block={config.buttonsBlock}
        onChange={(b) => onConfigChange({ buttonsBlock: b })}
      />
    </>
  );
}

function MediaFields({
  kind,
  config,
  onConfigChange,
}: {
  kind: "image" | "video" | "document";
  config: FreeformNodeConfig;
  onConfigChange: (p: Partial<FreeformNodeConfig>) => void;
}) {
  // v1: URL only. Force the mediaSource to url so downstream validation +
  // preview render the URL input. Upload is deferred (needs backend storage).
  if (config.mediaSource !== "url") {
    onConfigChange({ mediaSource: "url" });
  }
  return (
    <>
      <Section
        title={
          kind === "image" ? "Image" : kind === "video" ? "Video" : "Document"
        }
      >
        <Field label="Media URL" required>
          <Input
            value={config.mediaUrl ?? ""}
            onChange={(e) => onConfigChange({ mediaUrl: e.target.value })}
            placeholder={
              kind === "image"
                ? "https://…/image.jpg"
                : kind === "video"
                  ? "https://…/video.mp4"
                  : "https://…/file.pdf"
            }
            className="h-9"
          />
        </Field>

        <CharField
          label="Caption"
          required
          value={config.caption ?? ""}
          onChange={(v) => onConfigChange({ caption: v })}
          placeholder="Caption / body text"
          max={META_LIMITS.captionBody}
          multiline
          rows={4}
        />
      </Section>
      <ButtonsBlockEditor
        block={config.buttonsBlock}
        onChange={(b) => onConfigChange({ buttonsBlock: b })}
      />
    </>
  );
}

function ListFields({
  config,
  onConfigChange,
}: {
  config: FreeformNodeConfig;
  onConfigChange: (p: Partial<FreeformNodeConfig>) => void;
}) {
  const rows = config.rows ?? [];
  const updateRow = (
    id: string,
    patch: Partial<{ title: string; description?: string }>,
  ) => {
    onConfigChange({
      rows: rows.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };
  const addRow = () => {
    if (rows.length >= META_LIMITS.listMaxRows) return;
    onConfigChange({
      rows: [
        ...rows,
        { id: `row_${Math.random().toString(36).slice(2, 8)}`, title: "" },
      ],
    });
  };
  const removeRow = (id: string) => {
    onConfigChange({ rows: rows.filter((r) => r.id !== id) });
  };

  return (
    <Section title="List message">
      <CharField
        label="Header"
        value={config.header ?? ""}
        onChange={(v) => onConfigChange({ header: v })}
        placeholder="Optional short title above the body"
        max={META_LIMITS.listHeader}
      />
      <CharField
        label="Body"
        required
        value={config.body ?? ""}
        onChange={(v) => onConfigChange({ body: v })}
        placeholder="Message body"
        max={META_LIMITS.listBody}
        multiline
        rows={4}
      />
      <CharField
        label="Footer"
        value={config.footer ?? ""}
        onChange={(v) => onConfigChange({ footer: v })}
        placeholder="Optional footnote below the body"
        max={META_LIMITS.listFooter}
      />
      <CharField
        label="List button label"
        required
        value={config.buttonLabel ?? ""}
        onChange={(v) => onConfigChange({ buttonLabel: v })}
        placeholder="e.g. Choose a slot"
        max={META_LIMITS.listButtonLabel}
      />

      <div className="space-y-2 pt-1">
        <div className="flex items-center justify-between">
          <Label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Rows <span className="text-destructive">*</span>
          </Label>
          <span className="text-[10.5px] text-muted-foreground/70">
            {rows.length}/{META_LIMITS.listMaxRows}
          </span>
        </div>
        <div className="space-y-2">
          {rows.map((r) => (
            <div
              key={r.id}
              className="rounded-md border border-border bg-secondary/30 p-2"
            >
              <div className="flex items-start gap-1.5">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div>
                    <Input
                      value={r.title}
                      onChange={(e) =>
                        updateRow(r.id, {
                          title: e.target.value.slice(
                            0,
                            META_LIMITS.listRowTitle,
                          ),
                        })
                      }
                      placeholder="Row title (required)"
                      maxLength={META_LIMITS.listRowTitle}
                      className="h-8 text-[12.5px]"
                    />
                    <p className="mt-0.5 text-right text-[10px] text-muted-foreground">
                      {r.title.length}/{META_LIMITS.listRowTitle}
                    </p>
                  </div>
                  <div>
                    <Input
                      value={r.description ?? ""}
                      onChange={(e) =>
                        updateRow(r.id, {
                          description: e.target.value.slice(
                            0,
                            META_LIMITS.listRowDescription,
                          ),
                        })
                      }
                      placeholder="Description (optional)"
                      maxLength={META_LIMITS.listRowDescription}
                      className="h-8 text-[12.5px]"
                    />
                    <p className="mt-0.5 text-right text-[10px] text-muted-foreground">
                      {(r.description ?? "").length}/
                      {META_LIMITS.listRowDescription}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => removeRow(r.id)}
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  title="Remove row"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
          {rows.length < META_LIMITS.listMaxRows && (
            <Button
              variant="outline"
              size="sm"
              className="w-full gap-1.5 text-xs"
              onClick={addRow}
            >
              <Plus className="h-3.5 w-3.5" /> Add row
            </Button>
          )}
        </div>
      </div>
    </Section>
  );
}

/* --------------------------- Commerce (SPM / MPM) --------------------------- */

/** Single Product Message. Picks one catalog item by retailer_id and shows an
 *  optional body text above the product card in-chat. The catalog itself is
 *  scoped to the WABA linked to this workflow — see Channels → WhatsApp →
 *  Catalog tab for the item pool. */
function ProductFields({
  config,
  onConfigChange,
}: {
  config: FreeformNodeConfig;
  onConfigChange: (p: Partial<FreeformNodeConfig>) => void;
}) {
  const picked = SEED_PRODUCTS.find(
    (p) => p.retailerId === config.productRetailerId,
  );
  return (
    <>
      <Section title="Catalog item">
        <Field label="Item" required>
          <Select
            value={config.productRetailerId ?? ""}
            onValueChange={(v) => onConfigChange({ productRetailerId: v })}
          >
            <SelectTrigger className="h-9">
              <SelectValue placeholder="Pick an item from the catalog" />
            </SelectTrigger>
            <SelectContent>
              {SEED_PRODUCTS.map((p) => (
                <SelectItem key={p.id} value={p.retailerId}>
                  {p.name} — {p.retailerId}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        {picked && (
          <div className="flex gap-2.5 rounded-md border border-border bg-background p-2.5">
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded border border-border bg-muted">
              <img
                src={picked.imageUrl}
                alt=""
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-1 text-[12.5px] font-medium">
                {picked.name}
              </p>
              <p className="font-mono text-[10.5px] text-muted-foreground">
                {picked.retailerId}
              </p>
              <p className="mt-0.5 text-[12px] font-semibold">
                {formatPrice(picked.salePrice ?? picked.price, picked.currency)}
              </p>
            </div>
          </div>
        )}

        <CharField
          label="Body text"
          value={config.body ?? ""}
          onChange={(v) => onConfigChange({ body: v })}
          placeholder="Optional text shown above the product card"
          max={META_LIMITS.textBody}
          multiline
          rows={3}
        />
      </Section>
    </>
  );
}

/** Multi-Product Message. Picks a product set (up to 30 items) and sends it as
 *  a scrollable carousel. Body is required; header + footer are optional. */
function ProductListFields({
  config,
  onConfigChange,
}: {
  config: FreeformNodeConfig;
  onConfigChange: (p: Partial<FreeformNodeConfig>) => void;
}) {
  const picked = SEED_SETS.find((s) => s.id === config.productSetId);
  const items = picked ? productsBySet(SEED_PRODUCTS, picked.id) : [];
  const overCap = items.length > 30;

  return (
    <>
      <Section title="Product set">
        <Field label="Set" required>
          <Select
            value={config.productSetId ?? ""}
            onValueChange={(v) => onConfigChange({ productSetId: v })}
          >
            <SelectTrigger className="h-9">
              <SelectValue placeholder="Pick a set to send" />
            </SelectTrigger>
            <SelectContent>
              {SEED_SETS.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name} ({productsBySet(SEED_PRODUCTS, s.id).length} items)
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        {picked && (
          <div className="rounded-md border border-border bg-background p-2.5">
            <div className="flex items-center justify-between">
              <p className="line-clamp-1 text-[12.5px] font-medium">
                {picked.name}
              </p>
              <span
                className={cn(
                  "shrink-0 text-[10.5px]",
                  overCap ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {items.length} / 30 items
              </span>
            </div>
            <div className="mt-1.5 flex -space-x-1.5">
              {items.slice(0, 8).map((p) => (
                <div
                  key={p.id}
                  className="h-6 w-6 overflow-hidden rounded border border-background bg-muted"
                >
                  <img
                    src={p.imageUrl}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                </div>
              ))}
              {items.length > 8 && (
                <div className="flex h-6 w-6 items-center justify-center rounded border border-background bg-secondary text-[9.5px] text-muted-foreground">
                  +{items.length - 8}
                </div>
              )}
            </div>
          </div>
        )}
      </Section>

      <Section title="Message">
        <CharField
          label="Header"
          value={config.header ?? ""}
          onChange={(v) => onConfigChange({ header: v })}
          placeholder="Optional short header"
          max={META_LIMITS.listHeader}
        />
        <CharField
          label="Body"
          required
          value={config.body ?? ""}
          onChange={(v) => onConfigChange({ body: v })}
          placeholder="Required message body"
          max={META_LIMITS.listBody}
          multiline
          rows={3}
        />
        <CharField
          label="Footer"
          value={config.footer ?? ""}
          onChange={(v) => onConfigChange({ footer: v })}
          placeholder="Optional footer"
          max={META_LIMITS.listFooter}
        />
      </Section>
    </>
  );
}

/* --------------------------- Buttons block editor --------------------------- */

/**
 * Buttons section. Always visible on Text/Media nodes. Empty state shows two
 * add CTAs (Meta doesn't allow mixing modes, so once the user picks one the
 * other option hides). Deleting the last button reverts to the empty state.
 */
function ButtonsBlockEditor({
  block,
  onChange,
}: {
  block?: ButtonsBlock;
  onChange: (b?: ButtonsBlock) => void;
}) {
  const addQuickReply = () => {
    const nextBtn = {
      id: `b_${Math.random().toString(36).slice(2, 8)}`,
      label: "",
    };
    if (!block || block.mode !== "quick_reply") {
      onChange({ mode: "quick_reply", buttons: [nextBtn] });
      return;
    }
    if (block.buttons.length >= META_LIMITS.maxQuickReplyButtons) return;
    onChange({ mode: "quick_reply", buttons: [...block.buttons, nextBtn] });
  };
  const addCtaUrl = () => {
    onChange({
      mode: "cta_url",
      button: {
        id: `b_${Math.random().toString(36).slice(2, 8)}`,
        label: "",
        url: "",
        clickTracking: true,
      },
    });
  };

  const addFlowCta = () => {
    onChange({
      mode: "flow",
      button: {
        id: `b_${Math.random().toString(36).slice(2, 8)}`,
        label: "Open form",
      },
    });
  };

  const progression = (() => {
    if (!block)
      return {
        label: "Advances on delivered",
        tone: "muted" as const,
        help: "This step advances when WhatsApp confirms delivery. Add a quick reply or a tracked CTA URL to advance on tap instead.",
      };
    if (block.mode === "quick_reply")
      return {
        label: "Advances on tap",
        tone: "on" as const,
        help: "This step advances when the recipient taps any quick reply.",
      };
    if (block.mode === "flow")
      return {
        label: "Advances on submit",
        tone: "on" as const,
        help: "This step advances when the recipient submits the Flow Form. Wire the button's output to whatever comes next.",
      };
    const tracked = block.button.clickTracking !== false;
    if (tracked)
      return {
        label: "Advances on tap",
        tone: "on" as const,
        help: "This step advances when the recipient taps the CTA URL.",
      };
    return {
      label: "Advances on delivered",
      tone: "muted" as const,
      help: "Click tracking is off on this URL, so the step advances when WhatsApp confirms delivery instead. Turn tracking on to advance on tap.",
    };
  })();

  return (
    <Section title="Buttons">
      {!block && (
        <>
          <p className="text-[11.5px] text-muted-foreground">
            Up to 3 quick replies, one CTA URL, or one Flow Form. Meta sends
            each as a different{" "}
            <span className="font-mono">interactive.type</span>, and a message
            carries only one — so these can't be mixed.
          </p>
          <div className="grid grid-cols-3 gap-1.5 pt-1">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={addQuickReply}
            >
              <Plus className="h-3.5 w-3.5" /> Quick reply
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={addCtaUrl}
            >
              <Plus className="h-3.5 w-3.5" /> CTA URL
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={addFlowCta}
            >
              <Plus className="h-3.5 w-3.5" /> Flow Form
            </Button>
          </div>
        </>
      )}

      {block?.mode === "quick_reply" && (
        <QuickReplyEditor
          block={block}
          onChange={onChange}
          onAdd={addQuickReply}
        />
      )}
      {block?.mode === "cta_url" && (
        <CtaUrlEditor block={block} onChange={onChange} />
      )}
      {block?.mode === "flow" && (
        <FlowCtaEditor block={block} onChange={onChange} />
      )}

      <div className="mt-1 rounded-md border border-dashed border-border bg-muted/30 p-2">
        <div className="flex items-center gap-1.5 text-[11px]">
          <span className="text-muted-foreground">Progression:</span>
          <span
            className={
              progression.tone === "on"
                ? "rounded-sm bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-700"
                : "rounded-sm bg-muted px-1.5 py-0.5 font-medium text-muted-foreground"
            }
          >
            {progression.label}
          </span>
        </div>
        <p className="mt-1 text-[10.5px] leading-snug text-muted-foreground">
          {progression.help}
        </p>
      </div>
    </Section>
  );
}

/**
 * Flow CTA editor. Meta sends this message as `interactive.type: "flow"` with a
 * single `flow_cta` label, so there is exactly one button here — adding a
 * second, or mixing with quick replies, is not expressible in the API.
 */
function FlowCtaEditor({
  block,
  onChange,
}: {
  block: Extract<ButtonsBlock, { mode: "flow" }>;
  onChange: (b?: ButtonsBlock) => void;
}) {
  const all = useSyncExternalStore(
    subscribeFlowForms,
    getFlowForms,
    getFlowForms,
  );
  const waba = useSelectedWaba();
  const flows = waba ? selectableFlows(all, waba.id) : [];
  const picked = flows.find((f) => f.flowId === block.button.flowId);
  const patch = (p: Partial<typeof block.button>) =>
    onChange({ mode: "flow", button: { ...block.button, ...p } });

  return (
    <div className="space-y-3 rounded-lg border border-border bg-card/50 p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11.5px] font-medium text-foreground">Flow Form</p>
        <button
          onClick={() => onChange(undefined)}
          className="text-muted-foreground transition-colors hover:text-destructive"
          aria-label="Remove Flow CTA"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <Select
        value={block.button.flowId ?? undefined}
        onValueChange={(v) => {
          const f = flows.find((x) => x.flowId === v);
          patch({ flowId: v, flowScreenId: f?.entryScreenId });
        }}
      >
        <SelectTrigger className="h-9">
          <SelectValue
            placeholder={flows.length ? "Select a Flow…" : "No published Flows"}
          />
        </SelectTrigger>
        <SelectContent>
          {flows.map((f) => (
            <SelectItem key={f.flowId} value={f.flowId}>
              {f.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {flows.length === 0 && (
        <p className="text-[11.5px] text-muted-foreground">
          No published Flow Forms on this WABA. Create one in Meta, then re-sync
          from{" "}
          <Link to="/flow-forms" className="underline hover:text-foreground">
            Flow Forms
          </Link>
          .
        </p>
      )}

      {picked && (
        <div>
          <Label className="text-[12px]">Opens on screen</Label>
          <Select
            value={block.button.flowScreenId ?? picked.entryScreenId}
            onValueChange={(v) => patch({ flowScreenId: v })}
          >
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {picked.screens.map((sc) => (
                <SelectItem key={sc.id} value={sc.id}>
                  {sc.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <CharField
        label="Button label"
        required
        value={block.button.label}
        max={META_LIMITS.flowCtaLabel}
        onChange={(v) => patch({ label: v })}
        placeholder="Open form"
      />
    </div>
  );
}

function QuickReplyEditor({
  block,
  onChange,
  onAdd,
}: {
  block: Extract<ButtonsBlock, { mode: "quick_reply" }>;
  onChange: (b?: ButtonsBlock) => void;
  onAdd: () => void;
}) {
  const btns = block.buttons;
  const update = (id: string, label: string) => {
    onChange({
      mode: "quick_reply",
      buttons: btns.map((b) =>
        b.id === id
          ? { ...b, label: label.slice(0, META_LIMITS.buttonLabel) }
          : b,
      ),
    });
  };
  const remove = (id: string) => {
    const next = btns.filter((b) => b.id !== id);
    // Deleting the last quick reply reverts to the empty state so the user sees
    // both mode CTAs again and can pick CTA URL instead.
    if (next.length === 0) onChange(undefined);
    else onChange({ mode: "quick_reply", buttons: next });
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          Quick replies
        </Label>
        <span className="text-[10.5px] text-muted-foreground/70">
          {btns.length}/{META_LIMITS.maxQuickReplyButtons}
        </span>
      </div>
      {btns.map((b) => (
        <div key={b.id} className="flex items-center gap-1.5">
          <div className="min-w-0 flex-1">
            <Input
              value={b.label}
              onChange={(e) => update(b.id, e.target.value)}
              placeholder="Button label"
              maxLength={META_LIMITS.buttonLabel}
              className="h-8 text-[12.5px]"
            />
            <p className="mt-0.5 text-right text-[10px] text-muted-foreground">
              {b.label.length}/{META_LIMITS.buttonLabel}
            </p>
          </div>
          <button
            onClick={() => remove(b.id)}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            title="Remove"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
      {btns.length < META_LIMITS.maxQuickReplyButtons && (
        <Button
          variant="outline"
          size="sm"
          className="w-full gap-1.5 text-xs"
          onClick={onAdd}
        >
          <Plus className="h-3.5 w-3.5" /> Add quick reply
        </Button>
      )}
    </div>
  );
}

function CtaUrlEditor({
  block,
  onChange,
}: {
  block: Extract<ButtonsBlock, { mode: "cta_url" }>;
  onChange: (b?: ButtonsBlock) => void;
}) {
  const b = block.button;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          CTA URL
        </Label>
        <button
          onClick={() => onChange(undefined)}
          className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          title="Remove CTA URL"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      <div>
        <Field label="Button label" required>
          <Input
            value={b.label}
            onChange={(e) =>
              onChange({
                mode: "cta_url",
                button: {
                  ...b,
                  label: e.target.value.slice(0, META_LIMITS.buttonLabel),
                },
              })
            }
            placeholder="e.g. Open link"
            maxLength={META_LIMITS.buttonLabel}
            className="h-8 text-[12.5px]"
          />
          <p className="mt-0.5 text-right text-[10px] text-muted-foreground">
            {b.label.length}/{META_LIMITS.buttonLabel}
          </p>
        </Field>
      </div>
      <Field label="URL" required>
        <Input
          value={b.url}
          onChange={(e) =>
            onChange({ mode: "cta_url", button: { ...b, url: e.target.value } })
          }
          placeholder="https://…"
          className="h-8 text-[12.5px]"
        />
      </Field>
      <label className="mt-1 flex cursor-pointer items-start gap-2 rounded-md border border-dashed border-border bg-muted/30 p-2 text-[11.5px] text-foreground">
        <input
          type="checkbox"
          checked={b.clickTracking !== false}
          onChange={(e) =>
            onChange({
              mode: "cta_url",
              button: { ...b, clickTracking: e.target.checked },
            })
          }
          className="mt-0.5 h-3.5 w-3.5"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            Track clicks on this button
            {b.clickTracking !== false ? (
              <span className="rounded-sm bg-emerald-50 px-1 py-0.5 text-[9.5px] font-medium text-emerald-700">
                Tracked
              </span>
            ) : (
              <span className="rounded-sm bg-muted px-1 py-0.5 text-[9.5px] font-medium text-muted-foreground">
                Not tracked
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[10.5px] leading-snug text-muted-foreground">
            On by default. When on, taps are counted and this step advances when
            the recipient taps the button. Turn off to advance when the message
            is delivered instead.
          </p>
        </div>
      </label>
    </div>
  );
}

/* --------------------------- Primitives --------------------------- */

function Section({
  title,
  children,
  right,
}: {
  title: string;
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
        </p>
        {right}
      </div>
      {children}
    </div>
  );
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
    </div>
  );
}

/** Input/Textarea with a char counter and Meta hard limit. */
function CharField({
  label,
  required,
  value,
  onChange,
  placeholder,
  max,
  multiline,
  rows,
}: {
  label: string;
  required?: boolean;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  max: number;
  multiline?: boolean;
  rows?: number;
}) {
  const over = value.length > max;
  return (
    <Field label={label} required={required}>
      {multiline ? (
        <Textarea
          value={value}
          onChange={(e) => onChange(e.target.value.slice(0, max))}
          placeholder={placeholder}
          rows={rows ?? 3}
          maxLength={max}
          className="resize-none text-[13px]"
        />
      ) : (
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value.slice(0, max))}
          placeholder={placeholder}
          maxLength={max}
          className="h-9 text-sm"
        />
      )}
      <p
        className={cn(
          "text-right text-[10.5px]",
          over ? "text-destructive" : "text-muted-foreground/70",
        )}
      >
        {value.length}/{max}
      </p>
    </Field>
  );
}

function SourceTile({
  active,
  onClick,
  label,
  hint,
  icon,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  hint: string;
  icon: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex flex-col items-start gap-1 rounded-md border p-2.5 text-left transition-colors",
        active
          ? "border-foreground bg-accent/40"
          : "border-border hover:bg-accent/30",
      )}
    >
      <span className="flex items-center gap-1.5 text-[12px] font-medium">
        {icon}
        {label}
      </span>
      <span className="text-[10.5px] text-muted-foreground">{hint}</span>
    </button>
  );
}
