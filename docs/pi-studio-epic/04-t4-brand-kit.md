# PICOM-7683 - T4: Pi Studio: Brand kit section

### Summary

```
T4: Pi Studio: Brand kit section
```

### Description

````markdown
## User story

As a merchant, I want to set my brand name, logo, colours, fonts, tone and style keywords in one place, so that generated creative and previews come out on-brand by default.

## Background and context

Before, there was no shared brand context, so generated or previewed creative had nothing to make it consistent with the merchant's brand. Now, the Brand kit holds the brand's identity and feeds the asset generator, with a live preview that re-composes as the brand changes.

## Scope

In:
- The Brand kit editor (identity fields, palette, fonts, tone, keywords, logo), save and reset, the live preview, and the hook that feeds on-brand generation.

Out:
- Persisting brand assets to a real store, and treating fonts as actually-applied web fonts (Phase 2; prototype holds the logo as an object URL and fonts as display-only selections).

## Requirements

R-1: Edit brand name, wordmark, tagline, logo (upload), colour palette (add by hex with validation, edit, remove), heading and body fonts, tone of voice, and style keywords (add and remove).
R-2: Unsaved changes are indicated; Save is disabled until there are changes and persists the kit, with the change recorded; Reset restores the seeded kit.
R-3: A live preview renders sample scenes that re-compose as the palette and wordmark change.
R-4: The asset generator's on-brand option reads the saved Brand kit.

## Acceptance criteria

AC-1 (verifies R-1, negative): Hex validation
Given I add a palette colour
When I enter an invalid hex value
Then it is rejected and not added
And a valid hex value is added to the palette

AC-2 (verifies R-2): Save is gated on changes
Given I have made no changes
Then Save is disabled
And when I change any field Save enables, and saving persists the kit and records the change

AC-3 (verifies R-2): Reset
Given I have unsaved changes
When I choose Reset
Then the kit returns to the seeded values

AC-4 (verifies R-3): Live preview updates
Given I am editing the Brand kit
When I change a palette colour or the wordmark
Then the live preview scenes re-compose to reflect the change

AC-5 (verifies R-4): On-brand generation uses the saved kit
Given I have saved the Brand kit
When I generate an asset with on-brand enabled
Then the candidates reflect the saved palette and wordmark

Rules:
- Only a saved Brand kit feeds generation; unsaved edits do not.

## Dependencies and assumptions

- Pi Studio workspace shell (foundational scope).
- Feeds T3 (on-brand generation).

## Design and references

- [Attach: Brand kit editor with palette, fonts and the live brand preview]
````
