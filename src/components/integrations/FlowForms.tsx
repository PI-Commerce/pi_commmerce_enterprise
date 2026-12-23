/**
 * Flow Forms library — the read-only mirror of the Flows that live in this
 * WABA on Meta. Authoring happens in Meta's Flow Builder; everything here is a
 * view onto what was synced, plus the deep links out.
 *
 * Scoped per WABA because Flows are WABA-owned assets (the route renders a
 * WorkspaceSelectorStrip above this component, same as the Templates page).
 *
 * The detail view is a Sheet rather than its own route: a mirrored Flow is one
 * or two screens of fields with nothing to edit, so a route, a loader and a
 * not-found state would all be ceremony around a read.
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  ArrowRight,
  BatteryFull,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  ExternalLink,
  FileUp,
  MonitorPlay,
  Image as ImageIcon,
  RefreshCw,
  Search,
  Signal,
  Wifi,
  X,
  XCircle,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
  type FlowPreviewLink,
  fetchFlowPreview,
  flowPreviewUrl,
  isRealMeta,
} from "@/lib/meta-api";
import {
  type AvailableFlow,
  type FlowDisplayComponent,
  type FlowFieldComponent,
  type FlowFormStatus,
  type FlowScreen,
  FLOW_CATEGORY_LABELS,
  FLOW_COMPONENT_LABELS,
  flowBuilderUrl,
  flowFieldCount,
  flowsForWaba,
  getFlowForms,
  isFlowField,
  resyncFlowForms,
  subscribeFlowForms,
} from "@/lib/flow-forms-seed";

const PAGE_SIZE = 8;

/** Where a merchant creates a Flow — there is no create affordance in Pi. */
const FLOW_MANAGER_URL = "https://business.facebook.com/wa/manage/flows/";

