import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PhoneCall, Plus } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { PageTabs } from "@/components/app/Tabs";
import { Button } from "@/components/ui/button";
import { VoiceOverview } from "@/components/integrations/VoiceOverview";
import { VoiceNumbers } from "@/components/integrations/VoiceNumbers";
import { VoiceNumberSheet } from "@/components/integrations/VoiceNumberSheet";
import { VoicePools } from "@/components/integrations/VoicePools";
import { VoiceConnections, VoiceConnectionSheet } from "@/components/integrations/VoiceConnections";
import { VoiceAddNumbersDialog, VoiceConnectDialog, type ConnectStart } from "@/components/integrations/VoiceConnectDialog";
import { VoiceGetNumberDialog, type GetNumberPath } from "@/components/integrations/VoiceGetNumberDialog";
import { VoiceTestDialog } from "@/components/integrations/VoiceTestDialog";
import { VoiceCallLog } from "@/components/integrations/VoiceCallLog";
import { PhaseLegend, PhaseSwitch, PhaseTag } from "@/components/integrations/VoiceParts";
import { usePools, useVoiceConnections, useVoiceNumbers } from "@/lib/voice-store";

type Tab = "overview" | "numbers" | "pools" | "connections" | "calls";
type Search = { tab?: Tab; number?: string };

export const Route = createFileRoute("/channels/voice")({
  component: VoiceManage,
  validateSearch: (s: Record<string, unknown>): Search => ({
    tab: typeof s.tab === "string" && ["overview", "numbers", "pools", "connections", "calls"].includes(s.tab) ? (s.tab as Tab) : undefined,
    number: typeof s.number === "string" ? s.number : undefined,
  }),
  head: () => ({ meta: [{ title: "Voice · Pi Commerce Enterprise" }] }),
});

/**
 * Channels -> Voice. Everything about phone numbers, for someone who has
 * never set up telephony:
 *  - Overview: a four-step setup guide, ready-made setups, what's connected.
 *  - Numbers: every number and what answers it (agent, call flow, forward).
 *  - Pools: caller IDs that outgoing calls take turns with.
 *  - Connections: Pi Commerce numbers (KYC), provider accounts, internet and
 *    private SIP trunks, app calling.
 *  - Calls: recent calls and where each ended up.
 * "Get a number" walks through renting, using a provider's number, forwarding
 * an existing number, or connecting a phone system, then who answers and a
 * test call. Call flows (menu IVRs) live in Engage -> Inbound.
 */
