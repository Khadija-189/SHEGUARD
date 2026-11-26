# Requirements Document

## Introduction

SHEGUARD ("Your Safety, Your Power.") is an AI-powered women safety and support web application delivered as an offline-first Progressive Web App (PWA). The MVP is built from scratch with React, Vite, TypeScript, Tailwind CSS, Lucide icons, IndexedDB, LocalStorage and a Service Worker, plus an optional lightweight Node backend that proxies AI requests with server-side environment keys. The interface supports English, Urdu and Roman Urdu.

The MVP delivers working features, not mockups. Every control either works or carries an honest "Coming Soon" label. The application never claims that an SMS, call, alert or notification was delivered unless delivery is confirmed. Messages are only "prepared" for the user to review and send through the native SMS app, dialer or share sheet.

Priorities:
- **P1 (must work):** Dashboard, SOS with test mode, Trusted Contacts, GPS, SMS fallback, Emergency Services directory, Girl AI (API or labeled local fallback), Offline Safety Center, PWA offline caching, local persistence.
- **P2 (if time permits):** Journey Planner with check-ins, Safe Places, Incident Documentation, Safety History, Fake Call, Duress PIN.
- **P3 (future, documented only):** Android system-wide overlay, native apps, background tracking, multi-user Journey Buddy network, satellite SOS, university admin dashboard, advanced AI personalization, institutional integrations.

## Glossary

- **SHEGUARD_App**: The React/Vite/TypeScript PWA front end.
- **Backend_Proxy**: The optional lightweight Node server that forwards Girl AI requests to an LLM provider using credentials from server-side environment variables.
- **Service_Worker**: The browser script that caches application assets and serves them while the device is offline.
- **Local_Store**: The combination of IndexedDB and LocalStorage used by the SHEGUARD_App to persist data on the device.
- **Sync_Queue**: The Local_Store collection of records created while offline or while the Backend_Proxy is unconfigured, each marked "pending" until a confirmed sync.
- **SOS_Module**: The component group that runs the emergency alert flow.
- **SOS_Button**: The large control on the SOS page and Dashboard that starts the SOS flow.
- **Floating_SOS_Button**: The in-app SOS shortcut fixed at the bottom-right of the viewport.
- **Test_Mode**: An SOS mode in which the SOS_Module sends, shares and opens nothing and only records a local test record.
- **Contacts_Module**: The component group that manages Trusted Contacts.
- **Trusted_Contact**: A saved person with a name, phone number, primary flag and share-selection flag.
- **Location_Service**: The component that requests browser geolocation and builds coordinates and map links.
- **Map_Link**: A URL that opens given coordinates in a map application.
- **SMS_Composer**: The component that builds a prepared message and opens a native `sms:` link or the Web Share sheet.
- **Prepared_Message**: Message text that the SHEGUARD_App has composed but the user has not yet sent.
- **Services_Directory**: The Emergency Services page and its data model.
- **Service_Entry**: One directory record with name, category, number, description, region, verification status and last-verified date.
- **Verification_Status**: One of "verified" or "unverified" on a Service_Entry or Resource_Entry.
- **Girl_AI**: The empathetic support chat companion titled "Girl AI — Your Personal Support Companion".
- **Local_Demo_Mode**: The Girl_AI mode that returns prewritten topic-based guidance and is labeled "Local demo mode (not a real AI model)".
- **Safety_Rules**: The Girl_AI constraints defined in Requirement 11.
- **Offline_Safety_Center**: The page offering emergency instructions, checklist, contacts, resources and tips without network access.
- **Journey_Planner**: The component group that creates journeys, checklists and check-in reminders.
- **Journey**: A record with start, destination, date, departure time, arrival time, emergency contact and notes.
- **Safe_Place**: A saved location with name, address, optional coordinates and Map_Link.
- **Incident_Report**: A record with title, description, date/time, location and notes, stored as a draft or final.
- **Safety_History**: The page that lists journeys, check-ins, SOS test records, Incident_Reports and activity.
- **Fake_Call_Module**: The component that shows a simulated incoming call.
- **PIN_Module**: The component that manages the normal PIN and the discreet (duress) PIN.
- **Pricing_Page**: The page presenting Free, Premium and University/Organization plans.
- **Resource_Admin**: The simple configuration structure and screen for editing directory and safety-resource data.
- **Resource_Entry**: A Resource_Admin record for hospitals, police stations, rescue resources, women support organizations or safety information.
- **Online_Indicator**: The UI element showing whether the browser reports network connectivity.

