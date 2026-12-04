# Native Android and iOS Assessment

SHEGUARD is a PWA. A web app cannot draw over other apps, appear on the lock screen, run background location, or send SMS silently. Every capability below has the status:

**Not implemented or requires platform support – requires native development**

Nothing in this document is built. Policy facts were checked against the linked sources; they change, so re-check before building.

## Capability table

| Capability | Android | iOS | Status |
|---|---|---|---|
| Home-screen widget | Needs a native `AppWidgetProvider` in an APK. No web API exists. | Needs a native WidgetKit extension in a Swift app. | Not implemented or requires platform support – requires native development |
| Lock-screen shortcut / quick settings tile | Needs a native app (for example a Quick Settings `TileService` or a lock-screen shortcut). Not exposed to web content. | No public API for third-party lock-screen shortcuts from web content. A native app can offer Lock Screen controls and widgets. | Not implemented or requires platform support – requires native development |
| System-wide floating SOS overlay | Native app with `SYSTEM_ALERT_WINDOW` ("Display over other apps"). The user must grant it explicitly in system settings. No browser API grants it. | Not possible for any app. | Not implemented or requires platform support – requires native development |
| Foreground service for background location and journey tracking | Native foreground service with a `location` service type and a visible notification. Since Android 14 the type must be declared in the manifest along with its matching permission ([Android docs](https://developer.android.com/develop/background-work/services/fgs/service-types)). Background location also needs its own permission ([Android docs](https://developer.android.com/develop/sensors-and-location/location/permissions)). | Native app with the `location` background mode. App Review rejects apps that declare it without a feature that needs persistent location ([Apple forum thread](https://developer.apple.com/forums/thread/750991)). Significant-change or region monitoring may suffice for some features. | Not implemented or requires platform support – requires native development |
| Hardware triggers (power button, volume keys) | Limited and OEM-dependent. Apps get no general access to power-button presses. Many phones already ship a built-in emergency gesture. | No third-party access. The OS has its own Emergency SOS (side button presses). SHEGUARD cannot hook into it. | Not implemented or requires platform support – requires native development |
| Automatic SMS sending | Needs `SEND_SMS`. Google Play limits SMS and Call Log permissions to default SMS, phone or assistant handlers and a few approved exceptions ([Play policy](https://support.google.com/googleplay/android-developer/answer/10208820), [Android docs](https://developer.android.com/guide/topics/permissions/default-handlers)). An SOS app should not expect approval. | Not possible. `MFMessageComposeViewController` shows a composer and the user must tap send. | Not implemented or requires platform support – requires native development |
| OS emergency integrations | Android Personal Safety / emergency features are OS-level. A third-party app can only link to them or guide users to set them up. | Apple Shortcuts and Siri can launch an app action. Emergency SOS stays system-owned. | Not implemented or requires platform support – requires native development |
| Push notifications | Web Push works in Chrome on Android. Native FCM would add reliability and high-priority delivery. | Web Push works only for a PWA added to the Home Screen (iOS 16.4 and later). Native APNs is more reliable. | Not implemented or requires platform support – requires native development |
| Auto-dial emergency numbers | Needs `CALL_PHONE`. A `tel:` link still needs a tap. | No silent dial. A `tel:` link needs a tap. | Not implemented or requires platform support – requires native development |

SHEGUARD already uses `tel:` and `sms:` links. These open the phone's dialer or composer for the user to review and send.

## What the PWA does instead

- Installable with a manifest, icons and a service worker.
- Manifest `shortcuts`: "Emergency SOS" (`/sos`) and "Offline Safety Center" (`/safety-center`). Android Chrome shows these on long-press of the installed icon. iOS Safari does not support them.
- In-app floating SOS button. It works only inside the app.
- Offline cache so the SOS page and safety center load without network.
- Written install instructions for Android Chrome and iOS Safari.

## Phased native roadmap (planned only)

1. **Wrapper.** Wrap the web app with Capacitor, reusing the existing `/api`. Ship an Android build first. Add native push.
2. **Android quick access.** Home-screen widget and Quick Settings tile that open `/sos`.
3. **Android tracking.** Foreground location service for journeys, with a visible notification and in-app consent.
4. **iOS parity.** WidgetKit widget, Shortcuts/Siri action, and a location mode only if App Review accepts the journey feature.
5. **Optional.** Overlay button on Android with explicit consent. SMS stays user-reviewed unless Play policy allows more.

## Planned: offline mesh relay for SOS (native Android, not built)

Goal: an SOS pressed by a phone with no signal at all still reaches the server through other phones that have SHEGUARD installed and, at that moment, internet. The web app has no mesh feature and no mesh UI. Browsers cannot do this: they have no Bluetooth LE advertising, no Nearby Connections and no Wi-Fi Direct.

Design for a future native Android app:

- **Transport.** Store-and-forward over Android Nearby Connections (which uses BLE, Bluetooth and Wi-Fi Direct underneath). Phones running SHEGUARD discover each other and exchange pending alerts when they meet.
- **Relay.** A phone that holds a relayed alert keeps it in local storage. The first phone that gets internet uploads it. Each phone also forgets it after upload or after 24 hours.
- **De-duplication.** Every alert has a client-generated event id (a UUID). The server would accept a client-supplied event id once (today the server generates the id, and the web outbox avoids duplicates by saving it before the notify call). A second upload of the same id would be ignored, so many relays cause one alert.
- **Payload.** The alert (name, time, last GPS position, battery, message) is end-to-end encrypted to a key the server holds for that account, so relaying phones cannot read it. Relays see only an opaque blob, its size and its id.
- **Honest limits.** Relay needs another SHEGUARD phone within roughly 10 to 100 m, and that phone's battery and permissions decide whether it helps. Nothing is guaranteed. The app must say so, and it must keep the free emergency calls (Police 15, Rescue 1122) one tap away.
- **Abuse.** Relayed uploads need a signed token from the sender's account and are rate limited per account, so a relay cannot be used to spam guardians.
- **iOS.** Apple limits this to the foreground Multipeer Connectivity framework (both phones with the app open). Background relay is not possible, so iOS would join the mesh only while the app is open.

Until then the web app covers the no-signal case by saving the SOS on the device with the last known GPS position and sending it automatically when internet returns (Background Sync on Chrome/Android; on iOS the app must be reopened).
