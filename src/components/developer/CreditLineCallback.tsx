/**
 * Developer > APIs & Webhooks > Credit line status callback.
 *
 * Single-URL registration for the WhatsApp credit line sharing API. A partner
 * (tech provider) that calls Pi Commerce to attach Paytm's credit line to a
 * brand registers ONE HTTPS endpoint here. Pi Commerce POSTs the terminal
 * attachment status (attached / failed) to this endpoint once per request.
 *
 * Deliberately minimal, and consistent with Channel Webhooks:
 *   - One endpoint for the whole partner integration, not per brand.
 *   - Only terminal states are pushed (never the intermediate pending).
 *   - Same auth as every other webhook: an optional Bearer token generated on
 *     save and shown once. Pi Commerce sends it as `Authorization: Bearer
 *     <token>` on every POST so the receiver can verify the call is from us.
 *   - Payload is keyed on waba_id. There is also a pull endpoint (fetch status
 *     by waba_id) for reconciliation, documented under API Docs.
 */

import { useState } from "react";
import { Radio, Copy, Check, AlertCircle } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { generateAuthToken, maskToken } from "@/lib/webhooks-data";

const PAYLOAD_PREVIEW = `{
  "waba_id": "1029384756",
  "status": "attached",
  "failed_reason": null
}`;

/** Block private and internal hosts so a callback cannot point inward. */
function isPrivateHost(rawUrl: string): boolean {
  let host = "";
  try {
    host = new URL(rawUrl).hostname;
  } catch {
    return false;
  }
  if (!host) return false;
  const h = host.toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost")) return true;
  if (h.endsWith(".internal") || h.endsWith(".local")) return true;
  const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const [a, b] = [parseInt(m[1], 10), parseInt(m[2], 10)];
    if (a === 10 || a === 127) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
  }
  return false;
}

