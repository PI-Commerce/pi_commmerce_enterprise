## S5 - Versioning (draft, publish, revert) and version visibility in Analytics

### Summary

```
Agent versions: edits become a draft, publish promotes to live, revert restores an older version, and Analytics can scope by voice version
```

### Description

```markdown
## Story

As an agent owner, I want every change to land as a draft I can publish when ready,
every prior version preserved so I can revert, and the ability to scope Voice
analytics to a specific version, so that I can iterate on a live agent safely, roll
back instantly, and read a given version's performance rather than a blend.

## Context

An agent is not a single editable record; it is a stack of immutable versions with
exactly one live (active) version at a time and at most one pending draft. This is
what makes a live agent safe to edit: the live version keeps serving while the
draft is worked on, publishing swaps them atomically, and older versions remain
available to revert to. Because versions are first class, analytics on the Voice
channel can be scoped to a chosen version. Versioning is shared by both voice and
chat agents; it mirrors how campaigns are versioned, so the mental model carries
across the product.

## How it works today (prototype)

- Versions have three states: active (serving), draft (pending, at most one), and
  archived (prior). Agents seed at v1 active; some demo agents seed a richer
  history.
- Opening an agent for edit resumes the existing draft if there is one, otherwise
  opens the active version for editing.
- "Save as draft" stores the working copy as the draft without changing the live
  version. "Publish" promotes the working copy to active and archives the previous
  active. "Revert" re-activates an archived version in place without creating a new
  number, and leaves any pending draft untouched.
- A version switcher chip shows the current version and, when more than one exists,
  a dropdown of all versions (newest first) with a state pill (Active / Draft /
  Archived); picking one views it at `?v={n}`.
- On Analytics > Channels > Voice, selecting a voice agent reveals a "Version"
  selector between the agent picker and the date range, defaulting to the live
  version, with older versions and "All versions" also selectable.

## Requirements

### Version model and actions

R1 - Version states. Each agent has a chronological stack of versions, each active,
draft, or archived. Exactly one is active; at most one draft exists. New agents
start at v1 active; editing produces a draft numbered after the newest version.

R2 - Resume the right version to edit. Opening the editor uses the "editable"
version: the pending draft if one exists, else the active version, so an author
resumes unfinished work rather than starting a new draft by accident.

R3 - Save as draft. "Save as draft" stores the working copy as the draft, leaving
the live version serving. If a draft already exists it is updated in place (no
stacking of drafts); its "updated" label becomes "Just now". After saving, the user
is taken to the read-only view.

R4 - Publish. "Publish" promotes the working copy to active and archives the
previously active version; a draft in flight reuses its number. Toast "Published
v{N}". Available from the editor footer in edit mode and from the read-only view
when viewing a draft.

R5 - Revert. From the read-only view of an archived version, "Revert" re-activates
that version in place: the current active is archived and the reverted version
becomes active again, keeping its original number (no new version created). Any
pending draft is preserved. Toast "Reverted to v{N}".

R6 - Version switcher. A version chip shows the current version. With more than one
version it becomes a dropdown listing all versions newest-first, each with a state
pill (Active = green, Draft = orange, Archived = grey) and a check on the selected
one. Picking a version navigates to `/agents/{id}?v={n}`; non-draft versions open
read-only, the draft opens the editor.

R7 - What "live" means. The active version serves to consumers (campaigns, Send
API); draft and archived versions do not execute. Publishing a draft makes it live
everywhere the agent is referenced.

R8 - Status and timestamps. The editor/view header reflects the version's state
(draft badge in create/edit, state pill in view) and shows an "Edited {when}"
label.

### Version visibility in Analytics

R9 - Analytics version selector. On Analytics > Channels > Voice in asset
(per-agent) mode, when a voice agent is selected, show a "Version" selector
immediately after the voice-agent picker and before the date range.

R10 - Options and default. The dropdown lists the agent's versions newest-first,
each labelled `v{n}` with a state suffix (" - Live" for active, " - Draft" for a
draft), plus an "All versions" option. It defaults to the live (active) version,
falling back to the newest if none is active. "All versions" is available but not
the default.

R11 - Conditional display and reset. The selector shows only for the Voice channel,
only in asset mode, and only when an agent with at least one version is selected;
otherwise it is hidden. Changing the selected agent resets the selector to the new
agent's live version.

R12 - Demo data. At least one seeded voice agent has a multi-version history (v1
and v2 archived, v3 live) so the default-to-live behaviour and the list are
demonstrable.

## Out of scope

- Diffing two versions side by side; comments/approvals on a draft before publish;
  scheduling a publish; branching (more than one draft at a time).
- Recomputing analytics per selected version against a real backend (data is
  seeded; the control is the deliverable).
- A version selector for non-voice channels.

## Acceptance criteria

AC1 - Given a brand-new agent, when created, then it exists at v1 and the active
version resolves to v1.

AC2 - Given a live agent with no draft, when I edit and "Save as draft", then a new
draft is created, the live version is unchanged, and the view shows the draft
alongside the live version.

AC3 - Given an agent that already has a draft, when I edit again and save, then the
existing draft is updated in place (number does not advance) and its timestamp
becomes "Just now".

AC4 - Given a draft, when I "Publish", then it becomes active, the previously active
version becomes archived, and a "Published v{N}" toast shows.

AC5 - Given an archived version in the read-only view, when I "Revert", then that
version becomes active again with its original number, the current active is
archived, any pending draft is preserved, and a "Reverted to v{N}" toast shows.

AC6 - Given an agent with multiple versions, when I open the switcher, then all
versions list newest-first with correct state pills and the current one checked;
picking an archived/active version opens read-only at `?v={n}`, the draft opens the
editor.

AC7 - Given I am editing the draft and navigate to an older version, then my draft
is preserved and remains the editable version next time I edit.

AC8 - Given Analytics > Channels > Voice in asset mode, when I select a voice agent,
then a "Version" selector appears between the agent picker and the date range,
defaulting to "v{n} - Live".

AC9 - Given the version dropdown, when opened, then it lists the agent's versions
newest-first with state suffixes and an "All versions" option.

AC10 - Given I change the selected voice agent, then the version selector resets to
the new agent's live version; on a non-voice channel or non-asset mode, no selector
is shown.

AC11 - Given the seeded reactivation_voice agent, when selected in Voice analytics,
then the selector shows "v3 - Live" by default with v2 and v1 also selectable.
```

---

