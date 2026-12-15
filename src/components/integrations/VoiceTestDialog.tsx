import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Globe, Loader2, Mic, PhoneCall, PhoneIncoming, ShieldCheck } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { agentById, formatIndianNumber, takesIncoming } from "@/lib/voice-numbers";
import { getFlow, logTest, useTests, useVerifiedPhones, useVoiceNumbers, verifyPhone } from "@/lib/voice-store";
import { PhaseTag } from "@/components/integrations/VoiceParts";

type How = "phone" | "web" | "dial_in";

/**
 * Test a number end to end before customers call it:
 *  - Call my phone: Pi Commerce calls you through the number's agent or call
 *    flow. A phone is verified with a one-time code the first time.
 *  - Call from browser: talk to it from this tab, no phone needed.
 *  - Dial in: call the number yourself.
 * Test calls are marked "Test" in the call log and left out of reports.
 */
export function VoiceTestDialog({ open, numberId, onOpenChange }: {
  open: boolean;
  numberId: string | null;
  onOpenChange: (v: boolean) => void;
}) {
  const numbers = useVoiceNumbers().filter(takesIncoming);
  const tests = useTests();
  const verified = useVerifiedPhones();
  const [pick, setPick] = useState<string>("");
  const [how, setHow] = useState<How>("phone");
  const [phone, setPhone] = useState("+91 98450 12090");
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [calling, setCalling] = useState<"idle" | "ringing" | "live">("idle");

  useEffect(() => { if (open) { setPick(numberId ?? numbers[0]?.id ?? ""); setCalling("idle"); setOtpSent(false); setOtp(""); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const n = numbers.find((x) => x.id === pick);
  const target = n?.answer.mode === "agent" ? agentById(n.answer.agentId)?.name : n?.answer.mode === "flow" ? getFlow(n.answer.flowId)?.name : undefined;
  const formatted = formatIndianNumber(phone) ?? phone.trim();
  const isVerified = verified.includes(formatted);

  const call = () => {
    if (!n) return;
    if (how === "phone" && !formatIndianNumber(phone)) { toast.error("Check your number", { description: "Enter your mobile with +91." }); return; }
    setCalling("ringing");
    setTimeout(() => {
      setCalling("live");
      logTest({ how, target: n.label, to: how === "phone" ? formatted : undefined, result: "connected" });
    }, 1600);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl gap-0 p-0">
        <div className="border-b border-border px-6 pb-4 pt-5">
          <DialogTitle className="flex items-center gap-2 pr-8 text-[16px] font-semibold">Test call <PhaseTag phase="instant" /></DialogTitle>
          <DialogDescription className="mt-1 text-[12.5px]">Hear exactly what callers hear. Test calls are marked in the call log and left out of reports.</DialogDescription>
        </div>
        <div className="space-y-5 px-6 py-5">
          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium">Number to test</label>
            <Select value={pick} onValueChange={(v) => { setPick(v); setCalling("idle"); }}>
              <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Pick a number" /></SelectTrigger>
              <SelectContent>{numbers.map((x) => <SelectItem key={x.id} value={x.id} className="text-sm">{x.e164} · {x.label}</SelectItem>)}</SelectContent>
            </Select>
            {n && <p className="mt-1.5 text-[11.5px] text-muted-foreground">{target ? `Answered by ${target}.` : "Nothing answers this number yet. Pick an agent or call flow first."}</p>}
          </div>

          <div className="inline-flex rounded-lg bg-secondary/60 p-1">
            {([["phone", "Call my phone", PhoneCall], ["web", "Call from browser", Globe], ["dial_in", "Dial in", PhoneIncoming]] as const).map(([id, label, I]) => (
              <button
                key={id}
                type="button"
                onClick={() => { setHow(id); setCalling("idle"); }}
                className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px]", how === id ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground")}
              >
                <I className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>

          {how === "phone" && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Input value={phone} onChange={(e) => { setPhone(e.target.value); setOtpSent(false); }} className="h-9 font-mono text-sm" aria-label="Your phone" />
                {isVerified ? (
                  <span className="inline-flex shrink-0 items-center gap-1 text-[11.5px] text-success"><ShieldCheck className="h-3.5 w-3.5" /> Verified</span>
                ) : !otpSent ? (
                  <Button variant="outline" size="sm" onClick={() => { setOtpSent(true); toast.success("Code sent on WhatsApp", { description: "Use 482913 in this demo." }); }} className="h-9 shrink-0 text-xs">Send code</Button>
                ) : null}
              </div>
              {!isVerified && otpSent && (
                <div className="flex items-center gap-2">
                  <Input value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="6-digit code" className="h-9 w-40 font-mono text-sm" />
                  <Button size="sm" onClick={() => { if (otp.trim().length === 6) { verifyPhone(formatted); toast.success("Phone verified"); } else toast.error("Enter the 6-digit code"); }} className="h-9 text-xs">Verify</Button>
                </div>
              )}
              <p className="text-[11.5px] text-muted-foreground">We verify a phone once, so test calls can't be sent to other people.</p>
            </div>
          )}

          {how === "dial_in" && n && (
            <div className="rounded-xl border border-border p-4 text-center">
              <p className="text-[11.5px] text-muted-foreground">Call this number from any phone</p>
              <p className="mt-1 font-mono text-[20px] font-semibold tabular-nums">{n.forwardedFrom ?? n.e164}</p>
            </div>
          )}

          {how !== "dial_in" && (
            <div className="rounded-xl border border-border p-4">
              {calling === "idle" && (
                <Button size="sm" onClick={call} disabled={!n || !target || (how === "phone" && !isVerified)} className="h-9 gap-1.5 text-xs">
                  {how === "phone" ? <><PhoneCall className="h-3.5 w-3.5" /> Call me now</> : <><Mic className="h-3.5 w-3.5" /> Start web call</>}
                </Button>
              )}
              {calling === "ringing" && <p className="flex items-center gap-2 text-[12.5px]"><Loader2 className="h-4 w-4 animate-spin" /> {how === "phone" ? `Calling ${formatted}…` : "Connecting…"}</p>}
              {calling === "live" && (
                <div className="space-y-2">
                  <p className="flex items-center gap-2 text-[12.5px] font-medium text-success"><span className="h-2 w-2 animate-pulse rounded-full bg-success" /> Connected to {target}</p>
                  <div className="space-y-1.5 rounded-lg bg-secondary/40 p-3 text-[12px]">
                    <p><span className="text-muted-foreground">Agent:</span> Hi, thanks for calling ACME. How can I help you today?</p>
                    <p className="text-muted-foreground">Live transcript appears here as you talk.</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setCalling("idle")} className="h-8 text-xs">Hang up</Button>
                </div>
              )}
            </div>
          )}

          <div>
            <p className="mb-1.5 text-[12px] font-medium">Recent test calls</p>
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
              {tests.slice(0, 4).map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
                  <span className="min-w-0 truncate">{t.target}{t.to ? ` → ${t.to}` : ""}</span>
                  <span className="shrink-0 text-muted-foreground">{t.how === "web" ? "Browser" : t.how === "phone" ? "Phone" : "Dial in"} · {t.when}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
