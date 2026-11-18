import { useMemo } from "react";
import {
  Pencil, CopyPlus, Trash2, Video, FileText, Image as ImageIcon,
} from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  CHANNEL_META, STATUS_META, type StudioTemplate,
} from "@/lib/studio-model";
import { fillVariables } from "@/lib/waba-templates";
import { fillRcsVariables, templatePlaceholders } from "@/lib/rcs-templates";
import { fillSmsVariables, smsPlaceholders, smsSegments } from "@/lib/sms-templates";
import { useRcsConfig } from "@/lib/rcs-store";
import { agentById, providerForAgent } from "@/lib/rcs-config";
import { useStudioAudit, relativeTime } from "@/lib/studio-audit";
import { templateCapabilities, lastTouchFrom, historyFor } from "@/lib/studio-governance";
import {
  PhoneScreen, WaButtonIcon, RcsButtonIcon, WA_SAMPLES, namedValues, GovernanceBanner,
} from "@/components/studio/StudioTemplateEditor";

/**
 * Read-only preview of a Studio template. Clicking a template tile opens this
 * (rather than jumping straight into the editor): it renders the message exactly
 * as the recipient will see it, with the key metadata and the governance that
 * applies to its channel.
 *
 * The footer is *capability-driven* (`templateCapabilities`): an in-review
 * template offers **Duplicate to edit**, an approved one **Edit & resubmit**, and
 * an SMS template — authored on the DLT portal — is view-only here. A per-template
 * **history** replaces the old global activity feed.
 */
