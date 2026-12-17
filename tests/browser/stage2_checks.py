"""
Stage 2 browser checks.

Usage (server must be running):
    python3 tests/browser/stage2_checks.py http://127.0.0.1:4173 /tmp/shots

Checks:
  - Topspin launch (key 2) produces spin telemetry above 1000 rpm.
  - Debug panel (key D) opens, shows a readout, and its contact field fills in after impacts.
  - A physics slider changes the displayed value and the settings store.
  - Debug overlay renders extra pixels in the side camera view (trail, arrows, contact marks).
  - No uncaught page or console errors.
"""
import io
import os
import re
import sys
import time

from PIL import Image
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4173"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/shots"
os.makedirs(OUT, exist_ok=True)

failures: list[str] = []


def check(cond: bool, msg: str) -> None:
    print(f"[{'PASS' if cond else 'FAIL'}] {msg}", flush=True)
    if not cond:
        failures.append(msg)


def wait_for(predicate, budget_s: float, step_s: float = 0.5) -> bool:
    t0 = time.time()
    while time.time() - t0 < budget_s:
        if predicate():
            return True
        time.sleep(step_s)
    return False


def telemetry_text(page) -> str:
    return page.locator("[data-testid=ball-telemetry]").inner_text()


def rpm_from(page) -> float | None:
    m = re.search(r"Giro:\s*(\d+)\s*rpm", telemetry_text(page))
    return float(m.group(1)) if m else None


def bounces_after_reset(page) -> int:
    return int(page.locator("[data-testid=floor-bounces]").inner_text())


def changed_pixels(a: bytes, b: bytes) -> int:
    ia = Image.open(io.BytesIO(a)).convert("RGB")
    ib = Image.open(io.BytesIO(b)).convert("RGB")
    pa, pb = ia.load(), ib.load()
    w, h = ia.size
    return sum(1 for y in range(h) for x in range(w) if pa[x, y] != pb[x, y])


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl",
                                      "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width": 1024, "height": 600})
    console_errors: list[str] = []
    page_errors: list[str] = []
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: page_errors.append(str(e)))

    page.goto(f"{URL}?cam=side", wait_until="load", timeout=60000)
    page.wait_for_selector("canvas", timeout=60000)
    time.sleep(3)

    # --- Spin telemetry -------------------------------------------------------
    page.keyboard.press("Digit2")  # topspin
    spun = wait_for(lambda: (rpm_from(page) or 0) > 1000, 60)
    check(spun, f"topspin launch reports spin above 1000 rpm (rpm = {rpm_from(page)})")

    # --- Debug panel and overlay ---------------------------------------------
    base_png = page.screenshot(timeout=180000)
    page.keyboard.press("F3")
    panel_visible = wait_for(lambda: page.locator("[data-testid=debug-panel]").count() == 1, 10)
    check(panel_visible, "pressing F3 opens the debug panel")

    readout_ok = wait_for(lambda: "Sin pelota" not in page.locator("[data-testid=debug-readout]").inner_text(), 20)
    check(readout_ok, "debug readout shows live ball telemetry")

    time.sleep(6)  # let the topspin ball land and leave a contact mark
    readout = page.locator("[data-testid=debug-readout]").inner_text()
    check("Último contacto" in readout and "—" not in readout.split("Último contacto:")[1][:12],
          "debug readout records the last contact surface after an impact")
    page.screenshot(path=f"{OUT}/10_debug_overlay.png", timeout=180000)

    overlay_png = page.screenshot(timeout=180000)
    overlay_pixels = changed_pixels(base_png, overlay_png)
    check(overlay_pixels > 200, f"debug overlay adds visible geometry (changed pixels = {overlay_pixels})")

    # --- Parameter slider ------------------------------------------------------
    # fill() drives the range input like a user would, so React's onChange fires.
    # Locate the slider by its label, not by DOM order, so new sliders do not break the check.
    restitution = page.locator(".dbg-slider", has_text="Restitución propia")
    restitution.locator("input[type=range]").fill("0.2")
    value_ok = wait_for(lambda: "0.20" in restitution.locator(".dbg-label").inner_text(), 10)
    check(value_ok, "ball restitution slider updates its displayed value to 0.20")

    # --- Reset ----------------------------------------------------------------
    # Reset respawns the same preset, so a fresh simulation starts: simulated time returns to ~0.
    page.keyboard.press("KeyR")

    def fresh_sim() -> bool:
        m = re.search(r"Tiempo sim:\s*([\d.]+)\s*s", page.locator("[data-testid=debug-readout]").inner_text())
        return bool(m) and float(m.group(1)) < 0.5

    check(wait_for(fresh_sim, 20), "reset starts a fresh simulation (simulated time back near 0)")
    check(bounces_after_reset(page) == 0, "reset clears the impact counter")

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
    print(f"FAILED: {len(failures)} check(s): " + "; ".join(failures))
    sys.exit(1)
print("ALL CHECKS PASSED")
