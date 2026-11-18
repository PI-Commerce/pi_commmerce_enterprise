## S3 - Chat agent: end-to-end build (create, author, chat settings, test by chat)

### Summary

```
Build a chat agent end to end: create, author the prompt with @tools and {{variables}}, knowledge base, input variables, post-call fields, configure chat reply length, and test by simulated chat
```

### Description

```markdown
## Story

As an agent author, I want to build a chat agent from start to finish in one place
- create it (from a template or scratch), author its prompt, knowledge base,
variables and post-call fields, set how long its replies run, and test it in a
simulated chat - so that I can take a WhatsApp/chat agent from an empty canvas to a
tested, ready definition without leaving the builder.

## Context

A chat agent replies in text on WhatsApp and chat. It uses the exact same authoring
surface as the voice agent (S2): the mention-aware prompt and knowledge base with
"@" tool and "{{" variable pickers and inline creation, input variables, and
post-call analysis variables. What differs is the creation templates, the settings
(a chat agent has a single reply-length control rather than voice/speech/call
settings), and the test surface (a simulated chat rather than a call). This story
owns those chat-specific parts and reuses the shared authoring surface defined in
S2.

## How it works today (prototype)

- "New agent" step 1 chooses "Chat agent - Replies on WhatsApp and chat"; step 2
  offers "Build from scratch" plus the chat templates, routing to
  `/agents/new?type=chat` (optionally `&template={id}`).
- Authoring (prompt, knowledge base, variables, post-call) behaves exactly as in
  S2 (same editor, same "@"/"{{" pickers and inline create).
- Settings shows Primary language plus a single chat control: reply length.
- "Test agent" opens a simulated chat modal with input-variable fields, chat
  starters, a composer, and a reset; replies are canned and labelled illustrative.
- After create, a chat agent returns to the Agents list (it does not auto-open a
  test surface the way a voice agent does).

## Requirements

### Create (chat)

R1 - Choose chat, then a starting point. From "New agent", step 1 offers "Chat
agent" (sub-label "Replies on WhatsApp and chat", chat icon); step 2 offers "Build
from scratch" plus the chat templates, with a Back control.

R2 - Chat templates (prototype seed): "Customer Support" (answers questions and
resolves issues on WhatsApp; tools order_lookup, knowledge_lookup, send_whatsapp);
"Order Tracking" (looks up an order and reports status; tool order_lookup; variable
order_id).

R3 - Routing and pre-fill. "Build from scratch" routes to `/agents/new?type=chat`;
a template routes to `/agents/new?type=chat&template={id}` and pre-fills master
prompt, knowledge base, tools, input variables, chat settings, and post-call
variables from that template.

R4 - Type fixed; name required. A read-only "Chat agent" badge; type cannot be
changed. Name is required: lowercase, spaces stripped (slug), placeholder "e.g.
pi_concierge", helper "Lowercase, no spaces." "Create agent" is disabled until the
name is at least 2 characters.

R5 - Create result. "Create agent" creates the chat agent at v1, shows a toast
naming it, its type, tool count, and "Starts at v1 draft.", and returns to the
Agents list. "Save as draft" and "Cancel" are also available.

### Author (shared surface)

R6 - Shared authoring. The master prompt, knowledge base, input variables, and
post-call analysis variables behave exactly as defined in S2 (R6-R16): the
mention-aware editor; the "@" tool picker and "{{" variable picker with inline
"+ new tool" / "+ new variable"; chip insertion (blue `@handle`, green `{{name}}`);
auto-attach on tool mention; round-trip persistence and caret safety; the knowledge
base editor; and the post-call variables list with its enum editor. This story does
not redefine that surface; it inherits it unchanged for chat agents.

### Chat settings

R7 - Settings pane (chat). The builder's left nav offers "Agent Details" and
"Settings". The chat Settings pane contains:
  - Primary language dropdown: English (IN) [default], Hindi, Tamil, Telugu,
    Kannada, Marathi, Bengali, Gujarati, English (US).
  - Reply length: "Concise" (short, to the point), "Balanced" (a sentence or two,
    default), "Detailed" (fuller, explains steps).
  No voice-only controls (voice selection, speech rate, interruption, call
  duration, inactivity timer) appear for a chat agent.

### Test (chat)

R8 - Chat test surface. "Test agent" opens a simulated conversation titled "Test
{agent}" with subtitle "Simulated chat. Replies are illustrative, not from the live
model.", a collapsible input-variable grid, a scrollable transcript (agent left,
user right, with a typing indicator), chat starters ("Where is my order?", "How do
refunds work?", "Help me finish KYC") shown before the first user turn, a composer
(placeholder "Message {agent}...", Enter to send), and a reset that clears the
transcript back to the greeting "Hi! I'm {agent}. How can I help you today?".

R9 - Simulation honesty. Replies are illustrative and not from the live model; no
real message is sent and no tool side effects occur.

R10 - Persistence. Name, type, prompt, knowledge base, tools, input variables, chat
settings, and the full post-call list persist with the agent version and are what a
draft saves and a publish promotes (S5).

## Out of scope

- Redefining the shared authoring surface (owned by S2).
- Changing an agent's type after creation; cloning (S1).
- Voice-only settings and the voice/phone test surfaces (S2).
- Live model inference or real WhatsApp delivery; storing test transcripts.

## Acceptance criteria

AC1 - Given "New agent" step 1, when I pick "Chat agent", then step 2 shows "Build
from scratch" plus the chat templates with a Back control.

AC2 - Given a chat template ("Customer Support"), when chosen, then the builder
opens pre-filled with that template's prompt, tools (order_lookup,
knowledge_lookup, send_whatsapp), and variables; "Build from scratch" opens empty
with a read-only "Chat agent" badge.

AC3 - Given the builder, when the name is shorter than 2 characters, then "Create
agent" is disabled; a valid slugged name enables it.

AC4 - Given a valid chat agent, when I click "Create agent", then a toast confirms
creation at v1 draft and I return to the Agents list.

AC5 - Given the chat prompt and knowledge base editors, when I type "@" or "{{",
then the same tool and variable pickers from S2 appear and insert chips, with the
same inline "+ new tool" / "+ new variable" behaviour.

AC6 - Given the post-call section on a chat agent, when I add a variable with an
extraction prompt and optional allowed values, then it behaves exactly as in S2 and
persists.

AC7 - Given the chat Settings pane, when it opens, then Primary language and reply
length are present and no voice-only controls appear; setting reply length to
"Concise" / "Balanced" / "Detailed" persists.

AC8 - Given a chat agent, when I open "Test agent", then a simulated chat opens with
the illustrative-replies subtitle, input-variable fields, chat starters, and a
composer.

AC9 - Given the chat test, when I click a chat starter or send a message, then an
illustrative reply appears after a typing indicator; "Reset" returns to the
greeting; no real message is sent.

AC10 - Given a saved chat agent, when I reopen it, then name, prompt, knowledge
base, tools, input variables, chat settings, and all post-call variables are
restored.
```

---

