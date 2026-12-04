import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { PageTabs } from "@/components/app/Tabs";
import { ChannelTemplates, useChannelTemplateCounts, type TemplateChannelTab } from "@/components/studio/ChannelTemplates";
import { StudioAssets } from "@/components/studio/StudioAssets";
import { BrandKit } from "@/components/studio/BrandKit";
import { StudioExplore } from "@/components/studio/StudioExplore";
import { useStudioAssets, activeAssets } from "@/lib/studio-assets";
import { EXPLORE_ITEMS } from "@/lib/studio-explore";

type Tab = "channels" | "assets" | "brand" | "explore";

const TABS: readonly Tab[] = ["channels", "assets", "brand", "explore"];
const CHANNELS: readonly TemplateChannelTab[] = ["whatsapp", "sms", "rcs"];

type TemplatesSearch = { tab?: Tab; channel?: TemplateChannelTab };

export const Route = createFileRoute("/templates")({
  validateSearch: (s: Record<string, unknown>): TemplatesSearch => ({
    tab: TABS.includes(s.tab as Tab) ? (s.tab as Tab) : undefined,
    channel: CHANNELS.includes(s.channel as TemplateChannelTab) ? (s.channel as TemplateChannelTab) : undefined,
  }),
  component: TemplatesPage,
  head: () => ({
    meta: [
      { title: "Templates · Pi Commerce Enterprise" },
      { name: "description", content: "Message templates for every channel, the media that powers them and the brand that keeps them consistent." },
    ],
  }),
});

/**
 * Templates: the cross-channel content workspace (formerly "Pi Studio").
 *
 * Four sections, in this order:
 *  1. **Channel Templates**: v2's template manager, unchanged (WhatsApp / SMS / RCS
 *     sub-tabs, the WABA workspace strip, v2 lists and full-page builders), plus
 *     AI Assist inside each builder.
 *  2. **Assets**: the shared media library every channel draws from.
 *  3. **Brand kit**: the brand context that governs on-brand AI generation.
 *  4. **Explore**: ready-to-use starting points that drop into the right builder.
 *
 * The active tab and channel live in the URL (`?tab=…&channel=…`) so the sidebar,
 * Explore's "Use this" handoff and deep links can all land on the right section.
 */
function TemplatesPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/templates" });
  const assets = useStudioAssets();
  const counts = useChannelTemplateCounts();

  const tab: Tab = search.tab ?? "channels";
  const channel: TemplateChannelTab = search.channel ?? "whatsapp";

  const setTab = (next: Tab) =>
    navigate({ search: (prev) => ({ ...prev, tab: next }), replace: true });
  const setChannel = (next: TemplateChannelTab) =>
    navigate({ search: (prev) => ({ ...prev, tab: "channels", channel: next }), replace: true });

  return (
    <AppShell bare>
      <div className="flex h-full flex-col">
        {/* Page header */}
        <div className="shrink-0 px-8 pt-6">
          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold tracking-tight">Templates</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Message templates across every channel, the media that powers them, and the brand that keeps them consistent.
            </p>
          </div>

          <div className="mt-6">
            <PageTabs<Tab>
              value={tab}
              onChange={setTab}
              tabs={[
                { id: "channels", label: "Channel Templates", count: counts.whatsapp + counts.sms + counts.rcs },
                { id: "assets", label: "Assets", count: activeAssets(assets).length },
                { id: "brand", label: "Brand kit" },
                { id: "explore", label: "Explore", count: EXPLORE_ITEMS.length },
              ]}
            />
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1">
          {tab === "channels" ? (
            <ChannelTemplates channel={channel} onChannelChange={setChannel} counts={counts} />
          ) : tab === "assets" ? (
            <StudioAssets />
          ) : tab === "brand" ? (
            <BrandKit />
          ) : (
            <StudioExplore onUseTemplate={(ch) => setChannel(ch)} />
          )}
        </div>
      </div>
    </AppShell>
  );
}
