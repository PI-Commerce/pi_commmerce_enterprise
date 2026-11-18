## S4 - Tools: shared registry, HTTP/MCP editor, and left-nav placement

### Summary

```
Tools: shared registry reached from its own left-nav item, @handle references, and a full HTTP/MCP tool editor
```

### Description

```markdown
## Story

As an agent author, I want a shared library of tools (HTTP APIs and MCP servers)
reachable from its own top-level navigation item, that any agent can reference by
@handle, plus a complete editor to define a tool's endpoint, authentication, input
schema, and output mapping, so that agents can take real actions and read real data
through reusable, well-defined calls.

## Context

Tools are how an agent does things beyond talking: send a WhatsApp message, look up
an order, query a CRM, initiate a refund, or reach an MCP server. They are a shared
construct - any agent (voice or chat) and any campaign node can call them - so they
live in a shared registry, are referenced from any prompt as `@handle`, and are
reached from their own left-nav item rather than being buried as a tab inside the
Agents page. The tool editor is deliberately thorough because a tool is a contract:
method, URL, auth, typed inputs (with where each value comes from), and a mapped
set of outputs the agent can read back.

## How it works today (prototype)

- Tools live in a shared registry, each with a handle, type (http or mcp),
  description, method/URL/auth (for http), and a health indicator (ok / warn).
  Seeded tools include send_whatsapp, send_sms, place_call, crm_query,
  push_audience, customer_context, order_lookup, refund_initiate, knowledge_lookup.
- Tools attach to an agent by being mentioned in a prompt (S2/S3); there is no
  separate "attach" button.
- The registry has its own route at `/tools` and its own left-nav entry (a wrench
  icon) directly below Agents. The old Tools tab inside the Agents page is removed.
  The tools table (search, Type/Health filters, copyable `@handle` chips,
  status/auth/health columns, "Add tool") is a shared component.
- A tool is created or edited on the full page `/agents/tools/new` or in a modal
  opened from the prompt "@" picker; the editor covers details, the HTTP or MCP
  definition, authorization, input schema, and output mapping.

## Requirements

### Navigation and registry

R1 - Left-nav entry. Add a "Tools" item to the primary left navigation directly
below "Agents", using a wrench icon, active for `/tools` and its sub-routes. Remove
the old Tools tab inside the Agents page so there is a single home for tools.

R2 - Dedicated route. Add `/tools` rendering the registry in the standard app
shell, with header "Tools" and description "HTTP API and MCP tools your agents can
call from any campaign."

R3 - Shared table. The tools table (search, Type and Health filters, copyable
`@handle` chips, and status/auth/health columns, plus "Add tool") is a shared
component reusable without duplication.

R4 - Shared registry model. Each tool has: handle (lowercase, no spaces, referenced
as `@handle`), type (`http` or `mcp`), description, health (ok / warn), and for
HTTP the method, URL, and auth scheme (none / apiKey / bearer / oauth2 / jwt). Any
agent may reference any registry tool; attachment happens by mention (S2 R10).

### Tool editor

R5 - Two surfaces. One editor used as the full page at `/agents/tools/new` (back
link to `/tools`, supports `?tool={handle}` to edit) and as a modal launched from
the prompt "@" picker. Both share fields and save behaviour.

R6 - Tool details. Name (required, auto-slugged, placeholder "e.g. order_lookup",
helper "Lowercase, no spaces - referenced as @tool_name"); Description (placeholder
"Look up a customer's latest order and delivery status"); Type (two buttons: "HTTP
API - Call a REST endpoint", "MCP - Connect a Model Context Protocol server").

R7 - HTTP definition. Method dropdown (GET, POST, PUT, PATCH, DELETE); URL
(monospace; path variables in `{braces}` appear automatically in the input schema);
a "Paste cURL" box that parses a pasted cURL into method, URL, headers, and body
keys (toast "Parsed cURL"); Connect timeout (ms) and Response timeout (ms) inputs
(default 1000 each).

R8 - Authorization. "No Auth" (shows "No authentication sent with the request.") or
"JWT Bearer", which exposes: algorithm (HS256, HS512, RS256, RS512); add-to
location (Header or Query Param); key name (default "Authorization"); secret
(masked; note that it is stored encrypted in the workspace vault and never exposed
to the model); an editable claims table and a header-fields table (each row keyed
with a data type and a value source such as Variable, JWT, Bearer, Constant, Random
Generator, Secret Manager, or SSO).

R9 - MCP definition. Server URL (required, placeholder "https://mcp.example.com/
sse"); Transport dropdown (Streamable HTTP or SSE); Authorization (No Auth or JWT
Bearer); a "Fetch available tools" action listing the server's advertised tools
with name, description, and inputs.

R10 - Input schema (HTTP). Path parameters auto-detected from `{braces}` in the
URL. Headers, Query, and Body each have a tab; each row has Key, Type (String,
Number, Boolean, Object, Array), Source (Agent-generated, Campaign variable,
Constant), a Value/slot (disabled when Source is Agent-generated, with
source-specific placeholders "filled by agent" / "audience column" / "fixed
value"), and Description, with add and remove controls.

R11 - Output schema (HTTP). Output mapping is locked until the request is saved
("Lock the request above first..."). Once enabled, "Fetch live response" returns a
sample payload; clicking leaf paths (JSONPath, e.g. `$.data.delivered_status`)
exposes them as named output variables in a table of Path, Variable, Description.

R12 - Save. "Save tool" is disabled until the handle is at least 2 characters; on
save it shows "{handle} saved", persists to the registry, and (in the modal
variant) returns the handle so the prompt can insert the `@handle` chip. "Save as
draft" and "Cancel" are also available.

## Out of scope

- Non-JWT auth editors (apiKey/oauth2 appear in the registry seed but the editor
  exposes No Auth and JWT Bearer only).
- Versioning of tools (tools are not versioned like agents).
- Executing a tool against a live endpoint beyond the sample-response fetch used
  for output mapping.
- Changes to how tools attach to agents (still by mention, S2/S3).

## Acceptance criteria

AC1 - Given the left navigation, when it renders, then a "Tools" item appears
directly below "Agents" with a wrench icon, and the old Tools tab is gone from the
Agents page.

AC2 - Given I click "Tools", when it navigates, then `/tools` opens with the
"Tools" header and description and the registry table (search, Type/Health filters,
`@handle` chips, status/auth/health columns).

AC3 - Given the Tools page, when I click "Add tool", then `/agents/tools/new` opens;
saving or cancelling returns me to `/tools`.

AC4 - Given the tool editor, when I set type to HTTP API, then HTTP definition,
input schema, and output schema sections appear; setting MCP shows the MCP server
section instead.

AC5 - Given an HTTP URL containing `{order_id}`, when entered, then `order_id`
appears automatically as a path parameter.

AC6 - Given the "Paste cURL" box, when I paste and parse a cURL, then method, URL,
headers, and body keys populate with a "Parsed cURL" toast.

AC7 - Given Authorization set to JWT Bearer, when selected, then algorithm, add-to
location, key name, secret, and the claims/header tables appear; No Auth hides them
and shows the no-auth note.

AC8 - Given a Body row with Source "Constant", when viewed, then its value is
editable ("fixed value"); with "Agent-generated" it is disabled ("filled by
agent").

AC9 - Given output mapping, when the request is not yet saved, then it is locked
with guidance; after saving, "Fetch live response" returns a sample and clicking a
leaf path exposes it as a named output variable.

AC10 - Given a handle shorter than 2 characters, when I try to save, then "Save
tool" is disabled; a valid handle saves with "{handle} saved".

AC11 - Given the modal variant from the prompt "@" picker, when I save a new tool,
then its `@handle` chip is inserted back into the prompt (see S2 R12).
```

---

