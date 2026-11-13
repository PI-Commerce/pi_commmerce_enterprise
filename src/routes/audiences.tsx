import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { AppShell, PageHeader } from "@/components/app/AppShell";
import { Button } from "@/components/ui/button";
import { Upload, Download, FileSpreadsheet, Database } from "lucide-react";
import { toast } from "sonner";
import { CSV_LIBRARY, makeCsvAsset, type CsvAsset } from "@/lib/data-library";

export const Route = createFileRoute("/audiences")({
  component: AudiencesPage,
  head: () => ({
    meta: [
      { title: "Audiences · Pi Commerce Enterprise" },
      { name: "description", content: "Audience data reused across journeys and broadcasts." },
    ],
  }),
});

function AudiencesPage() {
  const [assets, setAssets] = useState<CsvAsset[]>(() =>
    [...CSV_LIBRARY].sort((a, b) => b.uploadedTs - a.uploadedTs),
  );
  const fileRef = useRef<HTMLInputElement>(null);
  const onPickCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file
    if (!file) return;
    // v1: read file-level metadata only — never parse or store row contents.
    const asset = makeCsvAsset({
      id: `csv_${Date.now()}`,
      name: file.name,
      uploadedTs: Date.now(),
      columns: [],
      rowCount: 0,
      sizeKb: Math.max(1, Math.round(file.size / 1024)),
      source: "uploaded",
    });
    setAssets((prev) => [asset, ...prev]);
    toast.success("CSV added to library", { description: file.name });
  };

  return (
    <AppShell>
      <PageHeader
        title="Audiences"
        description="Audience data you can reuse across journeys and broadcasts."
        actions={
          <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={() => fileRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" /> Upload CSV
          </Button>
        }
      />

      <input
        ref={fileRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={onPickCsv}
      />

      <DataLibraryPanel assets={assets} onUpload={() => fileRef.current?.click()} />
    </AppShell>
  );
}

// File-level metadata only — columns CSV Name / Date Uploaded / Download.
// No row-data preview in v1.
function DataLibraryPanel({ assets, onUpload }: { assets: CsvAsset[]; onUpload: () => void }) {
  if (assets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/40 px-6 py-20 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-secondary">
          <Database className="h-6 w-6 text-muted-foreground" />
        </div>
        <h3 className="text-base font-semibold">No CSVs yet</h3>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          Upload a CSV to reuse it as a campaign audience. Files uploaded during a run show up here automatically.
        </p>
        <Button size="sm" className="mt-5 h-8 gap-1.5 text-xs" onClick={onUpload}>
          <Upload className="h-3.5 w-3.5" /> Upload CSV
        </Button>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-secondary/30 text-[11px] uppercase tracking-wider text-muted-foreground">
            <th className="px-4 py-2.5 text-left font-medium">CSV Name</th>
            <th className="px-4 py-2.5 text-left font-medium">Date Uploaded</th>
            <th className="w-32 px-4 py-2.5 text-right font-medium">Download</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {assets.map((a) => (
            <tr key={a.id} className="transition-colors hover:bg-accent/30">
              <td className="px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-secondary/40">
                    <FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-medium">{a.name}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {a.rowCount > 0 ? `${a.rowCount.toLocaleString("en-IN")} rows · ` : ""}
                      {a.sizeKb >= 1024 ? `${(a.sizeKb / 1024).toFixed(1)} MB` : `${a.sizeKb} KB`}
                      {a.source === "run" ? " · added from a run" : ""}
                    </p>
                  </div>
                </div>
              </td>
              <td className="px-4 py-3 text-[12px] text-muted-foreground">{a.uploadedAt}</td>
              <td className="px-4 py-3 text-right">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => toast.success("Download started", { description: a.name })}
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
