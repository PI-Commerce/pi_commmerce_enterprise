# NEW (Story in the Templates epic under PICOM-4756) - T6: Send test for channel templates

> Jira action: create as a Story in the Templates epic. Create T6.1 (SMS), T6.2 (RCS) and T6.3 (WhatsApp) as its sub-tasks, or as Stories linked to it if the project does not allow sub-tasks on stories. Attach the screenshots listed in each sub-story from `send-test/`.

### Summary

```
T6: Templates: Send test for WhatsApp, RCS and SMS templates
```

### Description

````markdown
## User story

As a merchant, I want to send a template as a real message to a few phones, from the sender it will go out on, before I use it in a journey or broadcast, so that I know it is delivered and looks right on a real phone.

## Background and context

Today, Channel Templates shows a preview of how a template should look. Nothing shows whether it actually goes through: whether the sender is healthy, the content matches the DLT registration, the header media link can be fetched, and how a real phone renders it. To find out, merchants run a small broadcast or journey to themselves, or call the Send API through Get Curl. That is slow, and it pollutes everything downstream: the send counts in analytics and template performance, fires the merchant's webhooks, creates an Inbox thread and a lead, and is billed.

Send test sends one template to up to 5 typed numbers as a one-off real message, fired from the template itself. It is not a campaign. Nothing about it is recorded where merchants read data; only a per-channel daily count is kept.

The channels differ in when a template can be sent at all:

| Channel | Testable when | Why |
|---|---|---|
| SMS | Always, including while adding a template, before it is saved | Every SMS template is a copy of a template already registered on DLT (the DLT Template ID is required), so there is no approval step in the product. Testing before saving is the quickest way to confirm the content matches the DLT registration; the operator rejects a mismatch at send time. |
| RCS | Approved only | The RCS provider rejects a template that is not approved. |
| WhatsApp | Approved only | Meta rejects a template that is not approved (for example 132001 template does not exist, 132015 paused, 132016 disabled). |

## Scope

In:
- Send test in the More actions menu of every channel's template list, and in the opened template's footer (bottom right).
- One Send test dialog shared by the three channels: sender, numbers, header media (WhatsApp), values, channel notes, the free daily count and live per-number status.
- Gating per channel, limits, priority over live sends on the same sender, and keeping tests out of analytics, Inbox, Leads, journeys and webhooks.
- An internal usage record of tests (never shown to merchants) to size the free limit and decide on billing later.
- Delivery per channel: T6.1 SMS, T6.2 RCS, T6.3 WhatsApp. Each sub-story is a complete, shippable deliverable for its channel.

Out:
- Saved test numbers, test groups or test user profiles. Numbers are typed for each test.
- Billing tests, or a paid higher limit. Later, using the usage record.
- Testing from inside Journeys or Broadcasts. A journey node or broadcast is checked by testing its template here.
- Test sends through the Send API.
- A test history merchants can browse. Results live in the dialog only.
- Changes to the approval flows with Meta, RCS providers and DLT.

## Requirements

These apply to every channel. Each sub-story adds its channel's rules.

Entry points:
R-1: Every template row's More actions menu has "Send test" after Get Curl. On channels that need approval (WhatsApp, RCS) it is disabled until the template is Approved, with the hint "After approval".
R-2: An opened template has Send test at the bottom right of its fixed footer. Approved and Pending WhatsApp and RCS templates open read-only as View Template with a status chip, a note saying why they can't be edited, Close and Send test (the primary button when it can send). Everywhere else Send test sits left of Cancel. When the template can't be sent, Send test is greyed out and shows the reason on hover. A template being created has no Send test, except on SMS (T6.1).