## Requirements

### Requirement 1: Project Foundation and Tooling

**User Story:** As a developer, I want a clean, typed, buildable project scaffold, so that the team can develop, test and demo SHEGUARD reliably.

#### Acceptance Criteria

1. THE SHEGUARD_App SHALL be a React, Vite, TypeScript and Tailwind CSS project that uses Lucide for icons.
2. THE SHEGUARD_App SHALL organize source code into separate folders for pages, reusable components, services, data stores, types, i18n resources and utilities.
3. WHEN the command `npm run build` is executed, THE SHEGUARD_App SHALL complete a production build with zero TypeScript errors.
4. WHEN the command `npm test` is executed, THE SHEGUARD_App SHALL run Vitest unit tests for logic modules.
5. THE SHEGUARD_App SHALL provide an `.env.example` file that lists every environment variable with a description.
6. THE SHEGUARD_App SHALL contain no Lorem ipsum text, no placeholder controls and no simulated results presented as real.

### Requirement 2: Design System, Layout and Accessibility

**User Story:** As a user on any device, I want a calm, consistent and accessible interface, so that I can use the app comfortably, including under stress.

#### Acceptance Criteria

1. THE SHEGUARD_App SHALL apply a plum, purple, lavender and white palette with pink accents, rounded cards and Lucide icons.
2. THE SHEGUARD_App SHALL render a usable layout at viewport widths of 360 px, 768 px and 1280 px without horizontal scrolling.
3. THE SHEGUARD_App SHALL provide navigation entries for Dashboard, Emergency SOS, Girl AI, Journey Planner, Safety Center, Emergency Services, Trusted Contacts, Safety History and Settings.
4. THE SHEGUARD_App SHALL provide pages for Landing, Dashboard, SOS, Girl AI Chat, Journey Planner, Emergency Services, Trusted Contacts, Offline Safety Center, Safe Places, Incident Documentation, Safety History, Profile/Settings, Pricing/Plans and About.
5. THE SHEGUARD_App SHALL display a professional footer on every page.
6. THE SHEGUARD_App SHALL provide a visible loading state, empty state, success state and error state for every feature that loads or saves data.
7. THE SHEGUARD_App SHALL support keyboard navigation, visible focus indicators, text alternatives for icons, form labels and text-to-background contrast of at least 4.5:1.
8. WHERE a feature is not implemented in the MVP, THE SHEGUARD_App SHALL label the control "Coming Soon" and perform no simulated action.
9. WHEN a user activates any other button or link, THE SHEGUARD_App SHALL perform the labeled action.

### Requirement 3: Language Support

**User Story:** As a user who speaks English, Urdu or Roman Urdu, I want to use the app in my language, so that I can understand safety guidance quickly.

#### Acceptance Criteria

1. THE SHEGUARD_App SHALL provide interface text in English, Urdu and Roman Urdu.
2. WHEN a user selects a language in Settings, THE SHEGUARD_App SHALL switch interface text to that language and persist the choice in the Local_Store.
3. WHILE the selected language is Urdu, THE SHEGUARD_App SHALL render the layout right-to-left.
4. IF a translation key is missing for the selected language, THEN THE SHEGUARD_App SHALL display the English text for that key.

### Requirement 4: Dashboard

**User Story:** As a user, I want a dashboard that shows my safety status and shortcuts, so that I can reach key actions in one tap.

#### Acceptance Criteria

1. WHEN the Dashboard loads, THE SHEGUARD_App SHALL display a welcome message, the SOS_Button, a Girl_AI shortcut, a Trusted_Contact summary, location permission status, a Journey_Planner shortcut, safety tips, emergency service shortcuts, the Online_Indicator, recent activity and saved Safe_Places.
2. WHEN the user has no Trusted_Contacts, THE SHEGUARD_App SHALL display an empty state on the Dashboard with a link to add a Trusted_Contact.
3. WHEN the user has no recent activity or no Safe_Places, THE SHEGUARD_App SHALL display an empty state for that section.
4. WHEN the browser reports a connectivity change, THE Online_Indicator SHALL update to "Online" or "Offline" within 2 seconds.

