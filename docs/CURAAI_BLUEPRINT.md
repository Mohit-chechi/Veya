# CuraAI — Doctor’s clinic web app blueprint

**CuraAI** helps a patient book a clinic visit, share a short concern before the visit, and get help afterward. The patient can book themselves, ask the AI to do the work with them, or have the clinic reception desk book it in person. All three routes use the same clinic calendar. Staff can see what happened and who needs to act next.

**First release.** One doctor-led outpatient clinic in India, with two or three doctors and a single branch. Use real clinic settings in a pilot and fictional patients in the demo. Offer in-person consultations and follow-ups, browser voice, manual booking, and a tracked clinic help desk. Keep service names, doctors, languages and schedules configurable so the same product can fit another specialty or branch later.

**Existing starting point.** The repository was previously named CallSathi. Its browser voice, Next.js frontend, Gemini Live session and MongoDB storage are the foundation for CuraAI. [PLAN.md](PLAN.md) and [WORKLOG.md](WORKLOG.md) document that work. This blueprint defines the next product and its implementation order.

## 1. Patient journeys

### 1.1 Home and entry points

Show the clinic name, doctors, consultation types, published fees, address, opening hours and reception contact. Lead with **Book appointment**. At the booking entry, place **Book myself** and **Talk to CuraAI** side by side. Put **Get help with a visit** and **My appointments & requests** on the home page and in navigation. A QR code at the reception desk should open this clinic’s page directly.

Make public clinic information and slot browsing available before sign-in. Use a short contact verification step before confirming an online appointment, creating an identifiable request or opening private records. For the pilot choose one clinic-approved method, such as a code to the patient's contact or an email sign-in link. Return the patient to the same step and keep their choices. Ask for the minimum details. A person booking for a child or another adult can use a separate patient name and their own contact as the authorized caregiver. A matching shared number alone grants no access to another person's records. Route an uncertain relationship or identity to reception.

### 1.2 Book myself

1. Choose **New consultation** or **Follow-up**, then choose a doctor or ask reception for help choosing. Show the clinic's published fee and what the slot is for.
2. Pick an available date and time. Allow date changes and a search for the next available appointment. Offer an alternate doctor only with a clear label and patient choice.
3. Add an optional short concern for the clinic, with an option to skip it. Select who the appointment is for and verify the contact.
4. Review the patient name, doctor, appointment type, full date, time, branch, fee and any note being shared. Confirm the booking explicitly.
5. Show a confirmation reference, clinic directions, contact details and a **Manage appointment** button. Use the clinic’s local timezone and show it when helpful. Display a clear failure or a refreshed slot choice if confirmation fails.

For rescheduling, show the old and proposed slots together and keep the original until the new one is confirmed. For cancellation, show the applicable policy before asking for confirmation. If self-service is unavailable or the cancellation cut-off has passed, show reception contact and preserve the existing booking details. Status changes appear on the patient's visit timeline.

### 1.3 Talk to CuraAI while using the same booking screen

**One booking draft. Three ways to update it.** Speak, type, or click. The assistant and the form share the same selection throughout the conversation. The patient can use any combination, in any order.

- Start voice on an explicit click. Show **Listening**, **Speaking**, **Microphone muted**, **Connecting** and **Continue by typing** as applicable. Keep the form and the typed input usable even if audio cannot start.
- As the patient speaks, fill the draft with the clinic service or visit type, chosen doctor, date preference, suggested times, optional concern and any remaining step. Show editable fields for draft details and tappable buttons for genuine slots. Keep the confirmation card visible while discussing changes.
- A patient can speak “Friday after five,” click a **5:30 pm** slot and type a spelling correction. Let the assistant acknowledge the click or edit and continue from there. Resolve relative dates to an exact date on the card and read it back before booking. Ask one short question when a choice such as “evening” is too vague to act on.
- When the patient makes an explicit click or edit, treat it as the latest choice. Ignore a delayed AI suggestion that refers to an earlier version of the draft. If the date, provider or appointment type changes, clear the old slot and fetch current availability. A change to a material detail requires a fresh final confirmation.
- Let the patient confirm by pressing **Confirm appointment**, or by giving a clear spoken confirmation after the current review has been presented and identity is verified. A tentative “okay” while browsing times is still browsing. While saving, show **Confirming**. On success, the same confirmed details and reference appear on screen and are spoken aloud.
- If voice stops, permission is denied or audio goes silent after a valid turn, keep the draft and show **Retry voice**, **Continue by typing** and the current form. On reconnect, check the latest booking status before offering to submit again. Ending a voice session leaves the booking draft or confirmed booking accessible.

