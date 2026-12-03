# EPIC (edit the filed Pi Studio epic, child of PICOM-4756) - Templates: the cross-channel content and creative workspace

> Jira action: edit the existing Pi Studio epic in place (Summary and Description). Same epic, renamed.

### Summary

```
Templates: the cross-channel content and creative workspace
```

### Description

````markdown
## Overview

Templates (formerly Pi Studio) is the one workspace a merchant uses to build and manage everything a campaign sends: message templates for every channel, the media that fills them, and the brand that keeps them consistent. It is tenant / merchant-facing. The vision is content created once, governed in one place, and reused everywhere it is sent.

This epic keeps the template manager merchants already know exactly as it is (the v2 Templates page becomes the Channel Templates section, unchanged) and adds the AI layer on top: AI Assist inside each channel's builder, a shared media library with channel-aware validation, and a Brand kit that governs on-brand generation. It also makes every place that sends a template behave the same way.

What we are building, each a deliverable story:

- Channel Templates + AI Assist: v2's WhatsApp, SMS and RCS template manager, unchanged, plus AI Assist inside each builder (copy, media, preview of media and links), with a sub-story per channel.
- Assets: the shared media library: public links, expiry, storage quota, tags, channel compatibility.
- Brand kit: the brand context that governs on-brand AI generation, with the prompt reference and recommended models.
- Explore: ready-to-use starting points common to every merchant, documented flow by flow.
- Sanity check: template and media parity across Journeys, Broadcasts, WhatsApp Flows and Inbox.
- Re-home: templates live only under Templates, never under Channels.

## Workspace shell

One route (`/templates`) with four sections in this order: Channel Templates, Assets, Brand kit, Explore. The sidebar shows a single "Templates" item under Engage -> Building blocks. The active section and channel are kept in the URL so links and handoffs land on the right place; the old `/pi-studio` path redirects.

## Stories in this epic

| #    | Story                                                    | Type           | Phase   |
|------|----------------------------------------------------------|----------------|---------|
| T2   | Channel Templates + AI Assist                            | New capability | Phase 1 |
| T2.1 | WhatsApp AI Assist (sub-story of T2)                     | New capability | Phase 1 |
| T2.2 | RCS AI Assist (sub-story of T2)                          | New capability | Phase 1 |
| T2.3 | SMS AI Assist (sub-story of T2)                          | New capability | Phase 1 |
| T3   | Assets section                                           | New capability | Phase 1 |
| T4   | Brand kit section                                        | New capability | Phase 1 |
| T1   | Explore section                                          | New capability | Phase 1 |
| T6   | Sanity check: template and media parity across surfaces  | Migration      | Phase 1 |
| T5   | Re-home templates out of Channels into Templates         | Migration      | Phase 1 |

## Out of scope for the first cut

- Public APIs to upload media and get media (returning a media id). Phase 2.
- WhatsApp Carousel templates (not in the v2 builder). A later story with its own media rules.
- Real image and copy models, real storage and CDN, real Meta / provider / DLT approval integrations (the prototype mocks them behind the same interfaces).

## Success criteria

- Templates is reachable as one sidebar item with four sections in the order Channel Templates, Assets, Brand kit, Explore.
- Channel Templates matches the v2 Templates page exactly, except for AI Assist inside each builder.
- A merchant can draft or refine copy with AI in each channel's builder, within that channel's rules, and accept it explicitly.
- No media that a channel would reject can be attached to a template or send: it is blocked at pick time with the exact reason.
- Every asset has a public link, a valid-until date and visible channel compatibility; storage is metered against the tenant quota.
- Turning on On-brand applies the saved Brand kit in a documented, visible way (palette, logo compositing, style, avoid list).
- A template created or edited in Templates is selectable with the same rules in Journeys and Broadcasts, and media added anywhere shows up in Assets.
- Every Explore starting point has a flow document attached so it can be rebuilt identically.
````