### Requirement 5: Trusted Contacts

**User Story:** As a user, I want to manage trusted contacts, so that I can choose who receives my prepared emergency messages.

#### Acceptance Criteria

1. WHEN a user submits a valid name and phone number, THE Contacts_Module SHALL save a new Trusted_Contact in the Local_Store.
2. IF the name is empty or the phone number does not match 7 to 15 digits with an optional leading "+", THEN THE Contacts_Module SHALL reject the submission and display a field-specific validation message.
3. WHEN a user edits a Trusted_Contact and submits valid values, THE Contacts_Module SHALL update the stored record.
4. WHEN a user confirms deletion of a Trusted_Contact, THE Contacts_Module SHALL remove the record from the Local_Store.
5. WHEN a user marks a Trusted_Contact as primary, THE Contacts_Module SHALL set exactly one Trusted_Contact as primary.
6. WHEN a user toggles the share selection on a Trusted_Contact, THE Contacts_Module SHALL persist the selection state.
7. THE Contacts_Module SHALL keep Trusted_Contact data on the device and transmit the data only through an explicit user action in the native SMS app or share sheet.
8. WHEN the SHEGUARD_App reloads, THE Contacts_Module SHALL display all previously saved Trusted_Contacts.

### Requirement 6: Emergency SOS Flow

**User Story:** As a user in a potentially unsafe situation, I want a deliberate and clear SOS flow, so that I can prepare an alert quickly without triggering it by accident.

#### Acceptance Criteria

1. THE SOS_Module SHALL display a large SOS_Button on the SOS page.
2. WHEN a user activates the SOS_Button, THE SOS_Module SHALL require a confirmation action (press-and-hold of 1 second or a second confirm tap) before the countdown starts.
3. WHEN the countdown starts, THE SOS_Module SHALL count down from a duration configured in Settings between 3 and 30 seconds, with a default of 5 seconds, and display the remaining seconds.
4. WHEN a user selects Cancel during the countdown, THE SOS_Module SHALL stop the countdown and prepare no message.
5. WHEN the countdown reaches zero, THE SOS_Module SHALL request location permission through the Location_Service if permission has not been decided.
6. IF location permission is denied or location is unavailable, THEN THE SOS_Module SHALL continue the flow and prepare the message without coordinates.
7. WHEN location is obtained, THE SOS_Module SHALL include the GPS coordinates and a Map_Link in the Prepared_Message.
8. THE SOS_Module SHALL compose the Prepared_Message as "EMERGENCY ALERT: I may need assistance. My current location is: [location]. Please contact me or seek appropriate help.", where [location] is the coordinates with Map_Link or the text "location unavailable".
9. WHEN the Prepared_Message is ready, THE SOS_Module SHALL let the user choose which Trusted_Contacts to include, defaulting to the contacts marked as selected.
10. WHEN the SOS flow activates, THE SOS_Module SHALL record the activation in the Local_Store with a timestamp and a status of "prepared".
11. THE SOS_Module SHALL display a clear status that states the message is "prepared" and that the user must review and send the message.
12. THE SOS_Module SHALL display no statement that a message, call or alert was delivered or that any person was notified unless the SHEGUARD_App has received confirmation of delivery.
13. WHILE Test_Mode is enabled, THE SOS_Module SHALL display a persistent "TEST MODE – nothing is sent" banner, open no SMS, share or dial action, and store a record flagged as a test.
14. IF no Trusted_Contacts exist when the SOS flow reaches contact selection, THEN THE SOS_Module SHALL display a prompt to add a Trusted_Contact and a link to the Emergency Services directory.

### Requirement 7: Floating SOS Button

**User Story:** As a user browsing the app, I want a persistent SOS shortcut, so that I can start the SOS flow from any page.

#### Acceptance Criteria

