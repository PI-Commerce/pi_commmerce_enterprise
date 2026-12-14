import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { PageTabs } from "@/components/app/Tabs";
import { Button } from "@/components/ui/button";
import { VoiceNumbers } from "@/components/integrations/VoiceNumbers";
import { VoiceNumberSheet } from "@/components/integrations/VoiceNumberSheet";
import { VoiceConnections, VoiceConnectionSheet } from "@/components/integrations/VoiceConnections";
import { VoiceAddNumbersDialog, VoiceConnectDialog } from "@/components/integrations/VoiceConnectDialog";
import { VoiceCallLog } from "@/components/integrations/VoiceCallLog";
import { useVoiceConnections, useVoiceNumbers } from "@/lib/voice-store";

export const Route = createFileRoute("/channels/voice")({
  component: VoiceManage,
  head: () => ({ meta: [{ title: "Voice · Pi Commerce Enterprise" }] }),
});

type Tab = "numbers" | "connections" | "calls";

/**
 * Channels -> Voice. Bring your own telephony: your numbers, carrier and IVR
 * stay yours, and your SBC, dialer or app sends calls to Pi Commerce.
 *  - Numbers: each number your IVR sends over a trunk and the agent that
 *    answers it.
 *  - Connections: private SIP trunks (IPsec tunnel or leased line) and app and
 *    web calling (WSS), with setup progress, what Pi Commerce provides, go-live
 *    tests and failover codes.
 *  - Calls: recent calls and where each ended up.
 */
function VoiceManage() {
  const numbers = useVoiceNumbers();
  const connections = useVoiceConnections();
  const [tab, setTab] = useState<Tab>("numbers");
  const [numberId, setNumberId] = useState<string | null>(null);
  const [connectionId, setConnectionId] = useState<string | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [addFor, setAddFor] = useState<{ connectionId: string | null } | null>(null);

  const opened = numberId ? numbers.find((n) => n.id === numberId) : undefined;

  // Only one sheet at a time: opening one closes the other.
  const openNumber = (id: string) => { setConnectionId(null); setNumberId(id); };
  const openConnection = (id: string) => { setNumberId(null); setConnectionId(id); };

  return (
    <AppShell bare>
      <div className="flex h-full flex-col">
        {/* Page header */}
        <div className="shrink-0 px-8 pt-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-[22px] font-semibold tracking-tight">Voice</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Connect your own telephony. Your numbers, carrier and IVR stay yours; Pi Commerce's agents answer the calls you send.
              </p>
            </div>
            <Button size="sm" onClick={() => setConnectOpen(true)} className="h-8 shrink-0 gap-1.5 text-xs">
              <Plus className="h-3.5 w-3.5" /> Add connection
            </Button>
          </div>

          <div className="mt-6">
            <PageTabs<Tab>
              value={tab}
              onChange={setTab}
              tabs={[
                { id: "numbers", label: "Numbers", count: numbers.length },
                { id: "connections", label: "Connections", count: connections.length },
                { id: "calls", label: "Calls" },
              ]}
            />
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1">
          {tab === "numbers" && (
            <VoiceNumbers numbers={numbers} onOpen={openNumber} onAdd={() => setAddFor({ connectionId: null })} />
          )}
          {tab === "connections" && (
            <VoiceConnections connections={connections} numbers={numbers} onOpen={openConnection} onAdd={() => setConnectOpen(true)} />
          )}
          {tab === "calls" && <VoiceCallLog numbers={numbers} />}
        </div>
      </div>

      <VoiceNumberSheet number={opened} onClose={() => setNumberId(null)} onOpenConnection={openConnection} />
      <VoiceConnectionSheet
        connectionId={connectionId}
        numbers={numbers}
        onClose={() => setConnectionId(null)}
        onOpenNumber={openNumber}
        onAddNumbers={(id) => setAddFor({ connectionId: id })}
      />
      <VoiceConnectDialog
        open={connectOpen}
        onOpenChange={setConnectOpen}
        onCreated={(id) => { setTab("connections"); openConnection(id); }}
      />
      <VoiceAddNumbersDialog
        open={!!addFor}
        connectionId={addFor?.connectionId ?? null}
        onOpenChange={(v) => { if (!v) setAddFor(null); }}
        onAdded={(ids) => { if (ids.length === 1 && !connectionId) openNumber(ids[0]); }}
      />
    </AppShell>
  );
}