function VoiceManage() {
  const search = Route.useSearch();
  const numbers = useVoiceNumbers();
  const connections = useVoiceConnections();
  const pools = usePools();
  const [tab, setTab] = useState<Tab>(search.tab ?? "overview");
  const [numberId, setNumberId] = useState<string | null>(null);
  const [connectionId, setConnectionId] = useState<string | null>(null);
  const [getOpen, setGetOpen] = useState(false);
  const [getStart, setGetStart] = useState<GetNumberPath | undefined>();
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectStart, setConnectStart] = useState<ConnectStart>("choose");
  const [addFor, setAddFor] = useState<{ connectionId: string | null } | null>(null);
  const [testFor, setTestFor] = useState<{ numberId: string | null } | null>(null);

  // Deep link from Inbound: /channels/voice?number=pn_x opens that number.
  useEffect(() => {
    if (search.number) { setTab("numbers"); setNumberId(search.number); }
  }, [search.number]);

  const opened = numberId ? numbers.find((n) => n.id === numberId) : undefined;
  const openNumber = (id: string) => { setConnectionId(null); setNumberId(id); };
  const openConnection = (id: string) => { setNumberId(null); setConnectionId(id); };
  const getNumber = (path?: GetNumberPath) => { setGetStart(path); setGetOpen(true); };
  const connect = (start: ConnectStart) => { setConnectStart(start); setConnectOpen(true); };

  return (
    <AppShell bare>
      <div className="flex h-full flex-col">
        <div className="shrink-0 px-8 pt-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-[22px] font-semibold tracking-tight">Voice</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Phone numbers for your AI agents: get new ones, use the ones you have, and choose what answers each call.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
              <PhaseSwitch />
              <Button variant="outline" size="sm" onClick={() => setTestFor({ numberId: null })} className="h-8 gap-1.5 text-xs"><PhoneCall className="h-3.5 w-3.5" /> Test call</Button>
              <Button size="sm" onClick={() => getNumber()} className="h-8 gap-1.5 text-xs"><Plus className="h-3.5 w-3.5" /> Add number</Button>
            </div>
          </div>
          <PhaseLegend />
          <div className="mt-6 flex items-end justify-between gap-3">
            <PageTabs<Tab>
              value={tab}
              onChange={setTab}
              tabs={[
                { id: "overview", label: "Overview" },
                { id: "numbers", label: "Numbers", count: numbers.length },
                { id: "pools", label: "Pools", count: pools.length },
                { id: "connections", label: "Connections", count: connections.length },
                { id: "calls", label: "Calls" },
              ]}
            />
            <div className="hidden pb-2 lg:block">
              {tab === "overview" && <PhaseTag phase="instant" />}
              {tab === "numbers" && <PhaseTag phase="now" />}
              {tab === "pools" && <PhaseTag phase="end" />}
              {tab === "connections" && <PhaseTag phase="now" />}
              {tab === "calls" && <PhaseTag phase="instant" />}
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1">
          {tab === "overview" && (
            <VoiceOverview numbers={numbers} connections={connections} onGetNumber={getNumber} onOpenTab={setTab} onTest={() => setTestFor({ numberId: null })} />
          )}
          {tab === "numbers" && <VoiceNumbers numbers={numbers} onOpen={openNumber} onAdd={() => getNumber()} />}
          {tab === "pools" && <VoicePools numbers={numbers} />}
          {tab === "connections" && (
            <VoiceConnections connections={connections} numbers={numbers} onOpen={openConnection} onAdd={(k) => connect(k === "app" ? "app" : "sip_pick")} onGetNumber={() => getNumber("rent")} onConnectProvider={() => getNumber("provider")} />
          )}
          {tab === "calls" && <VoiceCallLog numbers={numbers} />}
        </div>
      </div>

      <VoiceNumberSheet number={opened} onClose={() => setNumberId(null)} onOpenConnection={openConnection} onTest={(id) => setTestFor({ numberId: id })} />
      <VoiceConnectionSheet
        connectionId={connectionId}
        numbers={numbers}
        onClose={() => setConnectionId(null)}
        onOpenNumber={openNumber}
        onAddNumbers={(id) => setAddFor({ connectionId: id })}
        onGetNumber={() => { setConnectionId(null); getNumber("rent"); }}
        onConnectProvider={() => { setConnectionId(null); getNumber("provider"); }}
      />
      <VoiceGetNumberDialog
        open={getOpen}
        start={getStart}
        onOpenChange={setGetOpen}
        onOpenConnect={(k) => connect(k === "app" ? "app" : "sip_pick")}
        onOpenNumber={(id) => { setTab("numbers"); openNumber(id); }}
        onTest={(id) => setTestFor({ numberId: id })}
      />
      <VoiceConnectDialog
        open={connectOpen}
        start={connectStart}
        onOpenChange={setConnectOpen}
        onCreated={(id) => { setTab("connections"); openConnection(id); }}
      />
      <VoiceAddNumbersDialog
        open={!!addFor}
        connectionId={addFor?.connectionId ?? null}
        onOpenChange={(v) => { if (!v) setAddFor(null); }}
        onAdded={(ids) => { if (ids.length === 1 && !connectionId) openNumber(ids[0]); }}
      />
      <VoiceTestDialog open={!!testFor} numberId={testFor?.numberId ?? null} onOpenChange={(v) => { if (!v) setTestFor(null); }} />
    </AppShell>
  );
}