1. THE SHEGUARD_App SHALL display the Floating_SOS_Button at the bottom-right of the viewport on every in-app page.
2. WHEN a user activates the Floating_SOS_Button by click, tap, Enter or Space, THE SHEGUARD_App SHALL open the SOS flow.
3. THE Floating_SOS_Button SHALL expose an accessible name of "Open SOS" to screen readers and receive keyboard focus in the page tab order.
4. THE SHEGUARD_App SHALL state in About and Settings that the Floating_SOS_Button works only inside the SHEGUARD_App and that a system-wide Android overlay is future work.

### Requirement 8: Location and Live Location Sharing

**User Story:** As a user, I want to share my location only when I choose, so that I stay in control of my privacy.

#### Acceptance Criteria

1. WHEN a feature needs location, THE Location_Service SHALL show an explanation and request browser permission only after a user action.
2. WHEN location is obtained, THE Location_Service SHALL provide latitude, longitude, accuracy and a Map_Link.
3. IF the browser lacks the Geolocation API, THEN THE Location_Service SHALL display an "unavailable" state with guidance to share a location manually.
4. IF the user denies permission or the request times out after 15 seconds, THEN THE Location_Service SHALL display the reason and offer a retry action.
5. WHEN a user selects "Share live location", THE SHEGUARD_App SHALL obtain the current position once and open the native share sheet or an `sms:` link containing the coordinates and Map_Link.
6. THE SHEGUARD_App SHALL start no location tracking without a user action and SHALL state that background tracking is unavailable in a PWA.

### Requirement 9: SMS Fallback

**User Story:** As a user without a data connection, I want to send a prepared SMS with my location, so that I can reach my contacts through the cellular network.

#### Acceptance Criteria

1. WHEN a user selects "Prepare SMS", THE SMS_Composer SHALL build an `sms:` link containing the phone numbers of the selected Trusted_Contacts and the URL-encoded Prepared_Message.
2. WHEN a user selects the SMS action, THE SMS_Composer SHALL open the native SMS application and leave the review and send step to the user.
3. WHERE the browser supports the Web Share API, THE SMS_Composer SHALL offer a "Share" action that opens the native share sheet with the Prepared_Message.
4. THE SMS_Composer SHALL display the notice that a cellular network and a SIM are required and that SHEGUARD sends no message silently.
5. THE SMS_Composer SHALL display no delivery claim after opening the SMS application or share sheet.
6. IF no Trusted_Contact is selected, THEN THE SMS_Composer SHALL display a message asking the user to select at least one Trusted_Contact.

### Requirement 10: Emergency Services Directory

**User Story:** As a user, I want a directory of emergency services, so that I can call or find help quickly.

#### Acceptance Criteria

1. THE Services_Directory SHALL display cards for Police, Ambulance, Fire Brigade, Rescue, Hospitals and Women support organizations.
2. THE Services_Directory SHALL display for each Service_Entry the name, number, description, Verification_Status and last-verified date.
3. WHERE a Service_Entry has Verification_Status "verified", THE Services_Directory SHALL render the number as a `tel:` link.
4. WHERE a Service_Entry has Verification_Status "unverified", THE Services_Directory SHALL display an "Unverified – confirm before relying on this number" label and render the number as copyable text.
5. WHERE a Service_Entry has a map location or website, THE Services_Directory SHALL display a map link or website link.
6. WHEN a user selects a country or region, THE Services_Directory SHALL display the Service_Entries configured for that region.
7. WHEN a user edits a Service_Entry, THE Services_Directory SHALL save the change in the Local_Store and set the Verification_Status to "unverified" until the user marks the entry verified with a last-verified date.
8. THE Services_Directory SHALL ship Pakistan entries with the Verification_Status "unverified" and SHALL contain no fabricated organizations, addresses or numbers.
9. THE Services_Directory SHALL display the notice that opening the dialer is not proof that a call was placed or connected.

### Requirement 11: Girl AI Support Companion

**User Story:** As a user seeking support, I want a warm and safe conversational companion, so that I can talk through concerns and find appropriate help.

#### Acceptance Criteria

