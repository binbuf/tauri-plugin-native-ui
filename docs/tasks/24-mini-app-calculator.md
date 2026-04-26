---
status: pending
phase: mini-apps
depends-on: ["19", "20"]
implements:
  - ../design/15-mini-apps.md
  - ../design/10-components.md
---

# 24 — Calculator mini app

## Goal

Build `examples/mini-calculator-react`: a four-mode calculator (Standard, Scientific, Programmer, Currency) with full keyboard input, a calculation history panel, and clipboard integration via `tauri-plugin-clipboard-manager`. Opened as a new Tauri window from the kitchen-sink launcher.

## Steps

1. **Scaffold + deps**
   ```bash
   cd examples
   pnpm create tauri-app@latest mini-calculator-react --beta
   cd mini-calculator-react
   ```
   Third-party JS deps:
   ```json
   "@tauri-apps/plugin-clipboard-manager": "^2",
   "@tauri-apps/plugin-store": "^2",
   "@tauri-apps/plugin-window-state": "^2"
   ```
   Cargo deps:
   ```toml
   tauri-plugin-clipboard-manager = "2"
   tauri-plugin-store = "2"
   tauri-plugin-window-state = "2"
   ```

2. **`bootstrap({ chrome: 'custom' })`**
   Call `bootstrap({ chrome: 'custom' })` in `main.tsx`. Apply `chrome.applyBackdrop({ material: 'windowBackground' })` on macOS; DWM Mica on Windows.

3. **State machine**
   Model calculator state with `useReducer`:
   ```
   States: idle | entering-first | operator-pressed | entering-second | result | error
   Actions: digit | decimal | operator | equals | clear | sign-toggle | percent | backspace | function
   ```

4. **Modes**
   - **Standard:** 4×5 button grid. Basic arithmetic (+, −, ×, ÷), %, ±, decimal, backspace, C/CE.
   - **Scientific:** Two additional columns — trig (sin, cos, tan, sin⁻¹, cos⁻¹, tan⁻¹), log (log, ln, log₂), powers (x², xⁿ, √, ∛, 1/x, |x|), constants (π, e), factorial. Window grows to ~450×600.
   - **Programmer:** Bitwise ops (AND, OR, XOR, NOT, LSH, RSH). Hex/dec/oct/bin toggle row at top; all four bases display simultaneously. Decimal point disabled.
   - **Currency:** Two-field converter (from/to currency selectors + amount inputs). Exchange rates from a local JSON file bundled in app resources.

5. **Window resize on mode change**
   Call `getCurrentWebviewWindow().setSize(new LogicalSize(w, h))` when mode changes. Sizes: Standard=320×500, Scientific=450×600, Programmer=450×600, Currency=360×420.

6. **History**
   Store last 20 calculations in `tauri-plugin-store` as `{expression, result, ts}[]`. Display in a `<Sheet>` (slide-out from right). Clicking a history entry pastes the result into the display.

7. **Clipboard**
   "Copy" button and ⌘C / Ctrl+C: `writeText(displayValue)` via `tauri-plugin-clipboard-manager`. Show a transient "Copied!" label next to the display for 1.5s (auto-dismiss, inline — no toast).

8. **Keyboard input**
   `keydown` on `document`. Map: digits → digit; +/−/*/÷ → operator; Enter/= → equals; Escape → clear; Backspace → backspace; `.` → decimal; `%` → percent. Keyboard input highlights the corresponding button via `data-active` for 100ms.

9. **Menu schema**
   Apply the schema from [15-mini-apps.md](../design/15-mini-apps.md#calculator). View menu mode switches sync with the `<Toolbar>` segmented control.

10. **Window state**
    Configure `tauri-plugin-window-state` to save **position only**:
    ```rust
    tauri_plugin_window_state::Builder::new()
        .with_state_flags(StateFlags::POSITION)
        .build()
    ```
    Size is mode-determined; saving size would override mode-specific dimensions on relaunch.

## Acceptance criteria

- [ ] All four modes accessible via the `<Toolbar>` segmented control and View menu.
- [ ] Standard arithmetic: `2 + 2 = 4`, `10 ÷ 3 ≈ 3.333…`, chained operations correct.
- [ ] Scientific: `sin(π) ≈ 0`, `log(100) = 2`, `5! = 120`.
- [ ] Programmer: hex/dec/oct/bin all show the same value. `0xFF AND 0x0F = 0x0F`.
- [ ] Copy button writes display value to OS clipboard (verify by pasting in a text editor).
- [ ] History shows last 20 calculations and persists across restarts.
- [ ] Window is Mica-backed on Windows, vibrancy-backed on macOS.
- [ ] Keyboard input works for all arithmetic operations.
- [ ] Window position (but not size) is restored on relaunch.

## Out of scope

- Live currency exchange rates (bundled rates sufficient for demo).
- Arbitrary-precision arithmetic (standard JS `Number` is fine; BigDecimal is v1.x).
- Graphing or unit conversion modes.