export function FlowForms({
  wabaId,
  wabaName,
}: {
  wabaId: string;
  wabaName: string;
}) {
  const all = useSyncExternalStore(
    subscribeFlowForms,
    getFlowForms,
    getFlowForms,
  );
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [openFlowId, setOpenFlowId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const scoped = useMemo(() => flowsForWaba(all, wabaId), [all, wabaId]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return scoped;
    return scoped.filter((f) =>
      `${f.name} ${f.flowId} ${f.categories.join(" ")}`
        .toLowerCase()
        .includes(needle),
    );
  }, [scoped, q]);

  useEffect(() => {
    setPage(1);
  }, [q, wabaId, scoped.length]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);
  const pageRows = filtered.slice(
    (pageSafe - 1) * PAGE_SIZE,
    pageSafe * PAGE_SIZE,
  );
  const rangeStart = filtered.length === 0 ? 0 : (pageSafe - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(pageSafe * PAGE_SIZE, filtered.length);

  /** Newest sync across the scoped rows — they all move together today. */
  const lastSynced = scoped.length
    ? scoped.reduce((a, b) => (a.syncedAt > b.syncedAt ? a : b)).syncedAt
    : null;

  const openFlow = openFlowId
    ? (scoped.find((f) => f.flowId === openFlowId) ?? null)
    : null;

  const handleResync = async () => {
    setSyncing(true);
    // No Graph call behind this yet — the pause is what makes the refreshed
    // timestamp legible rather than instant and invisible.
    await new Promise((r) => window.setTimeout(r, 700));
    resyncFlowForms();
    setSyncing(false);
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto px-8 pb-6 pt-6">
      <div className="flex h-full w-full flex-col">
        {/* Toolbar */}
        <div className="flex shrink-0 flex-wrap items-end gap-3">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search Flow name, ID or category…"
              className="h-9 pl-9"
            />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleResync}
              disabled={syncing}
              className="h-9 gap-1.5 text-xs"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", syncing && "animate-spin")}
              />
              {syncing ? "Syncing…" : "Re-sync"}
            </Button>
            <Button size="sm" className="h-9 gap-1.5 text-xs" asChild>
              <a href={FLOW_MANAGER_URL} target="_blank" rel="noreferrer">
                <ExternalLink className="h-3.5 w-3.5" /> Create in Meta
              </a>
            </Button>
          </div>
        </div>

        {/* Table */}
        <div className="mt-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border">
          <div className="grid shrink-0 grid-cols-[1.8fr_1.2fr_1.2fr_0.9fr_0.7fr_1fr_auto] items-center gap-3 border-b border-border bg-secondary/40 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span>Name</span>
            <span>Flow ID</span>
            <span>Category</span>
            <span>Status</span>
            <span>Fields</span>
            <span>Last modified</span>
            <span className="w-16 text-right">Action</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {filtered.length === 0 ? (
              <EmptyState hasQuery={q.trim().length > 0} wabaName={wabaName} />
            ) : (
              pageRows.map((f) => (
                <button
                  key={f.flowId}
                  onClick={() => setOpenFlowId(f.flowId)}
                  className="grid w-full grid-cols-[1.8fr_1.2fr_1.2fr_0.9fr_0.7fr_1fr_auto] items-center gap-3 border-b border-border px-4 py-3 text-left text-[13px] transition-colors last:border-0 hover:bg-accent/40"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-foreground">
                      {f.name}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                      {f.screens.length} screen
                      {f.screens.length === 1 ? "" : "s"} ·{" "}
                      {f.screens.map((s) => s.title).join(" → ")}
                    </span>
                  </span>
                  <span className="truncate font-mono text-[11.5px] text-muted-foreground">
                    {f.flowId}
                  </span>
                  <span className="min-w-0">
                    <CategoryTag categories={f.categories} />
                  </span>
                  <span>
                    <StatusTag status={f.status} />
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {flowFieldCount(f)}
                  </span>
                  <span className="text-muted-foreground">
                    {relativeTime(f.updatedAt)}
                  </span>
                  <span className="flex w-16 items-center justify-end">
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenFlowId(f.flowId);
                      }}
                      className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      aria-label="Open"
                      title="Open"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 pt-3">
          <p className="text-[11.5px] text-muted-foreground">
            {filtered.length === 0
              ? "No Flow Forms"
              : `Showing ${rangeStart}-${rangeEnd} of ${filtered.length} Flow Form${filtered.length === 1 ? "" : "s"}`}
            {lastSynced && ` · synced from Meta ${relativeTime(lastSynced)}`}
          </p>
          {totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={pageSafe <= 1}
                className="flex h-7 items-center gap-1 rounded-md border border-border px-2 text-[11.5px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <span className="px-1 text-[11.5px] tabular-nums text-muted-foreground">
                Page {pageSafe} of {totalPages}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={pageSafe >= totalPages}
                className="flex h-7 items-center gap-1 rounded-md border border-border px-2 text-[11.5px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      <FlowDetailSheet flow={openFlow} onClose={() => setOpenFlowId(null)} />
    </div>
  );
}

/* ------------------------------ Detail sheet ------------------------------ */

function FlowDetailSheet({
  flow,
  onClose,
}: {
  flow: AvailableFlow | null;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"preview" | "fields">("preview");
  const [screenIdx, setScreenIdx] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);

  // Reset to the entry screen whenever a different Flow is opened.
  useEffect(() => {
    if (!flow) return;
    setTab("preview");
    setPreviewOpen(false);
    const entry = flow.screens.findIndex((s) => s.id === flow.entryScreenId);
    setScreenIdx(entry >= 0 ? entry : 0);
  }, [flow]);

  return (
    <Sheet open={!!flow} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        {flow && (
          <>
            <SheetHeader>
              <SheetTitle className="pr-6 text-[17px]">{flow.name}</SheetTitle>
              <SheetDescription asChild>
                <div className="space-y-2">
                  <p className="text-[12px] text-muted-foreground">
                    Flow ID{" "}
                    <span className="font-mono text-foreground">
                      {flow.flowId}
                    </span>{" "}
                    · {flow.screens.length} screen
                    {flow.screens.length === 1 ? "" : "s"} ·{" "}
                    {flowFieldCount(flow)} fields
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusTag status={flow.status} />
                    <CategoryTag categories={flow.categories} />
                  </div>
                </div>
              </SheetDescription>
            </SheetHeader>

            {flow.status !== "PUBLISHED" && (
              <div className="mt-4 rounded-lg border border-dashed border-border bg-muted/40 px-3 py-2.5 text-[11.5px] text-muted-foreground">
                {flow.status === "DRAFT"
                  ? "Draft Flows can't be attached to a template. Publish it in Meta first."
                  : "This Flow is deprecated. It won't open for customers, and templates using it will fail."}
              </div>
            )}

            {/* Preview vs Fields. Meta's own Flow Builder pairs a live device
               preview with the screen/field editor; we mirror that split —
               Preview answers "what does the customer see", Fields answers
               "what can I map into and branch on". */}
            <div className="mt-4 flex items-center gap-0 border-b border-border">
              <DetailTab
                active={tab === "preview"}
                onClick={() => setTab("preview")}
                label="Preview"
              />
              <DetailTab
                active={tab === "fields"}
                onClick={() => setTab("fields")}
                label="Fields"
                count={flowFieldCount(flow)}
              />
            </div>

            {tab === "preview" ? (
              <div className="mt-5">
                {/* Screen stepper — Meta's Flow Builder lists screens down the
                   left; in a read-only sheet a horizontal stepper reads better. */}
                {flow.screens.length > 1 && (
                  <div className="mb-4 flex flex-wrap items-center gap-1.5">
                    {flow.screens.map((s, i) => (
                      <button
                        key={s.id}
                        onClick={() => setScreenIdx(i)}
                        className={cn(
                          "rounded-full border px-2.5 py-1 text-[11.5px] transition-colors",
                          i === screenIdx
                            ? "border-foreground bg-foreground text-background"
                            : "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                        )}
                      >
                        {i + 1}. {s.title}
                      </button>
                    ))}
                  </div>
                )}
                <FlowScreenPreview
                  flow={flow}
                  screen={flow.screens[screenIdx] ?? flow.screens[0]}
                  index={screenIdx}
                />
              </div>
            ) : (
              <div className="mt-5 space-y-5">
                {flow.screens.map((screen, i) => (
                  <div
                    key={screen.id}
                    className="rounded-xl border border-border bg-card/50 p-4"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-[13.5px] font-semibold text-foreground">
                        {i + 1}. {screen.title}
                      </h3>
                      {screen.terminal && (
                        <span className="shrink-0 rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[10px] font-medium text-success">
                          Submits
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
                      {screen.id}
                    </p>

                    <ul className="mt-3 space-y-2">
                      {screen.components.filter(isFlowField).map((c) => (
                        <li
                          key={c.name}
                          className="rounded-lg border border-border bg-background px-3 py-2"
                        >
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span className="text-[12.5px] font-medium text-foreground">
                              {c.label}
                            </span>
                            {c.required && (
                              <span className="text-[10.5px] text-destructive">
                                Required
                              </span>
                            )}
                            {c.prefillable && (
                              <span className="rounded-sm bg-ai/10 px-1 py-0.5 text-[9.5px] font-medium text-ai">
                                prefillable
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
                            <span className="font-mono text-foreground/70">
                              {c.name}
                            </span>
                            <span>·</span>
                            <span>{FLOW_COMPONENT_LABELS[c.type]}</span>
                            {c.multi && (
                              <>
                                <span>·</span>
                                <span>list</span>
                              </>
                            )}
                          </div>
                          {c.options && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {c.options.map((o) => (
                                <span
                                  key={o.id}
                                  className="rounded border border-border bg-secondary px-1.5 py-0.5 text-[10.5px] text-muted-foreground"
                                >
                                  {o.title}
                                </span>
                              ))}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-4">
              <p className="text-[11px] text-muted-foreground">
                Flows are authored in Meta. Pi mirrors them read-only.
              </p>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewOpen(true)}
                >
                  <MonitorPlay className="mr-1 h-3.5 w-3.5" /> Meta preview
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <a
                    href={flowBuilderUrl(flow)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink className="mr-1 h-3.5 w-3.5" /> Open in Meta
                  </a>
                </Button>
              </div>
            </div>

            <MetaPreviewDialog
              flow={flow}
              open={previewOpen}
              onOpenChange={setPreviewOpen}
            />
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function DetailTab({
  active,
  onClick,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count?: number;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-[13px] transition-colors",
        active
          ? "border-foreground font-medium text-foreground"
          : "border-transparent text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
      {count != null && (
        <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
          {count}
        </span>
      )}
    </button>
  );
}

/* ----------------------------- Screen preview ----------------------------- */

/**
 * Renders one Flow screen the way a customer sees it in WhatsApp.
 *
 * Meta's own Flow Builder pairs the screen/field editor with a live device
 * preview, and the BSPs that wrap it do the same — a flat field list tells a
 * merchant nothing about what their customer will actually face. The phone
 * chrome matches the template preview in WhatsAppTemplates so both surfaces
 * read as the same product.
 *
 * A Flow opens over the chat as a sheet: business name and screen title in the
 * header, the components stacked beneath, and the Footer button pinned to the
 * bottom. Controls are inert — this is a picture, not a working form.
 */
function FlowScreenPreview({
  flow,
  screen,
  index,
}: {
  flow: AvailableFlow;
  screen: FlowScreen;
  index: number;
}) {
  const footer = screen.components.find(
    (c): c is FlowDisplayComponent => c.type === "Footer",
  );
  const body = screen.components.filter((c) => c.type !== "Footer");

  return (
    <div className="mx-auto w-[300px]">
      <div className="relative rounded-[2.8rem] bg-[#0c0c0d] p-[10px] shadow-2xl ring-1 ring-black/10">
        <div className="absolute left-1/2 top-[18px] z-20 h-[22px] w-[80px] -translate-x-1/2 rounded-full bg-black" />

        <div className="relative flex h-[600px] flex-col overflow-hidden rounded-[2.3rem] bg-white">
          {/* iOS status bar — dark on the white Flow sheet. */}
          <div className="flex shrink-0 items-center justify-between bg-white px-6 pb-1 pt-3 text-[11px] font-semibold text-[#111b21]">
            <span>9:41</span>
            <span className="flex items-center gap-1.5">
              <Signal className="h-3 w-3" />
              <Wifi className="h-3 w-3" />
              <BatteryFull className="h-3.5 w-3.5" />
            </span>
          </div>

          {/* Flow sheet header: close on the left, screen title centred, and a
             step counter on multi-screen Flows. */}
          <div className="shrink-0 border-b border-[#e9edef] bg-white px-3 py-2.5">
            <div className="flex items-center gap-2">
              <X className="h-4 w-4 shrink-0 text-[#54656f]" />
              <p className="min-w-0 flex-1 truncate text-center text-[14px] font-semibold text-[#111b21]">
                {screen.title}
              </p>
              <span className="w-8 shrink-0 text-right text-[11px] tabular-nums text-[#667781]">
                {flow.screens.length > 1
                  ? `${index + 1}/${flow.screens.length}`
                  : ""}
              </span>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-4">
            {body.map((c, i) =>
              isFlowField(c) ? (
                <FlowFieldPreview key={c.name} field={c} />
              ) : c.type === "TextHeading" ? (
                <p
                  key={`h-${i}`}
                  className="text-[17px] font-semibold leading-snug text-[#111b21]"
                >
                  {c.text}
                </p>
              ) : (
                <p
                  key={`b-${i}`}
                  className="text-[13.5px] leading-snug text-[#3b4a54]"
                >
                  {c.text}
                </p>
              ),
            )}
          </div>

          {/* Footer button + Meta's managed-by disclosure. */}
          <div className="shrink-0 border-t border-[#e9edef] bg-white px-4 pb-5 pt-3">
            <div className="rounded-full bg-[#008069] py-2.5 text-center text-[14px] font-semibold text-white">
              {footer?.text ?? "Continue"}
            </div>
            <p className="mt-2 text-center text-[10px] text-[#8696a0]">
              Managed by the business ·{" "}
              {screen.terminal ? "Submits on tap" : "Goes to the next step"}
            </p>
          </div>
        </div>
      </div>

      <p className="mt-3 text-center font-mono text-[10.5px] text-muted-foreground">
        {screen.id}
        {screen.id === flow.entryScreenId && " · entry screen"}
      </p>
    </div>
  );
}

/** One input component, drawn as WhatsApp renders it. Inert by design. */
function FlowFieldPreview({ field: f }: { field: FlowFieldComponent }) {
  const label = (
    <p className="mb-1.5 text-[12.5px] font-medium text-[#111b21]">
      {f.label}
      {f.required && <span className="ml-0.5 text-[#d32f2f]">*</span>}
    </p>
  );
  const boxed = "rounded-lg border border-[#d1d7db] bg-white px-3 text-[13px]";

  switch (f.type) {
    case "TextInput":
      return (
        <div>
          {label}
          <div className={cn(boxed, "flex h-10 items-center text-[#8696a0]")}>
            {f.inputType === "number" ? "0" : "Type here"}
          </div>
        </div>
      );
    case "TextArea":
      return (
        <div>
          {label}
          <div className={cn(boxed, "h-20 py-2 text-[#8696a0]")}>Type here</div>
        </div>
      );
    case "Dropdown":
      return (
        <div>
          {label}
          <div className={cn(boxed, "flex h-10 items-center justify-between")}>
            <span className="text-[#8696a0]">
              {f.options?.[0]?.title ?? "Select"}
            </span>
            <ChevronDown className="h-4 w-4 text-[#54656f]" />
          </div>
        </div>
      );
    case "DatePicker":
      return (
        <div>
          {label}
          <div className={cn(boxed, "flex h-10 items-center justify-between")}>
            <span className="text-[#8696a0]">dd/mm/yyyy</span>
            <CalendarDays className="h-4 w-4 text-[#54656f]" />
          </div>
        </div>
      );
    case "RadioButtonsGroup":
      return (
        <div>
          {label}
          <div className="space-y-2">
            {(f.options ?? []).map((o, i) => (
              <div key={o.id} className="flex items-center gap-2.5">
                <span
                  className={cn(
                    "grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border-2",
                    i === 0 ? "border-[#008069]" : "border-[#b3b9bd]",
                  )}
                >
                  {i === 0 && (
                    <span className="h-2 w-2 rounded-full bg-[#008069]" />
                  )}
                </span>
                <span className="text-[13px] text-[#111b21]">{o.title}</span>
              </div>
            ))}
          </div>
        </div>
      );
    case "CheckboxGroup":
      return (
        <div>
          {label}
          <div className="space-y-2">
            {(f.options ?? []).map((o, i) => (
              <div key={o.id} className="flex items-center gap-2.5">
                <span
                  className={cn(
                    "grid h-[18px] w-[18px] shrink-0 place-items-center rounded border-2",
                    i === 0
                      ? "border-[#008069] bg-[#008069]"
                      : "border-[#b3b9bd]",
                  )}
                >
                  {i === 0 && <Check className="h-3 w-3 text-white" />}
                </span>
                <span className="text-[13px] text-[#111b21]">{o.title}</span>
              </div>
            ))}
          </div>
        </div>
      );
    case "ChipsSelector":
      return (
        <div>
          {label}
          <div className="flex flex-wrap gap-1.5">
            {(f.options ?? []).map((o, i) => (
              <span
                key={o.id}
                className={cn(
                  "rounded-full border px-3 py-1 text-[12.5px]",
                  i === 0
                    ? "border-[#008069] bg-[#e7f4ef] text-[#008069]"
                    : "border-[#d1d7db] text-[#3b4a54]",
                )}
              >
                {o.title}
              </span>
            ))}
          </div>
        </div>
      );
    case "OptIn":
      return (
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded border-2 border-[#b3b9bd]" />
          <span className="text-[12.5px] leading-snug text-[#111b21]">
            {f.label}
            {f.required && <span className="ml-0.5 text-[#d32f2f]">*</span>}
          </span>
        </div>
      );
    case "PhotoPicker":
    case "DocumentPicker":
      return (
        <div>
          {label}
          <div className="flex items-center gap-2.5 rounded-lg border border-dashed border-[#d1d7db] bg-[#f7f8fa] px-3 py-3">
            {f.type === "PhotoPicker" ? (
              <ImageIcon className="h-4 w-4 shrink-0 text-[#54656f]" />
            ) : (
              <FileUp className="h-4 w-4 shrink-0 text-[#54656f]" />
            )}
            <span className="text-[12.5px] text-[#3b4a54]">
              {f.type === "PhotoPicker" ? "Add photo" : "Add document"}
              {f.maxFiles ? ` · up to ${f.maxFiles}` : ""}
            </span>
          </div>
        </div>
      );
    default:
      return null;
  }
}

/* --------------------------- Meta preview dialog -------------------------- */

/**
 * Embeds Meta's own Flow preview in an iframe.
 *
 * Our device-frame preview is a drawing — faithful to the schema, but static.
 * Meta renders the real thing at a shareable preview URL and explicitly
 * supports embedding it elsewhere, so this is the one way to show a merchant
 * the actual Flow, and with Interactive on, to let them tap through it.
 *
 * The URL comes from GET /{FLOW-ID}?fields=preview and lives for 30 days, so
 * it is fetched per open rather than cached — a stale link renders a Meta error
 * page inside the frame, which is worse than a short wait.
 *
 * Without a live Meta connection there is nothing to embed: a preview URL is a
 * Meta artifact, not data we can seed. In that case we say so plainly and show
 * the exact call that would produce it, instead of framing a broken URL.
 */
function MetaPreviewDialog({
  flow,
  open,
  onOpenChange,
}: {
  flow: AvailableFlow;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const live = isRealMeta();
  const [link, setLink] = useState<FlowPreviewLink | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [interactive, setInteractive] = useState(false);
  const [debug, setDebug] = useState(false);

  useEffect(() => {
    if (!open || !live) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchFlowPreview(flow.flowId)
      .then((l) => {
        if (!cancelled) setLink(l);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError((e as Error).message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, live, flow.flowId]);

  const src = link
    ? flowPreviewUrl(link.url, {
        interactive,
        debug,
        screen: flow.entryScreenId,
      })
    : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-hidden">
        <DialogHeader>
          <DialogTitle className="text-[15px]">
            Meta preview · {flow.name}
          </DialogTitle>
          <DialogDescription className="text-[12px]">
            Rendered by Meta from the published Flow — the real thing, not our
            approximation.
          </DialogDescription>
        </DialogHeader>

        {/* Meta's own preview toggles. Interactive makes the frame runnable;
           debug adds its actions panel. */}
        <div className="flex flex-wrap items-center gap-4 border-y border-border py-2.5">
          <label className="flex items-center gap-2 text-[12px] text-foreground">
            <Checkbox
              checked={interactive}
              onCheckedChange={(v) => setInteractive(v === true)}
              disabled={!src}
            />
            Interactive
          </label>
          <label className="flex items-center gap-2 text-[12px] text-foreground">
            <Checkbox
              checked={debug}
              onCheckedChange={(v) => setDebug(v === true)}
              disabled={!src}
            />
            Show actions panel
          </label>
          {link?.expiresAt && (
            <span className="ml-auto text-[11px] text-muted-foreground">
              Link expires {shortDate(link.expiresAt)}
            </span>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-border bg-muted/30">
          {!live ? (
            <NoLivePreview flow={flow} />
          ) : loading ? (
            <div className="grid h-[62vh] place-items-center text-[13px] text-muted-foreground">
              Fetching preview link from Meta…
            </div>
          ) : error ? (
            <div className="grid h-[62vh] place-items-center px-8 text-center">
              <div>
                <p className="text-[13px] font-medium text-destructive">
                  Could not load the Meta preview
                </p>
                <p className="mx-auto mt-1 max-w-md text-[12px] text-muted-foreground">
                  {error}
                </p>
              </div>
            </div>
          ) : src ? (
            <iframe
              key={src}
              src={src}
              title={`Meta preview of ${flow.name}`}
              className="h-[62vh] w-full border-0 bg-white"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              referrerPolicy="no-referrer"
            />
          ) : null}
        </div>

        <DialogFooter className="sm:justify-between">
          <p className="text-[11px] text-muted-foreground">
            {flow.status === "PUBLISHED"
              ? "Previewing the published version."
              : "Draft and deprecated Flows may not render."}
          </p>
          {src && (
            <Button variant="outline" size="sm" asChild>
              <a href={src} target="_blank" rel="noreferrer">
                <ExternalLink className="mr-1 h-3.5 w-3.5" /> Open in a new tab
              </a>
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Shown when no live Meta connection is configured. */
function NoLivePreview({ flow }: { flow: AvailableFlow }) {
  return (
    <div className="grid h-[62vh] place-items-center px-8 text-center">
      <div className="max-w-md">
        <div className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-xl bg-secondary text-muted-foreground">
          <MonitorPlay className="h-5 w-5" />
        </div>
        <p className="text-[13.5px] font-medium text-foreground">
          Needs a live Meta connection
        </p>
        <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
          Meta mints the preview link itself, so there is nothing to embed
          against seed data. With a connected WABA, Pi calls:
        </p>
        <code className="mt-3 block rounded-md border border-border bg-background px-3 py-2 text-left font-mono text-[11px] text-foreground">
          GET /{flow.flowId}?fields=preview
        </code>
        <p className="mt-3 text-[11.5px] text-muted-foreground">
          The link it returns is public, unguessable and valid for 30 days.
          Until then, use the Preview tab for a schema-accurate render.
        </p>
      </div>
    </div>
  );
}

/* ------------------------------ Empty state ------------------------------ */

function EmptyState({
  hasQuery,
  wabaName,
}: {
  hasQuery: boolean;
  wabaName: string;
}) {
  if (hasQuery) {
    return (
      <div className="px-4 py-16 text-center text-[13px] text-muted-foreground">
        No Flow Forms match your search.
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-16 text-center">
      <p className="text-[13px] font-medium text-foreground">
        No Flow Forms on {wabaName}
      </p>
      <p className="max-w-sm text-[12px] text-muted-foreground">
        Flows are built in Meta's Flow Builder and mirrored here read-only.
        Create one in WhatsApp Manager, publish it, then re-sync to attach it to
        a template.
      </p>
      <Button size="sm" className="mt-1 gap-1.5 text-xs" asChild>
        <a href={FLOW_MANAGER_URL} target="_blank" rel="noreferrer">
          <ExternalLink className="h-3.5 w-3.5" /> Create in Meta
        </a>
      </Button>
    </div>
  );
}

/* --------------------------------- Tags ---------------------------------- */

/** Matches the Templates StatusTag (rounded-full + leading dot) — Flow Forms
 *  sits beside Templates in Building Blocks, so the two should read alike. */
function StatusTag({ status }: { status: FlowFormStatus }) {
  const tone =
    status === "PUBLISHED"
      ? "border-success/30 bg-success/10 text-success"
      : status === "DRAFT"
        ? "border-border bg-secondary text-muted-foreground"
        : "border-destructive/30 bg-destructive/10 text-destructive";
  const Icon =
    status === "PUBLISHED"
      ? CheckCircle2
      : status === "DRAFT"
        ? CircleDashed
        : XCircle;
  const label = status.charAt(0) + status.slice(1).toLowerCase();
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium",
        tone,
      )}
    >
      <Icon className="h-3 w-3" />
      {label}
    </span>
  );
}

function CategoryTag({
  categories,
}: {
  categories: AvailableFlow["categories"];
}) {
  const [first, ...rest] = categories;
  if (!first) return <span className="text-muted-foreground/60"> - </span>;
  return (
    <span className="flex min-w-0 items-center gap-1">
      <span className="inline-flex min-w-0 items-center rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
        <span className="truncate">{FLOW_CATEGORY_LABELS[first]}</span>
      </span>
      {rest.length > 0 && (
        <span className="shrink-0 text-[10.5px] text-muted-foreground">
          +{rest.length}
        </span>
      )}
    </span>
  );
}

/* -------------------------------- Helpers -------------------------------- */

function shortDate(iso: string): string {
  const d = new Date(iso);
  const month = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ][d.getMonth()];
  return `${d.getDate()} ${month} ${d.getFullYear()}`;
}

function relativeTime(iso: string): string {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return shortDate(iso);
}