1. THE Girl_AI SHALL display the title "Girl AI — Your Personal Support Companion" and the tagline "A safe space to talk, understand and find support."
2. THE Girl_AI SHALL provide a chat interface with suggested topics, a text input, session message history, a "Clear chat" action and a typing indicator while a reply is pending.
3. THE Girl_AI SHALL cover menstrual health, PCOS/PCOD, pregnancy and reproductive health educational information, mental wellbeing, relationships and family, harassment, bullying, cyberbullying, blackmail, domestic violence and general guidance.
4. WHEN a user sends a message, THE Girl_AI SHALL detect whether the message is English, Urdu or Roman Urdu and reply in the detected language.
5. WHERE the Backend_Proxy is reachable and has LLM credentials configured, THE Girl_AI SHALL obtain replies through the Backend_Proxy.
6. IF the Backend_Proxy is unreachable or has no credentials, THEN THE Girl_AI SHALL use Local_Demo_Mode and display the label "Local demo mode (not a real AI model)" in the chat.
7. THE SHEGUARD_App SHALL contain no LLM API key in front-end code, front-end environment variables or the browser bundle.
8. WHILE Girl_AI replies, THE Girl_AI SHALL follow the Safety_Rules: provide no medical diagnosis, provide no medication names or dosages, state that the guidance does not replace professionals, and make no promise of confidentiality or safety.
9. WHEN a message indicates immediate danger, THE Girl_AI SHALL put safety and human help first and show the emergency options before other content.
10. WHEN a message indicates self-harm, THE Girl_AI SHALL respond with compassion, encourage contact with a trusted person and point to verified local crisis services, or state that none are verified in the Services_Directory.
11. WHEN a message concerns abuse, THE Girl_AI SHALL give no advice to confront the abuser.
12. THE Girl_AI SHALL keep conversations in memory only by default and save a conversation to the Local_Store only after the user turns on "Save conversations" (default off).
13. THE Girl_AI SHALL provide an "I Don't Know What To Do" button that asks the user to choose among immediate physical danger, emotionally overwhelmed, health question, harassment or threats, family or relationship problem, and just need someone to listen.
14. WHEN a user chooses "immediate physical danger", THE Girl_AI SHALL display the SOS action and Emergency Services options before any other text.
15. THE SHEGUARD_App SHALL document Backend_Proxy setup in the README, including the environment variable names and the start command.

### Requirement 12: Backend AI Proxy

**User Story:** As a developer, I want an optional server-side proxy, so that LLM credentials stay off the client.

#### Acceptance Criteria

1. THE Backend_Proxy SHALL read the LLM provider, model and API key from server environment variables.
2. WHEN the Backend_Proxy receives a chat request, THE Backend_Proxy SHALL validate the payload (message count, message length and role values) and prepend the Safety_Rules system prompt.
3. IF the payload is invalid, THEN THE Backend_Proxy SHALL return HTTP 400 with an error message.
4. IF the LLM provider returns an error or times out after 30 seconds, THEN THE Backend_Proxy SHALL return a generic error response without the API key or provider internals.
5. WHEN the front end requests the health endpoint, THE Backend_Proxy SHALL report whether credentials are configured, without returning the credentials.
6. THE Backend_Proxy SHALL log no message content, no PIN data and no location data.
7. THE Backend_Proxy SHALL restrict cross-origin access to the origins listed in a server environment variable.

### Requirement 13: Offline-First PWA

**User Story:** As a user with unreliable connectivity, I want the app to load and work offline, so that critical safety information is always available.

#### Acceptance Criteria

1. THE SHEGUARD_App SHALL provide a web app manifest with name, icons, theme color and standalone display mode.
2. WHEN the SHEGUARD_App is loaded online in a production build, THE Service_Worker SHALL cache the application shell and static assets.
3. WHILE the device is offline, THE SHEGUARD_App SHALL load from the Service_Worker cache and provide access to contacts, safety instructions, Safe_Places, downloaded resources, preferences, Incident_Report drafts and pending records.
4. WHILE the device is offline, THE SHEGUARD_App SHALL display the Online_Indicator as "Offline".
5. WHEN a user creates or changes data while offline, THE SHEGUARD_App SHALL save the data in the Local_Store and add a pending record to the Sync_Queue.
6. THE SHEGUARD_App SHALL display Sync_Queue items as "pending" and display no queued item as delivered.
7. WHEN connectivity returns and the Backend_Proxy sync endpoint is configured, THE SHEGUARD_App SHALL attempt to sync pending records and display the sync status and any error per record.
8. WHERE the Backend_Proxy sync endpoint is not configured, THE SHEGUARD_App SHALL keep records as "local only".
9. WHEN connectivity returns, THE SHEGUARD_App SHALL preserve all pending records until each record syncs successfully or the user deletes the record.
10. THE SHEGUARD_App SHALL state that without internet and without cellular service, calls, SMS and alerts cannot be delivered, and that GPS may work without internet but is not guaranteed.

