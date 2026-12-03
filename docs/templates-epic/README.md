# Templates (formerly Pi Studio) - Epic, stories and sub-stories

House Jira format: Summary is one plain line in a code block; Description is one fenced markdown block; no emojis; no em or en dashes. Jira is IP-blocked from this machine, so these files are the copy-paste source: paste each Summary and Description into Jira, then attach the listed files.

This folder supersedes `docs/pi-studio-epic/` (kept for history).

## Jira actions

| Doc | Jira | Action | Title |
|---|---|---|---|
| [00-epic.md](00-epic.md) | existing Pi Studio epic (child of PICOM-4756) | Edit Summary and Description | Templates: the cross-channel content and creative workspace |
| [01-t2-channel-templates-ai-assist.md](01-t2-channel-templates-ai-assist.md) | PICOM-7681 | Edit Summary and Description; attach channel-media-specs.md | T2: Channel Templates + AI Assist |
| [01a-t2.1-whatsapp-ai-assist.md](01a-t2.1-whatsapp-ai-assist.md) | new, child of PICOM-7681 | Create | T2.1: WhatsApp AI Assist |
| [01b-t2.2-rcs-ai-assist.md](01b-t2.2-rcs-ai-assist.md) | new, child of PICOM-7681 | Create | T2.2: RCS AI Assist |
| [01c-t2.3-sms-ai-assist.md](01c-t2.3-sms-ai-assist.md) | new, child of PICOM-7681 | Create | T2.3: SMS AI Assist |
| [02-t3-assets.md](02-t3-assets.md) | PICOM-7682 | Edit Description; attach channel-media-specs.md | T3: Assets section |
| [03-t4-brand-kit.md](03-t4-brand-kit.md) | PICOM-7683 | Edit Description | T4: Brand kit section |
| [04-t1-explore.md](04-t1-explore.md) | PICOM-7680 | Edit Description; attach flows/ | T1: Explore section |
| [05-t6-sanity-check.md](05-t6-sanity-check.md) | new, child of the epic | Create | T6: Sanity check: template and media parity |
| [06-t5-rehome.md](06-t5-rehome.md) | PICOM-7684 | Edit Summary and Description | T5: Re-home templates out of Channels into Templates |

Sub-stories: create T2.1 to T2.3 as Sub-tasks of PICOM-7681, or as Stories linked to it if the project does not allow sub-tasks on stories. Story ids are kept stable (T1 to T5 already filed); the new parity story is T6.

## Attachments

- [channel-media-specs.md](channel-media-specs.md): the exhaustive WhatsApp, RCS and SMS media and content spec, with sources. Attach to T2, T2.1 to T2.3 and T3.
- [flows/](flows/README.md): one flow and structure doc per Explore starting point (12 workflows, 6 WhatsApp, 4 RCS, 4 agents). Attach to T1. Generated from the seed; regenerate when the catalog changes (see below).

## Decisions captured in these stories

| Topic | Decision | Basis |
|---|---|---|
| Name and nav | "Pi Studio" renamed "Templates"; one sidebar item; sections in order Channel Templates, Assets, Brand kit, Explore; `/pi-studio` redirects | Product decision |
| Channel Templates | v2 Templates page unchanged; Pi Studio-only registry UI and WhatsApp Carousel removed; only AI Assist added inside builders | Product decision |
| Preview | Live inline preview (real media, samples filled, Links in this message); no extra review step | Product decision |
| Media validation timing | Channel-agnostic upload with largest-cap limits; channel fit shown per asset; hard block at pick; ratio as warning; channel-sized generation | Braze, CleverTap, MoEngage, Iterable validate per composer; Gupshup binds to one channel |
| Expiry | Default 12 months, max 24, renewable; warn at 14 and 3 days; expired cannot be attached; URL serves 30 more days | Recurring 12 to 13 month retention (Twilio, Airship, Kameleoon); Braze / Iterable keep URLs alive |
| Storage | 10 GB per paid tenant (1 GB trial, 50 to 100 GB enterprise); warn 80% and 95%; block uploads at 100%; never block sends | Industry abuse-guard pattern; image sizes |
| Public URLs | Permanent, unguessable, on our domain, never signed; new version on replace | Meta / RCS fetchers cannot authenticate; Google caches 60 days |
| Logos | Composited after generation, never generated | Canva, Adobe, Typeface, Pencil, Bannerbear, Braze; trademark excluded from model indemnities |
| Image models | Nano Banana 2.1 default; GPT Image 2.6 cut-outs and exact sizes; Recraft V4.1 illustration; Firefly Image 5 for indemnity | Research as of Dec 2026 |
| Copy models | Claude Haiku 5.5 inline; Claude Sonnet 5.5 drafting | Latency and cost |
| SMS AI | Drafts only for new templates, with TRAI typed tags; never rewrites a registered template | DLT content match; TRAI 18 Nov 2025 |
| Media APIs | Upload / get media (media id) not in the first cut | Product decision |

## Code map (branch AJ)

- Route: `src/routes/templates.tsx` (tabs and channel in the URL); `src/routes/pi-studio.tsx` redirects.
- Channel Templates: `src/components/studio/ChannelTemplates.tsx` mounting the v2 managers in `src/components/integrations/{WhatsApp,Sms,Rcs}Templates.tsx`.
- AI Assist: `src/components/studio/ai/AiCopyAssist.tsx`, `src/lib/studio-ai.ts`.
- Media: `src/lib/media-specs.ts`, `src/components/studio/{MediaSlotField,AssetPicker,UploadAssetDialog,LinksPreview}.tsx`.
- Assets: `src/lib/studio-assets.ts`, `src/components/studio/{StudioAssets,TagInput,ValidUntilField,GenerateAssetDialog,AssetGeneratePanel}.tsx`.
- Brand kit: `src/lib/studio-brand.ts`, `src/lib/studio-generate.ts`, `src/components/studio/BrandKit.tsx`.
- Explore: `src/components/studio/StudioExplore.tsx`, `src/lib/studio-explore.ts`, handoff `src/lib/template-handoff.ts`.
- Parity: `src/lib/wa-outputs.ts`, `src/components/workflow/ConfigPanel.tsx`, `src/routes/broadcasts.tsx`, `src/components/workflow/FreeformConfigPanel.tsx`.

## Regenerating the flow docs

The generator imports the real seed modules, so the docs always match the code. From the repo root, with the generator script saved as `scripts/gen-flows.ts`:

```
npx esbuild scripts/gen-flows.ts --bundle --platform=node --format=esm --tsconfig=tsconfig.json --outfile=/tmp/gen-flows.mjs --banner:js="import { createRequire } from 'module'; const require = createRequire(import.meta.url);"
node /tmp/gen-flows.mjs docs/templates-epic/flows
```