Dialog:
R-3: Send test opens "Send a test message" with the template name, a status chip, the channel and the category. The form is on the left. On the right is "What the phone receives" ("What each number receives" for 2 or more numbers): the builder's own channel preview, filled live with the values and media being sent.
R-4: Sender: always the template's own sender, so the test proves the real sending path. It is read-only where the channel fixes it (SMS Sender ID, RCS agent), and a picker where there are several (WhatsApp numbers on the template's WABA). A test can never go out from a sender the template doesn't belong to.
R-5: Send to: numbers are typed and added with Enter, a comma or Add. They show as removable chips with the counter "n/5 numbers". India (+91) is the default; a number typed with a country code keeps it. Numbers are normalised to E.164, and a duplicate is ignored. Errors: "Enter a valid mobile number, e.g. 98100 12345 or +44 7700 900123." and "Indian mobile numbers have 10 digits and start with 6, 7, 8 or 9." A sixth number is refused with "A test goes to at most 5 numbers." The numbers from the last test are pre-filled for the rest of the browser session only. Nothing is saved.
R-6: Values for this test: one field per variable, pre-filled with sample values that read correctly in the sentence, all editable. An empty value blocks Send ("Fill in {variables}. Empty values are rejected by the channel."). Channel length limits are shown and enforced (sub-stories).
R-7: Notes that don't block sit above the footer: the live-send priority note (R-12) and each channel's notes (sub-stories).
R-8: Footer: "{left} of 25 free {Channel} tests left today", the line "Tests aren't counted in analytics and don't reach Inbox or webhooks.", then Cancel and "Send test" ("Send test to {n} numbers" for 2 or more). Send stays disabled while anything blocks it, and the first blocker is shown under the footer in plain words.

Limits (reasoning in "Limits and why" below):
R-9: Up to 5 numbers per test.
R-10: 25 free test messages per channel, per workspace, per day. Every number a test goes to counts as one, whatever the outcome. The count resets at midnight IST. If a test needs more than is left: "Only {n} {Channel} tests left today. Remove {k} numbers." At zero: "You've used all 25 free {Channel} tests for today. The limit resets at midnight IST." Using up one channel never affects another.
R-11: A 10-second cooldown per number: "{number} was just tested. Try again in {s}s."

Delivery:
R-12: Tests go out through a priority lane ahead of queued journey and broadcast traffic on the same sender. They never pause a live send, and never exceed the sender's channel limits (throughput, messaging tier, operator rates). If the sender is working through a live journey or broadcast, the dialog says: "This sender is also working through {name} ({pct}% sent). Your test goes ahead of it in the queue and doesn't pause it."
R-13: Content goes out exactly as registered or approved, with the entered values. There is no "[TEST]" prefix or any other marker in the message, because DLT and Meta match content exactly. Tests are tagged internally only.

Results:
R-14: After Send, the dialog shows one row per number with its live status and step trail: Queued -> Sent -> Delivered -> Read (SMS ends at Delivered), or Failed with the channel's reason in plain words and its code, for example "This number isn't on WhatsApp. (131026)". The line above reads "Sending now. Statuses update as the channel reports them." and then "Finished. Each number's final status is below." The footer shows Send another (back to the form with the same numbers and values) and Done. Closing the dialog ends tracking; results are not kept.

What a test does not touch:
R-15: A test message and its delivery and read receipts are kept out of: analytics and reports (sent, delivered, read, clicks, template performance, channel delivery), journey and broadcast reports, Leads, Inbox, and every merchant webhook (Delivery Status, Incoming Messages, URL Clicks). Tests are not billed to the merchant.
R-16: Replies, button taps and link clicks on a test message, matched by its message ID, are also kept out of Inbox, journeys, analytics and webhooks. An inbound message that is not a reply to a test is handled as normal.
R-17: The platform keeps an internal usage record per test: workspace, user, channel, template, sender, number count, time and each number's outcome. It is not shown on any merchant surface. Product uses it to size the free limit and decide on billing.

Non-functional:
R-18: A test is handed to the channel within 3 seconds of Send at p95, even when the sender has a bulk backlog. A status change shows in the dialog within 2 seconds of the channel's callback.
R-19: The daily count is enforced on the server; the dialog mirrors it. Two tabs or two users in one workspace share the same per-channel count.

## Acceptance criteria

AC-1 (verifies R-1, R-2): Entry points on an approved template
Given an Approved WhatsApp or RCS template
Then its More actions menu shows Send test enabled
And opening the template shows View Template with Send test at the bottom right

