import { createContext, useContext } from "react";
import type { Edge, Node } from "reactflow";
import type { WorkflowNodeData } from "@/lib/campaign-types";
import type { BriefExample, BriefStep, JourneyBrief } from "@/lib/journey-brief";
import type { JourneyIssue } from "@/lib/ask-pi/checks";
import type { PiDraft, PiThread } from "@/lib/ask-pi/thread";

/** Everything a card needs: the live journey, the brief, and the engine's actions. */
export type AskPiCtxValue = {
  journeyId: string;
  journeyName: string;
  thread: PiThread;
  /** The brief Ask Pi was given (the Explore source when there is one). */
  brief: JourneyBrief;
  nodes: Node<WorkflowNodeData>[];
  edges: Edge[];
  issues: JourneyIssue[];
  node: (id: string) => Node<WorkflowNodeData> | undefined;
  /** "Step 7 · Cart link" */
  stepLabel: (nodeId: string) => string;
  /** The brief's step for a node (intent, example content, branches). */
  briefStep: (nodeId: string) => BriefStep | undefined;
  example: (nodeId: string) => BriefExample | undefined;
  schema: string[];
  wabaId?: string;
  actions: {
    apply: (opts: {
      nodeId: string;
      patch: Partial<WorkflowNodeData>;
      title: string;
      lines: string[];
      /** Extra node patches applied in the same step (one undo). */
      also?: { nodeId: string; patch: Partial<WorkflowNodeData> }[];
      /** Card that triggered it, to mark resolved. */
      from?: { msgId: string; index: number; label: string };
      /** Don't move on to the next issue afterwards. */
      stay?: boolean;
    }) => void;
    resolve: (msgId: string, index: number, label: string) => void;
    startDraft: (nodeId: string, from?: { msgId: string; index: number }) => void;
    updateDraft: (draftId: string, next: Partial<PiDraft>) => void;
    submitDraft: (draftId: string, from: { msgId: string; index: number }) => void;
    cancelDraft: (draftId: string, from: { msgId: string; index: number }) => void;
    undo: (undoId: string) => void;
    skip: (issueId: string, from?: { msgId: string; index: number }) => void;
    openSettings: (nodeId: string) => void;
    focus: (nodeId: string) => void;
    publish: () => void;
    say: (text: string) => void;
    next: () => void;
    audienceDone: (from: { msgId: string; index: number; label: string }, patch?: Partial<WorkflowNodeData>, renames?: [string, string][]) => void;
    addEdges: (edges: Edge[], title: string, lines: string[], from?: { msgId: string; index: number; label: string }) => void;
    /** Ask for values for a node's unmapped template variables. */
    varMap: (nodeId: string, text: string) => void;
  };
};

export const AskPiCtx = createContext<AskPiCtxValue | null>(null);

export function useAskPi(): AskPiCtxValue {
  const v = useContext(AskPiCtx);
  if (!v) throw new Error("useAskPi outside AskPiPanel");
  return v;
}
