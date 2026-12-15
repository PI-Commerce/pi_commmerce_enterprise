import { Link, createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app/AppShell";
import { CallFlowBuilder } from "@/components/inbound/CallFlowBuilder";
import { useFlows } from "@/lib/voice-store";

export const Route = createFileRoute("/inbound/$id")({
  component: FlowPage,
  head: () => ({ meta: [{ title: "Call flow · Pi Commerce Enterprise" }] }),
});

/** Engage -> Inbound -> one call flow, in the builder. */
function FlowPage() {
  const { id } = Route.useParams();
  const flow = useFlows().find((f) => f.id === id);
  return (
    <AppShell bare>
      {flow ? (
        <CallFlowBuilder flow={flow} />
      ) : (
        <div className="grid h-full place-items-center text-center">
          <div>
            <p className="text-[14px] font-medium">This call flow doesn't exist</p>
            <Link to="/inbound" className="mt-2 inline-block text-[12.5px] text-muted-foreground underline">Back to Inbound</Link>
          </div>
        </div>
      )}
    </AppShell>
  );
}