**Example.** A patient says, “Mere left knee mein pain hai, Friday ko shaam mein appointment chahiye.” CuraAI shows a draft concern category **Knee / leg**, an editable note **Left knee pain**, and the exact Friday date. If the clinic offers a general consultation for patients who are unsure whom to book, the assistant can offer those available slots or offer reception help. The patient taps 5:30 pm, edits the concern, reviews the doctor and location, verifies their contact, and confirms. The appointment appears in the clinic calendar with its reference.

### 1.4 Patient walks into the clinic or books at reception

Reception opens **New booking**, finds or creates the correct patient, confirms which person the appointment is for, and picks an available slot from the same calendar used online. Record source **Reception** for a future visit made at the desk and **Walk-in** for a same-day visit registered on arrival. Staff can print or share the reference if the patient wants it. A verified patient can later see that booking in their own portal. Reception can mark **Arrived**, and authorized clinic staff can update the visit status. If a real slot was taken online a moment earlier, the desk receives a refreshed list as well.

### 1.5 Get help with a visit

Ask the patient to select a verified appointment, enter a reference or choose **I don't have a reference**. Let them speak, type, or choose a category. Capture what happened, their desired resolution and a preferred reply channel if needed. The patient reviews the summary and submits it. Show one request reference, who is responsible in plain language, and what happens next. Offer a useful alternative if the clinic is closed. Only display a response window the clinic has configured.

| Patient request | CuraAI outcome | Clinic owner of the work |
| --- | --- | --- |
| A delay, cancellation dispute or a missed reminder | Scheduling support request linked to the visit | Reception |
| A duplicate charge, missing invoice or refund request | Billing ticket with the visit and amount if supplied | Billing or clinic manager |
| A copy of a report, receipt or clinic document | Verified records request and delivery status | Authorized records team |
| A question about a result, medicine or symptoms after a visit | Private request for the clinical team or a patient-approved follow-up booking | Authorized clinical staff |
| Staff behavior, accessibility problem or privacy concern | Restricted complaint and an assigned owner | Clinic manager or designated staff |

A single conversation may create a follow-up appointment and a billing request. Confirm each separately and show both references. Keep a failed request visible with a retry option even if the appointment succeeded. For a case involving both clinical and billing issues, link two restricted items and show each staff role only what it needs. Close a ticket when the responsible team records the resolution or a permitted self-service action actually completed. A patient can reply or request reopening when the issue persists.

## 2. What the AI can infer and what it sends to the clinic

### 2.1 Body area from the patient's own words

Automatic body-area entry is part of CuraAI. Use a short clinic-editable list such as **Head / face**, **Eyes**, **Ear / nose / throat**, **Teeth / mouth**, **Chest**, **Abdomen**, **Back / neck**, **Shoulder / arm / hand**, **Hip / knee / leg / foot**, **Skin / hair**, **General / multiple areas** and **Unsure**. Keep the exact location and side as patient-reported detail when provided. An intake note can contain multiple areas. When the patient says “left knee and right shoulder,” show both tags and preserve both sides. For “mujhe weakness lag rahi hai,” use **General / multiple areas** or **Unsure**, unless the patient supplies more detail. Ask at most one useful clarifying question when it helps the next step. Let the patient edit, remove or skip the tag. A later correction replaces the earlier suggestion for that field.

