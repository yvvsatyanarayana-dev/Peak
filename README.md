<div align="center">

<img src="./assets/images/icon.png" width="108" height="108" alt="Peak" />

# PEAK

**Offline-First Android Focus Engine, Cognitive Operating System & OS-Level Blocker**

*Zero cloud. Zero telemetry. Zero subscriptions. Hardware-grade attention engineering.*

[![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-09090B?style=flat-square&logo=expo&logoColor=white)](https://expo.dev)
[![React Native 0.88](https://img.shields.io/badge/React%20Native-0.88.2-09090B?style=flat-square&logo=react&logoColor=white)](https://reactnative.dev)
[![Reanimated 4](https://img.shields.io/badge/Reanimated-4.7-18181B?style=flat-square)](https://docs.swmansion.com/react-native-reanimated/)
[![TypeScript 6](https://img.shields.io/badge/TypeScript-6.0-18181B?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Kotlin Android](https://img.shields.io/badge/Android%20Engine-Kotlin-27272A?style=flat-square&logo=kotlin&logoColor=white)](https://kotlinlang.org)
[![SQLite WAL](https://img.shields.io/badge/SQLite-WAL%20Offline-000000?style=flat-square&logo=sqlite&logoColor=white)](https://www.sqlite.org)

[System Architecture](#-system-architecture) • [Enforcement Pipeline](#-android-os-enforcement-pipeline) • [Cognitive & Spatial Systems](#-cognitive--spatial-subsystems) • [Threat Model](#-security--anti-bypass-threat-model) • [SQLite Schema](#-sqlite-storage-schema) • [Performance](#-performance-engineering) • [Build & CI](#-build--release-pipeline)

</div>

---

## Executive Summary

**Peak** (`com.peak.offline`) is a local-first Android productivity and distraction-interception operating system built with **React Native (Expo SDK 58)**, **Reanimated 4**, **SQLite (WAL mode)**, and a custom **Kotlin native engine** (`modules/peak-blocker/`).

Unlike wrapper apps that only display a countdown in JavaScript, Peak pushes policy enforcement down to the Android OS layer via `AccessibilityService`, `UsageStatsManager`, `WindowManager` overlays, `NotificationListenerService`, `BluetoothLeAdvertiser/Scanner`, `DeviceAdminReceiver`, and `TileService` — ensuring rules stay active when the app is closed, backgrounded, or after a device reboot.

---

## System Architecture

```mermaid
flowchart TB
    subgraph UI["Presentation & UI Thread (Expo Router + Reanimated 4)"]
        Dock["5-Tab BentoDock (Home · Block · Focus · Rules · Stats)"]
        Hero["PeakHeroCard · BentoPageHero · RegistrationCorners"]
        Bio["HolographicFocusField (60fps Worklets + Accelerometer)"]
        Replay["HolographicReplayCard (4D Scrubber + Counterfactuals)"]
        AI["AdversarialArenaCard (Peak AI Cognitive Sparring)"]
        DSL["FocusCompilerCard (5-Stage NL → IR/TLA+ Pipeline)"]
        Sheets["SwipeSheet & SwipeableRow (JSI SharedValue / Native Driver)"]
    end

    subgraph Core["Application State & Local Services"]
        Ctx["PeakContext (Timer · Rollover · Auto-DND · Rule Sync)"]
        DB["SQLite Client (WAL · 11 Indexed Tables · 50-Row Batches)"]
        Crypto["v3 Crypto (1000-Round SHA-256 PIN · Encrypt-then-MAC)"]
        Audio["SoundEngine (Lo-Fi Rhodes Synth + Custom MediaPlayer)"]
        PDF["A4 Executive PDF · 9:16 Poster · Single-Path SVG QR"]
    end

    subgraph Native["Native Android Kernel Bridge (modules/peak-blocker)"]
        Bridge["PeakBlockerModule (Expo Modules API)"]
        Engine["PeakRuleEngine (15s Usage Cache · Wind-Down · Quota Watchdog)"]
        Acc["PeakAccessibilityService (App · Reels · URL · Split-Screen · Clock Guard)"]
        Overlay["PeakOverlayManager (Bento Study Pill · Block Veil · Temp Countdown)"]
        Mesh["PeakBleRooms (BLE Mesh · SHA-256 Commitments · 30m Ghosts)"]
        OS["5 Bento Widgets · QS Tile · Boot & PackageAdded Receivers · Live Wallpaper"]
    end

    Dock --> Ctx
    Hero --> Ctx
    Bio --> Ctx
    Replay --> DB
    AI --> DB
    DSL -->|"Hot-Deploy Rules"| Ctx
    Sheets --> Ctx
    Ctx --> DB
    Ctx --> Audio
    Ctx -->|"syncRules() JSON"| Bridge
    Audio --> OS
    Bridge --> Engine
    Engine --> Acc
    Acc --> Overlay
    Engine --> OS
    Dock --> Mesh
    Core --> Crypto
    Core --> PDF
```

---

## Android OS Enforcement Pipeline

Every window switch, scroll gesture, and time change on Android passes through a deterministic native evaluation pipeline:

```mermaid
sequenceDiagram
    participant OS as Android Window / Package
    participant Acc as PeakAccessibilityService
    participant Eng as PeakRuleEngine
    participant Ovl as PeakOverlayManager

    OS->>Acc: AccessibilityEvent (Window / Scroll)
    Acc->>Eng: Clock Guard Check (wallDelta vs elapsedRealtime)
    alt Clock Tamper or Date/Time Settings While Armed
        Acc->>OS: GLOBAL_ACTION_BACK
        Acc->>Ovl: Show "Date & Time Locked" Shield
    end
    Acc->>Eng: evaluateApp(pkg) [Allow-Only · 24h New App · Wind-Down · Limits]
    alt App Blocked or Quota Reached
        Acc->>OS: GLOBAL_ACTION_HOME
        Acc->>Ovl: Render Full Block Screen / Dim Veil
    else App Allowed & Session Active
        Acc->>Acc: Check Reels/Shorts · Explore · In-App WebView · Split-Screen
        Acc->>Eng: Schedule Exact-Millisecond Limit Watchdog
        Acc->>Ovl: Update Floating Study Pill (Respects HIDE Dismissal)
    end
```

---

## Cognitive & Spatial Subsystems

### 1. Peak AI · Cognitive Sparring (`utils/adversarialArena.ts`, `components/ui/AdversarialArenaCard.tsx`)
- **On-Device Online REINFORCE:** Learns which distraction vectors you succumb to (`clickbait_research`, `social_fomo`, `phantom_badge`, `switch_bait`) and updates policy probabilities (`w += lr * reward`) in real time.
- **Time-of-Day & Recency Contextual Bandit:** Ranks distraction targets from `db.blockEvents` weighted by ±1h time-of-day proximity and recency, injecting your active session label and `semanticSubjectKeywords`.
- **Persistent SQLite Replay Buffer:** Stores up to `5,000` sparring experiences in `arena_events`, hydrating learned weights, win/loss record, average reaction latency, and Curriculum Level (`LV 1–5`) across app restarts.

### 2. 5-Stage Neural-Symbolic Focus Compiler (`utils/focusCompiler.ts`, `components/ui/FocusCompilerCard.tsx`)
1. **Stage 1 — Multi-Clause `NL → AST`:** Parses compound policies (multiple weekday/weekend windows, app categories, semantic exceptions, switch-loop triggers, weekly tapers, calendar sync).
2. **Stage 2 — Temporal Type Checker:** Validates `0 ≤ start < end ≤ 1440` and detects **same-day-scope overlapping windows**.
3. **Stage 3 — SMT Invariant Prover:** Verifies `TemporalSoundness`, `NoContradiction`, `DeadlockFreedom`, and `TerminationGuaranteed`.
4. **Stage 4 — Multi-Target Codegen:** Emits deterministic `FocusPolicy$UserGenerated_<hash>` **Kotlin `FocusPolicySpec` IR** and a formal **TLA+ Specification** (`---- MODULE PeakFocusPolicy ----`).
5. **Stage 5 — Hot-Deploy:** Applies compiled schedules, app limits, `semanticSubjectKeywords`, `appSwitchLoopBreakerEnabled`, and `calendarBlockingEnabled` straight into `PeakRuleEngine`.

### 3. 4D Holographic Focus Replay (`utils/holographicReplay.ts`, `components/ui/HolographicReplayCard.tsx`)
- **Spacetime Reconstruction:** Synthesizes 24-frame 4D streams (`flowDepth`, `entropy`, `hrBpm`, `tiltX`, `tiltY`, `eventKind`) from real `SessionRecord`s, `BlockEvent`s, and `EnergyLogRecord`s, persisted in SQLite `holographic_sessions`.
- **3D Wireframe Viewport & Scrubber:** Interactive waveform scrubber with crimson trigger markers, `1×`/`2×` playback, and **Counterfactual `WHAT-IF` Branching** projecting `+Xm` flow gain if urges had been resisted.

### 4. Holographic Focus Field (`components/ui/HolographicFocusField.tsx`)
- **60fps Reanimated 4 + `expo-sensors` Fusion:** Streams `Accelerometer` tilt into `useSharedValue` (`tiltX`, `tiltY`) for multi-plane 3D parallax.
- **Bio-Paced Aura & Entropy Collapse:** Supports `5-5 COHERENT`, `4-4 BOX`, and `4-7-8 DEEP` breathing cadences, BPM cardiac pulse glow, **Entropy Collapse** when paused, and **Full-Screen Immersive OLED Mode**.

### 5. Distributed Focus Mesh (`PeakBleRooms.kt`, `components/ui/CoWorkingPresenceBar.tsx`)
- **Cryptographic BLE Commitments:** Broadcasts compact SHA-256 commitments over `roomCode | focusing | remainingMin | strict` and verifies incoming peers locally.
- **Quorum & Focus Ghosts:** Tracks `QUORUM X/3` (`DEEP WORK ZONE` at 3+ verified nodes), displays `ZK >=45M PROVED` once a session passes 45m, retains 30-minute **Focus Ghost** silhouettes, and enforces `BREAK-GLASS: 2-OF-3 PEER QUORUM` indicators.

---

## Android Widgets & OS HUD

| Surface | File | Capabilities |
| :--- | :--- | :--- |
| **00 / Peak Shield** | `peak_widget_layout.xml` | Status dot, live remaining shield minutes, `LOCK 30M` / `UNLOCK` / `LOCKED`, focus/streak/blocked summary, goal `%` chip, progress bar |
| **01 / Peak Quick Lock** | `peak_widget_quicklock.xml` | `25M` / `45M` / `90M` presets; refuses shortening an active longer lock or bypassing Lockdown |
| **02 / Peak Streak** | `peak_widget_streak.xml` | Streak counter, `%` completion badge, daily goal progress bar |
| **03 / Peak Stats** | `peak_widget_stats.xml` | 1×3 ruled Bento telemetry (`FOCUS`, `STREAK`, `BLOCKED`) + goal progress bar |
| **04 / Peak Intent** | `peak_widget_intent.xml` | Top 1 Win intention display + live shield status |
| **Quick Settings Tile** | `PeakQuickTileService` | One-tap shade toggle (`Peak · <rem>m`), refuses unlock during Lockdown |
| **Floating Study Pill** | `PeakOverlayManager.kt` | `14dp` Bento squircle (`clipToOutline = true`), live `%` chip, `2dp` inset progress bar, session-persistent `HIDE` |

---

## Security & Anti-Bypass Threat Model

| Attack / Bypass Vector | Enforced Defense | Source |
| :--- | :--- | :--- |
| **External Intent Spoofing** | `PeakWidgetActionReceiver` is `android:exported="false"` with package-scoped `PendingIntent`s | `AndroidManifest.xml`, `PeakReceivers.kt` |
| **Shortening Active Quick Block via Widget** | `ACTION_LOCK_DURATION` refuses to overwrite a longer active Quick Block or Lockdown | `PeakReceivers.kt` |
| **Whitelisting / Loosening Limits Mid-Block** | `Block` tab blocks whitelisting, deleting, disabling, or raising limits while `activeBlockReason` or `isItemQuotaLocked` holds | `app/(tabs)/block.tsx` |
| **Disabling 24h Delay / Categories Mid-Shield** | Commitment Matrix (`Rules`), `Allow-Only`, `24h Auto-Block`, and `Auto-Block Categories` cannot be turned off while a shield is active | `app/(tabs)/rules.tsx`, `app/(tabs)/block.tsx` |
| **System Clock Rollback Tampering** | `Clock Guard` compares `System.currentTimeMillis()` vs `SystemClock.elapsedRealtime()` and locks Date & Time settings while armed | `PeakAccessibilityService.kt` |
| **PIN Brute Force & Backup Tampering** | `v3` 1000-round SHA-256 PIN (5-attempt / 60s lockout) + `v3` Encrypt-then-MAC backups validated before write | `utils/crypto.ts`, `services/authGuard.ts` |

---

## SQLite Storage Schema

Initialized in `services/sqliteClient.ts` with `PRAGMA journal_mode = WAL`, `PRAGMA synchronous = NORMAL`, and `PRAGMA temp_store = MEMORY`:

- Core State: `kv_store`, `settings`, `streak`
- Rule Engine & Tasks: `blocked_items`, `profiles`, `schedules`, `tasks`
- Telemetry & Logs: `sessions` (indexed by `start_time`), `block_events` (indexed by `timestamp`)
- Advanced Subsystems:
  - `holographic_sessions` (`id`, `date`, `flow_score`, `trigger_type`, `compressed_blob`, `metadata_json`) with `idx_holo_date`, `idx_holo_flow`
  - `arena_events` (`id`, `timestamp`, `difficulty`, `target_app`, `trigger_type`, `outcome`, `reward`, `reaction_ms`) with `idx_arena_ts`

---

## Performance Engineering

- **UI-Thread Gestures:** `SwipeSheet` uses Reanimated 4 `SharedValue` + dedicated handle `PanResponder` (`3dp` capture threshold, `renderToHardwareTextureAndroid`, `hardwareAccelerated` modals); `SwipeableRow` uses `useNativeDriver`.
- **Minute-Bucketed Computations:** `nowMinBucket = Math.floor(nowMs / 60_000)` eliminates per-second `Date`/array recomputations in `Home`, `Block`, `Stats`, `Planner`, `BentoDock`, `TimeLeftCard`, and `ZenStandbyModal`.
- **Deferred Mounting & Clipping:** `lazy: true` + `freezeOnBlur: true` in `(tabs)/_layout.tsx`, `belowFoldReady` (`requestAnimationFrame`) 1-frame deferral in `Home`, `Focus`, and `Rules`, and `removeClippedSubviews={Platform.OS === 'android'}` across all 10 scrollable screens.
- **Single-Path QR & Release Shrinking:** `QrMatrix.tsx` encodes ISO/IEC 18004 QR matrices into **1 `<Path>`**; ProGuard/R8 minification and resource shrinking are enabled in release builds.

---

## Build & Release Pipeline

### Local Development
```bash
npm install
npx expo start
```

### Verification Suite
```bash
npx tsc --noEmit     # Strict TypeScript check
npx expo lint        # ESLint verification
npx expo-doctor      # Expo SDK 58 diagnostics (20/20 checks)
```

### Android Release APK
- **GitHub Actions CI:** Pushing to `main` runs `.github/workflows/build-android-apk.yml` (`expo prebuild --platform android --clean` + `./gradlew assembleRelease`) and publishes `Peak-v<version>.apk`.
- **Local Gradle:**
  ```powershell
  npx expo prebuild --platform android
  cd android
  .\gradlew.bat assembleRelease
  ```

---

<div align="center">
  <sub>Peak (`com.peak.offline`) · 100% Offline · Expo SDK 58 · React Native 0.88 · Reanimated 4 · Kotlin · SQLite</sub>
</div>
