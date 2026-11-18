import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { SmsOverview } from "@/components/integrations/SmsOverview";
import { useSmsConfig } from "@/lib/sms-store";

export const Route = createFileRoute("/channels/sms")({
  component: SmsManage,
  head: () => ({ meta: [{ title: "SMS · Pi Commerce Enterprise" }] }),
});

/**
 * Channels → SMS. A thin header over the Overview (the DLT setup). SMS templates
 * are no longer mirrored here — they live in **Pi Studio**, the single
 * cross-channel template registry (SMS entries are imported from the DLT portal,
 * view-only).
 *
 * The header carries no connection actions: SMS is provisioned by Pi Commerce
 * operations from the backend, so there is no connect / reconnect / disconnect
 * lifecycle for the client to drive, and therefore no not-connected empty state
 * either (see {@link SmsOverview}).
 */
function SmsManage() {
  const config = useSmsConfig();

  return (
    <AppShell bare>
      <div className="flex h-full flex-col">
        {/* Page header */}
        <div className="shrink-0 px-8 pt-6">
          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold tracking-tight">SMS</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Your DLT registration. Templates for SMS campaign nodes live in Pi Studio.
            </p>
          </div>
        </div>

        {/* Body */}
        <div className="mt-6 min-h-0 flex-1">
          <SmsOverview config={config} />
        </div>
      </div>
    </AppShell>
  );
}
