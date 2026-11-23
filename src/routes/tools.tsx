import { createFileRoute } from "@tanstack/react-router";
import { AppShell, PageHeader } from "@/components/app/AppShell";
import { ToolsList } from "@/components/agents/ToolsList";

export const Route = createFileRoute("/tools")({
  component: ToolsPage,
  head: () => ({
    meta: [
      { title: "Tools · Pi Commerce Enterprise" },
      { name: "description", content: "HTTP API and MCP tools your agents can call." },
    ],
  }),
});

function ToolsPage() {
  return (
    <AppShell>
      <PageHeader
        title="Tools"
        description="HTTP API and MCP tools your agents can call from any campaign."
      />
      <ToolsList />
    </AppShell>
  );
}
