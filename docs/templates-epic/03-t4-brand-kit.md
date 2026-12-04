# PICOM-7683 (edit: replace Summary and Description) - T4: Brand kit section

### Summary

```
T4: Templates: Brand kit section
```

### Description

````markdown
## User story

As a merchant, I want a Brand kit that clearly states how it controls AI generation when On-brand is on, how my logo and colours are used, what prompt it produces and which models it uses, so that generated creative is on-brand by default and I can trust it.

## Background and context

Today there is no brand context in the product: nothing keeps generated or previewed creative consistent with the merchant's brand, and there is no guidance on how a logo and brand colours should be used with an image model, or which model to use. The Brand kit is a new section of Templates that holds this context and governs every on-brand generation.

Research shaped the rules:
- Logos: every serious tool composites the logo after generation (Canva, Adobe GenStudio, Typeface, Pencil, Bannerbear, Braze; OpenAI's own guide recommends compositing for exact fidelity). Image models distort logos, and model vendors' indemnities exclude trademark claims.
- Colours: no current model reproduces brand hex reliably (vendor benchmark, Oct 2026). Put hex with a role in the prompt, use palette controls where they exist, check colour difference after generation, and draw exact brand hex only in elements we render.
- Models (Dec 2026): Google Nano Banana 2.1 as default; OpenAI GPT Image 2.6 for exact sizes and cut-outs; Recraft V4.1 for flat illustration with palette control; Adobe Firefly Image 5 where indemnity is required. Avoid Imagen 4 (shut down on the Gemini API) and Gemini 2.5 Flash Image (retiring Mar 2027).

## Scope

In:
- Brand kit editor fields: identity, logo (file, placement, size), palette with roles, imagery style, tone, fonts, style keywords, never include.
- Governance explainer, live preview, prompt reference, recommended models.
- How On-brand applies the saved kit in generation (T3) and Brand voice in AI copy (T2).
- Image generation through one model adapter (recommended models below) and the post-generation checks (text and logo detection, colour difference).

Out:
- Multiple brand kits per tenant, approval workflow for kit changes (later).

## Requirements

Editor:
R-1: Identity: brand name, wordmark (used when there is no logo file), tagline.
R-2: Logo: transparent PNG (at least 512 px) or SVG only; placement (top left, top right, bottom left, bottom right); size 10% to 30% of the image's short side.
R-3: Palette: up to 6 colours, most important first; hex validated (invalid hex rejected); each colour shows its prompt role (primary / background, secondary, accent, highlight).
R-4: Imagery style: Photographic scene, Cut-out product, Flat illustration (each with a one-line explanation).
R-5: Tone of voice (also the default "Brand voice" in every builder's AI Assist), heading and body fonts, style keywords, and a "Never include" list that becomes the negative prompt.
R-6: Unsaved changes are indicated; Save is disabled until there are changes; Reset restores the seeded kit. Only a saved kit feeds generation and AI copy.

Governance (shown on the page, enforced in generation):
R-7: With On-brand on: each palette colour is written into the prompt with its role and only these may be dominant; exact brand hex is guaranteed only where we draw it (cut-out backdrops, overlays).
R-8: The logo is never sent to the model. It is composited after generation in the chosen corner at the chosen size, with clear space of 25% of the logo height, inside the area every channel crop keeps; a light or dark version is chosen for at least 3:1 contrast; never stretched, rotated or recoloured. The model is told to keep that corner plain.
R-9: Imagery style sets the [STYLE] line and the recommended model; tone and keywords set the mood; Never include is added to the hard constraints on top of the platform baseline (no text, numbers, logos, currency, QR codes, app screens).
R-10: With On-brand off: neutral palette, no logo, no brand style; the baseline constraints still apply.
R-11 (backend): After generation, reject images where OCR finds text or a logo detector finds a mark, and measure dominant colours against the palette (colour difference) before showing candidates.

Reference:
R-12: Prompt reference: for an editable brief and a chosen channel format, show the exact prompt and negative list the saved kit produces, in sections [PURPOSE] [SUBJECT] [STYLE] [PALETTE] [COMPOSITION] [HARD CONSTRAINTS], with Copy.
R-13: Recommended models card: highlights the model for the selected imagery style, lists the others with why, the indemnity option, the AI copy models (Claude Haiku 5.5 inline, Claude Sonnet 5.5 drafting) and the models to avoid. Generation runs behind one adapter so the model can change per merchant.
R-14: Live preview: three generated scenes at real channel sizes (WhatsApp header, Square, RCS 2:1) that re-compose as palette, logo, placement and size change.

## Acceptance criteria

AC-1 (verifies R-3, negative): Hex validation
Given I add "#12" to the palette
Then it is rejected
And "#2563EB" is added with its role

AC-2 (verifies R-6): Only saved kit applies
Given I change the palette but do not save
When I generate an asset with On-brand on
Then the candidates use the previously saved palette

AC-3 (verifies R-8, R-14): Logo placement
Given I upload a logo and set placement Top right, size 20%
Then the live preview shows the logo top right at that size
And the prompt reference tells the model to keep the top-right corner plain

AC-4 (verifies R-7, R-12): Palette in the prompt
Given a saved palette of five colours
Then the prompt reference lists each hex with its role under [PALETTE]

AC-5 (verifies R-10): On-brand off
Given I turn On-brand off in Generate
Then the prompt has neutral styling and no palette or logo instructions

AC-6 (verifies R-13): Recommended model follows imagery style
Given imagery style Cut-out product
Then the recommended model card highlights OpenAI GPT Image 2.6

AC-7 (verifies R-2, negative): Logo file type
Given I drop a JPG logo
Then it is rejected with "Use a transparent PNG or an SVG logo"

Rules:
- The image model never draws the merchant's logo.
- Offer copy and prices are never put in images; they live in the message.
- Only a saved kit is used by generation and AI copy.

## Dependencies and assumptions

- Feeds T3 (generation) and T2 (Brand voice).
- Model recommendations are as of Dec 2026 and are reviewed each quarter.

## Design and references

- [Attach: Brand kit editor with logo placement and palette roles]
- [Attach: How the Brand kit governs generation, Prompt reference, Recommended models]
````
