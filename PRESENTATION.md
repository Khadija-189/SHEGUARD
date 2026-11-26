# SHEGUARD: Presentation Outline

About 10 slides, 5-7 minutes. Screenshots are in `docs/screenshots/`.

### Slide 1: Title
SHEGUARD, "Your Safety, Your Power." Team name, one line: *an offline-capable women's safety web app for Pakistan (prototype).*

### Slide 2: The problem
- Harassment, unsafe travel, fear of telling someone in time.
- Many safety apps need internet, accounts and servers that hold sensitive data.
- Women need: tell trusted people, find a helpline, get calm guidance.

*(Roman Urdu: Khatray mein jaldi madad aur rehnumai chahiye, aur aksar internet nahin hota.)*

### Slide 3: Our solution
Installable web app, local-first, no account. SOS, trusted contacts, offline safety center, helplines directory, Girl AI companion.

### Slide 4: SOS flow (`sos-mobile.png`)
Hold or double-tap → countdown with Cancel → location → prepared SMS with map link → **user presses send**. Test Mode for safe practice. We never claim delivery.

### Slide 5: Trusted contacts and dashboard (`contacts-mobile.png`, `dashboard-mobile.png`)
Add, edit, primary contact, share toggle. Stored on the device.

### Slide 6: Works offline (`safety-center-mobile.png`)
Service worker + IndexedDB. Tested in real Chrome: contacts and safety instructions load with the server stopped. Online/Offline indicator.

### Slide 7: Girl AI and other tools
Local demo replies by topic (English / Roman Urdu), labelled "not a real AI". Optional server for a real LLM with safety rules. Also: Journey Planner, Safe Places, Incident Documentation, Safety History, Fake Call.

### Slide 8: Honest limitations
Unverified numbers (incl. 1043), partial Urdu translations, SMS needs cellular and user press, no overlay or background tracking, local data not encrypted, Girl AI demo is not real AI, Premium is labels only.

### Slide 9: Testing
Build passes; 14 test files, 64 tests pass; real-Chrome offline and SOS checks; a layout bug found and fixed. Not yet tested: real phones, real LLM, other browsers.

### Slide 10: Business model and future
Free core safety; Premium and University/Organization are planned ("coming soon", no payments). Roadmap: verified helplines, native apps, overlay SOS, background check-ins, Journey Buddy, admin dashboard.

### Slide 11: Close
"Safety basics should work without internet, without an account, and without hiding limits." Thank you / questions.
