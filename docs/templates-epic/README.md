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
| [06-t6-send-test.md](06-t6-send-test.md) | new, in the epic | Create; attach the two shared screenshots it lists | T6: Templates: Send test for WhatsApp, RCS and SMS templates |
| [06a-t6.1-sms-send-test.md](06a-t6.1-sms-send-test.md) | new, child of T6 | Create; attach send-test/t6.1-* | T6.1: Send test for SMS (DLT) templates, including before a template is added |
| [06b-t6.2-rcs-send-test.md](06b-t6.2-rcs-send-test.md) | new, child of T6 | Create; attach send-test/t6.2-* | T6.2: Send test for approved RCS templates |
| [06c-t6.3-whatsapp-send-test.md](06c-t6.3-whatsapp-send-test.md) | new, child of T6 | Create; attach send-test/t6.3-* | T6.3: Send test for approved WhatsApp templates, with sender choice and header media |

Sub-stories: create T1.1 to T1.3 as Sub-tasks of PICOM-7681, and T6.1 to T6.3 as Sub-tasks of T6, or as Stories linked to their parent if the project does not allow sub-tasks on stories. Each T6 sub-story ships on its own; the first to ship builds the shared Send test parts. T labels follow the order of the Templates sections (T1 Channel Templates, T2 Assets, T3 Brand kit, T4 Explore, T5 Sanity check); each story keeps its filed Jira key, so the labels no longer follow key order.

## Attachments

- [channel-media-specs.md](channel-media-specs.md): the exhaustive WhatsApp, RCS and SMS media and content spec, with sources. Attach to T1, T1.1 to T1.3, T2 and T5.
- [flows/](flows/README.md): one flow and structure doc per Explore starting point (12 workflows, 6 WhatsApp, 4 RCS, 4 agents). Attach to T4.
- [send-test/](send-test/): 18 screenshots of Send test (row menus, opened templates, the dialog, results), named by sub-story (t6.1 SMS, t6.2 RCS, t6.3 WhatsApp). Attach each to its sub-story.

## Decisions captured in these stories

| Topic | Decision | Basis |
|---|---|---|
| Sections | Templates keeps one sidebar item; four sections in order Channel Templates (default), Assets, Brand kit, Explore | Product decision |
| Channel Templates | Today's template manager unchanged; the only addition is AI Assist inside each builder; Carousel is a later story | Product decision |
| Preview | Live inline preview (real media, samples filled, Links in this message); no extra review step | Product decision |
| Media validation timing | Channel-agnostic upload with largest-cap limits; channel fit shown per asset; any asset pickable, problems flagged after adding; Submit refused only for files the channel would reject; ratio as warning; channel-sized generation | Braze, CleverTap, MoEngage, Iterable validate per composer; Gupshup binds uploads to one channel |
| Expiry | Default 12 months, max 24, renewable; warn at 14 and 3 days; extend before expiry from the card; on expiry the asset leaves the library and pickers and its URL serves for 30 more days, then it is deleted | Recurring 12 to 13 month retention (Twilio, Airship, Kameleoon); Braze and Iterable keep URLs alive |
| Storage | 10 GB per paid tenant (1 GB trial, 50 to 100 GB enterprise); warn 80% and 95%; block uploads at 100%; never block sends | Abuse-guard pattern; typical message image sizes |
| Public URLs | Permanent, unguessable, on our domain, never signed; new version on replace | Meta and RCS fetchers cannot authenticate; Google caches media URLs 60 days |
| Logos | Composited after generation, never generated | Canva, Adobe, Typeface, Pencil, Bannerbear, Braze; trademark excluded from model indemnities |
| Image models | Nano Banana 2.1 default; GPT Image 2.6 cut-outs and exact sizes; Recraft V4.1 illustration; Firefly Image 5 for indemnity | Research as of Dec 2026 |
| AI Assist UX | Write new (Generate returns 3 options) and Improve (Rephrase, Shorter, Longer, Change tone, instruction); every action adds a version; variables never dropped; model name never shown to merchants | Sprinklr writing assistant pattern; product decision |
| AI calls | On demand, nothing pre-generated: one call per Generate (3 options) or Improve action; none when browsing versions | Cost and freshness |
| Copy models | Claude Haiku 5.5 inline; Claude Sonnet 5.5 drafting | Latency and cost |
| SMS AI | Drafts only for new templates, with TRAI typed tags; never rewrites a registered template | DLT content match; TRAI direction of 18 Nov 2025 |
| Media APIs | Upload / get media (media id) not in the first cut | Product decision |
| Send test entry | Row More actions menu and the opened template's footer, bottom right; approved templates open as read-only View Template | Product decision |
| Send test gating | WhatsApp and RCS: Approved only; SMS: any time, including before adding, because the DLT registration already exists | Meta and RCS providers reject unapproved templates; DLT scrubs mismatches at send time |
| Test recipients | Up to 5 typed numbers per test; no saved numbers, groups or profiles | Netcore (5 WhatsApp test numbers), Meta developer test sender (5), Klaviyo typed numbers; dev effort |
| Test limits | 25 free test messages per channel per workspace per day, each number counts as one, reset at midnight IST; 10-second cooldown per number | Klaviyo 25 a day free; cost bound of 75 messages per workspace per day; WhatsApp pair rate and marketing caps |
| Test priority | Priority lane ahead of journeys and broadcasts on the same sender; never pauses them or exceeds channel limits | The merchant is waiting at the dialog; live sends carry time-sensitive messages |
| Test data | Not in analytics, reports, Leads, Inbox, journeys or webhooks, replies included; not billed; internal usage record only | Iterable proofs are not stored as sends; product decision |
