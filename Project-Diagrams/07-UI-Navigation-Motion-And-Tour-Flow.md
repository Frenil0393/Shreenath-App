# 07 — UI Navigation, Dialog Transitions, Smooth Scroll & Guided Tour

Architecture of adaptive Desktop & Android navigation (`App.tsx`), smooth frame-ready modal opening, trackpad + mouse wheel scrolling (`useDesktopSmoothScroll.ts`), synchronized overlay state (`useSyncedOverlay.ts`), expandable accordions (`SmoothAccordion.tsx`), and interactive Gujarati Live Tour (`LiveTourOverlay.tsx`).

---

## 1. Adaptive Multi-Device Navigation Flow

```text
App.tsx Root ──► useDesktopLayout()
   ├── Desktop (>= 1024px / Electron)
   │     ├── Top Tabs (Alt + 1..6): Dashboard | Records | Messages | Pending | Branch Ledger | OpenWA
   │     ├── Resizable Left Category Sidebar (Ctrl + B) + Local PDF Preview
   │     └── Split Due / Sent Notifications + F1 Gujarati Help Guide
   │
   └── Mobile (< 1024px / Capacitor)
         ├── Compact Top Header + Right Drawer Menu
         ├── Bottom Category Bar + Floating Search + (+) Add
         └── Long-Press Quick Record Peek + Swipe-Down Sheets
```

```mermaid
flowchart TD
    AppRoot["App.tsx Container"] --> ModeCheck{"useDesktopLayout() >= 1024px or Electron?"}
    ModeCheck -->|Yes| DesktopGroup
    ModeCheck -->|No| MobileGroup

    subgraph DesktopGroup["Desktop Navigation Shell"]
        HeaderNav["Top Bar (Dashboard, Records, Messages, Pending, Ledger, OpenWA)"]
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

## 2. Smooth Dialog Opening & Unsaved-Changes Protection

```mermaid
flowchart TD
    Trigger["User Opens Popup, Payment Form, Trash Modal, or Sheet"] --> MountFrame0["Mount Dialog Surface Ready for Layout"]
    MountFrame0 --> ColdCheck{"Initial Cold Open (progress < 0.02)?"}
    ColdCheck -->|Yes| DeferRAF["scheduleAfterColdFrame(): Wait 2 rAF Ticks for Layout & Focus"]
    ColdCheck -->|No - Quick Reopen or Closing| ImmediateStart["Start Transition Immediately"]
    DeferRAF --> RunAnim["Animate Backdrop Opacity and Sheet Position Smoothly"]
    ImmediateStart --> RunAnim

    PointerPan["Pointer Swipe / Drag Offset"] --> ScrimMath["Scale Backdrop Opacity Proportional to Drag Distance"]
    RunAnim --> ScrimMath
    ScrimMath --> DragRelease{"Drag Released?"}
    DragRelease -->|Past Dismiss Threshold & Safe| DismissClose["Finish Exit Cleanly"]
    DragRelease -->|Cancelled or Unsaved Changes Prompt Active| SnapBack["Confirm Discard or Return Cleanly to Open State"]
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
        Tour->>Tour: Smoothly Animate Spotlight & Position Tooltip Without Hiding Target
        User->>Tour: Next / Previous / Keyboard Arrows
    end
    Tour-->>User: Restore Prior Page Cleanly
```

> [!NOTE]
> `ModalBackdrop` and `MobileDialog` lock background scrolling when open, honor `prefers-reduced-motion`, and prompt before discarding unsaved form changes.
