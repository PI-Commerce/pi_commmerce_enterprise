# PICOM-7684 (edit: replace Summary and Description) - T5: Re-home templates out of Channels into Templates

> Jira action: edit PICOM-7684. What changed from the filed version: the destination is "Templates -> Channel Templates" (not "Pi Studio"), and the three v2 template managers are kept and mounted there instead of being deleted.

### Summary

```
T5: Re-home templates out of Channels into Templates
```

### Description

````markdown
## User story

As a merchant, I want channel templates managed only in Templates and no longer inside the Channels pages, so that there is one place to create and manage templates and I never see or edit them in two places.

## Background and context

Before, each Channel page (WhatsApp, RCS, SMS) carried a Templates tab beside its Overview, and that tab was the full template manager. RCS and SMS read shared stores; WhatsApp kept templates in component-local state, so a WhatsApp template created there was invisible elsewhere.

Now, the three v2 template managers are mounted only in Templates -> Channel Templates (T2), unchanged. The Channels pages keep Overview and their non-template tabs. WhatsApp templates live in a shared store so Templates, Journeys, Broadcasts and Analytics see the same data (T6 rewires the consumers).

## Scope

In:
- Remove the Templates tab from the WhatsApp, RCS and SMS Channel pages; mount the three v2 template managers only in Templates -> Channel Templates.
- Shared WhatsApp template store as the single runtime source.
- Re-point every reference to "Channels -> <channel> -> Templates" and to "Pi Studio" to Templates -> Channel Templates.
- Keep `/pi-studio` working as a redirect to `/templates`.
- Preserve shared modules.

Out:
- The Channel pages' Overview and non-template tabs (unchanged).
- The Channel Templates surface and its AI Assist (T2).
- Consumer rewiring beyond the template stores (T6).

## Requirements

R-1: No Templates tab on the WhatsApp, RCS or SMS Channel pages; each keeps Overview and its non-template tabs.
R-2: The WhatsApp, RCS and SMS template managers are imported only by Templates -> Channel Templates.
R-3: WhatsApp templates are backed by the shared store; existing seed templates remain available; RCS and SMS stores are unchanged.
R-4: No template data is lost or duplicated by the move.
R-5: Every pointer to the old locations now points to Templates -> Channel Templates: node empty states, API docs, module docs, code comments, release notes. "Pi Studio" no longer appears in the product.
R-6: `/pi-studio` redirects to `/templates`.
R-7: Shared modules are preserved: Get cURL dialog, per-channel type, seed and helper modules, the stores.
R-8 (non-functional): No dead imports, no console errors on the Channel pages, no broken links.

## Acceptance criteria

AC-1 (verifies R-1): Channels has no Templates tab
Given I open Channels -> WhatsApp, RCS or SMS
Then there is no Templates tab

AC-2 (verifies R-2, R-3): One home for templates
Given I create a WhatsApp template in Templates -> Channel Templates
When I navigate away and back
Then it is still listed, and it is listed nowhere under Channels

AC-3 (verifies R-4): No duplication
Given an RCS or SMS template existed before the move
Then it appears exactly once in Templates -> Channel Templates with the same data

AC-4 (verifies R-5): No stale pointers
Given I read node empty states and the Developer API docs
Then template management points to Templates -> Channel Templates

AC-5 (verifies R-6): Old path
Given I open /pi-studio
Then I land on /templates

Rules:
- Template management exists in exactly one place: Templates -> Channel Templates.

## Dependencies and assumptions

- T2 must exist as the destination.
- Channels tabs were in-page state, so no Channels template URL redirects are needed; only `/pi-studio` needs one.

## Design and references

- [Attach: Channels WhatsApp page with Overview and Catalog, no Templates tab]

## Migration map

| Area | Before | After | Notes |
|---|---|---|---|
| WhatsApp templates UI | Channels -> WhatsApp -> Templates tab | Templates -> Channel Templates -> WhatsApp | Same v2 manager, mounted in one place |
| RCS templates UI | Channels -> RCS -> Templates tab | Templates -> Channel Templates -> RCS | Same v2 manager |
| SMS templates UI | Channels -> SMS -> Templates tab | Templates -> Channel Templates -> SMS | Same v2 manager, bulk upload kept |
| WhatsApp template data | Component-local state | Shared WhatsApp store | Seed retained |
| RCS / SMS template data | Shared store | Same shared store | No move |
| Pi Studio route | /pi-studio | /templates | Redirect kept |
| Node empty states, docs | "Channels -> ... -> Templates" / "Pi Studio" | "Templates -> Channel Templates" | Re-pointed |
````