### Requirement 14: Offline Safety Center

**User Story:** As a user in a crisis without internet, I want built-in safety guidance, so that I can act even when nothing else loads.

#### Acceptance Criteria

1. THE Offline_Safety_Center SHALL display emergency instructions, a safety checklist, Trusted_Contacts, downloaded resources and safety tips.
2. WHILE the device is offline, THE Offline_Safety_Center SHALL render all of the content in criterion 1 from the Local_Store and the Service_Worker cache.
3. WHEN a user selects "Download resources for offline use", THE SHEGUARD_App SHALL store the Services_Directory and safety information in the Local_Store and display the download date.
4. THE Offline_Safety_Center SHALL include the notice defined in Requirement 13, criterion 10.

### Requirement 15: Journey Planner (P2)

**User Story:** As a user planning travel, I want a journey record with a safety checklist and check-ins, so that I can stay organized and mark myself safe.

#### Acceptance Criteria

1. WHEN a user submits a Journey with start, destination, date, departure time, arrival time, emergency contact and notes, THE Journey_Planner SHALL save the Journey in the Local_Store.
2. IF start or destination is empty, or arrival time is earlier than departure time on the same date, THEN THE Journey_Planner SHALL reject the submission with a field-specific message.
3. WHEN a Journey is saved, THE Journey_Planner SHALL generate a safety checklist and display the Journey details.
4. WHILE a Journey is active and the SHEGUARD_App is open, THE Journey_Planner SHALL display a check-in reminder at the interval configured in Settings.
5. WHEN a user selects "Mark safe", THE Journey_Planner SHALL record a check-in with a timestamp.
6. WHEN a user selects "End journey", THE Journey_Planner SHALL set the Journey status to "ended" and stop reminders.
7. WHERE the Backend_Proxy is available, THE Journey_Planner SHALL offer AI suggestions for the Journey.
8. THE Journey_Planner SHALL make no statement that a route is safe and SHALL present no crime statistics.
9. THE Journey_Planner SHALL state that check-in reminders run only while the SHEGUARD_App is open.

### Requirement 16: Fake Call (P2)

**User Story:** As a user, I want a simulated incoming call, so that I can create a reason to leave a situation.

#### Acceptance Criteria

1. WHEN a user enters a caller name and duration and starts the Fake_Call_Module, THE Fake_Call_Module SHALL display a full-screen incoming-call interface with Answer and End controls.
2. WHEN the user selects Answer, THE Fake_Call_Module SHALL display a call timer that runs for the configured duration.
3. WHEN the user selects End or the duration elapses, THE Fake_Call_Module SHALL close the call interface.
4. THE Fake_Call_Module SHALL label the feature as a simulation on its setup screen.

### Requirement 17: Duress PIN (P2)

**User Story:** As a user, I want a normal PIN and a discreet PIN, so that I can protect the app and demonstrate a configured workflow under pressure.

#### Acceptance Criteria

1. WHEN a user sets a normal PIN and a discreet PIN, THE PIN_Module SHALL require the two PINs to differ and each to contain 4 to 8 digits.
2. THE PIN_Module SHALL store each PIN only as a PBKDF2 hash with a per-PIN random salt computed with WebCrypto, and SHALL store no PIN in plain text.
3. WHEN the user enters the normal PIN in the unlock flow, THE PIN_Module SHALL unlock the SHEGUARD_App normally.
4. WHEN the user enters the discreet PIN in the unlock flow, THE PIN_Module SHALL run the configured discreet workflow, consisting of the normal-looking view and a locally recorded SOS test-style record.
5. THE PIN_Module SHALL make no claim that a secret alert was delivered.
6. THE PIN_Module SHALL provide a safe test flow that shows what each PIN does without sending anything.
7. THE PIN_Module SHALL write no PIN value to logs or to the console.

### Requirement 18: Safe Places (P2)

