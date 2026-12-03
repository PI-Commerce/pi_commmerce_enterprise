# EPIC parent epic (child of PICOM-4756) - Pi Studio: the cross-channel content and creative workspace

### Summary

```
Pi Studio: the cross-channel content and creative workspace
```

### Description

````markdown
## Overview

Pi Studio is the single workspace a merchant uses to build and manage everything a campaign sends: message templates for every channel, the media that fills them, and the brand that keeps them consistent. The vision is content created once, governed in one place, and reused everywhere. Today this is fragmented: templates are managed inside each Channel's own page (next to that channel's onboarding and connection setup), media lives with individual messages, and there is no shared brand context. This epic stands Pi Studio up as a four-section workspace (Explore, Channel Templates, Assets, Brand kit) and then re-homes template management out of Channels so every template lives in exactly one place.

What we are building, each a deliverable story:

- Explore: a gallery of ready-to-use workflows, templates and agents that drop straight into the right builder.
- Channel Templates: one governed registry and authoring surface for WhatsApp, RCS and SMS templates (create, import, edit, clone, preview, approve, send).
- Assets: a shared media library with upload and on-brand generation.
- Brand kit: the brand context that makes generated creative on-brand by default.
- Construct change: move template management out of Channels so templates are never in two places.

## Foundational scope: the workspace shell

Pi Studio is one route with a four-tab shell (Explore, Channel Templates, Assets, Brand kit), each tab showing a live count of what it holds and keeping the active tab while the merchant works. The shell is the container the four sections mount into; it is scoped in this epic and delivered with the first section rather than as a separate story.

## Stories in this epic

| #  | Story                                              | Type           | Phase   |
|----|----------------------------------------------------|----------------|---------|
| T1 | Pi Studio: Explore section                         | New capability | Phase 1 |
| T2 | Pi Studio: Channel Templates section               | New capability | Phase 1 |
| T3 | Pi Studio: Assets section                          | New capability | Phase 1 |
| T4 | Pi Studio: Brand kit section                       | New capability | Phase 1 |
| T5 | Re-home templates out of Channels into Pi Studio   | Migration      | Phase 1 |

## Success criteria

- Pi Studio is reachable as one workspace with four sections, each showing what it holds.
- A merchant can discover a starting point in Explore and drop it into the campaign or agent builder, or clone a template.
- Every WhatsApp, RCS and SMS template is created or imported, governed, previewed and sent from the Channel Templates section.
- Media is uploaded or generated on-brand in Assets and reused by the template editor.
- The Brand kit drives on-brand generation.
- Template management exists in exactly one place: Channels no longer carries a Templates surface, and nothing links to the old location.
````
