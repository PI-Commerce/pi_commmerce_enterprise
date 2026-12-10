/**
 * Ask Pi's view of what still blocks a journey.
 *
 * Errors come straight from the builder's own validation (each node's `valid`
 * and `error`, kept current by the config panel and the canvas wiring rules),
 * so Ask Pi and the top bar's issue count never disagree. On top of that Ask
 * Pi adds data-gap warnings the builder doesn't flag: a condition that routes
 * on a value the audience data doesn't carry and no earlier step produces.
 */
import type { Edge, Node } from "reactflow";
import type { NodeKind, PresetConfig, WorkflowNodeData } from "@/lib/campaign-types";
import { branchConditions } from "@/lib/campaign-types";
import { flowOrder } from "@/lib/journey-brief";

export type IssueType = "sender" | "template" | "agent" | "wiring" | "pending" | "data-gap" | "config";

export type JourneyIssue = {
  /** Stable key: node id, plus the variable for data gaps. */
  id: string;
  nodeId: string;
  step: number;
  title: string;
  kind: NodeKind;
  serial?: string;
  severity: "error" | "warning";
  type: IssueType;
  message: string;
  /** Data gaps: the missing variable. */
  variable?: string;
};

export const PENDING_PREFIX = "Waiting for approval";

function classify(kind: NodeKind, error: string): IssueType {
  if (error.startsWith(PENDING_PREFIX)) return "pending";
  if (kind === "audience") return /sender|BM and WABA/i.test(error) ? "sender" : "config";
  if (kind === "whatsapp") return error.startsWith("Button '") ? "wiring" : /number|variable|URL/i.test(error) ? "config" : "template";
  if (kind === "sms" || kind === "rcs") return /map/i.test(error) ? "config" : "template";
  if (kind === "voiceCall" || kind === "aiChat") return /connect/i.test(error) ? "wiring" : "agent";
  return "config";
}

/** Audience schema column names (fields win over legacy csvKeys). */
export function schemaOf(nodes: Node<WorkflowNodeData>[]): string[] {
  const a = nodes.find((n) => n.data.kind === "audience");
  const c = (a?.data.config ?? {}) as PresetConfig;
  return c.fields?.map((f) => f.name).filter(Boolean) ?? c.csvKeys ?? [];
}

/** Variables available downstream besides the schema: AI transform outputs. */
function producedVariables(nodes: Node<WorkflowNodeData>[]): Set<string> {
  const out = new Set<string>();
  for (const n of nodes) {
    const c = (n.data.config ?? {}) as PresetConfig;
    (c.transforms ?? []).forEach((t) => t.output && out.add(t.output));
  }
  return out;
}

export function checkJourney(nodes: Node<WorkflowNodeData>[], edges: Edge[]): {
  issues: JourneyIssue[];
  stepOf: Map<string, number>;
} {
  const ordered = flowOrder(nodes, edges);
  const stepOf = new Map(ordered.map((n, i) => [n.id, i + 1] as const));
  const schema = new Set(schemaOf(nodes));
  const produced = producedVariables(nodes);
  const issues: JourneyIssue[] = [];

  for (const n of ordered) {
    const d = n.data;
    const base = { nodeId: n.id, step: stepOf.get(n.id) ?? 0, title: d.title, kind: d.kind, serial: d.serial };
    if (d.valid === false) {
      const message = d.error ?? "Needs configuration";
      issues.push({ ...base, id: n.id, severity: "error", type: classify(d.kind, message), message });
    }
    if (d.kind === "conditional") {
      const c = (d.config ?? {}) as PresetConfig;
      const vars = new Set<string>();
      (c.branches ?? []).forEach((b) => branchConditions(b).forEach((x) => x.variable && vars.add(x.variable.replace(/^contact\./, ""))));
      vars.forEach((v) => {
        // Serial-prefixed outcomes (voice_1.call_status) come from earlier nodes.
        if (schema.has(v) || produced.has(v) || v.includes(".")) return;
        issues.push({
          ...base,
          id: `${n.id}:gap:${v}`,
          severity: "warning",
          type: "data-gap",
          variable: v,
          message: `Routes on ${v}, which isn't in your audience data and no earlier step sets it`,
        });
      });
    }
  }
  return { issues, stepOf };
}
