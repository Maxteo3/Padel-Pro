"""
Stage 3 browser checks.

Usage (server must be running):
    python3 tests/browser/stage3_checks.py http://127.0.0.1:4173 /tmp/shots keyboard
    python3 tests/browser/stage3_checks.py http://127.0.0.1:4173 /tmp/shots gamepad

Software rendering runs at a low frame rate, so every check waits on observed state
with a time budget instead of sleeping for fixed durations.

Checks, keyboard part:
  - The controlled player is visible in the telemetry at launch, standing in ready stance.
  - Holding D moves the player toward +x. Holding W moves it toward the net (+z).
  - The animation state changes to a locomotion state while moving.
  - Releasing the keys returns the player to a stationary state.
  - F jumps: the player leaves the ground and touches down again.

Checks, gamepad part (Gamepad API mocked before the page loads):
  - Left stick right moves the player toward +x, and the HUD reports the gamepad source.
  - Button 0 (A) jumps.

Both parts: no uncaught page errors and no console errors.
"""
import os
import re
import sys
import time

from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4173"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/shots"
PART = sys.argv[3] if len(sys.argv) > 3 else "keyboard"
os.makedirs(OUT, exist_ok=True)

failures: list[str] = []

LOCOMOTION = {"caminando", "corriendo", "sprint"}

# Mocked Gamepad API. A single connected pad whose state the test changes through window.__pad.
GAMEPAD_MOCK = """
window.__pad = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), connected: true, id: 'mock-pad', index: 0 };
Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [window.__pad] });
"""


def check(cond: bool, msg: str) -> None:
    print(f"[{'PASS' if cond else 'FAIL'}] {msg}", flush=True)
    if not cond:
        failures.append(msg)


def wait_for(predicate, budget_s: float, step_s: float = 0.25) -> bool:
    t0 = time.time()
    while time.time() - t0 < budget_s:
        if predicate():
            return True
        time.sleep(step_s)
    return False


def player(page) -> dict | None:
    text = page.locator("[data-testid=player-telemetry]").inner_text()
    m = re.search(r"Jugador \(m\):\s*(-?\d+\.\d+),\s*(-?\d+\.\d+)", text)
    if not m:
        return None
    state = page.locator("[data-testid=player-state]").inner_text() if page.locator("[data-testid=player-state]").count() else ""
    speed = re.search(r"Velocidad:\s*(\d+\.\d+)", text)
    source = re.search(r"Entrada:\s*(\S+)", text)
    return {
        "x": float(m.group(1)),
        "z": float(m.group(2)),
        "state": state,
        "speed": float(speed.group(1)) if speed else 0.0,
        "source": source.group(1) if source else "",
    }


def run_keyboard(page) -> None:
    check(wait_for(lambda: player(page) is not None, 90), "controlled player appears in the HUD at launch")
    start = player(page)
    if start is None:
        return
    check(start["state"] in {"posición lista", "quieto"}, f"player starts in ready stance (state = {start['state']!r})")

    # Move right. The budget is generous because software rendering is slow.
    x0 = start["x"]
    page.keyboard.down("KeyD")
    seen_states: set[str] = set()

    def moved_right() -> bool:
        p = player(page)
        if p:
            seen_states.add(p["state"])
        return p is not None and p["x"] > x0 + 1.0

    moved = wait_for(moved_right, 120)
    page.keyboard.up("KeyD")
    end = player(page)
    check(moved, f"holding D moves the player toward +x (x {x0:.2f} -> {end['x'] if end else float('nan'):.2f})")
    check(bool(seen_states & LOCOMOTION), f"animation enters a locomotion state while moving (saw {sorted(seen_states)})")
    page.screenshot(path=f"{OUT}/20_player_moving.png", timeout=180000)

    # Move toward the net.
    z0 = end["z"] if end else start["z"]
    page.keyboard.down("KeyW")
    moved_forward = wait_for(lambda: (player(page) or {}).get("z", z0) > z0 + 1.0, 120)
    page.keyboard.up("KeyW")
    end2 = player(page)
    check(moved_forward, f"holding W moves the player toward the net (+z) (z {z0:.2f} -> {end2['z'] if end2 else float('nan'):.2f})")

    # Stop and check the state settles.
    settled = wait_for(lambda: (player(page) or {}).get("state", "") in {"posición lista", "quieto"}, 60)
    check(settled, "releasing the keys returns the player to a stationary state")

    # Jump with F. Observe the state change to salto, then back to a grounded state.
    page.keyboard.press("KeyF")
    jumped = wait_for(lambda: (player(page) or {}).get("state", "") in {"salto", "aterrizaje"}, 40, 0.1)
    check(jumped, "pressing F enters the jump state")
    landed = wait_for(lambda: (player(page) or {}).get("state", "") in {"posición lista", "recuperación", "quieto"}, 60)
    check(landed, "the player lands and recovers to a grounded state")

    # Bounds: the player must never leave the court. Check the last readings are inside the limits.
    final = player(page)
    if final:
        check(-4.66 <= final["x"] <= 4.66 and -9.66 <= final["z"] <= -0.49,
              f"player stays inside the playable half (x={final['x']:.2f}, z={final['z']:.2f})")


def run_gamepad(page) -> None:
    check(wait_for(lambda: player(page) is not None, 90), "controlled player appears in the HUD at launch")
    start = player(page)
    if start is None:
        return
    x0 = start["x"]
    page.evaluate("window.__pad.axes[0] = 1")
    moved = wait_for(lambda: (player(page) or {}).get("x", x0) > x0 + 1.0, 120)
    source_ok = wait_for(lambda: (player(page) or {}).get("source", "") in {"gamepad", "both"}, 20)
    page.evaluate("window.__pad.axes[0] = 0")
    end = player(page)
    check(moved, f"left stick right moves the player toward +x (x {x0:.2f} -> {end['x'] if end else float('nan'):.2f})")
    check(source_ok, f"HUD reports the gamepad as the input source (source = {end['source'] if end else '?'})")

    # Button 0 (A) jumps. Hold it until the jump is seen, as a player would. A tap shorter
    # than one frame cannot be sampled at this frame rate. The edge is still consumed once.
    page.evaluate("window.__pad.buttons[0].pressed = true")
    jumped = wait_for(lambda: (player(page) or {}).get("state", "") in {"salto", "aterrizaje", "recuperación"}, 60, 0.1)
    page.evaluate("window.__pad.buttons[0].pressed = false")
    check(jumped, "button A on the mock pad triggers a jump")


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl",
                                      "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width": 1024, "height": 600})
    if PART == "gamepad":
        page.add_init_script(GAMEPAD_MOCK)
    console_errors: list[str] = []
    page_errors: list[str] = []
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: page_errors.append(str(e)))

    page.goto(URL, wait_until="load", timeout=60000)
    page.wait_for_selector("canvas", timeout=60000)
    time.sleep(2)

    if PART == "gamepad":
        run_gamepad(page)
    else:
        run_keyboard(page)

    page.screenshot(path=f"{OUT}/21_final_{PART}.png", timeout=180000)
    browser.close()

relevant_errors = [e for e in console_errors if "React DevTools" not in e]
check(not page_errors, f"no uncaught page errors ({len(page_errors)})")
for e in page_errors[:5]:
    print("      page error:", e[:300])
check(not relevant_errors, f"no console errors ({len(relevant_errors)})")
for e in relevant_errors[:5]:
    print("      console error:", e[:300])

print()
if failures:
    print(f"FAILED ({PART}): {len(failures)} check(s): " + "; ".join(failures))
    sys.exit(1)
print(f"ALL CHECKS PASSED ({PART})")
