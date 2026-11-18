## S2 - Voice agent: end-to-end build (create, author, voice settings, test by call)

### Summary

```
Build a voice agent end to end: create, author the prompt with @tools and {{variables}}, knowledge base, input variables, post-call fields, configure the voice call pipeline, and test by call
```

### Description

```markdown
## Story

As an agent author, I want to build a voice agent from start to finish in one place
- create it (from a template or scratch), author its master prompt where "@"
inserts tools and "{{" inserts input variables (and lets me create either inline),
add a knowledge base and the post-call values to extract, configure its voice call
pipeline (pick the call architecture, then tune the speech-to-text, speech
detection, language model, and text-to-speech stages, hearing any voice before I
commit to it), and test it with a web or phone call - so that I can take a voice
agent from an empty canvas to a tested, ready definition without leaving the
builder.

## Context

A voice agent makes and takes phone calls. Everything needed to build one lives in
a single builder: the creation choice, the authoring surface (prompt, knowledge,
variables, post-call), the voice call pipeline settings, and a test surface.
Type is chosen first because it is structural and cannot be changed later; it
decides which settings and test surfaces apply.

The voice Settings pane is a call-pipeline configurator, not a single voice picker.
A real-time voice call is assembled from a sequence of models, and which models run
depends on the call architecture the author chooses. A Cascade build wires separate
models for each step (hear, transcribe, think, speak); a Speech to Speech build uses
one model that both hears the caller and answers in its own voice. Within Cascade
the author picks between a four-stage pipeline (VAD + STT + LLM + TTS, the widest
Indian-language coverage) and a two-stage one (S2R + TTS, where one model listens
and works out the reply and another speaks it). The pane renders only the stages
that the chosen architecture uses, so the author is never shown controls for a model
that will not run. Because the voice the caller hears is a commitment, the
text-to-speech and speech-to-speech stages let the author preview any voice before
selecting it.

The prompt is where behaviour is expressed and must reference two external things:
tools (what the agent can call) and input variables (values supplied per run).
Rather than ask authors to memorise handles, the editor turns "@" and "{{" into
live pickers, renders inserted references as chips, and lets authors mint a new
tool or variable on the spot. Attaching a tool is a side effect of mentioning it,
so the prompt and the agent's tool list never drift apart. Alongside the prompt sit
the knowledge base (grounding the agent should rely on rather than invent) and the
post-call analysis variables (structured outcomes extracted from the transcript).
This authoring surface is identical for chat agents (S3), which references it.

## How it works today (prototype)

- "New agent" step 1 chooses "Voice agent - Makes and takes phone calls"; step 2
  offers "Build from scratch" plus the voice templates, routing to
  `/agents/new?type=voice` (optionally `&template={id}`).
- The builder requires a lowercase, no-space name and shows a read-only "Voice
  agent" badge. A left nav switches between "Agent Details" and "Settings".
- The master prompt and knowledge base use a contenteditable mention editor;
  typing "@" opens a tool picker and "{{" a variable picker, each with a "+" to
  create a new item inline. Selected items insert as chips (blue `@handle`, green
  `{{name}}`); mentioning a tool auto-attaches it.
- Settings shows a Primary language card plus a voice call pipeline configurator.
  The author first picks a call architecture (Cascade or Speech to Speech) and, for
  Cascade, a cascade kind (VAD + STT + LLM + TTS or S2R + TTS). The pane then shows
  only the stages that architecture uses: Speech to text, Speech detection, Language
  model, and Text to speech for the four-stage cascade; a Speech to reasoning model
  stage plus Text to speech for S2R; a single Realtime model stage plus Speech
  detection for Speech to Speech.
- Each stage is a card of typed fields (provider/model pickers, On/Off selects,
  numeric inputs, and sliders) with inline helper text giving each field's range and
  default. The Text to speech and Realtime voice pickers each sit next to a play
  button that previews the chosen voice.
- After create, a voice test surface opens: a modal with Phone call and Web call
  tabs, and a docked panel with a live transcript/phone UI.

## Requirements

### Create (voice)

R1 - Choose voice, then a starting point. From "New agent", step 1 offers "Voice
agent" (sub-label "Makes and takes phone calls", phone icon); step 2 offers "Build
from scratch" plus the voice templates, with a Back control.

R2 - Voice templates (prototype seed): "Loan Collection" (overdue EMI reminder and
payment commitment; tools customer_context, send_whatsapp; variables customer_name,
amount_due, due_date); "Lead Qualification" (qualifies budget, intent, timeline;
tool crm_query; variables lead_name, product_interest).

R3 - Routing and pre-fill. "Build from scratch" routes to `/agents/new?type=voice`;
a template routes to `/agents/new?type=voice&template={id}` and pre-fills master
prompt, knowledge base, tools, input variables, voice settings, and post-call
variables from that template.

R4 - Type fixed; name required. A read-only "Voice agent" badge; type cannot be
changed. Name is required: lowercase, spaces stripped (slug), placeholder "e.g.
pi_concierge", helper "Lowercase, no spaces." "Create agent" is disabled until the
name is at least 2 characters.

R5 - Create result. "Create agent" creates the voice agent at v1, shows a toast
naming it, its type, tool count, and "Starts at v1 draft.", and opens the voice
test surface immediately (R26). "Save as draft" and "Cancel" are also available.

### Author (prompt, tools, variables, knowledge, post-call) - shared surface

R6 - Mention-aware editor. Master prompt and knowledge base are edited in a
contenteditable editor (not a plain textarea) that recognises `@` and `{{`
triggers, with an Edit/Preview toggle and helper "Type @ for a tool, {{ for an
input variable."

R7 - Tool picker on "@". Typing `@` (at line start or after a non-word character)
opens a dropdown at the cursor listing tool handles filtered by the text after `@`,
with search placeholder "Search tools" and a "+" to create a new tool. Empty state:
"No tools yet. Add one with +."; no query match: "No match."

R8 - Variable picker on "{{". Typing `{{` opens a dropdown listing input-variable
names filtered by the text after `{{`, with search placeholder "Search variables"
and a "+" to create a new variable. Empty state: "No variables yet. Add one with
+."

R9 - Insert as a chip. Choosing an item (click, or Enter on the first match)
removes the typed trigger and inserts a non-editable chip: a blue tool chip
rendering `@handle`, or a green variable chip rendering `{{name}}`. The caret is
placed after the chip plus a space and the picker closes.

R10 - Auto-attach tools. Inserting a tool mention attaches that tool to the agent
(handle added to the tool list if not present), so prompt and tool list stay in
sync. There is no separate "add tool" step.

R11 - Create a variable inline. The "+" in the variable picker (or Enter when
nothing matches) opens a "New variable" modal pre-filled with the text typed after
`{{`. Fields: Name (required, auto-slugged, unique, helper "e.g.
transaction_amount"); Data type (required; Primitive: String, Long, Double,
Boolean, DateTime; Complex: Object, Array<String>, Array<Long>, Array<Double>,
Array<Boolean>, Array<Object>; default String); Description (optional); "Contains
PII" toggle (optional). On "Add Variable" it is registered and its `{{name}}` chip
is inserted at the saved caret.

R12 - Create a tool inline. The "+" in the tool picker opens the full tool editor
as a modal (S4) pre-filled with the partial handle typed after `@`. On save the
tool is created and its `@handle` chip is inserted at the saved caret.

R13 - Round-trip and caret safety. Stored text keeps `@handle` and `{{name}}`;
reopening re-renders them as chips (known handles written as `{{handle}}` are
tolerated as tool chips). Moving focus into a picker's search box must not dismiss
it, and the editor caret is restored before insertion.

R14 - Input variables. Variables are typed (per R11) and referenced as `{{name}}`;
supplied per run downstream (campaign CSV column, API payload, or test value). The
picker lists only variables with non-empty names.

R15 - Knowledge base. A mention-aware editor (same component, R6) labelled
"Knowledge base", helper "Reference material the agent can draw on. Type @ for a
tool, {{ for an input variable.", placeholder starting "## Policies", supporting
the same mentions.

R16 - Post-call analysis variables. A section "Post-call analysis variables",
helper "Values extracted from the call/chat transcript after it ends." Each entry
has a name (monospace, auto-slugged), an extraction-prompt textarea (placeholder
"Prompt the LLM uses to capture this from the transcript..."), an optional
allowed-values (enum) editor shown as removable pills (comma/newline to add,
duplicates rejected, empty = free-form), and a remove control. "Add variable"
appends a blank entry.

### Voice settings (the call pipeline)

R17 - Settings pane layout. The builder's left nav offers "Agent Details" and
"Settings". The voice Settings pane is a call-pipeline configurator made of a
Primary language card, a Call architecture card, and a sequence of stage cards. It
shows only the stage cards used by the chosen architecture (R18). Each stage is a
card with a pill header and a set of typed fields; every numeric and boolean field
carries inline helper text stating its range and default.
  - Primary language dropdown: English (IN) [default], Hindi, Tamil, Telugu,
    Kannada, Marathi, Bengali, Gujarati, English (US).

R18 - Call architecture choice. The Call architecture card asks "How should this
agent run on a call?" with two choice cards:
  - "Cascade" - build the call from separate models; the author chooses the voice
    the caller hears. Default.
  - "Speech to Speech" - one model hears the caller and answers in its own voice;
    fastest to reply.
  When Cascade is chosen a second choice, "Which cascade?", appears with:
  - "VAD + STT + LLM + TTS" - a separate model for each step (hear, transcribe,
    think, speak); widest Indian-language coverage. Default.
  - "S2R + TTS" - one model listens and works out the reply, another speaks it in
    the chosen voice.
  The selection drives which stage cards render: VAD + STT + LLM + TTS shows Speech
  to text, Speech detection, Language model, and Text to speech; S2R + TTS shows
  Speech to reasoning model, Speech detection, and Text to speech; Speech to Speech
  shows Realtime model and Speech detection.

R19 - Speech to text stage (VAD + STT + LLM + TTS only). A "Speech to text" card
with:
  - Provider dropdown (Smallest, Deepgram, Sarvam, Google, Azure) and Model dropdown
    filtered to the provider (Model is disabled until a provider is chosen). Changing
    the provider clears the model.
  - Language dropdown (required; same nine languages as Primary language) with an
    error "Choose a speech-to-text language." when unset.
  - Format (On/Off, default On) - punctuate, capitalise, and normalise the
    transcript; off turns all three off.
  - Keywords textarea - words to boost, one WORD:INTENSIFIER per line (for example
    Paytm:2); intensifier 1-3, case-sensitive, at most 100.
  - Maximum words (number) - words after which the model finalises when Finalise on
    word count is on; unset leaves it to the model.
  - Punctuate (On/Off, default On; needs Format), Capitalise (On/Off, default On;
    needs Format).
  - Redact card data (On/Off, default Off) and Redact personal data (On/Off, default
    Off) - mask payment-card / personally identifiable information; reliable for
    English and Hindi only.
  - Endpointing (On/Off, default On) - finalise the transcript once the caller has
    been silent for the end-of-utterance time.
  - Written numbers (On/Off, default Off) - write spoken numbers, dates, and amounts
    as digits (inverse text normalisation).
  - End-of-utterance silence (number, ms) - silence before the transcript is
    finalised; range 100 - 10000 ms, default 600 ms (800 ms with endpointing off).
  - Finalise on word count (On/Off, default On) - also finalise after Maximum words,
    which can split one long turn into several.

R20 - Speech detection stage (all architectures). A "Speech detection" card asking
"Who detects the caller speaking?" The options depend on the architecture:
  - Cascade: "This backend" (the backend detects speech and ends the turn, with
    smart turn if switched on) or "The speech-to-text model" (the STT's own VAD ends
    the turn; smart turn does not run with it).
  - Speech to Speech: "The realtime model" (the model detects speech and ends the
    turn itself) or "This backend" (the backend detects speech and tells the model
    when the turn ends).
  Below the choice sit four numeric fields: Stop (silence before the caller counts
  as stopped; range 0.1 - 3 s, default 0.2 s), Confidence (speech probability a
  frame needs to count as speech; range 0 - 1, default 0.7), Minimum volume (audio
  quieter than this never counts as speech; range 0 - 1, default 0.6), and Start
  (speech needed before the caller counts as speaking, sets barge-in sensitivity;
  range 0.05 - 1 s, default 0.2 s). A "Smart turn" toggle (a model checks each pause
  and ends the turn only when the caller has finished) is available only when the
  detector is "This backend"; when it is off or unavailable a note explains that
  smart turn runs only when this backend detects speech. When Smart turn is on it
  reveals three fields: Stop (longest silence before the turn ends even when the
  model says the caller is not done; range 0.5 - 10 s, default 3 s), Pre-speech audio
  (audio from before speech start that the model hears; range 0 - 1000 ms, default
  500 ms), and Maximum duration (longest stretch of audio the model analyses; range
  1 - 16 s, default 8 s).

R21 - Language model stage (VAD + STT + LLM + TTS only). A "Language model" card
with a Model dropdown (required; GPT-4o, GPT-4o mini, Claude 3.5 Sonnet, Claude 3.5
Haiku, Gemini 1.5 Pro, Gemini 1.5 Flash, Llama 3.1 70B) showing an error "Choose a
language model." when unset, and a Temperature slider (range 0 - 2, default 0.3)
with a numeric box beside it.

R22 - Text to speech stage (VAD + STT + LLM + TTS and S2R + TTS). A "Text to speech"
card with:
  - Provider dropdown (required; Azure, Cartesia, ElevenLabs, Google, Sarvam) with
    an error when unset; changing the provider clears the model and voice.
  - Model dropdown (required; filtered to the provider, disabled until a provider is
    chosen) with an error when unset.
  - Language dropdown (same nine languages).
  - Voice dropdown (required; filtered to the chosen provider) with an error when
    unset, sitting next to a play button that previews the selected voice (R24).
  - Speaking rate slider (range 0.5 - 2, default 1) with a numeric box beside it.

R23 - Realtime and Speech-to-reasoning stages (S2S and S2R). For Speech to Speech,
a "Realtime model" card with: Provider dropdown (required; OpenAI, Google, AWS),
Model dropdown (required; filtered to the provider: OpenAI gpt-4o-realtime-preview /
gpt-4o-mini-realtime-preview, Google Gemini 2.0 Flash Live / Gemini 2.5 Flash Live,
AWS Nova Sonic), Language dropdown, and a Voice dropdown (required) next to a preview
play button (R24). For S2R + TTS, a "Speech to reasoning model" card with Provider
(required; OpenAI, Google), Model (required; filtered to the provider: OpenAI
gpt-4o-realtime / gpt-4o-mini-realtime, Google Gemini 2.0 Flash (audio-in) / Gemini
1.5 Pro (audio-in)), and Language; the spoken voice for S2R is chosen in the Text to
speech stage (R22).

R24 - Hear the voice (preview). Every voice picker (Text to speech voice and the
Speech to Speech Realtime voice) has a play button immediately beside it. The button
is disabled until a voice is selected; clicking it previews the chosen voice (in the
prototype a toast "Previewing {name}" with the provider and tone, standing in for
live audio). The TTS voice list is filtered to the selected TTS provider and the
Realtime voice list to the realtime stage, so only voices the configured model can
speak are offered.

R25 - Defaults, gating, and persistence. A new voice agent defaults to Cascade with
the VAD + STT + LLM + TTS pipeline. Provider-dependent dropdowns (STT model, TTS
model, TTS voice, realtime model) stay disabled until their provider is set and reset
when it changes. Required fields (STT language, LLM model, TTS provider/model/voice,
realtime provider/model/voice) show inline validation when unset. The entire pipeline
(architecture, cascade kind, and every stage's fields) persists with the agent
version and reloads unchanged.

### Test (voice)

R26 - Voice test surface. After create (and from "Test agent"), a voice test opens:
  - Phone call tab: a from-number dropdown (seeded numbers such as a Bengaluru test
    line, Mumbai/Delhi outbound, US San Francisco; helper "The number the assistant
    will call from."); a callee input (placeholder "+91 98765 43210", monospace)
    with the warning "Use a number you control for testing. Do not use customer
    numbers."; a grid of the agent's input variables (placeholder "Value for
    {var}"). "Start" is disabled until a callee is entered and toasts "Test call
    started - Calling {callee} as {agent}."
  - Web call tab: launches a simulated browser-based voice session.
  - Docked panel: switch between "Web call" and "Phone call" while idle; shows
    input-variable fields pre-call; renders a chat-style transcript (web) or a
    phone UI with status (Ringing / Ongoing) and an expandable "Call details"
    (from, to, bound variable values). Controls follow the phase: web offers
    Start / Cancel / Mute-Unmute / End call / Call again; phone offers Start call /
    Redial / End call.

R27 - Simulation honesty. Test replies are clearly illustrative and not from the
live model; no real call is placed and no tool side effects occur.

R28 - Persistence. Name, type, prompt, knowledge base, tools, input variables, the
full voice call pipeline, and the full post-call list persist with the agent version
and are what a draft saves and a publish promotes (S5).

## Out of scope

- Changing an agent's type after creation; cloning (S1).
- Template catalogue management in the UI.
- Triggers other than `@` and `{{`; rich text beyond the markdown the editor
  round-trips.
- Secondary-language UI; per-voice fine tuning (pitch, SSML) beyond the pipeline's
  voice selection and speaking rate.
- Live audio preview of a voice (the play button is a simulated preview); live model
  wiring for any pipeline stage.
- Live model inference or real telephony; storing test transcripts.

## Acceptance criteria

AC1 - Given "New agent" step 1, when I pick "Voice agent", then step 2 shows
"Build from scratch" plus the voice templates with a Back control.

AC2 - Given a voice template, when chosen, then the builder opens pre-filled with
that template's prompt, tools, variables, and voice settings; "Build from scratch"
opens empty with a read-only "Voice agent" badge.

AC3 - Given the builder, when the name is shorter than 2 characters, then "Create
agent" is disabled; a valid slugged name enables it.

AC4 - Given a valid voice agent, when I click "Create agent", then a toast confirms
creation at v1 draft and the voice test surface opens.

AC5 - Given the prompt editor, when I type "@", then a tool picker opens filtered
as I type; clicking a tool inserts a blue `@handle` chip, closes the picker, and
attaches the tool to the agent.

AC6 - Given the prompt editor, when I type "{{", then a variable picker opens
filtered as I type; clicking a variable inserts a green `{{name}}` chip.

AC7 - Given the variable picker with no match, when I click "+" (or press Enter),
then the New variable modal opens pre-filled; a unique slugged name with a data
type creates it and inserts its chip; a duplicate name is blocked with an error.

AC8 - Given the tool picker, when I click "+", then the tool editor opens as a
modal pre-filled with my typed handle; on save an `@handle` chip is inserted.

AC9 - Given a picker is open, when I click into its search box, then it stays open
and a subsequent selection inserts at the original caret; Escape closes it leaving
the caret in the editor.

AC10 - Given a saved prompt/knowledge base referencing tools and variables, when I
reopen the editor, then those references render as chips, not raw text.

AC11 - Given the post-call section, when I add a variable and type "resolved,
pending, escalated" into its allowed values and press Enter, then three pills
appear and re-adding "resolved" is rejected; an empty list means free-form.

AC12 - Given the voice Settings pane, when it opens, then a Primary language card
and a Call architecture card are present; the architecture defaults to Cascade with
the VAD + STT + LLM + TTS cascade selected.

AC13 - Given Cascade with VAD + STT + LLM + TTS, when the pane renders, then the
Speech to text, Speech detection, Language model, and Text to speech stage cards all
show; the Realtime model and Speech to reasoning model cards do not.

AC14 - Given I switch the cascade to S2R + TTS, then the Speech to reasoning model
card and the Text to speech card show and the Speech to text and Language model cards
disappear; switching the architecture to Speech to Speech shows the Realtime model
card and hides Text to speech.

AC15 - Given the Text to speech stage, when I pick a provider, then the Model and
Voice dropdowns enable and list only that provider's models and voices; changing the
provider clears the previously chosen model and voice.

AC16 - Given a voice is selected in the Text to speech (or Realtime) stage, when I
click the play button beside it, then the chosen voice is previewed (toast
"Previewing {name}" with provider and tone); with no voice selected the button is
disabled.

AC17 - Given the Speech detection stage with detector "This backend", when I turn on
Smart turn, then the Stop, Pre-speech audio, and Maximum duration fields appear;
switching the detector to the speech-to-text (or realtime) model disables Smart turn
and shows the explanatory note.

AC18 - Given required pipeline fields (STT language, LLM model, TTS
provider/model/voice, or realtime provider/model/voice) are unset, then each shows
its inline validation message; filling them clears it.

AC19 - Given the Phone call test, when I choose a from-number, enter a callee I
control, and fill variables, then "Start" enables and toasts "Test call started -
Calling {callee} as {agent}."; with an empty callee "Start" is disabled and the
"use a number you control" warning shows.

AC20 - Given the docked test panel, when I switch between "Web call" and "Phone
call" while idle, then the correct pre-call fields show; an active web call offers
Mute/Unmute and End call, and ending offers "Call again".

AC21 - Given any test surface, when it runs, then no real call is placed and no
tool side effects occur.

AC22 - Given a saved voice agent, when I reopen it, then name, prompt, knowledge
base, tools, input variables, the full voice call pipeline (architecture, cascade
kind, and every stage's fields), and all post-call variables are restored.

## Screenshots

Attach these in Jira (the voice Settings pane is mostly visual, so these anchor the
pipeline requirements):

- Settings pane, default pipeline: Cascade with VAD + STT + LLM + TTS, showing the
  full stack (Call architecture, Speech to text, Speech detection, Language model,
  Text to speech). Anchors R17-R22.
- Call architecture card: both choice rows ("How should this agent run on a call?"
  Cascade / Speech to Speech, and "Which cascade?" VAD + STT + LLM + TTS / S2R + TTS).
  Anchors R18.
- S2R + TTS variant: Speech to reasoning model card plus Text to speech, with the
  Speech to text and Language model cards gone. Anchors R23, AC14.
- Speech to Speech variant: the single Realtime model card plus Speech detection.
  Anchors R23, AC14.
- Speech detection with Smart turn on: the Stop / Pre-speech audio / Maximum duration
  fields revealed. Anchors R20, AC17.
- Text to speech stage: the voice picker with its play button, ideally with the
  "Previewing {name}" preview toast visible. Anchors R22, R24, AC16.
```

---

