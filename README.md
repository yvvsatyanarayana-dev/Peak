<div align="center">

<img src="./assets/images/icon.png" width="112" height="112" alt="Peak Logo" />

# PEAK

**Offline-First Android Focus Engine, App Blocker & Study Operating System**

*Zero cloud. Zero tracking. Zero subscriptions. Hardware-grade focus engineered to stay active at the Android OS level.*

![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-000000?style=flat-square&logo=expo&logoColor=white)
![React Native 0.88](https://img.shields.io/badge/React%20Native-0.88.2-09090B?style=flat-square&logo=react&logoColor=white)
![TypeScript 6](https://img.shields.io/badge/TypeScript-6.0-18181B?style=flat-square&logo=typescript&logoColor=white)
![Kotlin Native Module](https://img.shields.io/badge/Android%20Engine-Kotlin-27272A?style=flat-square&logo=kotlin&logoColor=white)
![SQLite Offline](https://img.shields.io/badge/Storage-100%25%20Offline%20SQLite-000000?style=flat-square&logo=sqlite&logoColor=white)
![Privacy](https://img.shields.io/badge/Telemetry-None-09090B?style=flat-square)

[Architecture](#-architecture) • [Core Capabilities](#-core-capabilities) • [Security Model](#-security--cryptography) • [Performance](#-performance-engineering) • [Quick Start](#-quick-start) • [Android Builds](#-building-the-android-apk) • [Setup Guide](#-android-permission-matrix)

</div>

---

## Overview

**Peak** is a privacy-first, 100%-offline productivity and distraction-blocking platform built for students, researchers, and deep workers on Android. Unlike timer-only apps or cloud-dependent blockers, Peak pairs a **strict monochrome Bento UI** in React Native with a **custom native Kotlin module** (`modules/focuslock-blocker/`) that intercepts distractions directly through Android OS services—even when the app is closed, backgrounded, or after device reboot.

### Design Principles
- **Local-First & Zero Cloud:** No sign-up, no analytics SDKs, no remote API calls, no data leaving your phone.
- **OS-Level Enforcement:** Blocking, DND switching, Quick Settings Tile, Homescreen Widget, and background sound playback run natively in Kotlin.
- **Hardware Monochrome Aesthetics:** Solid matte Bento layout with crisp hairline dividers, tabular numerals, and native-driver spring animations—no visual noise or glassmorphism bloat.

---

## Architecture

```mermaid
flowchart TB
    subgraph UI["React Native / Expo Router (JS Thread & UI Thread)"]
        Tabs["5-Tab Dock (Home · Block · Focus · Rules · Stats)"]
        Modals["Pro Suite · Study Hub · Settings · Guide · Block Screen"]
        Ctx["FocusLockContext (Memoized State · Timer · DND · Rollover)"]
        QR["ISO/IEC 18004 QR Encoder (Single-Path SVG)"]
    end

    subgraph Data["Offline Persistence & Services"]
        SQL["SQLite (Batched 50-row Transactions)"]
        Crypto["v3 Crypto (Stretched SHA-256 · Encrypt-then-MAC)"]
        PDF["Executive A4 PDF / 9:16 Poster / Receipt Engine"]
        Notif["Notification Service (Per-Sound MAX Channels)"]
        Audio["SoundEngine (Lo-Fi Rhodes · Custom Tracks)"]
    end

    subgraph Native["Custom Kotlin Module (modules/focuslock-blocker)"]
        Engine["FocusLockRuleEngine (15s Usage Cache · Category Classifier)"]
        Acc["AccessibilityService (App · Reels · URL · Split-Screen)"]
        Overlay["OverlayManager (Insets-Safe · Temp Unlock Pill)"]
        Receivers["Widget · QS Tile · Boot · PackageAdded Receivers"]
        Synth["SoundSynth (AudioTrack Synth + MediaPlayer)"]
    end

    Tabs --> Ctx
    Modals --> Ctx
    Ctx --> SQL
    Ctx --> Notif
    Ctx --> Audio
    Ctx -->|"syncRules() JSON"| Engine
    Audio --> Synth
    Engine --> Acc
    Acc --> Overlay
    Engine --> Receivers
    Modals --> Crypto
    Modals --> PDF
    Tabs --> QR
```

---

## Core Capabilities

| Domain | Key Features |
| :--- | :--- |
| **Shield & Blocking** (`Block`) | Full app/site/keyword block · Daily time limits · Launch caps · Session caps · Reels/Shorts & Explore section blocking · **Smart Scroll & Swipe Budget** (`OFF`, `10`, `25`, `50`, `100`) · **Auto-Block by Category** (`Social`, `Video`, `Games`, `Shopping`, `News` — auto-catches new installs) · Notification Vault |
| **Focus & Study Music** (`Focus`) | Pomodoro & custom timers · Background-safe completion alerts · **Procedural Lo-Fi Rhodes chords**, **Rainy Cafe**, **Night Rain**, **Forest Breeze**, **Alpha Study (10Hz)**, **Warm Brown**, **Soft Pink** · **Custom MP3/WAV/M4A/OGG upload** with native `MediaPlayer` playback, loop, and volume steps · Two-way synced tasks |
| **Rules & OS Integration** (`Rules`) | Profiles (`Study`, `Work`, `Sleep`, custom) · Recurring schedules · Wi-Fi / charging / battery automations · Lockdown mode · **Android Homescreen Widget** (`LOCK 30M` / live focus & streak) · **Quick Settings Tile** (pull-down toggle) · Instant auto-prompting **Fingerprint & Partner PIN Lock** |
| **Study Hub** (`Planner`) | Timetable with 1-tap `AUTO-BLOCK` · Kanban **Board View** & **List View** tasks · `TOP 3` priority focus · Subtasks & logged focus minutes · Research (thesis chapters, reading list) · Career applications tracker · **Exam / Deadline Countdown Lock** with automatic focus ramp-up |
| **Pro Suite** (`Work · Deep · Share`) | **Work:** One-tap **Focus Session Templates**, **Distraction Cost Calculator**, **Context-Switch Penalty Meter**, Priority Matrix (`Q1–Q4`), Distraction Notepad, Daily Review.<br>**Deep:** Lock Protection (Reboot Resume, Clock Guard, Settings Guard, Split-Screen, In-App Browser), **Auto-DND**, **System Calendar Blocking**, **Smart Battery-Saver Shield**, **Break Glass Cooldown Vault**, **Auto-Tighten Through the Day**, **4-4-4-4 Box Breathing Pacer**, Parent Mode.<br>**Share:** Real scannable **Rule Sharing QR** (with camera import), **9:16 Achievement Wallpaper PDF**, Reclaimed Time Goal, Buddy Challenge. |
| **Analytics & Reports** (`Stats`) | Week / Month / Year trends · **Clean Phone Grade (`S–F`)** · Self-Control Ratio · Discipline Radar · 28-Day Velocity · **Task Execution Chart** (synced Focus Suite + Study Hub) · **365-Day Focus Heat-Map Calendar** (tap any day to inspect) · Intention Log Audit · Top-Used Apps Today · **Focus Duel QR** · Scannable **Focus Receipt** · **A4 Executive PDF & CSV Export** |
| **Notifications & Audio** (`Settings`) | Bundled custom tones (**System Default**, **Tuturu Chime**, **Deep Pulse**, **Summit Alert**) with dedicated Android 8+ `MAX`-importance channels, `PUBLIC` lock-screen visibility, `TEST` preview buttons, and a crisp pure-white contour **status-bar icon** (`notification-icon.png`) |
| **Focus Bank** (`Settings` + `Home`) | Optional rollover rewards: unused earned screen-time minutes roll over into a capped midnight **Focus Bank** (`+15m` 1-tap withdraw on Home), or expire cleanly in strict mode |

---

## Security & Cryptography

Peak treats device data and lock controls as security-critical:

- **Partner PIN (`v3` Format):** `16-byte` random salt + **1,000-round stretched SHA-256** (`v3:<salt>:<hash>`), verified via `constantTimeEquals()`. Rejects weak sequences (`0000`, `1111`, `1234`, `4321`, etc.). Backward-compatible with legacy `v2`/`v1` hashes.
- **Brute-Force Rate Limiting:** Enforced in `services/authGuard.ts` — **5 wrong PIN attempts trigger a 60-second lockout**; resets on valid PIN or biometric auth.
- **Instant Biometric Gate:** Both **Settings** and **Rules** automatically invoke the native Android/iOS biometric prompt on entry (no extra intermediate tap required).
- **Encrypted Backups (`v3` Encrypt-then-MAC):** `256-round` stretched KDF derives independent encryption and MAC keys (`v3:<salt>:<mac>:<ciphertext>`). Tampered or wrong-passphrase files are rejected **before** decryption runs.
- **Backup Integrity & XSS Defense:** Restored snapshots pass `validateSnapshot()` before touching SQLite; PDF report fields are sanitized through `escapeHtml()`.
- **Android IPC Hardening:**
  - `FocusLockWidgetActionReceiver` is **`android:exported="false"`** with package-scoped `PendingIntent` so external apps cannot spoof unlock broadcasts.
  - Both the **Homescreen Widget** and **Quick Settings Tile** refuse to unlock Quick Block while **Lockdown** is active.
  - `android:allowBackup="false"` prevents unauthorized cloud extraction of local databases.

---

## Performance Engineering

Every screen, animation, and storage path is tuned for low-latency mobile responsiveness:

- **Cold-Start & Navigation:** `lazy: true` + `freezeOnBlur: true` in `(tabs)/_layout.tsx` ensures only **Home** mounts on launch; lightweight GPU `fade` (`160ms`) transitions in `_layout.tsx`.
- **Deferred Stats Rendering:** `app/(tabs)/stats.tsx` paints Frame 1 immediately and defers the `364-day` heatmap grid, secondary charts, and synchronous `PackageManager`/`UsageStats` scans via `requestAnimationFrame` + `setTimeout(0)`.
- **Single-Path SVG QR Rendering:** `components/ui/QrMatrix.tsx` run-length encodes ISO/IEC 18004 QR matrices (Versions 1–10, up to 271 bytes) into **1 `<Path>` node** instead of 400–1,600 `<Rect>` elements.
- **Batched SQLite Transactions:** `services/database.ts` uses parameterized multi-row **`bulkInsert()`** chunks (50 rows/query) inside single transactions—drastically reducing async bridge round-trips.
- **Zero-Churn React Rendering:** `React.memo` on core primitives (`Card`, `Divider`, `Button`, `QrMatrix`, `BoxBreathingModal`, `BentoDock`, `BentoPageHero`, all charts), O(1) `Map`/`Set` lookups, `AppState`-cached native permission reads, and native-driver spring animations (`useNativeDriver: true`).
- **Battery-Aware Shield:** When **Smart Battery-Saver Shield** is enabled and discharging below your threshold (`15%`/`20%`/`30%`), optional background usage/calendar polling automatically throttles while core native app blocking stays **100% active**.
- **Release Optimization:** `expo-build-properties` enables **ProGuard/R8 minification** (`enableMinifyInReleaseBuilds`) and **resource shrinking** (`enableShrinkResourcesInReleaseBuilds`).

---

## Repository Structure

```text
.
├── app/
│   ├── (tabs)/
│   │   ├── _layout.tsx        # Lazy 5-tab navigator with memoized BentoDock
│   │   ├── index.tsx          # Home dashboard, quick lock, exam countdown, Duel QR
│   │   ├── block.tsx          # Apps/sites/keywords, categories, swipe budget, vault
│   │   ├── focus.tsx          # Focus timer, Lo-Fi sound studio, custom songs, tasks
│   │   ├── rules.tsx          # Profiles, schedules, automations, biometric/PIN gate
│   │   └── stats.tsx          # Deferred charts, 365-day heatmap, PDF/CSV export
│   ├── _layout.tsx            # Root stack & hydration/onboarding gate
│   ├── block-screen.tsx       # Block overlay screen with intention log
│   ├── guide.tsx              # Built-in searchable user guide
│   ├── onboarding.tsx         # First-launch setup flow
│   ├── planner.tsx            # Study Hub (Timetable, Tasks, Research, Progress)
│   ├── pro-hub.tsx            # Pro Suite (Work · Deep · Share)
│   ├── settings.tsx           # Theme, notification sounds, Focus Bank, PIN, backups
│   ├── sounds.tsx             # Fullscreen sound studio route
│   └── unlock-challenge.tsx   # Friction/QR/step unlock challenges
├── assets/
│   ├── images/                # Contour Peak icon, adaptive, splash, favicon, notif icon
│   └── sounds/                # Bundled Android notification chimes (.mp3)
├── components/ui/             # Monochrome Bento UI, charts, QR encoder, breathing modal
├── constants/                 # Theme tokens, catalog, offline app category classifier
├── context/                   # FocusLockContext (central state, timer, DND, rules sync)
├── modules/focuslock-blocker/ # Custom Kotlin native Android module
│   ├── src/index.ts           # Typed JS bridge wrapper
│   └── android/               # Accessibility, overlay, widget, tile, synth, receivers
├── services/                  # SQLite, notifications, soundEngine, PDF, exports, auth
├── types/                     # TypeScript domain models
└── utils/                     # v3 crypto (PIN + Encrypt-then-MAC), time helpers
```

---

## Quick Start

### Prerequisites
- **Node.js 20+** and **npm**
- **JDK 17** + **Android SDK** *(required only for local Android APK builds)*

### Install & Run Locally
```bash
npm install
npx expo start
```
- Press **`w`** to open the Web preview.
- Scan the QR code with Expo Go for quick UI review.

> **Important:** Native Android app blocking, Usage Stats, Accessibility Service, custom `.mp3` notification sounds, `MediaPlayer` song playback, biometrics, Homescreen Widget, and Quick Settings Tile **only execute inside a standalone Android APK / development build** (not Expo Go).

---

## Building the Android APK

### Option 1 — EAS Cloud Build
```bash
npx eas-cli@latest build -p android --profile preview
```

### Option 2 — Local Gradle Build (Free & Unlimited)
```powershell
npx expo prebuild --platform android
cd android
.\gradlew.bat assembleRelease
```
Output APK: `android\app\build\outputs\apk\release\app-release.apk`

### Option 3 — GitHub Actions CI (Free Tier Friendly)
You can build on `ubuntu-latest` (JDK 17 + Android SDK + `npx expo prebuild --platform android` + `./gradlew assembleRelease`) and download `app-release.apk` directly from the **Actions** tab without consuming EAS build minutes.

---

## Android Permission Matrix

Open **Settings → Protection Engine** after installing the APK:

| Permission | Required | Purpose |
| :--- | :---: | :--- |
| **Accessibility Service** | Yes | Detects blocked apps, Reels/Shorts sections, split-screen, and in-app browsers offline |
| **Display Over Other Apps** | Yes | Renders the block screen overlay and floating temp-unlock countdown pill |
| **Usage Access** | Yes | Enforces daily time limits and populates **Top-Used Apps Today** |
| **Notifications** | Yes | Delivers Pomodoro/Timer completion banners, custom tones, and top status-bar icon |
| **Battery Unrestricted** | Recommended | Prevents Samsung/Xiaomi/Vivo/OnePlus OEM task killers from stopping Peak |
| **Do Not Disturb Access** | Optional | Enables **Auto-DND** during active focus sessions (restores prior filter on exit) |
| **Calendar Read** | Optional | Auto-blocks distractions during busy calendar events |
| **Camera / Biometrics** | Optional | QR Duel & Rule scanning, and instant Fingerprint Lock for Settings & Rules |

---

## Verification & Quality Checks

```bash
npx tsc --noEmit     # Strict TypeScript compilation check
npx expo lint        # ESLint verification
npx expo-doctor      # Expo SDK 58 dependency & config diagnostics
```

---

## Troubleshooting

- **Custom notification sounds not playing:** Custom `.mp3` files are packaged into `android/app/src/main/res/raw/` at build time. Ensure you installed a **fresh APK** built after adding `assets/sounds/` and verify **Android Settings → Apps → Peak → Notifications**.
- **Notification icon missing in top bar:** Ensure the APK includes `assets/images/notification-icon.png` (configured under `expo-notifications.icon` in `app.json`).
- **Blocker stops after screen off:** Set **Battery → Unrestricted** and lock Peak in Android's **Recent Apps** screen (especially on MIUI/HyperOS, ColorOS, FunTouchOS, and OneUI).

---

## Privacy Statement

Peak operates **100% locally on your device**. No accounts, no third-party analytics, no remote servers, and no background network requests. Every rule, task, focus log, note, audio track, and encrypted backup remains solely under your control.

<div align="center">
  <sub>Built with Expo SDK 58 · React Native · Kotlin · SQLite</sub>
</div>
