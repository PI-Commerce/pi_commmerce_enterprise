import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { Button } from "@/components/ui/button";
import { MessageCircle } from "lucide-react";
import { FlowForms } from "@/components/integrations/FlowForms";
import { WorkspaceSelectorStrip } from "@/components/integrations/WorkspaceSelectorStrip";
import { useWabaConnection } from "@/lib/waba-store";

export const Route = createFileRoute("/flow-forms")({
  component: FlowFormsPage,
  head: () => ({
    meta: [
      { title: "Flow Forms · Pi Commerce Enterprise" },
      {
        name: "description",
        content:
          "WhatsApp Flows mirrored from Meta, ready to attach to templates.",
      },
    ],
  }),
});

function FlowFormsPage() {
  const waba = useWabaConnection();

  return (
    <AppShell bare>
      <div className="flex h-full flex-col">
        <div className="shrink-0 px-8 pt-6">
          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold tracking-tight">
              Flow Forms
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              WhatsApp Flows from Meta — structured forms customers fill in
              without leaving the chat. Attach one to a template button or a
              journey step.
            </p>
          </div>

          {/* Flows are WABA-owned assets, so the workspace switcher applies —
              sans "+ Add" (Embedded Signup lives on the channel page). */}
          {waba && <WorkspaceSelectorStrip />}
        </div>

        <div className="min-h-0 flex-1">
          {waba ? (
            <FlowForms wabaId={waba.waba.id} wabaName={waba.waba.name} />
          ) : (
            <WhatsAppNotConnected />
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
          Connect a WhatsApp Business account to sync its Flows here.
        </p>
        <Button size="sm" className="mt-5 h-8 text-xs" asChild>
          <Link to="/channels/whatsapp">Go to WhatsApp setup</Link>
        </Button>
      </div>
    </div>
  );
}
