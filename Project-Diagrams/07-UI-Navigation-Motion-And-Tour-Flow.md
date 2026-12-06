# 07 — UI Navigation, 120Hz Motion, Smooth Scroll & Guided Tour

Architecture of adaptive Desktop & Android navigation (`App.tsx`), **zero-jitter Frame-0 opening**, unified trackpad + mouse wheel physics (`useDesktopSmoothScroll.ts`), compositor-locked **`6px` frosted blur + drag-to-dismiss + SmoothAccordion physics** (`src/utils/motion.ts`, `src/hooks/useSyncedOverlay.ts`), and interactive Gujarati Live Tour (`LiveTourOverlay.tsx`).

---

## 1. Adaptive Multi-Device Navigation Flow

```text
App.tsx Root ──► useDesktopLayout()
   ├── Desktop (>= 1024px / Electron)
   │     ├── Top Tabs (Alt + 1..5): Dashboard | Records | Messages | Pending | OpenWA
   │     ├── Resizable Left Category Sidebar (Ctrl + B)
   │     └── Split Due / Sent Notifications + F1 Help Guide
   │
   └── Mobile (< 1024px / Capacitor)
         ├── Compact Top Header + Right Drawer Menu
         ├── Bottom Category Bar + Floating Search + (+) Add
         └── Long-Press Quick Record Peek + Swipe-Down Popups
```

```mermaid
flowchart TD
    AppRoot["App.tsx Container"] --> ModeCheck{"useDesktopLayout() >= 1024px or Electron?"}
    ModeCheck -->|Yes| DesktopGroup
    ModeCheck -->|No| MobileGroup

    subgraph DesktopGroup["Desktop Navigation Shell"]
        HeaderNav["Top Bar (Dashboard, Records, Messages, Pending, OpenWA)"]
        LeftBar["Collapsible Left Category Sidebar (Ctrl+B)"]
        DeskNotif["Notifications Split View (Due vs Sent)"]
    end

    subgraph MobileGroup["Android / Mobile Shell"]
        MobBar["Compact Top Bar (Notifications & Drawer Button)"]
        BottomBar["Bottom Category Tabs + Search + (+) FAB"]
        RightDrawer["Right-Edge Swipeable Drawer (MobileNavigation)"]
    end
```

---

## 2. Zero-Jitter Frame-Ready Opening & 120Hz `6px` Frosted Blur Pipeline

```mermaid
flowchart TD
    Trigger["User Opens Popup, New Record Form, or Sheet"] --> MountFrame0["Mount Dialog / Form at opacity = 0 with Fixed GPU blur(6px) Scrim"]
    MountFrame0 --> ColdCheck{"Cold Initial Open (progress < 0.02)?"}
    ColdCheck -->|Yes| DeferRAF["scheduleAfterColdFrame(): Wait 2 rAF Ticks for Layout, Focus & Layer Promotion"]
    ColdCheck -->|No - Mid-Exit Reopen or Closing| ImmediateStart["Start Spring / Ease Immediately"]
    DeferRAF --> RunSpring["Animate Shared MotionValue Progress (0 <-> 1) at Native 60Hz/120Hz"]
    ImmediateStart --> RunSpring

    PointerPan["Live Pointer Drag Offset"] --> ScrimMath["Scrim Opacity = progress * clamp(1 - delta / dismissRange)"]
    RunSpring --> ScrimMath
    ScrimMath --> DragRelease{"Drag Released?"}
    DragRelease -->|shouldDismissDrag Passes| DismissClose["Velocity Handoff -> Smooth Exit"]
    DragRelease -->|Cancelled or Unsaved Guard Active| SnapBack["appleDragSnapSpring -> Snap Smoothly Back to Open"]
```

---

## 3. Guided Live Tour & Help System

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Guide as TutorialModal / MobileGuide
    participant Tour as LiveTourOverlay.tsx
    participant DOM as Active UI Target

    User->>Guide: Open Guide (Settings or F1 on Desktop)
    User->>Guide: Start Interactive Tour
    Guide-->>Tour: Load Gujarati Steps (desktopTour.ts / mobileTour.ts)
    loop Each Step
        Tour->>Tour: Switch Page Safely If Required
        Tour->>DOM: Measure Bounding Box via ResizeObserver + Window Resize
        Tour->>Tour: Drive Critically Damped rAF Spotlight Over 6px Blur
        User->>Tour: Next / Previous / Keyboard Arrows
    end
    Tour-->>User: Restore Prior Page Cleanly
```

> [!NOTE]
> Keeping `backdrop-filter: blur(6px)` fixed on the GPU-promoted scrim while driving `opacity` (`0 <-> 1`) cleanly on the compositor prevents Skia per-frame filter recompilation and maintains **< 4ms frames** on 120Hz phones and high-refresh monitors.