export function StudioTemplatePreview({
  template, open, onOpenChange, onEdit, onClone, onDelete,
}: {
  template: StudioTemplate | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: () => void;
  onClone: () => void;
  onDelete: () => void;
}) {
  const config = useRcsConfig();
  const events = useStudioAudit();

  const last = template ? lastTouchFrom(events, template) : undefined;
  const history = template ? historyFor(events, template) : [];

  const meta = useMemo<{ label: string; value: React.ReactNode }[]>(() => {
    if (!template) return [];
    const t = template;
    const rows: { label: string; value: React.ReactNode }[] = [];
    if (t.raw.channel === "whatsapp") {
      const w = t.raw.template;
      rows.push(
        { label: "Category", value: w.category },
        { label: "Language", value: w.language },
        { label: "Format", value: t.contentType },
        { label: "Variables", value: t.variables },
      );
    } else if (t.raw.channel === "rcs") {
      const r = t.raw.template;
      rows.push(
        { label: "Agent", value: agentById(config, r.agentId)?.name ?? r.agentId },
        { label: "Provider", value: providerForAgent(config, r.agentId) ?? "—" },
        { label: "Type", value: t.contentType },
        { label: "Variables", value: t.variables },
      );
    } else {
      const s = t.raw.template;
      rows.push(
        { label: "Sender ID", value: s.senderId || "—" },
        { label: "SMS type", value: s.smsType },
        { label: "Category", value: s.category },
        { label: "DLT Template ID", value: <span className="font-mono text-[11.5px]">{s.id}</span> },
      );
    }
    rows.push({ label: "Created", value: t.createdAt });
    rows.push({
      label: "Last updated",
      value: last ? `${last.actor} · ${relativeTime(last.at)}` : t.createdAt,
    });
    return rows;
  }, [template, config, last]);

  if (!template) return null;
  const t = template;
  const caps = templateCapabilities(t);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span className="truncate">{t.name}</span>
            <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium", CHANNEL_META[t.channel].badge)}>
              {CHANNEL_META[t.channel].label}
            </span>
            <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium", STATUS_META[t.status].badge)}>
              {STATUS_META[t.status].label}
            </span>
          </DialogTitle>
          <DialogDescription>
            Read-only preview as the recipient will see it.
          </DialogDescription>
        </DialogHeader>

        {caps.note && (
          <GovernanceBanner tone={caps.requiresReapproval || caps.locked ? "warn" : "info"}>
            {caps.note}
          </GovernanceBanner>
        )}

        <div className="grid gap-5 md:grid-cols-[1fr_320px]">
          {/* Metadata + raw body + history */}
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-x-4 gap-y-3">
              {meta.map((m) => (
                <div key={m.label} className="space-y-0.5">
                  <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{m.label}</p>
                  <p className="text-[12.5px] font-medium text-foreground">{m.value ?? "—"}</p>
                </div>
              ))}
            </div>
            <div className="space-y-1">
              <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Template body</p>
              <pre className="whitespace-pre-wrap rounded-lg border border-border bg-secondary/40 px-3 py-2.5 font-sans text-[12.5px] leading-relaxed text-foreground">
                {t.body}
              </pre>
            </div>
            <TemplateHistory history={history} />
          </div>

          {/* Channel preview */}
          <div className="space-y-2">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Preview</p>
            <ChannelPreview template={t} config={config} />
          </div>
        </div>

        <DialogFooter className="items-center">
          {caps.canDelete && (
            <Button
              variant="ghost"
              size="sm"
              className="mr-auto text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={onDelete}
            >
              <Trash2 className="mr-1.5 h-4 w-4" /> Delete
            </Button>
          )}
          {caps.locked ? (
            // In review → read-only. The only way to change it is to duplicate.
            <Button size="sm" onClick={onClone}>
              <CopyPlus className="mr-1.5 h-4 w-4" /> {caps.editLabel}
            </Button>
          ) : (
            <>
              {caps.canClone && (
                <Button variant="outline" size="sm" onClick={onClone}>
                  <CopyPlus className="mr-1.5 h-4 w-4" /> Duplicate
                </Button>
              )}
              {caps.canEdit && (
                <Button size="sm" onClick={onEdit}>
                  <Pencil className="mr-1.5 h-4 w-4" /> {caps.editLabel}
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Per-template change log — the governance "last updated by / history" surface. */
function TemplateHistory({ history }: { history: ReturnType<typeof historyFor> }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">History</p>
      {history.length === 0 ? (
        <p className="text-[12px] text-muted-foreground">No changes recorded in Pi Studio yet.</p>
      ) : (
        <ul className="space-y-2.5">
          {history.map((e) => (
            <li key={e.id} className="flex gap-2.5">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/60" />
              <div className="space-y-0.5">
                <p className="text-[12.5px] text-foreground">
                  <span className="font-medium capitalize">{e.action}</span>
                  {e.detail ? <span className="text-muted-foreground"> · {e.detail}</span> : null}
                </p>
                <p className="text-[11px] text-muted-foreground">{e.actor} · {relativeTime(e.at)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ChannelPreview({ template, config }: {
  template: StudioTemplate;
  config: ReturnType<typeof useRcsConfig>;
}) {
  const t = template;

  if (t.raw.channel === "whatsapp") {
    const w = t.raw.template;
    return (
      <PhoneScreen caption="WhatsApp preview with sample values">
        <div className="overflow-hidden rounded-lg rounded-tl-sm bg-white text-[13px] shadow-sm dark:bg-zinc-700">
          {w.format !== "TEXT" && (
            <div className="flex h-24 items-center justify-center bg-black/5 dark:bg-white/5">
              <span className="flex flex-col items-center gap-1 text-muted-foreground">
                {w.format === "VIDEO" ? <Video className="h-6 w-6" /> : w.format === "DOCUMENT" ? <FileText className="h-6 w-6" /> : <ImageIcon className="h-6 w-6" />}
                <span className="text-[10px] uppercase">{w.format} header</span>
              </span>
            </div>
          )}
          <div className="space-y-1.5 px-3 py-2.5">
            {w.format === "TEXT" && w.header?.trim() && (
              <p className="font-semibold text-foreground dark:text-white">{fillVariables(w.header, WA_SAMPLES)}</p>
            )}
            <p className="whitespace-pre-wrap text-zinc-800 dark:text-zinc-100">{fillVariables(w.body, WA_SAMPLES)}</p>
            {w.footer?.trim() && <p className="text-[11px] text-muted-foreground">{w.footer}</p>}
            <p className="pt-0.5 text-right text-[10px] text-muted-foreground">11:30 AM</p>
          </div>
          {w.buttons && w.buttons.length > 0 && (
            <div className="divide-y divide-black/5 border-t border-black/5 dark:divide-white/10 dark:border-white/10">
              {w.buttons.map((b, i) => (
                <div key={i} className="flex items-center justify-center gap-1.5 py-2 text-[12.5px] font-medium text-sky-600 dark:text-sky-400">
                  <WaButtonIcon type={b.type} /> {b.text || "Button"}
                </div>
              ))}
            </div>
          )}
        </div>
      </PhoneScreen>
    );
  }

  if (t.raw.channel === "rcs") {
    const r = t.raw.template;
    const sample = namedValues(templatePlaceholders(r));
    const agentName = agentById(config, r.agentId)?.name ?? "RCS agent";
    return (
      <PhoneScreen caption={`RCS · ${agentName}`}>
        <div className="overflow-hidden rounded-lg rounded-tl-sm bg-white text-[13px] shadow-sm dark:bg-zinc-700">
          {r.type === "RICH_CARD" && (
            <div className="flex h-28 items-center justify-center bg-black/5 dark:bg-white/5">
              {r.media?.mediaType === "IMAGE" && r.media.url
                ? <img src={r.media.url} alt="" className="h-full w-full object-cover" />
                : <span className="flex flex-col items-center gap-1 text-muted-foreground">
                    {r.media?.mediaType === "VIDEO" ? <Video className="h-6 w-6" /> : <ImageIcon className="h-6 w-6" />}
                    <span className="text-[10px] uppercase">{r.media ? r.media.mediaType : "card media"}</span>
                  </span>}
            </div>
          )}
          <div className="space-y-1 px-3 py-2.5">
            {r.type === "RICH_CARD" && r.title?.trim() && (
              <p className="font-semibold text-foreground dark:text-white">{fillRcsVariables(r.title, sample)}</p>
            )}
            <p className="whitespace-pre-wrap text-zinc-800 dark:text-zinc-100">{fillRcsVariables(r.body, sample)}</p>
          </div>
        </div>
        {r.buttons && r.buttons.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {r.buttons.map((b, i) => (
              <span key={i} className="inline-flex items-center gap-1 rounded-full border border-sky-500/40 bg-white px-2.5 py-1 text-[11.5px] font-medium text-sky-700 dark:bg-zinc-700 dark:text-sky-300">
                <RcsButtonIcon type={b.type} /> {b.text || "Suggestion"}
              </span>
            ))}
          </div>
        )}
      </PhoneScreen>
    );
  }

  const s = t.raw.template;
  const sample = namedValues(smsPlaceholders(s.content));
  const filled = fillSmsVariables(s.content, sample);
  const seg = smsSegments(filled || s.content, s.smsType);
  return (
    <PhoneScreen caption={`SMS · ${s.senderId || "SENDER"}`}>
      <div className="rounded-lg rounded-tl-sm bg-white px-3 py-2.5 text-[13px] shadow-sm dark:bg-zinc-700">
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{s.senderId || "SENDER"}</p>
        <p className="whitespace-pre-wrap text-zinc-800 dark:text-zinc-100">{filled}</p>
      </div>
      <p className="mt-2 text-center text-[10px] text-muted-foreground">
        {seg.segments} SMS · {seg.encoding} · {seg.length} chars
      </p>
    </PhoneScreen>
  );
}