AC-2 (verifies R-1, R-2, negative): Not approved yet
Given a Pending WhatsApp or RCS template
Then Send test in its menu is disabled with "After approval"
And in the opened template Send test is greyed out and hovering shows the reason

AC-3 (verifies R-5, R-9): Typing numbers
Given the Send test dialog is open
When I type 9810012345 and press Enter
Then a chip "+91 98100 12345" is added
And once 5 numbers are added, a sixth is refused with "A test goes to at most 5 numbers."

AC-4 (verifies R-10): The limit is per channel
Given my workspace has sent 25 WhatsApp tests and no SMS tests today
When I open Send test on a WhatsApp template
Then Send is disabled with "You've used all 25 free WhatsApp tests for today. The limit resets at midnight IST."
And Send test on an SMS template shows "25 of 25 free SMS tests left today"

AC-5 (verifies R-10): Each number counts
Given 20 of 25 RCS tests are left today
When I send a test to 3 numbers
Then the footer reads "17 of 25 free RCS tests left today"

AC-6 (verifies R-11, negative): Cooldown
Given I tested +91 98100 12345 a moment ago
When I add it again within 10 seconds
Then Send is disabled with "+91 98100 12345 was just tested. Try again in {s}s."

AC-7 (verifies R-12): Priority over a live broadcast
Given a broadcast is 40% through on the template's sender
When I open Send test
Then the priority note names the broadcast and its progress
And after Send, the test is delivered without waiting for the broadcast, and the broadcast keeps running

AC-8 (verifies R-14): Live results
Given I send a test to two numbers, one of which can't receive the channel
Then one row ends Delivered (or Read) and the other ends Failed with the channel's reason and code

AC-9 (verifies R-15, R-16): Nothing downstream
Given a delivered test that the recipient replies to and taps a button on
Then template analytics, channel delivery and Leads are unchanged
And no Inbox thread is created
And no webhook fires for the send, its statuses, the reply or the tap

AC-10 (verifies R-13): Exact content
Given a delivered test
Then the message matches the registered or approved content with the entered values, with no test marker

Rules:
- One dialog for every channel; only the channel rules differ.
- A test always goes out from the template's own sender.
- Tests are never saved, listed or reported to merchants; only the per-channel daily count is shown.

## Limits and why

### 5 numbers per test

- A test checks one message on the few phones that matter: your own, an approver's, and a second phone type or network. Android and iPhone render WhatsApp and RCS differently, and Jio, Airtel and Vi each run their own DLT scrubbing. Five covers that matrix.
- More than that is a send to a list, which belongs in Broadcasts, where consent, opt-out, analytics and billing apply. Tests skip all of those, so a small cap stops Send test from becoming a free, untracked way to send.
- It matches the market: Netcore's WhatsApp test takes up to 5 numbers, and Meta's own developer test sender is limited to 5 recipient numbers.
- Five messages are a negligible burst against a sender's throughput (WhatsApp sends 80 messages per second per number by default), so the priority lane never visibly slows a live campaign.
- Five numbers are quick to type each time, which is why saved test numbers are not built.
- One row per number keeps the results readable in the dialog.

### 25 free tests per channel per day, for starters

- It covers a normal day of template QA on one channel. A merchant checking 3 to 4 templates, in 2 rounds each (send, fix the values or media, send again), on 2 to 3 phones per round, uses about 12 to 24 messages.
- Every test is a real, paid message to Meta, the SMS operator or the RCS provider, and we absorb that cost while tests are free. 25 per channel caps it at 75 messages per workspace per day.
- Klaviyo, the clearest published benchmark, allows 25 SMS tests a day on its free plan and 200 on paid plans, separate from email previews.
- Starting low is the reversible choice. Raising a limit later is easy and welcome; lowering one takes away something merchants have come to rely on. The usage record (R-17) shows when to raise it or add a paid tier.
- Per channel rather than one shared 25: channels are tested by different people at different times, cost different amounts and may be priced differently later. A WhatsApp launch day shouldn't block SMS checks, and each sub-story can ship and be tuned on its own.