export function CreditLineCallback() {
  // `saved` is the registered endpoint. `draft` is the edit buffer.
  const [saved, setSaved] = useState<{ url: string; token: string } | null>(
    null,
  );
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(true);
  const [revealed, setRevealed] = useState(false);

  const trimmed = draft.trim();
  const urlOk = /^https:\/\//i.test(trimmed) && !isPrivateHost(trimmed);
  const urlPrivate = /^https:\/\//i.test(trimmed) && isPrivateHost(trimmed);

  const save = () => {
    if (!urlOk) return;
    const token = saved?.token ?? generateAuthToken();
    setSaved({ url: trimmed, token });
    setEditing(false);
    setRevealed(!saved); // reveal the token only the first time it is issued
    toast.success("Callback endpoint saved");
  };

  const startEdit = () => {
    setDraft(saved?.url ?? "");
    setEditing(true);
  };

  const remove = () => {
    if (
      !confirm(
        "Remove the credit line callback? Pi Commerce will stop pushing attachment status until a new endpoint is set.",
      )
    )
      return;
    setSaved(null);
    setDraft("");
    setEditing(true);
    setRevealed(false);
    toast.success("Callback endpoint removed");
  };

  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-muted-foreground" />
          <div>
            <h2 className="text-[14px] font-semibold">
              Credit line status callback
            </h2>
            <p className="text-[11.5px] text-muted-foreground">
              One endpoint for your partner integration. Pi Commerce POSTs the
              credit line attachment result here once a brand onboarded through
              your solution becomes billable or fails.
            </p>
          </div>
        </div>
        {saved ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
            <span className="h-1.5 w-1.5 rounded-full bg-success animate-pulse" />
            Active
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-current opacity-60" />
            Not set
          </span>
        )}
      </div>

      <div className="space-y-4 px-4 py-4">
        {/* Endpoint row */}
        {editing ? (
          <div className="space-y-1.5">
            <Label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Callback URL
            </Label>
            <div className="flex items-start gap-2">
              <div className="flex-1 space-y-1.5">
                <Input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="https://partner.example.com/pi/credit-line/status"
                  className={cn(
                    "h-9 text-[13px] font-mono",
                    draft &&
                      !urlOk &&
                      "border-destructive focus-visible:ring-destructive",
                  )}
                />
                {draft && !urlOk && !urlPrivate && (
                  <p className="text-[10.5px] text-destructive">
                    Must be an HTTPS URL.
                  </p>
                )}
                {urlPrivate && (
                  <p className="text-[10.5px] text-destructive">
                    Private and internal hosts are not allowed. Use a public
                    URL.
                  </p>
                )}
              </div>
              <Button
                size="sm"
                className="h-9"
                disabled={!urlOk}
                onClick={save}
              >
                {saved ? "Update" : "Save"}
              </Button>
              {saved && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9"
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </Button>
              )}
            </div>
            {!saved && (
              <p className="text-[10.5px] text-muted-foreground">
                A Bearer token is generated on save and shown once. Pi Commerce
                sends it as{" "}
                <span className="font-mono">
                  Authorization: Bearer {"<token>"}
                </span>{" "}
                on every POST so you can verify the call is from us.
              </p>
            )}
          </div>
        ) : (
          saved && (
            <div className="space-y-1.5">
              <Label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Callback URL
              </Label>
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/30 px-3 py-2">
                <span className="truncate font-mono text-[12px] text-foreground">
                  {saved.url}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-[11px]"
                    onClick={startEdit}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-[11px] text-destructive hover:text-destructive"
                    onClick={remove}
                  >
                    Remove
                  </Button>
                </div>
              </div>
            </div>
          )
        )}

        {/* Auth token (same pattern as channel webhooks) */}
        {saved && (
          <div className="space-y-1.5 rounded-lg border border-border bg-secondary/30 p-3">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Auth token
              </div>
              {revealed && (
                <span className="inline-flex items-center gap-1 text-[10.5px] text-muted-foreground">
                  <Check className="h-3 w-3" /> shown once
                </span>
              )}
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="break-all font-mono text-[12px] text-foreground">
                {revealed ? saved.token : maskToken(saved.token)}
              </p>
              {revealed && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 shrink-0 gap-1 text-[11px]"
                  onClick={() => {
                    navigator.clipboard
                      ?.writeText(saved.token)
                      .catch(() => undefined);
                    toast.success("Token copied");
                  }}
                >
                  <Copy className="h-3 w-3" /> Copy
                </Button>
              )}
            </div>
            <p className="text-[10.5px] text-muted-foreground">
              Pi Commerce sends this token as{" "}
              <span className="font-mono">
                Authorization: Bearer {"<token>"}
              </span>{" "}
              on every POST. Optional: your receiver can string-compare against
              the stored token to verify the call. The full token is only shown
              when first issued; remove and re-add the endpoint to rotate it.
            </p>
          </div>
        )}

        {/* What you receive */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              What you receive
            </div>
            <ul className="space-y-1.5 text-[11.5px] text-muted-foreground">
              <li className="flex gap-1.5">
                <Check className="mt-0.5 h-3 w-3 shrink-0 text-success" /> One
                POST per attach request, only when it reaches a terminal state.
              </li>
              <li className="flex gap-1.5">
                <Check className="mt-0.5 h-3 w-3 shrink-0 text-success" />{" "}
                Status is{" "}
                <span className="font-mono text-foreground">attached</span> or{" "}
                <span className="font-mono text-foreground">failed</span>. The
                intermediate{" "}
                <span className="font-mono text-foreground">pending</span> is
                never pushed.
              </li>
              <li className="flex gap-1.5">
                <AlertCircle className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground" />{" "}
                Delivery retries on failure. Respond 2xx within 10 seconds.
              </li>
            </ul>
          </div>
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Example payload
            </div>
            <pre className="overflow-x-auto rounded-lg border border-border bg-secondary/40 p-3 font-mono text-[11px] leading-relaxed text-foreground">
              {PAYLOAD_PREVIEW}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
