# Hackathon Pitch

## One-liner

SHEGUARD is an installable, offline-capable women's safety web app for Pakistan that prepares an SOS message in seconds, keeps data on your device, and is honest about what it cannot do.

## Problem, solution, why us

- **Problem:** in an unsafe moment, women need to alert trusted people and find help fast, often with weak internet. Many apps need accounts and servers.
- **Solution:** a local-first PWA. SOS with countdown and cancel, trusted contacts, offline safety center, helplines directory, supportive Girl AI chat.
- **Difference:** no account, works offline after first load, Test Mode for practice, and clear labels where something is unverified or simulated.

## Business model (no payments live)

Free: core safety (current MVP). Premium: Girl AI companion, advanced journeys, personalization (coming soon). University / Organization: institutional resources and admin dashboard (coming soon). Payments are not built.

## Spoken script (about 2.5 minutes)

> Assalam o Alaikum, judges. *(about 15 seconds)*
>
> Imagine you are walking home and something feels wrong. You want to tell your sister where you are. But your internet is slow, and you do not want to log in or type a long message.
>
> This is SHEGUARD, "Your Safety, Your Power." It is a women's safety app for Pakistan that runs in your browser and installs like an app. *(15 s)*
>
> Let me show you the main idea. Here is the SOS screen. You hold the button or double-tap it. A countdown starts, and you can cancel any time. When it finishes, SHEGUARD gets your location and prepares an SMS to your trusted contacts, with a map link. Then your phone's SMS app opens, and you press send. We do not pretend the app sends it for you. A browser cannot do that, and we do not want to give a false feeling of safety. There is also a Test Mode, so you can practise without sending anything. *(40 s)*
>
> Second, offline. After the first visit, SHEGUARD opens without internet. We tested this in real Chrome: we stopped the server and the contacts and safety instructions still loaded. Your data stays on your device. No account. *(25 s)*
>
> Third, Girl AI, a calm companion for questions like health, stress, or harassment. Right now it runs in a local demo mode with prewritten replies, and it says so on screen. If you connect a server and a key, it can use a real model with strict safety rules. If someone writes that they are in danger, the app shows SOS and emergency numbers first. *(30 s)*
>
> We also built a journey planner, safe places, incident documentation, and a helplines directory for Pakistan. Those numbers, including 1043 Punjab Women Helpline, are marked unverified until confirmed. Urdu and Roman Urdu are partial and need a native review. *(25 s)*
>
> Our plan is Free for core safety, with Premium and organization plans for universities later. No payment is live. Next steps: verify helplines, review translations, test on real phones, then native apps for features a browser cannot do, like an overlay button and background check-ins. *(20 s)*
>
> SHEGUARD is a prototype, not a replacement for emergency services. But it shows that a safety tool can work offline, respect privacy, and be honest. Shukriya. *(10 s)*

*(Roman Urdu summary: SOS se SMS tayyar hota hai, aap khud send dabate hain. App offline chalti hai. Girl AI abhi demo hai. Numbers unverified hain.)*

## Quick facts for the Q&A

14 test files, 64 tests passing; real-Chrome offline test passed; stack: React, TypeScript, Vite, IndexedDB, Workbox, optional Express proxy. Details in [JUDGES_QA.md](JUDGES_QA.md).
