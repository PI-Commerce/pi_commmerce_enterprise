import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { RcsOverview } from "@/components/integrations/RcsOverview";
import { useRcsConfig } from "@/lib/rcs-store";

export const Route = createFileRoute("/channels/rcs")({
  component: RcsManage,
  head: () => ({ meta: [{ title: "RCS · Pi Commerce Enterprise" }] }),
});

/**
 * Channels → RCS. A thin header over the Overview (the brand/bot setup). RCS
 * templates are no longer managed here — they live in **Pi Studio**, the single
 * cross-channel template registry, so provider approval (Jio / Netcore-VI) and
 * status have one home.
 *
 * RCS is provisioned by Pi Commerce operations from the backend (brands + bots
 * onboarded via the DLT/vendor flow), so the header carries no connection
 * actions and there is no not-connected empty state (see {@link RcsOverview}).
 */
function RcsManage() {
  const config = useRcsConfig();

  return (
    <AppShell bare>
      <div className="flex h-full flex-col">
        {/* Page header */}
        <div className="shrink-0 px-8 pt-6">
          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold tracking-tight">RCS</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Your registered brands and agents. Templates for RCS campaign nodes live in Pi Studio.
            </p>
          </div>
        </div>

        {/* Body */}
        <div className="mt-6 min-h-0 flex-1">
          <RcsOverview config={config} />
        </div>
      </div>
    </AppShell>
  );
}
