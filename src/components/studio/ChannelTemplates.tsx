import { Link } from "@tanstack/react-router";
import { MessageCircle, MessageSquare, MessageSquareText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { WhatsAppTemplates } from "@/components/integrations/WhatsAppTemplates";
import { SmsTemplates } from "@/components/integrations/SmsTemplates";
import { RcsTemplates } from "@/components/integrations/RcsTemplates";
import { WorkspaceSelectorStrip } from "@/components/integrations/WorkspaceSelectorStrip";
import { useWabaConnection } from "@/lib/waba-store";
import { useWaTemplates } from "@/lib/waba-templates-store";
import { useSmsConfig, useSmsTemplates } from "@/lib/sms-store";
import { useRcsConfig, useRcsTemplates } from "@/lib/rcs-store";

export type TemplateChannelTab = "whatsapp" | "sms" | "rcs";
export type ChannelTemplateCounts = Record<TemplateChannelTab, number>;

/**
 * Live per-channel template counts. WhatsApp counts the selected WABA only
 * (templates are WABA-scoped in Meta's model), matching v2's Templates page.
 */
export function useChannelTemplateCounts(): ChannelTemplateCounts {
  const waba = useWabaConnection();
  const wa = useWaTemplates();
  const sms = useSmsTemplates();
  const rcs = useRcsTemplates();
  const waCount = waba ? wa.filter((t) => t.wabaId === waba.waba.id).length : 0;
  return { whatsapp: waCount, sms: sms.length, rcs: rcs.length };
}

const CHANNEL_TABS: { id: TemplateChannelTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "whatsapp", label: "WhatsApp", icon: MessageCircle },
  { id: "sms", label: "SMS", icon: MessageSquare },
  { id: "rcs", label: "RCS", icon: MessageSquareText },
];

/**
 * Templates → Channel Templates. This is v2's Templates page body, unchanged:
 * WhatsApp / SMS / RCS sub-tabs with counts, the WABA workspace strip on
 * WhatsApp, and each channel's own template manager (list + full-page builder).
 * The only additions live inside the builders (AI Assist).
 */
export function ChannelTemplates({ channel, onChannelChange, counts }: {
  channel: TemplateChannelTab;
  onChannelChange: (c: TemplateChannelTab) => void;
  counts: ChannelTemplateCounts;
}) {
  const waba = useWabaConnection();
  const smsConfig = useSmsConfig();
  const rcsConfig = useRcsConfig();

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 px-8 pb-4">
        <div role="tablist" aria-label="Channel" className="inline-flex items-center gap-1 rounded-lg border border-border bg-secondary/50 p-0.5">
          {CHANNEL_TABS.map((c) => {
            const active = c.id === channel;
            return (
              <button
                key={c.id}
                role="tab"
                aria-selected={active}
                onClick={() => onChannelChange(c.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors",
                  active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <c.icon className="h-3.5 w-3.5" />
                {c.label}
                <span className="rounded-full bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">{counts[c.id]}</span>
              </button>
            );
          })}
        </div>

        {/* Templates are WABA-scoped: surface the workspace switcher, sans the
            "+ Add" affordances (Embedded Signup lives on the channel page). */}
        {channel === "whatsapp" && waba && <WorkspaceSelectorStrip />}
      </div>

      <div className="min-h-0 flex-1">
        {channel === "whatsapp" ? (
          waba ? <WhatsAppTemplates waba={waba} /> : <WhatsAppNotConnected />
        ) : channel === "sms" ? (
          <SmsTemplates config={smsConfig} />
        ) : (
          <RcsTemplates config={rcsConfig} />
        )}
      </div>
    </div>
  );
}

function WhatsAppNotConnected() {
  return (
    <div className="px-8 pt-2">
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/40 px-6 py-20 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-secondary">
          <MessageCircle className="h-6 w-6 text-muted-foreground" />
        </div>
        <h3 className="text-base font-semibold">WhatsApp is not connected</h3>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          Connect a WhatsApp Business account to sync its message templates here.
        </p>
        <Button size="sm" className="mt-5 h-8 text-xs" asChild>
          <Link to="/channels/whatsapp">Go to WhatsApp setup</Link>
        </Button>
      </div>
    </div>
  );
}
