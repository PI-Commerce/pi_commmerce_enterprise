import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { PageTabs } from "@/components/app/Tabs";
import { Button } from "@/components/ui/button";
import { MessageCircle } from "lucide-react";
import { WhatsAppTemplates } from "@/components/integrations/WhatsAppTemplates";
import { SmsTemplates } from "@/components/integrations/SmsTemplates";
import { RcsTemplates } from "@/components/integrations/RcsTemplates";
import { WorkspaceSelectorStrip } from "@/components/integrations/WorkspaceSelectorStrip";
import { useWabaConnection } from "@/lib/waba-store";
import { templatesForWaba } from "@/lib/waba-templates";
import { useSmsConfig, useSmsTemplates } from "@/lib/sms-store";
import { useRcsConfig, useRcsTemplates } from "@/lib/rcs-store";

export const Route = createFileRoute("/templates")({
  component: TemplatesPage,
  head: () => ({
    meta: [
      { title: "Templates · Pi Commerce Enterprise" },
      { name: "description", content: "Message templates across every channel." },
    ],
  }),
});

type Tab = "whatsapp" | "sms" | "rcs";

function TemplatesPage() {
  const waba = useWabaConnection();
  const smsConfig = useSmsConfig();
  const smsTemplates = useSmsTemplates();
  const rcsConfig = useRcsConfig();
  const rcsTemplates = useRcsTemplates();
  const [tab, setTab] = useState<Tab>("whatsapp");
  const waCount = waba ? templatesForWaba(waba.waba.id).length : 0;

  return (
    <AppShell bare>
      <div className="flex h-full flex-col">
        <div className="shrink-0 px-8 pt-6">
          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold tracking-tight">Templates</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Message templates across every channel, ready for journeys and broadcasts.
            </p>
          </div>

          <div className="mt-6">
            <PageTabs<Tab>
              value={tab}
              onChange={setTab}
              tabs={[
                { id: "whatsapp", label: "WhatsApp", count: waCount },
                { id: "sms", label: "SMS", count: smsTemplates.length },
                { id: "rcs", label: "RCS", count: rcsTemplates.length },
              ]}
            />
          </div>

          {/* Templates are WABA-scoped — surface the workspace switcher, sans
              the "+ Add" affordances (Embedded Signup lives on the channel page). */}
          {tab === "whatsapp" && waba && <WorkspaceSelectorStrip />}
        </div>

        <div className="min-h-0 flex-1">
          {tab === "whatsapp" ? (
            waba ? (
              <WhatsAppTemplates waba={waba} />
            ) : (
              <WhatsAppNotConnected />
            )
          ) : tab === "sms" ? (
            <SmsTemplates config={smsConfig} />
          ) : (
            <RcsTemplates config={rcsConfig} />
          )}
        </div>
      </div>
    </AppShell>
  );
}

function WhatsAppNotConnected() {
  return (
    <div className="px-8 pt-6">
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
