import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { WhatsAppFreeformWorkflows } from "@/components/integrations/WhatsAppFreeformWorkflows";

export const Route = createFileRoute("/whatsapp-flows")({
  component: WhatsAppFlowsPage,
  head: () => ({
    meta: [
      { title: "WhatsApp Flows · Pi Commerce Enterprise" },
      { name: "description", content: "Reusable WhatsApp conversation flows for the service window." },
    ],
  }),
});

function WhatsAppFlowsPage() {
  return (
    <AppShell bare>
      <div className="flex h-full flex-col">
        <div className="shrink-0 px-8 pt-6">
          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold tracking-tight">WhatsApp Flows</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Reusable conversation flows for WhatsApp's 24-hour service window, built on the canvas.
            </p>
          </div>
        </div>

        <div className="min-h-0 flex-1">
          <WhatsAppFreeformWorkflows />
        </div>
      </div>
    </AppShell>
  );
}
