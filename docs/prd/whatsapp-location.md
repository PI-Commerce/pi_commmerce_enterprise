# WhatsApp location messages — PRD

## 1. Objective

Merchants on Pi Commerce cannot send a place on a map through WhatsApp, or ask a customer to share where they are. This document defines how merchants will do both: in message templates, broadcasts, journeys, two-way conversations and the API (application programming interface). The first release succeeds if location messages reach customers reliably, without the merchant having to find and fix bad coordinates after sending.

## 2. Background

The Merchant Helpdesk team asked for this work. The request does not yet come with figures, such as how many conversations need a location or how many messages the team expects to send. **The product owner should add these before development starts.**

Today a merchant who wants to direct a customer to a store has to type the address into the message or paste a link to a maps website. A pasted link does not show a map in the chat, and nothing checks that it points to the right place. There is also no built-in way to ask for a customer's location, so a merchant has to ask for an area or PIN code in text and interpret the reply.

WhatsApp already supports three kinds of location message. Each has its own rules, set by Meta, the company that runs WhatsApp:

- A **location template** is a pre-approved message with a map at the top. It can be sent at any time.
- A **location message** is a map with no other text. It can be sent only within 24 hours of the customer's last message, a period known as the 24-hour window.
- A **location request** is a short text with a "Send location" button. It is also limited to the 24-hour window.

We considered adding address search and a map to pick from. We left them out of the first release because they need a paid maps provider. Merchants will enter coordinates directly or supply them from their own data. We also considered releasing templates alone, but the request-and-reply flow is what makes cases such as "find my nearest store" possible, so all parts are in the first release.

A clickable prototype covers every screen described here. It uses sample data and sends nothing to WhatsApp, so all sending, receiving and storage still has to be built.

**Assumptions to confirm**

1. The users are merchant staff who already have access to templates, broadcasts, journeys and the inbox. No new permission is needed.
2. All four location fields are mandatory on templates. Meta's documentation shows all four but does not say which are required. A real test send must confirm this.
3. A location template cannot also have a "Copy code" button. Meta's documentation does not say whether the two work together, so the first release blocks the combination.
4. An earlier ticket, PICOM-513, records that Meta does not support a Flow button on location templates. The first release blocks this combination, and so does the prototype.
5. PICOM-8006 and PICOM-8008 already cover sending a location through the free-form API and its documentation. Agree which ticket delivers that part of FR-2.
6. PICOM-107 covers an earlier location template format whose test sends failed. It was hidden in May 2025. Check the cause before reusing any of that code.

Published in Jira as epic PICOM-9538, with stories PICOM-9539 (FR-1) and PICOM-9540 (FR-2).

## 3. Functional Requirements

The work is split into two stories. Each covers everything from the merchant's screen to the customer's phone, and either can be built, tested and released first. They follow the two ways WhatsApp lets a business send a location: approved templates at any time, and conversation messages within the 24-hour window.

#### FR-1: Send a location with a WhatsApp template

**Story:** As a merchant's marketing or operations user, I want to create a template with a map at the top and send it by broadcast, journey or API so that customers get directions to the right place at any time.

**Requirements:**

*Location fields*
- Every send needs all four fields: latitude (decimal number from -90 to 90), longitude (decimal number from -180 to 180), place name and address.
- The same rules apply in broadcasts, journeys and the API, and are checked again just before sending.

*Create the template*
- The user starts from Templates > WhatsApp > Create New Template and picks "Location" as the message format, next to Text, Image, Video and Document.
- The form does not ask for a place. It explains that the location is added at the time of sending. The phone preview shows a map card with stand-in text.
- Only the Marketing and Utility categories can be used. The body is required, and body, footer and buttons follow the rules of existing templates.
- The "Copy code" and Flow buttons cannot be added while the format is Location. If one was added first, an error explains the conflict and the template cannot be submitted.
- After submission the template appears in the list as Pending with a location icon, then follows the existing approval and rejection process.
- The submission to Meta declares a header of format `LOCATION`, with no coordinates or sample values.

