import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * "Pi Studio" was renamed to **Templates**. Keep the old path working so any
 * saved link or older doc still lands on the workspace.
 */
export const Route = createFileRoute("/pi-studio")({
  beforeLoad: () => {
    throw redirect({ to: "/templates" });
  },
});