### 10-second cooldown per number

- It stops double sends from double clicks and quick retries.
- WhatsApp limits how fast one sender can message one number (pair rate limit, error 131056, about one message every 6 seconds). Its per-person marketing cap (error 131049) can block a number for 24 hours. The cooldown keeps tests clear of both without slowing real QA.

### Channel limits still apply

Meta, operators and RCS providers don't treat a test differently from any other message:
- WhatsApp: throughput (80 messages per second by default, error 130429 when exceeded), the messaging limit tier (unique users messaged in a rolling 24 hours; a test to a new number counts), the per-person marketing cap (131049) and the number's quality rating.
- SMS: promotional messages only between 10 AM and 9 PM IST and never to DND numbers; transactional and service messages at any time.
- RCS: the phone must have RCS turned on, and an agent that is not launched only reaches the test devices registered on it.

## Sending alongside live campaigns

A test uses the same sender as live journeys and broadcasts, so it can land while that sender is busy. Tests get priority, but only within the channel's limits.

- Why priority: the merchant is waiting at the dialog. Behind a 100,000-message broadcast a test could wait minutes or hours, which defeats the point.
- Why not pause the campaign: live journeys carry time-sensitive messages (OTPs, payment reminders). Pausing them for a test is never worth it, and 5 messages don't need it.
- Why not a separate test sender: the test has to prove the real path, meaning this template on this number, header or agent, with its quality, DLT header and approvals. A different sender would test something else.
- How: a priority queue per sender that is drained first and shares the sender's rate limiter with bulk traffic. If the channel throttles the sender, the test waits at the head of the queue (status Queued) and is never sent faster than the limit allows.

## Competitor research

How other platforms handle test sends, from their public documentation as of December 2026. "Not documented" means we found nothing published.

| Platform | Where tests are sent from | Recipients | Limits and billing | Approval and data treatment |
|---|---|---|---|---|
| Braze | Campaign composer, Test tab | Test users or Content Test Groups; SMS, MMS and RCS tests go to user profiles, not typed numbers | Test SMS count toward SMS limits | Seed emails don't update Received or Sends; how tests appear in Currents is not documented |
| Klaviyo | SMS editor: Preview, then Send test | Typed numbers, with an option to save default test recipients | 25 a day on free plans, 200 on paid; previews are non-billable | Not documented |
| Iterable | Template or campaign editor: Send proof | Yourself, an internal list (up to 50 users), random list users (up to 10) or a chosen profile | Not documented | Proofs are not stored as sends, not in event history and get no campaign ID |
| Infobip | Broadcast: Send test (SMS, RCS, email) | One recipient | Billed like a standard broadcast message | Reporting treatment not documented |
| MoEngage | WhatsApp campaign test with a test-user ID; a test campaign API for push and email | Unique ID, email or registered mobile; up to 10 per API call | API rate limited; billing not documented | Not documented |
| Netcore | SMS: Send Test SMS; WhatsApp: test field | SMS: saved numbers; WhatsApp: up to 5 typed or pasted numbers | Not documented | Not documented |
| CleverTap | Per-provider Send Test or Preview and Test | Typed number or saved test profiles | Not documented | A WhatsApp test through Gupshup needs the recipient to open a conversation first |
| Gupshup | No documented test screen; DLT SMS sends need the registered Template ID | Not documented | Not documented | Not documented |
| Meta WhatsApp Manager | No send test on approved templates; a developer test number in API setup | Up to 5 allow-listed numbers on the test number | Relaxed limits on the test number, no payment method needed | Only approved templates can be sent |
| Twilio | Content Template Builder; WhatsApp sandbox | Sandbox users must opt in first | Not documented | Sandbox sends only 3 pre-approved templates; real templates must be approved |