*Send by broadcast*
- When a location template is picked, a required Location section appears with two choices: "Same location for everyone" or "Different per recipient".
- **Same location for everyone:** the user fills in the four fields. An error appears under a field once the user leaves it.
- **Different per recipient:** the audience CSV (comma-separated values) file must contain the columns `latitude`, `longitude`, `location_name` and `location_address`. The last two are prefixed because audience files often already have the customer's own `name` and `address`. If columns are missing, the message names the file and each missing column.
- Sending and scheduling stay disabled until the location is complete, or the file has all four columns.
- If a single row has an empty or invalid value, that recipient is skipped and reported as failed with the reason. The others still get the message. *(Assumption: the prototype checks columns, not individual rows.)*
- The broadcast list shows the place name, or "per recipient" when each customer has their own.

*Send by journey*
- When a location template is picked in the WhatsApp Template step, a required Location section appears. Each field holds a fixed value or a variable from the customer's record or an earlier step.
- The step is marked incomplete until all four fields are filled correctly, and the journey cannot be published while a step is incomplete.
- If a variable is empty or invalid for a customer when the step runs, the message is not sent and that customer follows the step's existing Failure branch. *(Assumption: not covered by the prototype.)*
- Template buttons create branches as they do today. A tap on the map does not, because WhatsApp does not report it. The section says so.

*Send by API*
- Each record accepts a `location` object with `latitude`, `longitude`, `name` and `address`, all as text values. Different records can carry different places.
- A record that breaks the field rules is rejected with the error `invalid_payload`. Valid records in the same call are still sent.
- "Get cURL" for a location template includes a complete `location` example. The API documentation covers the new field.

*Everywhere*
- Changing the template in a broadcast or journey clears the location, so a place is never carried into a different message.
- A sent template appears in the inbox and on the lead page with its map card, place name, address and an "Open in Maps" link.

**Dependencies:** None
**Out of scope:** Live (moving) locations, which Meta does not support in templates. Address search and picking a point on a map. A saved list of the merchant's stores. Branching or reporting on map taps.
**Reference:** [Meta: template components](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/components)

#### FR-2: Send and request locations in a conversation

**Story:** As a merchant's conversation builder, I want to ask a customer for their location and send a place back inside the chat so that I can answer questions such as "where is my nearest store?".

**Requirements:**

*Send location*
- "Send location" appears under Add node in the free-form workflow builder.
- Latitude (decimal number from -90 to 90) and longitude (decimal number from -180 to 180) are required. Place name and address are optional. The same rules apply in the builder and the API, and are checked again just before sending.
- Each field accepts a typed value, a variable filled in by the journey, such as `{{store_lat}}`, or the result of an earlier step, such as `{{api_1.store_latitude}}`. A menu beside each field lists the results of other steps.
- A coordinate field holds one number or one variable, never a mix.
- There is no caption or button setting, because WhatsApp does not allow either. The panel says so.
- If a coordinate is empty or invalid when the step runs, nothing is sent and the failure is recorded against that customer's run. *(Assumption: how the flow continues is to be agreed with engineering.)*

*Request location*
- "Request location" appears under Add node. Body text is required, up to 1,024 characters, and can include variables. WhatsApp adds the "Send location" button and controls its label.
- The node has two branches, "Location shared" and "Text reply received". Both must be connected before the workflow is valid.
- When the customer shares a location, the flow follows "Location shared". Later steps can use the latitude, longitude, place name and address. Name and address are filled only when the customer picks a named place, and the panel warns about this.
- When the customer types a reply instead, the flow follows "Text reply received".
- The message identifier of every request is stored, because the customer's reply refers to it.
- If the customer does not respond, the flow waits and ends in the same way as other free-form messages that expect a reply. *(Assumption: to be agreed with engineering.)*
- A location shared without being asked for does not trigger "Location shared". It appears in the inbox only. *(Assumption.)*

*Sample workflow*
- A ready-made "Nearest Store Finder" workflow asks for the location, looks up the closest store and sends it back. The store lookup is an example; each merchant connects their own.

*API*
- The free-form send accepts two new types, `Location` and `LocationRequest`, with the same rules as the nodes above. Both work only within the 24-hour window.
- A location shared by a customer is forwarded to the merchant's registered address for incoming messages, with type `location`. When it answers a request, it includes the identifier of that request.
- Coordinates are sent as text but arrive as numbers. The API documentation covers this, both new types and the incoming format.

