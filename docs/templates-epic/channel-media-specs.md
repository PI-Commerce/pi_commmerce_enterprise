# Channel media and content specs (WhatsApp, RCS, SMS)

Reference for the Templates epic. Attach to T1 (Channel Templates + AI Assist), T1.1 to T1.3, T2 (Assets) and T5 (Sanity check). Keep every value in one spec definition that the UI, the validation and the AI guardrails all read, so they can never disagree. Research date: Dec 2026.

Legend for the Source column: Meta = Meta WhatsApp Cloud API docs; Google = Google RCS Business Messaging docs; Agg = Indian RCS aggregators (Infobip, Gupshup, MSG91, Kaleyra); TRAI = TRAI DLT directions; Product = rule this product enforces (PICOM-4728 for RCS providers); BSP = WhatsApp BSP guidance (Braze, 360dialog, Gupshup).

## 1. How media is validated (the decision)

| Step | What happens | Why |
|---|---|---|
| Upload to Assets | Channel-agnostic. Accepts any format some channel can send, up to the largest per-kind cap across channels (image 5 MB, video 16 MB, document 100 MB). Anything outside is rejected with the reason. | No leading platform asks for the channel at upload (Braze, CleverTap, MoEngage, Iterable validate globally, then per composer). Assets are reused across channels. |
| Asset card | Shows which channels the asset fits (WhatsApp, RCS) and, on hover, why not. | No vendor documents per-asset compatibility badges; it removes guesswork. |
| Pick in a builder or send surface | Hard block: an asset that breaks the slot's format, size or max-edge rule, or is past its valid-until date, is greyed out with a short label (Expired, Too large, Wrong format) and the exact reason on hover. Aspect ratio and low resolution are not shown in the picker; they appear as warnings in the spec checklist once the asset is added (the channel crops or scales). | Matches Braze composer behaviour and stops Meta error 131053 and provider rejections before they happen. |
| Generate | The merchant picks a channel format preset first; output is sized and compressed to that slot, so it fits by construction. | Every vendor with fixed outputs ties generation to a channel slot. |
| Pasted URL | Shape check (HTTPS, extension) plus a live load in the preview; size is checked by the channel at fetch time. | Same rule set as library media. |

## 2. WhatsApp: template header media

| Item | Value | Source |
|---|---|---|
| Header formats | TEXT, IMAGE, VIDEO, DOCUMENT (LOCATION not offered in this product) | Meta |
| Sample file types accepted for template review | jpeg, jpg, png, mp4, pdf only | Meta (Resumable Upload) |
| Image | JPEG or PNG, 8-bit RGB or RGBA, max 5 MB, no edge over 4,096 px | Meta |
| Image aspect | Meta publishes no fixed ratio: header media is cropped to a wide ratio per device. Recommended 1.91:1 (1200 x 628 or 1125 x 600); 1:1 also renders | BSP |
| Video | MP4 only for template headers (3GPP is session-only), max 16 MB, H.264 video (Main or Baseline profile, no B-frames for Android), AAC audio, one audio stream or none, moov atom first | Meta |
| Document | PDF only for template headers, max 100 MB; recipient sees file name and icon | Meta |
| GIF header | Only via the Marketing Messages API (mp4 up to 3.5 MB); not offered here | Meta |
| WebP, animated WebP, SVG | Not accepted as template header samples | Meta |
| Header text | Max 60 characters, at most 1 variable, no formatting characters | Meta |
| Send-time media | `link` (public URL) or media `id`. Meta caches a fetched link for a fixed 10 minutes; uploaded media ids live 30 days | Meta |
| Product rule | Header media must be a public HTTPS link. Library assets provide a permanent public URL; the template stores it as the review sample and the default send-time media | Product |

## 3. WhatsApp: session (WhatsApp Flows) media

