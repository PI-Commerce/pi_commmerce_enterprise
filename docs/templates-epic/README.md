# Templates: AI Assist, shared Assets, Brand kit and Explore - Epic, stories and sub-stories

House Jira format: Summary is one plain line in a code block; Description is one fenced markdown block; no emojis; no em or en dashes. Jira is IP-blocked from this machine, so these files are the copy-paste source: paste each Summary and Description into Jira, then attach the listed files.

Audience: developers. Everything here is new feature development on the Templates section that is live today.

## Jira actions

| Doc | Jira | Action | Summary |
|---|---|---|---|
| [00-epic.md](00-epic.md) | epic filed earlier (child of PICOM-4756) | Edit Summary and Description | Templates: AI Assist, shared Assets, Brand kit and Explore |
| [01-t1-channel-templates-ai-assist.md](01-t1-channel-templates-ai-assist.md) | PICOM-7681 | Edit Summary and Description; attach channel-media-specs.md | T1: Templates: Channel Templates + AI Assist |
| [01a-t1.1-whatsapp-ai-assist.md](01a-t1.1-whatsapp-ai-assist.md) | new, child of PICOM-7681 | Create | T1.1: WhatsApp AI Assist in the WhatsApp template builder |
| [01b-t1.2-rcs-ai-assist.md](01b-t1.2-rcs-ai-assist.md) | new, child of PICOM-7681 | Create | T1.2: RCS AI Assist in the RCS template builder |
| [01c-t1.3-sms-ai-assist.md](01c-t1.3-sms-ai-assist.md) | new, child of PICOM-7681 | Create | T1.3: SMS AI Assist in the SMS (DLT) template builder |
| [02-t2-assets.md](02-t2-assets.md) | PICOM-7682 | Edit Summary and Description; attach channel-media-specs.md | T2: Templates: Assets section |
| [03-t3-brand-kit.md](03-t3-brand-kit.md) | PICOM-7683 | Edit Summary and Description | T3: Templates: Brand kit section |
| [04-t4-explore.md](04-t4-explore.md) | PICOM-7680 | Edit Summary and Description; attach flows/ | T4: Templates: Explore section |
| [05-t5-sanity-check.md](05-t5-sanity-check.md) | PICOM-7684 | Repurpose: replace Summary and Description; attach channel-media-specs.md | T5: Templates: sanity check for template and media parity |

Sub-stories: create T1.1 to T1.3 as Sub-tasks of PICOM-7681, or as Stories linked to it if the project does not allow sub-tasks on stories. T labels follow the order of the Templates sections (T1 Channel Templates, T2 Assets, T3 Brand kit, T4 Explore, T5 Sanity check); each story keeps its filed Jira key, so the labels no longer follow key order.

## Attachments

- [channel-media-specs.md](channel-media-specs.md): the exhaustive WhatsApp, RCS and SMS media and content spec, with sources. Attach to T1, T1.1 to T1.3, T2 and T5.
- [flows/](flows/README.md): one flow and structure doc per Explore starting point (12 workflows, 6 WhatsApp, 4 RCS, 4 agents). Attach to T4.

## Decisions captured in these stories

| Topic | Decision | Basis |
|---|---|---|
| Sections | Templates keeps one sidebar item; four sections in order Channel Templates (default), Assets, Brand kit, Explore | Product decision |
| Channel Templates | Today's template manager unchanged; the only addition is AI Assist inside each builder; Carousel is a later story | Product decision |
| Preview | Live inline preview (real media, samples filled, Links in this message); no extra review step | Product decision |
| Media validation timing | Channel-agnostic upload with largest-cap limits; channel fit shown per asset; any asset pickable, problems flagged after adding; Submit refused only for files the channel would reject; ratio as warning; channel-sized generation | Braze, CleverTap, MoEngage, Iterable validate per composer; Gupshup binds uploads to one channel |
| Expiry | Default 12 months, max 24, renewable; warn at 14 and 3 days; on expiry the asset leaves the library and pickers, stays renewable under Recently expired and its URL serves for 30 more days, then it is deleted | Recurring 12 to 13 month retention (Twilio, Airship, Kameleoon); Braze and Iterable keep URLs alive |
| Storage | 10 GB per paid tenant (1 GB trial, 50 to 100 GB enterprise); warn 80% and 95%; block uploads at 100%; never block sends | Abuse-guard pattern; typical message image sizes |
| Public URLs | Permanent, unguessable, on our domain, never signed; new version on replace | Meta and RCS fetchers cannot authenticate; Google caches media URLs 60 days |
| Logos | Composited after generation, never generated | Canva, Adobe, Typeface, Pencil, Bannerbear, Braze; trademark excluded from model indemnities |
| Image models | Nano Banana 2.1 default; GPT Image 2.6 cut-outs and exact sizes; Recraft V4.1 illustration; Firefly Image 5 for indemnity | Research as of Dec 2026 |
| AI Assist UX | Write new (Generate returns 3 options) and Improve (Rephrase, Shorter, Longer, Change tone, instruction); every action adds a version; variables never dropped; model name never shown to merchants | Sprinklr writing assistant pattern; product decision |
| AI calls | On demand, nothing pre-generated: one call per Generate (3 options) or Improve action; none when browsing versions | Cost and freshness |
| Copy models | Claude Haiku 5.5 inline; Claude Sonnet 5.5 drafting | Latency and cost |
| SMS AI | Drafts only for new templates, with TRAI typed tags; never rewrites a registered template | DLT content match; TRAI direction of 18 Nov 2025 |
| Media APIs | Upload / get media (media id) not in the first cut | Product decision |
