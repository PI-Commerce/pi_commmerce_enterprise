import { useMemo, useRef, useState } from "react";
import { Plus, Tag as TagIcon, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ASSET_POLICY } from "@/lib/studio-assets";

/**
 * Tag entry with a dropdown of tags that already exist in the library.
 *
 * Typing filters the existing tags (most used first); Enter or a click picks the
 * highlighted one, and a typed value that matches nothing can be created as a
 * new tag. This keeps the taxonomy consistent: once someone creates "festive",
 * everyone else picks it from the list instead of inventing "Festive" or
 * "festival" variants.
 */
export function TagInput({
  value, onChange, suggestions, placeholder = "Add tags…", className,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  /** Existing tags with usage counts, used for the dropdown. */
  suggestions: { tag: string; count: number }[];
  placeholder?: string;
  className?: string;
}) {
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  /** Lowercase, hyphenated, max 32 characters (ASSET_POLICY.maxTagLength). */
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, "-").slice(0, ASSET_POLICY.maxTagLength);
  const q = norm(draft);

  const options = useMemo(() => {
    const pool = suggestions.filter((s) => !value.includes(s.tag));
    const matched = q ? pool.filter((s) => s.tag.includes(q)) : pool;
    return matched.slice(0, 8);
  }, [suggestions, value, q]);

  const exact = options.some((o) => o.tag === q) || value.includes(q);
  const canCreate = !!q && !exact;
  const total = options.length + (canCreate ? 1 : 0);

  const add = (tag: string) => {
    const t = norm(tag);
    if (t && !value.includes(t)) onChange([...value, t]);
    setDraft("");
    setActive(0);
    inputRef.current?.focus();
  };

  const pickActive = () => {
    if (active < options.length) add(options[active].tag);
    else if (canCreate) add(q);
  };

  return (
    <div className={cn("relative", className)}>
      <div
        className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-border px-2 py-1.5 focus-within:ring-2 focus-within:ring-ring/40"
        onClick={() => inputRef.current?.focus()}
      >
        {value.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">
            <TagIcon className="h-2.5 w-2.5" /> {t}
            <button type="button" onClick={() => onChange(value.filter((x) => x !== t))} aria-label={`Remove ${t}`}>
              <X className="h-3 w-3 hover:text-foreground" />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          value={draft}
          role="combobox"
          aria-expanded={open && total > 0}
          aria-autocomplete="list"
          onChange={(e) => { setDraft(e.target.value); setOpen(true); setActive(0); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, Math.max(total - 1, 0))); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
            else if (e.key === "Enter" || e.key === ",") { e.preventDefault(); if (total) pickActive(); }
            else if (e.key === "Escape") setOpen(false);
            else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
          }}
          placeholder={value.length ? "" : placeholder}
          className="min-w-24 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-muted-foreground"
        />
      </div>

      {open && total > 0 && (
        <div role="listbox" className="absolute left-0 right-0 top-full z-50 mt-1 max-h-56 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-md">
          {options.length > 0 && (
            <p className="px-2 pb-1 pt-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Existing tags</p>
          )}
          {options.map((o, i) => (
            <button
              key={o.tag}
              type="button"
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); add(o.tag); }}
              onMouseEnter={() => setActive(i)}
              className={cn(
                "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px]",
                i === active ? "bg-accent text-foreground" : "text-foreground",
              )}
            >
              <TagIcon className="h-3 w-3 text-muted-foreground" />
              <span className="flex-1">{o.tag}</span>
              <span className="text-[10.5px] text-muted-foreground">{o.count} asset{o.count === 1 ? "" : "s"}</span>
            </button>
          ))}
          {canCreate && (
            <button
              type="button"
              role="option"
              aria-selected={active === options.length}
              onMouseDown={(e) => { e.preventDefault(); add(q); }}
              onMouseEnter={() => setActive(options.length)}
              className={cn(
                "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px]",
                active === options.length ? "bg-accent text-foreground" : "text-foreground",
              )}
            >
              <Plus className="h-3 w-3 text-muted-foreground" />
              Create tag <span className="font-medium">“{q}”</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
