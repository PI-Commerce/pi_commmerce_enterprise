# PICOM-7684 - T5: Re-home templates out of Channels into Pi Studio

### Summary

```
T5: Re-home templates out of Channels into Pi Studio
```

### Description

````markdown
## User story

As a merchant, I want channel templates managed only in Pi Studio and no longer inside the Channels pages, so that there is one place to create and manage templates and I never see or edit them in two places.

## Background and context

Before, each Channel page (WhatsApp, RCS, SMS) carried a Templates tab sitting immediately beside its Overview (connection and onboarding) tab, and that tab was a full template manager (list, create, edit, clone, delete, Get cURL). RCS and SMS read the shared stores; WhatsApp's tab kept templates in component-local state, so a WhatsApp template created in Channels was invisible elsewhere. The result was template management living in two places and, for WhatsApp, not persisting across the app.

Now, template management is consolidated into Pi Studio -> Channel Templates (delivered in T2). The Channels pages keep only their Overview and their non-template tabs (for WhatsApp: Freeform Workflows and Catalog); the Templates tab is removed. WhatsApp templates move to a shared store so Pi Studio and the campaign builder see the same data. This story is the re-homing and the cleanup of everything that pointed at the old location.

## Scope

In:
- Remove the Templates tab from the WhatsApp, RCS and SMS Channel pages and delete the three Channels template-manager components.
- Introduce a shared WhatsApp template store so WhatsApp templates persist and are visible across Pi Studio and the campaign builder.
- Re-point every reference that sent users to "Channels -> ... -> Templates" to Pi Studio -> Channel Templates (campaign node empty states, API docs, module docs, release-note links).
- Rewire campaign builder consumption so WhatsApp templates created in Pi Studio are selectable in the WhatsApp campaign node and in Broadcasts, matching how RCS and SMS already read their shared stores.
- Preserve all shared modules both surfaces use.

Out:
- The Channel pages' Overview and non-template tabs (unchanged).
- The Pi Studio Channel Templates surface itself (T2).
- Any change to RCS and SMS template data (already shared; nothing moves).

## Requirements

R-1: The Templates tab is removed from the WhatsApp, RCS and SMS Channel pages; each page retains Overview and its remaining non-template tabs.
R-2: The three Channels template-manager components (WhatsApp, RCS, SMS) are deleted, and no code still imports them.
R-3: WhatsApp templates are backed by a shared store (not component-local state), so a template created or edited anywhere is visible in Pi Studio and the campaign builder. RCS and SMS already use shared stores and are unchanged.
R-4: No template data is lost or duplicated by the move. For RCS and SMS the data is the same shared store before and after; for WhatsApp, existing seed templates remain available and the new store becomes the single runtime source.
R-5: Every entry point that pointed at "Channels -> <channel> -> Templates" now points at Pi Studio -> Channel Templates: the SMS node empty state, the RCS node empty state, the Developer API docs reference, the RCS and SMS module docs, and any release-note link that implied template management on the Channels pages.
R-6: The WhatsApp campaign node and Broadcasts read the shared WhatsApp store, so a WhatsApp template created in Pi Studio is selectable there (parity with RCS and SMS, which already read their shared stores).
R-7: Shared modules are preserved: the Get cURL dialog, and the per-channel template type, seed and helper modules and stores, stay, because Pi Studio and the campaign builder depend on them.
R-8: The Channel pages' Overview subtitles signpost where templates now live (for example, "Message templates live in Pi Studio").
R-9 (non-functional): The removal introduces no dead imports, no console errors on the Channel pages, and no broken links anywhere in the app.

## Acceptance criteria

AC-1 (verifies R-1): Templates tab is gone from Channels
Given I open Channels -> WhatsApp, RCS or SMS
Then there is no Templates tab
And the page shows Overview and its remaining non-template tabs

AC-2 (verifies R-3, R-4): WhatsApp template persists and is shared
Given I create a WhatsApp template in Pi Studio -> Channel Templates
When I navigate away and back within the session
Then the template is still listed, because it is backed by a shared store