The tag organizes intake and helps staff read it. Clinic-approved administrative routing can use a doctor's name, a service the patient chose or a known follow-up. A body-area tag by itself makes no diagnosis, assigns no medical urgency and grants no clinical clearance. If the right visit type is unclear, show reception help or the clinic's general consultation option. If a patient describes a possible emergency, pause the routine booking flow, display the clinic-approved immediate-help message and the India emergency number **112**. A pending request or future appointment is separate from immediate help. [India Emergency Response Support System](https://www.mha.gov.in/emergency-response-support-system-erss)

### 2.2 Clinic assistant instructions

1. Introduce yourself as **CuraAI, the clinic’s AI assistant**. Follow the patient's preferred Hindi, Hinglish or English. Stay on clinic work. Ask one short question at a time.
2. Answer clinic questions from published clinic information. Use the live calendar for availability. Use only the clinic’s configured rules for fees, booking changes, requests and escalation. When the answer is missing, say so and offer the correct contact.
3. Read the current form choices before replying. Use voice to fill fields and propose next steps. Respect the patient’s clicks, text and corrections. Require explicit confirmation for booking, changing, cancelling, submitting a request or sending a note.
4. Summarize only useful context for the recipient. Label **patient-reported concern**, **questions asked**, **clinic information shared**, **pending questions**, and **next action** where applicable. Show the patient what will be sent. Keep the model's summary separate from any note made by a doctor. Offer a typed or staff-assisted path if the patient wants to skip voice.
5. For report interpretation, medication choices, diagnosis or treatment questions, offer the clinical team’s approved route. The clinical team makes and communicates medical decisions. Never infer whether someone is safe to wait from a body-area tag, conversation tone or a missing keyword. [MoHFW Telemedicine Practice Guidelines](https://www.mohfw.gov.in/pdf/Telemedicine.pdf)
6. Handle dissatisfaction by listening, asking what would help and routing the issue. Record an explicit patient statement or survey response separately from any suggested topic label. A spoken “thanks” is neither proof of satisfaction nor of resolution. Keep return analysis based on observed outcomes, such as whether a clinic-requested follow-up was completed in its window.
7. Describe an action as done only after the clinic system confirms it. If the patient is finished, summarize open and completed items and ask before ending the voice conversation. The patient can end voice immediately with the visible control.

### 2.3 Patient privacy and staff visibility

Explain that voice is processed when voice mode starts, what will be shared with the clinic and whether anything will be retained. In the clinic experience, default to retaining only the confirmed booking details, consented intake note and needed request history. Raw audio and full transcripts are off by default. If a clinic later enables either, show an explicit retention choice, purpose, access restrictions and retention period. Keep the manual route available. Keep sensitive details out of notifications, analytics exports and application logs by default. Show private results or attachments only in the verified patient view after authorized staff releases them.

Patient access is restricted to their own bookings and requests or formally granted caregiver access. Reception sees booking and contact details needed for its job. Billing sees relevant invoice and complaint details. Clinical staff see the intake and concerns assigned to them. Patient-facing updates and private staff notes are visibly separate. Clinic owners see operational reports and receive access to identifiable clinical details only when their assigned role requires it. Record who viewed restricted material and who made key changes. Provide a route for a patient to correct intake, contact the clinic about their data or report a mistaken identity.

## 3. Pages and navigation

Paths below are recommended page names. Public and patient pages should share one clinic identity. Staff pages have a distinct workspace with permissions checked by the backend.

| Page | Suggested path | Main content and actions |
| --- | --- | --- |
| Clinic home | `/` | Clinic details, opening hours, booking actions, help, reception contact and location |
| Doctors and consultations | `/doctors`, `/doctors/[doctorId]` | Profile, clinic-published consultation types and fees, date previews and book action |
| Book a visit | `/book` | Manual and assistant modes in one flow, editable selections, live slot choices, verification and review |
| Booking confirmation | `/my/appointments/[appointmentId]` | Reference, directions, status, visit note, reschedule and cancel actions as allowed |
| Verify or sign in | `/verify` | Verify contact and resume the original task, with resend, edit contact and reception help |
| My clinic | `/my` | Upcoming visit, open requests, updates and a short history |
| Visit history | `/my/appointments` | Past and upcoming visits, status filters, repeat or follow-up action when appropriate |
| Get help | `/help` | Select a visit, choose an issue, speak or type, review and send |
| My requests | `/my/requests`, `/my/requests/[requestId]` | Timeline, ownership, latest public update, reply, attachments if enabled and reopening |
| Clinic contact and privacy | `/clinic`, `/privacy` | Location, accessible contact routes, office hours, data and voice choices |
| Today | `/staff` | Today’s appointments, arrivals, unassigned requests, late callbacks and next action queues |
| Calendar and bookings | `/staff/appointments` | Day/week by doctor, search, new desk booking or walk-in, status, visit detail and activity history |
| Requests inbox | `/staff/requests` | Billing, scheduling and service queues, filters, assignment, updates, escalation and reopen history |
| Doctor’s day | `/staff/clinical` | Assigned patients, approved intake notes, pending clinical requests and follow-up tasks |
| Patient record | `/staff/patients/[patientId]` | Scoped timeline of visits and requests, contact preferences and correctable patient-reported notes |
| Analytics | `/staff/analytics` | Appointments, requests, patient experience and assistant quality tabs with linked records |
| Clinic settings | `/staff/settings` | Doctors, schedules, holidays, consultation types, approved answers, fees, roles, templates and privacy settings |

### 3.1 Visual identity and page composition

Give CuraAI three related visual experiences. The public site should feel like the website of a well-run clinic. The patient portal should feel like a personal itinerary. The staff workspace should feel like a calendar and inbox designed for a busy reception desk. Use the same type, colors and controls across all three, with progressively denser layouts.

- **Palette and typography.** Use warm ivory for public backgrounds, white for working surfaces, deep ink for text and teal for the main action. Use muted semantic colors with plain-language status labels. Pair an expressive display typeface on public headings with a highly legible typeface for forms and staff screens. Ensure Hindi renders clearly and times and figures line up in calendars and tables.
- **Images and page rhythm.** Use a good clinic or doctor photograph where it helps patients recognize the place or person. Use approved images for a real clinic and clearly identified representative imagery in a demo. Give the homepage a strong opening, followed by alternating doctor, location and service sections. Keep patient portal and staff pages focused on records and actions. Skip ornamental AI orbs, decorative counters, generic gradients and fabricated trust indicators.
- **Responsive navigation.** Public desktop navigation puts **Book a visit** in reach throughout the site. Patient mobile navigation prioritizes **Home**, **Visits**, **Help** and **My clinic**. Staff get a compact sidebar with a page title, clinic and date context, and a search entry. On smaller staff screens, offer the agenda or list view alongside the full calendar.
- **Reusable components.** Design a doctor profile card, slot card, appointment receipt, editable intake row, timeline event, status label, filter bar, data table, detail panel and chart drill-down. Give each component clear keyboard focus, readable contrast and a consistent disabled, working and error state. Pair color with text or an icon for status.

### 3.2 Three screens that define CuraAI

**Clinic home.** On desktop, use a split opening with a strong headline, clinic details and two clear booking actions alongside a clinic image. Place a live appointment preview inside or beside that opening. Show the next available day or a genuine no-availability state, with a link into booking. Below, use a doctor roster with availability previews, a new-visit and follow-up section, and a location panel with opening hours and directions. On mobile the booking actions appear before the image. Every availability preview should lead to the same calendar and refresh when opened.

**Book a visit.** The desktop layout has a stage indicator, a main booking canvas and a persistent review column. Use the same fields in **Book myself** and **Talk to CuraAI**. After the patient starts voice, show a clear listening control, the relevant phrase CuraAI understood, and the fields it filled. Display the selected doctor, visit type, exact date, fee and remaining steps in the review column. On mobile, put the active step first and show a compact control strip with microphone, typing and review. Let the patient expand the strip without losing their place, and keep primary actions visible when the keyboard appears.

Make the voice-to-screen interaction the most memorable part of the product. When the patient says “Friday evening, left knee mein pain hai,” highlight the date and concern rows briefly, show the exact date and real slots, and mark the concern **Suggested by CuraAI** until the patient reviews it. Clicking a slot updates the same review card the assistant is using. Typing a correction updates the note in place. If the assistant mishears, the user can edit that field immediately. Provide a concise **What CuraAI understood** view beside the controls. Keep a transcript out of the primary layout so the important booking information stays easy to scan.

**Doctor’s Today view.** Use a time-based agenda with the current time and next patient prominent. When a doctor selects a row, open a side panel with visit type, check-in state, patient-reported concern, the patient’s question and any relevant open callback. Keep the agenda visible while reviewing the selected appointment. Give callbacks a separate queue with a due time or next action. On mobile, open the selected visit as a focused detail view and preserve the agenda position on return.

### 3.3 Patient screens and their details

These are thirteen patient-facing page types. Keep voice, typing and clicking on the same booking page. Use appointment detail as the completion screen after booking.

| Page | Layout and detailed interactions |
| --- | --- |
| **Clinic home** | Clinic photo, lead booking actions, live appointment preview, doctor roster, visit options and location. Deep-link from a doctor's availability preview into booking with that doctor selected. |
| **Find a doctor** | Specialty filters and a searchable directory. Doctor cards show a photo, specialty, language, published fee and next available time when known. Persist filters when the patient returns from a profile. |
| **Doctor profile** | Doctor photo and published credentials, consultation types and fees, clinic location and a compact weekly availability preview. Keep a booking action in view on desktop and mobile. |
| **Book a visit** | Shared booking canvas with manual and AI modes. Use a clear visit type → doctor and slot → details and review sequence, editable intake, and a sticky selected-visit summary. Show available, selected and unavailable times distinctly. Preserve choices when switching modes. |
| **Verify / sign in** | A focused verification screen with the contact destination masked, code entry or sign-in action, resend and edit contact. Show the task the patient will return to. Resume the exact step after verification. |
| **My clinic** | A prominent upcoming-visit itinerary with directions and manage action. Under it, display requests waiting for the patient, new clinic updates and a short timeline. For a new patient, offer immediate booking and reception contact. |
| **My appointments** | Separate upcoming and past sections with chronological grouping. Each record shows doctor, time, visit type and status. Search or filter by doctor, date or status, then open full details. |
| **Appointment details** | A receipt-style summary with booking reference, exact date, clinic location, patient-approved note and separate change and cancellation actions. In the reschedule view, show the current versus proposed time before confirming the change. |
| **Get help** | Guided visit picker and request categories. Accept voice or typed input. Present a structured review showing the selected visit, the issue, what the patient wants and which team will receive it. |
| **My requests** | Clear groups for requests needing a reply, requests under review and resolved requests. Show the last update and whether the next step is with the clinic or the patient. |
| **Request details** | A vertical activity timeline, current status and next action at the top, reply control, and a resolution summary with feedback and reopen actions when applicable. Clearly identify each update as from the patient or clinic. |
| **Clinic and contact** | Address, directions, opening hours, reception contact and useful visit information such as access or parking when supplied by the clinic. Keep the contact path usable when booking or voice is unavailable. |
| **Privacy and voice choices** | Readable sections for what is shared, voice retention choices where applicable, and how to request correction. Let a patient continue with typing or manual booking from the relevant flow. |

### 3.4 Doctor screens and their details

These are six doctor-facing page types. They can use the same staff routes and components with a doctor-specific view and appropriate permissions.

| Page | Layout and detailed interactions |
| --- | --- |
| **Today** | Agenda and patient preview described above. Include quick filters for upcoming, arrived and completed, and a small list of clinical callbacks needing attention. |
| **My schedule** | Day, week and list views. Show appointments and genuine blocked hours on a time grid. Selecting a visit opens the detail panel. Keep schedule changes and access within clinic policy. |
| **Visit details** | A header with the appointment and arrival state, followed by **Patient-reported concern**, **Questions for the visit**, and permitted context. Clearly separate clinician notes and follow-up tasks from patient statements. |
| **Clinical requests** | A queue sorted by due time or latest update, with filters for assigned and awaiting action. Each row shows patient, related visit, category, owner and next action. |
| **Clinical request details** | Split the confirmed patient concern, activity timeline and action area. Let the doctor log an attempted callback, record the outcome, or schedule an authorized follow-up. A failed contact remains visible in the queue. |
| **Patient history** | Chronological visits and care-related requests, with a visible upcoming action and links to permitted records. Let doctors filter by visits, requests or notes. Keep billing and restricted information under the relevant permissions. |

### 3.5 Reception and management design

- **Reception calendar.** Pair a multi-doctor calendar with a short queue for walk-ins, arrivals and schedule changes. Open a visit panel without losing the visible date. Provide a **New booking / walk-in** action from the page and from an available calendar cell. Show next available options when the requested time is full.
- **Support inbox.** Use a three-part layout on wide screens with category and status filters, the work queue and the selected request. Put owner, time waiting and next action at the top of the selected item. The reply area clearly distinguishes a public update from a private note. On mobile, use a list and detail flow with filter state retained.
- **Owner analytics.** Separate **Appointments**, **Support**, **Patient experience** and **Assistant quality**. Give each view a date and comparison range, a clear chart or calendar heatmap, and the underlying table. For example, choose the evening cells with unmet demand to open just the affected bookings or attempts. Show the metric definition, sample size and last update where relevant. Use an explicit empty state when there is no data to report.
- **Clinic settings.** Group clinic profile, doctors, schedules, visit types, approved assistant answers, staff access and privacy choices in separate screens or tabs. Show what changed, which booking or AI behavior it affects, and whether it has been saved.

### 3.6 Interaction and visual acceptance

- Use short transitions to reveal a drawer, acknowledge an accepted field update or show a successful booking. Keep instant feedback on selections. Respect reduced motion, keep the layout steady during voice updates and never require motion to understand a change.
- Give microphone denied, microphone silent, reconnecting, slot taken, no available slots, verification expired and no data distinct layouts with relevant recovery actions. The patient should be able to finish by typing or clicking. Preserve draft and filter state through recoverable errors and back navigation.
- Make every doctor status, slot state and voice state accessible without relying on color or sound. Ensure Hindi and English labels fit, captions or short text cover important spoken confirmations, and incoming status updates can be announced without stealing focus. Test zoom, keyboard flow, touch targets and a phone with its keyboard open.
- Review the homepage, live booking, doctor’s Today view, reception calendar and support inbox at phone and desktop sizes. Verify that patient selections, confirmation, staff queues and dashboard drill-downs use the same records. Review both normal use and recovery states in the running app.

## 4. Dashboard and reporting details

### 4.1 Reception and owner views

| View | What it displays | What clicking opens |
| --- | --- | --- |
| Today | Booked versus arrived, delayed visits, next available slots, unassigned requests and overdue callbacks | Today's filtered calendar or the queue for that item |
| Appointments | Status by doctor and day, new versus follow-up, source by manual web, AI-assisted web, reception or walk-in, no-shows, cancellations and reasons, and capacity by time | Appointment rows with schedule, current status, source and authorized details |
| Appointment demand | Day/hour heatmap, requests for times with zero availability, and booking funnel from started to confirmed to attended | Sessions or bookings behind the chosen step with permitted fields only |
| Support | Created versus resolved, backlog by age, pending with clinic versus waiting for patient, first human response, time to resolution, reopens and category | Filtered work queue with owner, age, latest update, and next action |
| Patient experience | Optional patient ratings, response count, reported problems by visit type, and observed follow-up completion | Authorized feedback and visit lists, with small samples clearly marked |
| Assistant quality | Tasks started, completed with AI, completed after manual switch, no slot found, technical failure and handed to staff | Authorized examples by reason and a queue for missing clinic answers or inaccurate labels |

### 4.2 Rules for numbers

- Label the date basis. Use the scheduled date for calendar performance, the creation date for incoming demand, and the event date for ticket resolution trends. Show the last data refresh and the comparison window.
- Define no-show rate using appointments whose attendance outcome is known, and show the denominator. Future, cancelled and still-unclassified visits are excluded. Distinguish AI acknowledgement from the first human response. Track the original opening time and each reopen event.
- Count online channel once per booking. If AI helped and the patient finished by clicking, show the booking as **AI-assisted web**, with **patient confirmed on screen** available as a separate detail. Keep reception and walk-in counts distinct.
- Show feedback as actual responses with the response count. Use completed follow-ups from a defined, fully observed period. Show unknown outcomes explicitly. Track open refunds as requests and show amounts paid or refunded only when a real record supports them.
- Start with filterable reports by time, doctor, visit type, channel, category and status. Add branch filters as clinics expand. Support search and pagination across records. Use the same filters for counts and their drill-down lists. Mark seeded demonstration data clearly. Keep patient details out of aggregate dashboard cards.

### 4.3 Statuses staff can act on

| Record | Operational states | What staff need to see |
| --- | --- | --- |
| Appointment | Confirmed → Arrived → In consultation → Completed. Cancelled and No-show are separate outcomes. | Show the responsible doctor and each status timestamp. A reschedule changes the slot and records the old time in history. A draft is visible to its owner and does not count as a booking. Staff mark no-show according to clinic policy after the scheduled time. |
| Clinic support request | Received → Assigned → In progress → Waiting for patient or Waiting for clinic → Resolved. A patient can ask to reopen a resolved issue. | Show owner, age, next action, last public update and applicable response deadline. Changing the owner keeps the existing timeline. |
| Clinical callback request | Received → Assigned to clinical team → Contact attempted → Completed, with an option to mark another attempt needed. | Keep the patient’s concern private. Show who accepted responsibility and whether the patient was reached. Clinic staff record the outcome. A failed attempt stays visible for follow-up. |

## 5. How to turn the existing code into CuraAI

### 5.1 Reuse map

| Current code | CuraAI work |
| --- | --- |
| [`frontend/src/app/layout.tsx`](../frontend/src/app/layout.tsx), [`app-shell.tsx`](../frontend/src/components/app-shell.tsx), [`frontend/src/app/page.tsx`](../frontend/src/app/page.tsx) | Set CuraAI branding in metadata, icon, page copy and assistant display names. Use the root for the clinic page. Split patient and staff navigation. Move audio diagnostics out of the public path. Update user-facing README and demo copy when implementing. |
| [`voice-home-view.tsx`](../frontend/src/components/voice-home-view.tsx), [`live-conversation-stage.tsx`](../frontend/src/components/live-conversation-stage.tsx), [`useVoiceConversation.ts`](../frontend/src/hooks/useVoiceConversation.ts), [`session-socket.ts`](../frontend/src/services/session-socket.ts) | Reuse audio capture, playback, interruption handling and session lifecycle. Extract a small booking assistant panel and add the shared booking draft, event-driven screen updates, typed input and manual fallback. Existing audio and browser checks provide a regression baseline. |
| [`session-gateway.ts`](../backend/src/services/session/session-gateway.ts), [`gemini-live.service.ts`](../backend/src/services/ai/gemini-live.service.ts), [`assistant-persona.ts`](../backend/src/config/assistant-persona.ts) | Reuse the Gemini session and function response plumbing and the existing language presets. Add a clinic-specific assistant configuration, clinic-scoped draft events, allowed actions and their real results. Existing `end_call` remains a conversation action. Keep internal legacy preset IDs readable if existing settings reference them. |
| [`backend/src/app.ts`](../backend/src/app.ts), [`mongo-client.ts`](../backend/src/services/db/mongo-client.ts), [`settings-repository.ts`](../backend/src/services/settings/settings-repository.ts) | Keep Express and the MongoDB connection. Add clinic, doctor, availability, appointment, request and authorized user workflows. Move the clinic profile and assistant rules into clinic-scoped settings. Replace development-only access patterns with appropriate public or authenticated access before a real clinic pilot. |
| [`call-repository.ts`](../backend/src/services/calls/call-repository.ts), [`transcript-collector.ts`](../backend/src/services/calls/transcript-collector.ts), [`call-summary.service.ts`](../backend/src/services/calls/call-summary.service.ts) | Use the existing conversation lifecycle and summary pattern to build consented intake summaries and structured outcomes. Make clinic recording and transcript retention explicit before microphone data can reach recorders. Store clinic bookings and tickets separately. Historical personal calls stay isolated from clinic patients and analytics. |
| [`calls-list-view.tsx`](../frontend/src/components/calls-list-view.tsx), [`call-detail-view.tsx`](../frontend/src/components/call-detail-view.tsx), [`settings-view.tsx`](../frontend/src/components/settings-view.tsx) | Reuse list, detail and settings patterns where useful. Build the staff appointment and requests workspaces on their own records. Keep raw transcript or audio controls in authorized contexts only. |

### 5.2 Core behavior to implement once

- **Shared booking service.** The form, voice assistant and front desk call the same operations. Availability accounts for the doctor's hours, closures, visit duration and already reserved time. The service must prevent overlapping bookings even if two modes submit at the same time. Confirm, cancel and reschedule can be safely retried without duplicating the action. Use the clinic timezone for business rules.
- **Shared draft.** Maintain one authoritative draft per booking session. The screen and assistant read the same current state. Give each accepted change a version so delayed updates from either channel can be rejected safely. Associate any spoken confirmation with the draft version shown and read to the patient. Preserve the draft across the verification handoff with a short expiry. Keep private content out of URLs and ordinary browser storage.
- **Action boundaries.** Start with clinic FAQ lookup, live slot lookup, draft patch, intake-note proposal and handoff. Add final confirmation, changes and request creation through the same authenticated services used by the browser. The model proposes fields and actions. The backend checks clinic membership, patient identity, permission, current selections and explicit confirmation. Action responses distinguish **needs verification**, **needs confirmation**, **unavailable**, **failed**, **requested** and **completed**. A text entry can drive the same workflow even when live audio is down.
- **Records and links.** Give every appointment and request its own reference and status history. Link them to the appropriate clinic, patient and visit when known. Preserve the source, actor, status changes, assignments, selected dates and outcomes needed for the dashboard. Link only the consented summary or necessary conversation outcome. Track staff comments separately from updates visible to the patient.
- **Access and migration.** The current saved calls and settings routes are development scoped and the voice gateway defaults to development. Add route and session authorization for the new clinic flows, keep public booking narrowly scoped, and verify data boundaries before enabling them outside development. Use a separate clinic data area and explicit clinic ownership checks even with one pilot clinic. Preserve local history and existing persona references. Rename public branding without depending on a workspace folder rename or a bulk database rewrite.

## 6. Build order and acceptance

| Phase | Deliverable | Ready when |
| --- | --- | --- |
| 1. Clinic setup and manual booking | CuraAI home, doctor list, clinic settings, calendar, patient verification, staff sign-in and desk booking | Web and reception use the same schedule. Two attempts for an overlapping time cannot both succeed. A verified patient sees their own booking. |
| 2. Voice and screen together | Voice and typing panel, real slots, editable body-area tags, shared review and booking confirmation | A patient starts by speaking, taps a slot, edits the note with typing and confirms. Changing a choice invalidates earlier suggestions. Voice failure leaves manual booking usable. |
| 3. Help desk and doctor view | Visit-linked requests, separate clinical and support queues, owner assignment, patient updates and callback flow | A patient can create a complaint and a clinical request, see their permitted updates and reopen an unresolved issue. Each queue hides details outside its role. |
| 4. Dashboard and pilot | Today, calendar, patient timeline, support reports, assistant quality and demo data | Dashboard totals match filtered records. The clinic can trace a booking or complaint from creation to outcome using real workflow statuses. |
| Later | Multi-branch calendars, waitlist, approved reminders, payments and authorized document delivery | Add each after the clinic workflow is validated and the responsible staff owner is defined. |

### End-to-end demo to build toward

1. A patient scans a QR code, speaks in Hinglish, sees **Knee / leg** auto-filled, changes a detail by typing, taps a slot and confirms the visit.
2. Reception sees the new booking, adds a walk-in and marks the original patient arrived. The same slot cannot be taken twice.
3. The doctor opens the visit and sees only the patient-approved intake note. After the visit, the patient uses **Get help** to raise a billing issue and ask for a clinical callback. Two records reach their respective queues.
4. Billing sends an update. Clinical staff handle the callback. The patient views both statuses in the portal. The clinic manager opens the appointment and support analytics and clicks through to the underlying records.

### Cases to verify before a real clinic pilot

- Cover manual booking, desk booking, voice booking, voice-to-click-to-text in one session, and restoring the draft after verification.
- Cover two simultaneous booking attempts, a stale slot, a changed confirmation, a lost response after a successful booking, reschedule failure preserving the old appointment, and retry without duplicate booking or ticket.
- Cover clear, mixed and uncertain body-area phrases in Hindi/Hinglish and English, a correction after an AI guess, a medical-advice request, and the immediate-help path approved by the clinic.
- Cover a denied mic, a silent voice session, a reconnect, and switching to typing without losing the current choices. Confirm the chosen clinic privacy defaults are enforced in audio, transcripts, logs and summaries.
- Cover unauthorized access across patients, caregiver accounts, staff roles and clinics. Verify aggregate results against real records and keep demonstration data visibly tagged.