**User Story:** As a user, I want to save places I consider safe, so that I can find them quickly.

#### Acceptance Criteria

1. WHEN a user submits a Safe_Place with a name and address, THE SHEGUARD_App SHALL save the Safe_Place in the Local_Store, with optional latitude and longitude.
2. IF the name is empty, or a supplied latitude is outside -90 to 90, or a supplied longitude is outside -180 to 180, THEN THE SHEGUARD_App SHALL reject the submission with a field-specific message.
3. WHEN a user edits or confirms deletion of a Safe_Place, THE SHEGUARD_App SHALL update or remove the stored record.
4. WHERE a Safe_Place has coordinates, THE SHEGUARD_App SHALL display a Map_Link; otherwise THE SHEGUARD_App SHALL display a map search link built from the address.

### Requirement 19: Journey Buddy Network (P2 prototype)

**User Story:** As a user, I want to see how a buddy feature would work, so that I understand the planned capability.

#### Acceptance Criteria

1. THE SHEGUARD_App SHALL label the Journey Buddy feature "Local prototype – multi-user needs a backend".
2. THE SHEGUARD_App SHALL let a user attach a buddy name to a Journey as a local note.
3. THE SHEGUARD_App SHALL generate no simulated notification and make no claim that a buddy was notified.

### Requirement 20: Incident Documentation (P2)

**User Story:** As a user, I want to document an incident accurately, so that I have a record for myself or for authorities.

#### Acceptance Criteria

1. WHEN a user saves an Incident_Report with a title, description, date/time, location and notes, THE SHEGUARD_App SHALL store the report in the Local_Store as a draft or final.
2. IF the title or description is empty, THEN THE SHEGUARD_App SHALL reject the final save with a field-specific message and allow saving a draft with a non-empty title.
3. WHEN a user edits or confirms deletion of an Incident_Report, THE SHEGUARD_App SHALL update or remove the stored record.
4. WHEN a user selects Export or Print, THE SHEGUARD_App SHALL generate a text or printable view of the Incident_Report on the device.
5. WHERE the Backend_Proxy is available, THE SHEGUARD_App SHALL offer optional AI structuring of the Incident_Report and SHALL add no fact that the user did not provide.
6. THE SHEGUARD_App SHALL upload no Incident_Report content without an explicit user consent action for that upload.

### Requirement 21: Safety History (P2)

**User Story:** As a user, I want to review and delete my safety records, so that I control my data.

#### Acceptance Criteria

1. THE Safety_History SHALL list Journeys, check-ins, SOS test records, SOS activations, Incident_Reports and activity in reverse chronological order.
2. THE Safety_History SHALL label each record "local only", "pending sync" or "synced".
3. WHEN a user confirms deletion of a record, THE Safety_History SHALL remove the record from the Local_Store and the Sync_Queue.
4. WHEN no records exist, THE Safety_History SHALL display an empty state.

### Requirement 22: Privacy, Security and Data Control

**User Story:** As a user, I want control over my data, so that I can trust SHEGUARD with sensitive information.

#### Acceptance Criteria

1. THE SHEGUARD_App SHALL request browser location permission only after the user starts a location-dependent action.
2. THE SHEGUARD_App SHALL ask for user confirmation before sharing any data through SMS, share sheet or backend upload.
3. THE SHEGUARD_App SHALL collect only the data required by each feature.
4. WHEN a user selects "Clear all data" and confirms, THE SHEGUARD_App SHALL delete all IndexedDB and LocalStorage data and cached user records.
5. THE SHEGUARD_App SHALL provide a delete action for each stored record type.
6. THE SHEGUARD_App SHALL validate and length-limit all user input before storage or transmission.
7. THE SHEGUARD_App SHALL write no sensitive data (messages, PINs, coordinates, contacts) to the console or to logs.
8. THE SHEGUARD_App SHALL state in Settings that browser storage is not encrypted and is not medical-grade storage.
9. WHERE the SHEGUARD_App is deployed to production, THE deployment documentation SHALL require HTTPS.

### Requirement 23: SaaS Plans and Pricing

**User Story:** As a prospective customer or institution, I want to see plan options, so that I can understand what each tier offers.

#### Acceptance Criteria