What we took:
- Typed numbers, no profiles (Klaviyo, Netcore). The people testing are the merchant's own team, not contacts in their audience; requiring profiles would add a data model and dev effort for no benefit.
- Up to 5 numbers (Netcore's WhatsApp test, Meta's developer test sender).
- A free daily allowance with a published number (Klaviyo, 25 a day).
- A test is not a record (Iterable proofs): no analytics, no events, no campaign link. We go further and keep tests out of webhooks and Inbox.
- Testing only what the channel will accept (Meta, Twilio): WhatsApp and RCS after approval; SMS at any time because its DLT registration already exists.

What we do differently:
- Tests are free for now (Infobip bills them). The usage record lets us revisit.
- The limit is per channel (Klaviyo separates SMS tests from email previews; we separate every channel).
- Send test lives on the template, not only in a campaign composer, so a template can be checked before any journey or broadcast uses it.
- A priority lane against live campaigns on the same sender. No competitor documents this.

Sources:
- Braze test messages: https://www.braze.com/docs/user_guide/messaging/messaging_fundamentals/sending_test_messages
- Braze SMS FAQ: https://braze.com/docs/user_guide/channels/sms_mms_and_rcs/faqs/
- Klaviyo SMS test limits: https://help.klaviyo.com/hc/en-us/articles/360035661191
- Klaviyo billable messages: https://help.klaviyo.com/hc/en-us/articles/13502982552347
- Iterable proofs: https://support.iterable.com/hc/articles/360044426191
- Infobip broadcast: https://www.infobip.com/docs/broadcast/create
- MoEngage test campaign API: https://www.moengage.com/docs/api/test-campaigns/test-campaign
- MoEngage WhatsApp campaign: https://www.moengage.com/docs/user-guide/campaigns-and-channels/whatsapp/create/create-a-whatsapp-campaign
- Netcore WhatsApp campaign: https://cedocs.netcorecloud.com/docs/create-whatsapp-campaign-ce
- CleverTap Gupshup: https://docs.clevertap.com/docs/gupshup
- CleverTap Nexmo WhatsApp: https://docs.clevertap.com/docs/nexmo-whatsapp
- Twilio template approvals: https://www.twilio.com/docs/whatsapp/tutorial/message-template-approvals-statuses
- Gupshup DLT SMS: https://docs.gupshup.io/docs/send-message-to-single-number
- Meta Cloud API overview (test number, throughput, pair limit): https://developers.facebook.com/docs/whatsapp/cloud-api/overview
- Meta messaging limits: https://developers.facebook.com/docs/whatsapp/messaging-limits/
- Meta error codes: https://developers.facebook.com/documentation/business-messaging/whatsapp/support/error-codes
- Meta per-user marketing limits: https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/marketing-templates/per-user-limits

## Dependencies and assumptions

- T1 (Channel Templates builders and previews), T2 (Assets, for WhatsApp header media in a test).
- Connected senders in Channels: WABA numbers, DLT Sender IDs, RCS agents.
- Sending, status callbacks and the priority lane are built on the existing send pipeline that journeys, broadcasts and the Send API use; a test carries an internal test tag through it, and every consumer of sends, receipts and replies honours that tag.
- Send test is available to every user who can open Channel Templates.
- The promotional SMS window (10 AM to 9 PM IST) is the same as the DLT check in T1.3. Confirm it with the SMS aggregator: TRAI's TCCCPR was amended in 2025, and vendors quote both 9 AM and 10 AM as the start.

## Design and references

- Screenshots are attached to each sub-story: T6.1 (SMS), T6.2 (RCS), T6.3 (WhatsApp).
- [Attach: send-test/t6.3-wa-05-dialog.png: the shared dialog, filled]
- [Attach: send-test/t6.3-wa-07-results.png: live results with Read and Failed]

## Phasing note

T6 is delivered through its sub-stories, and each one ships on its own as a complete feature for its channel. Recommended order: T6.1 SMS (the original ask, no approval gate), then T6.2 RCS, then T6.3 WhatsApp. Whichever ships first builds the shared parts: the dialog, the per-channel daily count, the cooldown, the priority lane, the test tag and its exclusions, and the internal usage record. Later sub-stories reuse them and add only their channel's rules.
````
