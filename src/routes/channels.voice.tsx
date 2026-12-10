import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { PageTabs } from "@/components/app/Tabs";
import { Button } from "@/components/ui/button";
import { VoiceNumbers } from "@/components/integrations/VoiceNumbers";
import { VoiceNumberSheet } from "@/components/integrations/VoiceNumberSheet";
import { VoiceAddNumberDialog, type AddNumberStart } from "@/components/integrations/VoiceAddNumberDialog";
import { VoiceCallLog } from "@/components/integrations/VoiceCallLog";
import { useVoiceNumbers } from "@/lib/voice-store";

export const Route = createFileRoute("/channels/voice")({
  component: VoiceManage,
  head: () => ({ meta: [{ title: "Voice · Pi Commerce Enterprise" }] }),
});

type Tab = "numbers" | "calls";

/**
 * Channels -> Voice. The workspace's phone numbers: how each is used
 * (incoming, outgoing or both), the one voice agent that answers its incoming
 * calls, open hours and fallback rules, caller ID health, and a log of recent
 * calls. "Add number" picks a provider, then buys a number (on Pi Commerce's
 * account or yours), imports one from your provider account, or adds one on a
 * SIP trunk.
 */
function VoiceManage() {
  const numbers = useVoiceNumbers();
  const [tab, setTab] = useState<Tab>("numbers");
  const [openId, setOpenId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addStart, setAddStart] = useState<AddNumberStart>("numbers");
  const openAdd = (start: AddNumberStart) => { setAddStart(start); setAddOpen(true); };

  const opened = openId ? numbers.find((n) => n.id === openId) : undefined;

  return (
    <AppShell bare>
      <div className="flex h-full flex-col">
        {/* Page header */}
        <div className="shrink-0 px-8 pt-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-[22px] font-semibold tracking-tight">Voice</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Your phone numbers, how each one is used, and the AI agent that answers incoming calls.
              </p>
            </div>
            <Button size="sm" onClick={() => openAdd("numbers")} className="h-8 shrink-0 gap-1.5 text-xs">
              <Plus className="h-3.5 w-3.5" /> Add number
            </Button>
          </div>

          <div className="mt-6">
            <PageTabs<Tab>
              value={tab}
              onChange={setTab}
              tabs={[
                { id: "numbers", label: "Numbers", count: numbers.length },
                { id: "calls", label: "Calls" },
              ]}
            />
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1">
          {tab === "numbers" ? (
            <VoiceNumbers numbers={numbers} onOpen={setOpenId} onConnectAccount={() => openAdd("configure")} />
          ) : (
            <VoiceCallLog numbers={numbers} />
          )}
        </div>
      </div>

      <VoiceNumberSheet number={opened} onClose={() => setOpenId(null)} />
      <VoiceAddNumberDialog
        open={addOpen}
        start={addStart}
        onOpenChange={setAddOpen}
        onAdded={(id) => { setTab("numbers"); setOpenId(id); }}
      />
    </AppShell>
  );
}