1. THE Pricing_Page SHALL present a Free plan with basic SOS, contacts, Offline_Safety_Center, Services_Directory and basic safety information.
2. THE Pricing_Page SHALL present a Premium plan with Girl_AI, advanced Journey_Planner, personalization, extended Safety_History and advanced tools.
3. THE Pricing_Page SHALL present a University/Organization plan with institutional resources, configurable directory, organization information, optional journey coordination and a future admin dashboard.
4. THE Pricing_Page SHALL label unreleased capabilities "Coming Soon".
5. THE Pricing_Page SHALL process no payment, collect no payment details and display no active-subscription status.

### Requirement 24: Resource Management

**User Story:** As an administrator, I want to configure directory and safety resources, so that data stays accurate for a region or organization.

#### Acceptance Criteria

1. THE Resource_Admin SHALL let a user add, edit and delete Resource_Entries for emergency numbers, hospitals, police stations, rescue resources, women support organizations and safety information.
2. THE Resource_Admin SHALL store a Verification_Status and a last-verified date for each Resource_Entry.
3. WHEN a user adds or edits a Resource_Entry, THE Resource_Admin SHALL set the Verification_Status to "unverified" until the user marks the entry verified.
4. IF a Resource_Entry lacks a name or category, THEN THE Resource_Admin SHALL reject the entry with a field-specific message.
5. THE Resource_Admin SHALL ship no fabricated organizations, addresses or numbers.
6. THE Resource_Admin SHALL store entries in the Local_Store and export and import entries as a JSON file.
7. FOR ALL valid Resource_Entry lists, exporting to JSON then importing then exporting SHALL produce an equivalent list (round-trip property).
8. IF an imported JSON file does not match the Resource_Entry schema, THEN THE Resource_Admin SHALL reject the file with a descriptive error and leave existing entries unchanged.

### Requirement 25: Pricing-Independent Landing, About and Footer Content

**User Story:** As a visitor, I want to understand what SHEGUARD does and does not do, so that I have accurate expectations.

#### Acceptance Criteria

1. THE SHEGUARD_App SHALL display the tagline "Your Safety, Your Power." on the Landing page.
2. THE About page SHALL list implemented features, prototype-only features and planned native features.
3. THE About page SHALL state that SHEGUARD does not replace emergency services, medical professionals or legal advice.
4. THE footer SHALL include links to About, Pricing, Settings (privacy and data controls) and the emergency disclaimer.

### Requirement 26: Verification and Testing

**User Story:** As a developer, I want each major step run and tested, so that the demo works and no claim is untested.

#### Acceptance Criteria

1. WHEN a major implementation step completes, THE development process SHALL run the build or dev server and test the features added in that step.
2. THE development process SHALL include Vitest unit tests for phone validation, SOS message composition, `sms:` link building, language detection, local-demo reply selection, PIN hashing and verification, Journey validation, Resource_Entry JSON round-trip and Sync_Queue state handling.
3. THE development process SHALL verify these behaviors by running the application: app start, Dashboard load, navigation, contacts create/read/update/delete, SOS Test_Mode, location permission and denial handling, SMS link generation, Girl_AI fallback, form validation and mobile layout.
4. THE development process SHALL verify offline behavior by running a production build with `vite preview`, loading the app online, switching to offline, and confirming offline load, offline contacts and instructions, the Online_Indicator, retention of pending records and recovery when online.
5. THE development process SHALL report a test as passed only after the test or check has been executed and has passed.

### Requirement 27: Documentation and Final Report

**User Story:** As a stakeholder, I want complete documentation and an honest status report, so that I know what works and what does not.

#### Acceptance Criteria

1. THE README SHALL contain overview, features, stack, install steps, run steps, AI configuration, offline explanation, browser limitations, testing instructions, known limitations, future plan and an environment variable list.
2. THE README SHALL document the P3 items (Android system-wide overlay, native apps, background tracking, multi-user Journey Buddy network, satellite SOS, university admin dashboard, advanced AI personalization, institutional integrations) as future work only.
3. WHEN implementation and testing finish, THE development process SHALL produce a final report that lists implemented features, tested features, features requiring API keys, features requiring internet, features requiring cellular service, prototype-only features and planned native features.