*Inbox and lead page*
- Sent locations, requests and customers' locations appear in the conversation, in time order.
- A location shows as a map card with place name, address and an "Open in Maps" link. The map picture is an illustration, not a real map of the place.
- Locations from customers are labelled "Shared location". A point with no name shows its coordinates instead.
- A request shows its text and a "Send location" button that cannot be clicked.

**Dependencies:** None
**Out of scope:** Live locations and tracking a customer's movement. Sending outside the 24-hour window, which needs a template (FR-1). Agents sending or requesting a location by hand from the inbox. A store lookup service run by Pi Commerce.
**Reference:** [Location messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/location-messages), [Location request messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/location-request-messages), [Incoming location format](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/location)

### Cross-cutting constraints

Whichever story is built first sets these up, and the other reuses them. Neither has to wait for the other.

1. **One set of rules decides whether a location is valid.** The coordinate ranges must be the same on every screen and in the API. Otherwise a value accepted in one place fails in another. Binds FR-1 and FR-2.
2. **Templates need four fields; conversation messages need two.** The shared check must allow for both, or the first story released will set the wrong rule for the other. Binds FR-1 and FR-2.
3. **Coordinates are sent to Meta as text but received as numbers.** They must be stored without losing decimal places, whichever way they arrived. Binds FR-1 and FR-2.
4. **All locations look the same in the inbox.** Both stories use one map card, so a template location and a shared location match. Binds FR-1 and FR-2.

## 4. Non-Functional Requirements

All targets are proposed and need agreement with engineering. NFR-1 is the main success measure for the release.

| # | Requirement | Target | How it's measured |
|---|-------------|--------|-------------------|
| NFR-1 | Location messages accepted by Meta | At least 99% of valid location messages sent **(proposed)** | Accepted sends divided by attempted sends, weekly, leaving out customers who blocked the merchant or are not on WhatsApp |
| NFR-2 | Invalid locations stopped before sending | 100% of missing or out-of-range values; zero location-format errors returned by Meta **(proposed)** | Weekly count of Meta errors caused by location fields |
| NFR-3 | Speed of handling a shared location | 95% of conversation flows move to the next step within 5 seconds of receiving the location **(proposed)** | Time from receiving the location to starting the next step, 7-day rolling |
| NFR-4 | Privacy of customers' locations | Zero customer coordinates in application logs; visible only to users with inbox access **(proposed)** | Log scan before release and every quarter, plus an access test. Retention period to be set by the privacy team |

## 5. Acceptance Criteria

#### AC-1 — Creating a location template *(verifies FR-1)*

**Given:** The user is in Templates with a connected WhatsApp account.
**Steps:**
1. Select Create New Template and choose the Location format.
2. Fill in the category, language, name and body.
3. Submit the template.

**Expected result:** The preview shows a map card above the body while editing. After submission the template is in the list with a location icon and the status Pending.

#### AC-2 — Location cannot be combined with "Copy code" or Flow buttons *(verifies FR-1)*

**Given:** The user is creating a Marketing template in Text format.
**Steps:**
1. Add a "Copy code" button.
2. Switch the format to Location.
3. Try to submit.
4. Repeat with a Flow button.

**Expected result:** Each time, an error says the button cannot be used with a location header, and the template is not submitted. Once the button is removed, the button menu shows both "Copy code" and Flow as disabled.

#### AC-3 — Sending the same place to everyone *(verifies FR-1)*

**Given:** An approved location template and an audience file exist.
**Steps:**
1. Create a broadcast with the template and the audience file.
2. Enter a valid latitude, longitude, place name and address.
3. Send it to a test number.

**Expected result:** The phone receives a message with a map at the top showing that place. Tapping it opens the correct point in a maps app. The broadcast list shows the place name.

#### AC-4 — Bad coordinates are stopped *(verifies FR-1)*

**Given:** The user is creating a broadcast with a location template.
**Steps:**
1. Enter 129.7 as the latitude and "abc" as the longitude.
2. Move to another field.

**Expected result:** One error says latitude must be between -90 and 90. Another says longitude must be a decimal number. "Send broadcast" stays disabled.

#### AC-5 — A different place for each customer *(verifies FR-1)*