| Kind | Types and size | Source |
|---|---|---|
| Image | JPEG, PNG, static WebP (transcoded); 5 MB; max edge 4,096 px | Meta |
| Video | MP4, 3GPP; 16 MB; H.264 + AAC | Meta |
| Document | PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, TXT; 100 MB | Meta |
| Audio | AAC, AMR, MP3, M4A, OGG (Opus, mono); 16 MB | Meta |
| Caption | 1,024 characters | Meta |
| Product rule | WhatsApp Flows media picked from Assets is checked against the stricter template header slots, so one asset works in both | Product |

## 4. WhatsApp: text, buttons and links

| Item | Value | Source |
|---|---|---|
| Template name | Max 512 characters, lowercase letters, digits and underscores | Meta |
| Body | Max 1,024 characters (600 for limited-time offer); must not start or end with a variable | Meta |
| Footer | Max 60 characters, no variables | Meta |
| Variables | Positional `{{1}}`, `{{2}}` in sequence; a sample per variable is required for review; too many variables for the length is rejected (no published ratio) | Meta |
| Buttons | Max 10 total; quick replies grouped together; max 2 URL buttons; max 1 phone button; label max 25 characters | Meta |
| URL button | Max 2,000 characters; one dynamic variable allowed, at the end only; value percent-encoded; opens in the default browser; Meta click-tracks by default | Meta |
| Body links | Shown as tappable links. No documented rich link preview for template bodies (`preview_url` applies to text messages only) | Meta |
| Shorteners, wa.me | No Meta rule, but BSPs report rejections; product warns | BSP |
| Authentication category | Fixed text; no URLs, media or emoji; copy-code button; code expiry 1 to 90 minutes | Meta |
| Utility category | Promotional wording gets the template re-categorised as Marketing | Meta |
| Emoji (product policy) | Body max 3; none in header, footer or buttons | Product |

## 5. RCS: rich card media

| Item | Google (upstream) | India (enforced) | Source |
|---|---|---|---|
| Image types | JPEG, PNG, GIF (animated on Android, static on iOS) | JPG, JPEG, PNG, GIF | Google, Product |
| Video types | H.263, M4V, MP4, MPEG4, MPEG, WebM | MP4, MPEG, WebM | Google, Product |
| Standalone card image | 100 MB | 2 MB | Google, Agg, Product |
| Standalone card video | 100 MB | 10 MB | Google, Agg, Product |
| Carousel image / video | 100 MB | 1 MB / 5 MB | Agg |
| Thumbnail (video poster) | max 100 KB, 50 KB recommended | 40 KB (product), 100 KB max per aggregators | Google, Agg, Product |
| PDF in a card | Google Messages in India only | Not offered in this product | Google |
| Card payload (text + metadata) | 250 KB | 250 KB | Google |
| Media URL | Public, accurate Content-Type, no redirects (since Jul 2025), cached 60 days: reuse the same URL for the same file | same | Google |

| Card shape | Google ratio | JIO (product spec) | Netcore-VI (product spec) | Source |
|---|---|---|---|---|
| Vertical, Short (112 DP) | 7:2 | 3:1 (1440 x 480) | Short | Google, Agg, Product |
| Vertical, Medium (168 DP) | 21:9 | 2:1 (1440 x 720) | Medium | Google, Agg, Product |
| Vertical, Tall (264 DP) | 3:2 | 3:2 (1620 x 1080) | n/a | Google, Agg |
| JIO vertical image (no height) | n/a | 2:1 | n/a | Product |
| Horizontal | media 128 DP wide, no fixed ratio | Short 3:1, Medium 2:1, Large 2:1 (video Medium / Large 7:3) | 3:4 (768 x 1024), left or right aligned | Google, Product |
| Carousel | 2 to 10 vertical cards; widths Small 180 DP, Medium 296 DP | Medium: Short 2:1, Medium 4:3; Small: Short 5:4, Medium 4:5 | same | Google, Agg |
| Cropping | Zoomed and centre-cropped by default; iOS renders all heights the same (use Tall) | same | same | Google |

