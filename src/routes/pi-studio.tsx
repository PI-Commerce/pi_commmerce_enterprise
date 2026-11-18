import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { PageTabs } from "@/components/app/Tabs";
import { StudioExplore } from "@/components/studio/StudioExplore";
import { StudioTemplates } from "@/components/studio/StudioTemplates";
import { StudioAssets } from "@/components/studio/StudioAssets";
import { BrandKit } from "@/components/studio/BrandKit";
import { useStudioTemplates } from "@/lib/studio-model";
import { useStudioAssets } from "@/lib/studio-assets";
import { EXPLORE_ITEMS } from "@/lib/studio-explore";

export const Route = createFileRoute("/pi-studio")({
  component: PiStudio,
  head: () => ({ meta: [{ title: "Pi Studio · Pi Commerce Enterprise" }] }),
});

type Tab = "explore" | "templates" | "assets" | "brand";

/**
 * Pi Studio — the unified template + asset workspace across every channel.
 *
 * Surfaces: **Explore** (a gallery of ready-to-use workflows, templates and
 * agents that drop straight into their builders), **Templates** (one registry
 * spanning WhatsApp / RCS / SMS), **Assets** (the shared media library) and the
 * **Brand kit**. Same page shape as the Channels pages: a thin header, then
 * tabbed bodies. Data is read from the channel template stores (plus the
 * WhatsApp seed) and the net-new asset store. Auditing is not a separate tab —
 * it's surfaced per-template (the "Updated" column and the History timeline in
 * each template's preview).
 */
function PiStudio() {
  const templates = useStudioTemplates();
  const assets = useStudioAssets();
  const [tab, setTab] = useState<Tab>("explore");

  return (
    <AppShell bare>
      <div className="flex h-full flex-col">
        {/* Page header */}
        <div className="shrink-0 px-8 pt-6">
          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold tracking-tight">Pi Studio</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              One place to build and manage templates for every channel, and the media that powers them.
            </p>
          </div>

          <div className="mt-6">
            <PageTabs<Tab>
              value={tab}
              onChange={setTab}
              tabs={[
                { id: "explore", label: "Explore", count: EXPLORE_ITEMS.length },
                { id: "templates", label: "Channel Templates", count: templates.length },
                { id: "assets", label: "Assets", count: assets.length },
                { id: "brand", label: "Brand kit" },
              ]}
            />
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1">
          {tab === "explore" ? <StudioExplore />
            : tab === "templates" ? <StudioTemplates />
            : tab === "assets" ? <StudioAssets />
            : <BrandKit />}
        </div>
      </div>
    </AppShell>
  );
}