**Given:** One audience file has all four location columns and another has none.
**Steps:**
1. Choose "Different per recipient" and pick the file without the columns.
2. Switch to the file with the columns.
3. Send to two test numbers whose rows have different places.

**Expected result:** The first file produces an error naming all four missing columns and blocks sending. With the second file, each phone receives its own place.

#### AC-6 — One bad row does not stop a broadcast *(verifies FR-1)*

**Given:** An audience file has all four columns, but one of three rows has an empty latitude.
**Steps:**
1. Send the broadcast.
2. Open its results.

**Expected result:** Two customers receive the message. The third is shown as failed, with the reason that latitude is missing.

#### AC-7 — A location template in a journey *(verifies FR-1)*

**Given:** The user is editing a draft journey.
**Steps:**
1. Add a WhatsApp Template step and choose a location template.
2. Fill in three of the four fields.
3. Fill in the last field using a variable.
4. Change to a different location template.

**Expected result:** The step is marked incomplete after step 2 and valid after step 3, with the preview showing the values. After step 4 all four fields are empty and the step is incomplete again.

#### AC-8 — Missing location data during a journey *(verifies FR-1)*

**Given:** A published journey takes the latitude from the customer's record, and one test customer has no value there.
**Steps:**
1. Run the journey for that customer and for one with complete data.

**Expected result:** The customer with complete data receives the map. The other receives nothing from this step and continues along the Failure branch.

#### AC-9 — Sending a location template through the API *(verifies FR-1)*

**Given:** A developer has an API key and an approved location template.
**Steps:**
1. Open "Get cURL" on the template, copy the example, fill in the sender and a test number, and run it.
2. Run it again with two records, one of them missing its address.

**Expected result:** The first run delivers a map to the phone. In the second, the complete record is delivered and the other is reported as rejected.

#### AC-10 — Seeing a sent location template in the inbox *(verifies FR-1)*

**Given:** A customer has received a location template.
**Steps:**
1. Open the conversation in the inbox.
2. Select "Open in Maps".

**Expected result:** The message shows a map card with the place name and address above the body text. The link opens the correct point in a new tab.

#### AC-11 — Sending a location in a conversation flow *(verifies FR-2)*

**Given:** The user is editing a free-form workflow.
**Steps:**
1. Add a "Send location" node and leave it empty.
2. Enter a valid latitude and longitude only.
3. Connect the node, run the flow and check the phone.

**Expected result:** The empty node shows an error on the canvas. With coordinates alone it becomes valid. The phone receives a map with no caption or buttons.

#### AC-12 — Finding the nearest store *(verifies FR-2)*

**Given:** The "Nearest Store Finder" workflow is connected to a working store lookup.
**Steps:**
1. Start the workflow for a test phone.
2. Tap "Send location" on the phone and share a location.

**Expected result:** The phone first receives the request, then a map card for the closest store, with its name and address.

#### AC-13 — The customer types instead of sharing *(verifies FR-2)*

**Given:** A workflow contains a "Request location" node.
**Steps:**
1. Leave the "Text reply received" branch unconnected and check the node.
2. Connect both branches and run the workflow.
3. Reply with text on the phone.

**Expected result:** The node shows an error while a branch is unconnected. After both are connected, the text reply takes the customer to the step on "Text reply received".

#### AC-14 — Requesting and receiving a location through the API *(verifies FR-2)*

**Given:** A developer has an API key and a registered address for incoming messages, and a test phone messaged the business in the last 24 hours.
**Steps:**
1. Send a location request to the phone.
2. Share a location from the phone.
3. Send a location with only a latitude and longitude to the phone.

**Expected result:** The phone receives the request. The developer's system receives the shared location, linked to that request. The phone then receives a map with no name or address.

#### AC-15 — Reading locations in the inbox *(verifies FR-2)*

**Given:** A customer has received a location request, shared an unnamed point, and then received a store location.
**Steps:**
1. Open the conversation in the inbox.
2. Select "Open in Maps" on the customer's location.
3. Open the same customer's full lead page.

**Expected result:** All three messages appear in order. The customer's card is labelled "Shared location" and shows coordinates in place of a name. The link opens the exact point in a new tab. The lead page shows the same messages.
