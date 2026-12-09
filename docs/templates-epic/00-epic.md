# EPIC (edit the epic filed earlier under PICOM-4756) - Templates: AI Assist, shared Assets, Brand kit and Explore

> Jira action: edit the existing epic in place (replace Summary and Description).

### Summary

```
Templates: AI Assist, shared Assets, Brand kit and Explore
```

### Description

````markdown
## Overview

The Templates section today is where merchants create and manage WhatsApp, SMS and RCS message templates. This epic adds new capabilities to it so a merchant can build everything a campaign sends in one place: AI Assist inside each template builder, a shared media library, a Brand kit that keeps generated creative on-brand, and a gallery of ready-to-use starting points. It is tenant / merchant-facing, new feature development.

The existing template manager stays exactly as it works today. It becomes the first section of Templates, called Channel Templates, and the only change inside it is AI Assist in each builder. Three new sections sit beside it: Assets, Brand kit and Explore. The epic also makes every place that sends a template or media behave the same way as Templates.

What we are building, each a deliverable story:

- Channel Templates + AI Assist: AI Assist inside the WhatsApp, RCS and SMS builders (copy, media, live preview of media and links), with the channel media rules, and a sub-story per channel.
- Assets: a shared media library with public links, expiry, storage quota, tags and channel compatibility.
- Brand kit: the merchant's logo, colours and tone. Logo and colours govern on-brand image generation on top of a fixed platform prompt; tone is the Brand voice of AI copy.
- Explore: ready-to-use workflows, templates and agents common to every merchant, documented flow by flow.
- Sanity check: the same template and media behaviour in Journeys, Broadcasts, WhatsApp Flows and Inbox.
- Send test: send a template to up to 5 phones from its own sender to check it is delivered and renders right, free up to 25 tests per channel per day and kept out of analytics, Inbox and webhooks, with a sub-story per channel.

## Workspace shell

Templates stays a single item in the sidebar. The page gets four sections, in this order: Channel Templates (default), Assets, Brand kit, Explore. Channel Templates holds today's WhatsApp, SMS and RCS tabs unchanged. The active section and channel are kept in the URL so links and handoffs land on the right place.

## Stories in this epic

| #    | Story                                                    | Type           | Phase   |
|------|----------------------------------------------------------|----------------|---------|
| T1   | Channel Templates + AI Assist                            | New capability | Phase 1 |
| T1.1 | WhatsApp AI Assist (sub-story of T1)                     | New capability | Phase 1 |
| T1.2 | RCS AI Assist (sub-story of T1)                          | New capability | Phase 1 |
| T1.3 | SMS AI Assist (sub-story of T1)                          | New capability | Phase 1 |
| T2   | Assets section                                           | New capability | Phase 1 |
| T3   | Brand kit section                                        | New capability | Phase 1 |
| T4   | Explore section                                          | New capability | Phase 1 |
| T5   | Sanity check: template and media parity across surfaces  | Migration      | Phase 1 |
| T6   | Send test for channel templates                          | New capability | Phase 1 |
| T6.1 | Send test for SMS templates (sub-story of T6)            | New capability | Phase 1 |
| T6.2 | Send test for RCS templates (sub-story of T6)            | New capability | Phase 1 |
| T6.3 | Send test for WhatsApp templates (sub-story of T6)       | New capability | Phase 1 |

## Out of scope for the first cut

- Public APIs to upload media and get media (returning a media id). Phase 2.
- WhatsApp Carousel templates. A later story with its own media rules.
- Changes to the existing template approval flows with Meta, RCS providers and DLT (unchanged).

## Success criteria

- Templates shows four sections in the order Channel Templates, Assets, Brand kit, Explore; Channel Templates works exactly as the template manager does today, plus AI Assist.
- A merchant can generate options or improve existing copy with AI in each channel's builder, within that channel's rules, browse every version, and apply one explicitly.
- No template is submitted with media its channel would reject: problems are flagged as soon as the media is added.
- Every asset has a public link, a valid-until date and visible channel compatibility; storage is metered against the tenant quota.
- Turning on On-brand applies the saved Brand kit in a documented, visible way (palette, logo compositing, style, avoid list).
- A template created or edited in Templates is selectable with the same rules in Journeys and Broadcasts, and media added anywhere shows up in Assets.
- Every Explore starting point has a flow document attached so it can be built identically.
- A merchant can send any sendable template to up to 5 phones from its own sender and see each number's delivery status live, without the test showing up in analytics, Inbox, Leads or webhooks.
````
