import { useRef, useState } from "react";
import { UploadCloud } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Reusable drag-and-drop file picker. Real file handling (unlike the rest of the
 * prototype, which kept only a filename): hands back actual `File` objects so the
 * caller can build object URLs and read metadata. Click or drop to select.
 */
export function Dropzone({
  accept,
  multiple = true,
  onFiles,
  hint,
  className,
}: {
  accept?: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  hint?: string;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handle = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    onFiles(Array.from(list));
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inputRef.current?.click(); }
      }}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); handle(e.dataTransfer.files); }}
      className={cn(
        "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors",
        dragging ? "border-foreground bg-accent/40" : "border-border hover:border-foreground/30 hover:bg-accent/20",
        className,
      )}
    >
      <span className="grid h-11 w-11 place-items-center rounded-full bg-secondary text-muted-foreground">
        <UploadCloud className="h-5 w-5" />
      </span>
      <p className="text-[13px] font-medium text-foreground">
        Drag files here, or <span className="underline">browse</span>
      </p>
      {hint && <p className="text-[11.5px] text-muted-foreground">{hint}</p>}
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => { handle(e.target.files); e.target.value = ""; }}
      />
    </div>
  );
}
