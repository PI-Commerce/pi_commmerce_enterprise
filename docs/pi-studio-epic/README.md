# Pi Studio - Epic + Stories (recovered local copy)

> Superseded: Pi Studio was renamed **Templates**. The current epic, stories and sub-stories are in `docs/templates-epic/` (see its README for which filed Jira keys to edit and which to create). This folder is kept for history.


These are the authoritative drafts of the **Pi Studio** epic and its stories, in
the house Jira format (no emojis, no em/en dashes; Summary = one plain line;
Description = one markdown block to paste into Jira). They were authored together
with the user and filed to Jira. Because the Atlassian connector is **IP-blocked**
from this environment ("You don't have permission to connect from this IP
address"), Jira cannot be read/written here - this folder is the only local copy.

## Filed Jira issues (project PICOM)

| Doc | Jira key | Title | Type |
|-----|----------|-------|------|
| [00-epic.md](00-epic.md) | parent epic (child of PICOM-4756) | Pi Studio: the cross-channel content and creative workspace | Epic |
| [01-t1-explore.md](01-t1-explore.md) | PICOM-7680 | T1: Pi Studio: Explore section | Story |
| [02-t2-channel-templates.md](02-t2-channel-templates.md) | PICOM-7681 | T2: Pi Studio: Channel Templates section | Story |
| [03-t3-assets.md](03-t3-assets.md) | PICOM-7682 | T3: Pi Studio: Assets section | Story |
| [04-t4-brand-kit.md](04-t4-brand-kit.md) | PICOM-7683 | T4: Pi Studio: Brand kit section | Story |
| [05-t5-rehome.md](05-t5-rehome.md) | PICOM-7684 | T5: Re-home templates out of Channels into Pi Studio | Story (migration) |

`T` = tenant/merchant plane prefix (Pi Studio is merchant-facing). The workspace
shell (the four-tab `/pi-studio` container with live counts) is scoped inside the
Epic as foundational, not a standalone story.

## The feature in code (branch `AJ`)

- Route: `src/routes/pi-studio.tsx` (tabs: Explore / Channel Templates / Assets / Brand kit)
- Libs: `src/lib/studio-*.ts` (model, explore, assets, brand, governance, audit, generate, ai)
- Components: `src/components/studio/*`
- Nav entry: `src/components/app/AppSidebar.tsx` (Engage -> Building blocks -> Pi Studio)
- Everything is a seeded front-end prototype (in-memory `useSyncExternalStore`
  stores, no backend); AI generation, copy assist, asset bytes and the Send API
  are mocked.

## Run it locally

`preview_start` with launch config **`picom-dev`** (port 5173), or `npm run dev`.

## Sibling reference

The AI Agents epic uses the same house format: see `docs/agents-epic/`.