## 6. RCS: text and actions

| Item | Value | Source |
|---|---|---|
| Plain text message | Max 3,072 characters (UTF-16 units) | Google |
| Card title / description | Max 200 / 2,000 characters; emoji count as 2 to 4 | Google |
| Suggestion label | Max 25 characters | Google |
| Suggestions | Max 4 per card, 11 per message | Google |
| Open URL action | http or https only, max 2,048 characters; webview modes Full, Half, Tall | Google |
| URL display | Since 1 Dec 2026 Google Messages no longer shows the destination URL on Open URL buttons: the label must say where it goes | Google |
| Links in card description | Not tappable on most devices; use an Open URL button | Agg |
| India sending window | 07:00 to 22:00 | Google |
| Templates | Registered template required in India (no free-form A2P); provider approval (JIO instant, Netcore-VI asynchronous) | Agg, Product |
| Emoji (product policy) | Title max 1, description max 3 | Product |

## 7. SMS (India, DLT)

| Item | Value | Source |
|---|---|---|
| Media | None. No A2P MMS in India; send media as a link on a whitelisted domain, or use RCS / WhatsApp | TRAI, Agg |
| Segments | GSM-7: 160 single, 153 per part. UCS-2: 70 single, 67 per part. One non-GSM character (Devanagari, emoji, curly quote, rupee sign) switches the whole message to UCS-2 | Standard |
| Variable tags | Typed tags replace plain `{#var#}` (TRAI direction 18 Nov 2025): `#numeric#`, `#url#`, `#urlott#`, `#cbn#`, `#email#`, `#alphanumeric#` | TRAI |
| Variable length | 30 characters per variable (regulation); portals allow 40 for alphanumeric, 120 for url | TRAI, Agg |
| Variable count | 2, a third only in exigency; more needs justification and at least 30% fixed text; no adjacent variables | TRAI |
| Links | Only whitelisted URLs, APKs and OTT links (enforced since 1 Oct 2024); callback numbers via `#cbn#` | TRAI |
| Categories | Promotional, Service Implicit, Service Explicit (no new SE since Mar 2026), Transactional (within 30 minutes of a customer transaction), Government | TRAI, Agg |
| Promotional | Opt-out text mandatory; effective sending window 10:00 to 21:00 | TRAI |
| Header | 6 characters in practice (alphabetic for T / SI / SE); suffix -P / -S / -T / -G | TRAI, Agg |
| Content match | Delivered text must match the registered template outside variables, character for character | TRAI |

## 8. Library caps and generation presets

| Kind | Library accepts | Largest channel cap | Fits |
|---|---|---|---|
| Image | JPG, JPEG, PNG, GIF | 5 MB (WhatsApp) | WhatsApp up to 5 MB; RCS up to 2 MB |
| Video | MP4, MPEG, WebM | 16 MB (WhatsApp) | WhatsApp MP4 up to 16 MB; RCS up to 10 MB |
| Document | PDF | 100 MB (WhatsApp) | WhatsApp only |

| Generation preset | Size | Channel |
|---|---|---|
| WhatsApp image header | 1200 x 628 (1.91:1) | WhatsApp |
| Square | 1080 x 1080 (1:1) | WhatsApp |
| RCS card 2:1 | 1440 x 720 | RCS (JIO vertical, Medium / Large) |
| RCS card 3:1 | 1440 x 480 | RCS (JIO Short) |
| RCS card 3:4 | 768 x 1024 | RCS (Netcore-VI horizontal) |

Generated images are exported as PNG under 2 MB, so every preset fits the smallest cap of its channel.

## 9. Gaps to confirm with providers before hard-coding

- Exact DLT portal tag syntax and per-tag lengths with each operator.
- Promotional SMS header format after March 2026.
- RCS promotional caps per user (aggregators disagree: 2 or 4 per month).
- Meta header-handle lifetime and an official header aspect ratio (none published).