AC-3 (verifies R-4): No duplication for RCS and SMS
Given an RCS or SMS template existed before the move
When I view Pi Studio -> Channel Templates
Then it appears exactly once, with the same data, and nowhere under Channels

AC-4 (verifies R-5): Node empty states point to Pi Studio
Given an RCS or SMS campaign node with no matching template
When I view its empty state
Then it tells me to add one in Pi Studio -> Channel Templates
And it does not mention Channels -> ... -> Templates

AC-5 (verifies R-5): Docs and references updated
Given I read the Developer API docs and the RCS and SMS module references
Then any instruction to manage templates points to Pi Studio -> Channel Templates, not Channels

AC-6 (verifies R-6): Pi Studio WhatsApp template is selectable in a campaign
Given I create and approve a WhatsApp template in Pi Studio
When I open a WhatsApp campaign node's template picker
Then that template is selectable, because the node reads the shared store like RCS and SMS do

AC-7 (verifies R-2, R-9, negative): Clean removal
Given the Channels template components are deleted
When the app builds and I navigate the Channel pages
Then there are no dead imports, no console errors, and no broken links to a removed Templates tab

AC-8 (verifies R-7): Shared dependencies survive
Given the cleanup is complete
Then the Get cURL dialog and the per-channel template type, seed and helper modules and stores still exist and function in Pi Studio

Rules:
- After this story, template management exists in exactly one place: Pi Studio -> Channel Templates.
- No bookmarkable Channels template URL ever existed (tabs were in-page state), so no URL redirects are required; the Channels pages continue to resolve.
- RCS and SMS template data is untouched; only the managing UI location changes.

## Migration map

| Area | Before (in Channels) | After (in Pi Studio) | Notes |
|------|----------------------|----------------------|-------|
| WhatsApp templates UI | Channels -> WhatsApp -> Templates tab | Pi Studio -> Channel Templates (WhatsApp) | Tab removed; manager component deleted |
| RCS templates UI | Channels -> RCS -> Templates tab | Pi Studio -> Channel Templates (RCS) | Tab removed; manager component deleted |
| SMS templates UI | Channels -> SMS -> Templates tab | Pi Studio -> Channel Templates (SMS) | Tab removed; manager component deleted |
| WhatsApp template data | Component-local state, not shared; created-in-Channels invisible elsewhere | Shared WhatsApp template store | New store added so data persists and is shared; existing seed templates retained |
| RCS and SMS template data | Shared store | Same shared store | No data move; no loss, no duplication |
| SMS node empty state | "Add one under Channels -> SMS -> Templates" | "Add one in Pi Studio -> Channel Templates" | String re-pointed |
| RCS node empty state | "Add one under Channels -> RCS -> Templates" | "Add one in Pi Studio -> Channel Templates" | String re-pointed |
| Developer API docs | "Channels > SMS > Templates > Add template" | "Pi Studio -> Channel Templates" | Prose re-pointed |
| WhatsApp campaign node source | Static seed only | Shared WhatsApp store | Rewired so Pi-Studio-created templates are selectable |
| Get cURL dialog and template helper, type and seed modules | Used by Channels tabs | Used by Pi Studio | Preserved as a shared dependency |
| Channels Overview subtitle | No pointer | "Message templates live in Pi Studio" | Signposts the new location |

## Dependencies and assumptions

- T2 (Channel Templates) must exist as the destination surface before the Channels Templates tabs are removed.
- Assumes RCS and SMS already use shared stores (confirmed), so only WhatsApp needs a new shared store.
- Assumes no bookmarkable Channels template URLs exist (confirmed: tabs were in-page state).

## Design and references

- [Attach: Channels WhatsApp page after removal - Overview, Freeform Workflows, Catalog, no Templates tab]
- [Attach: a campaign node empty state pointing to Pi Studio -> Channel Templates]
````
