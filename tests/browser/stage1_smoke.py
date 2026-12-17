"""
Stage 1 browser smoke test.

Requires a running server (dev or preview). Usage:
    python3 tests/browser/stage1_smoke.py http://127.0.0.1:4173 /tmp/shots

Checks:
  - App mounts; WebGL canvas renders at size.
  - No uncaught page errors and no console errors.
  - Serve: ball appears, moves between samples, and bounces on the floor.
  - Drop: ball released above the centre bounces on the floor.
  - Reset (button and R key) clears the bounce counter.

Software WebGL is slow, so waits are polling loops with bounded budgets rather
than fixed sleeps. Physics advances with frame time, so polling is required.
"""
import os
import re
import sys
import time

from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4173"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/shots"
os.makedirs(OUT, exist_ok=True)

failures: list[str] = []


def check(cond: bool, msg: str) -> None:
    print(f"[{'PASS' if cond else 'FAIL'}] {msg}", flush=True)
    if not cond:
        failures.append(msg)


def bounces(page) -> int:
    return int(page.locator("[data-testid=floor-bounces]").inner_text())


def telemetry(page):
    """Returns (x, y, z, speed) from the telemetry row, or None if no ball."""
    text = page.locator("[data-testid=ball-telemetry]").inner_text()
    if "sin pelota" in text:
        return None
    nums = [float(n) for n in re.findall(r"-?\d+\.\d+", text)]
    return tuple(nums[:4]) if len(nums) >= 4 else None


def wait_for(predicate, budget_s: float, step_s: float = 0.5) -> bool:
    t0 = time.time()
    while time.time() - t0 < budget_s:
        if predicate():
            return True
        time.sleep(step_s)
    return False


with sync_playwright() as p:
    browser = p.chromium.launch(
        args=[
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--enable-webgl",
            "--ignore-gpu-blocklist",
            "--enable-unsafe-swiftshader",
        ]
    )
    page = browser.new_page(viewport={"width": 800, "height": 470})

    console_errors: list[str] = []
    page_errors: list[str] = []
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: page_errors.append(str(e)))

    page.goto(URL, wait_until="load", timeout=60000)
    page.wait_for_selector("canvas", timeout=60000)
    time.sleep(3)

    box = page.locator("canvas").first.bounding_box()
    check(box is not None and box["width"] > 400 and box["height"] > 250, "WebGL canvas renders at size")
    page.screenshot(path=f"{OUT}/01_initial.png", timeout=180000)

    # --- No ball before the first launch -------------------------------------
    check(telemetry(page) is None, "no ball exists before the first launch")

    # --- Serve ---------------------------------------------------------------
    page.get_by_role("button", name="Saque plano").click()
    check(wait_for(lambda: telemetry(page) is not None, 60), "serve spawns a ball (telemetry appears)")

    first = telemetry(page)
    time.sleep(1.5)
    second = telemetry(page)
    if first and second:
        moved = abs(second[2] - first[2]) + abs(second[1] - first[1]) > 0.05
        check(moved, f"ball moves between samples (z {first[2]:.2f} -> {second[2]:.2f}, y {first[1]:.2f} -> {second[1]:.2f})")
    else:
        check(False, "ball moves between samples (no telemetry)")

    check(wait_for(lambda: bounces(page) >= 1, 120), f"serve ball bounces on court floor (bounces = {bounces(page)})")
    page.screenshot(path=f"{OUT}/02_after_serve.png", timeout=180000)

    # --- Reset button --------------------------------------------------------
    page.get_by_role("button", name="Reiniciar").click()
    time.sleep(1.0)
    check(bounces(page) == 0, "reset button clears the bounce counter")

    # --- Drop ----------------------------------------------------------------
    page.get_by_role("button", name="Soltar").click()
    check(wait_for(lambda: bounces(page) >= 1, 120), f"dropped ball bounces on court floor (bounces = {bounces(page)})")
    page.screenshot(path=f"{OUT}/03_after_drop.png", timeout=180000)

    # --- Keyboard reset ------------------------------------------------------
    page.keyboard.press("KeyR")
    time.sleep(1.0)
    check(bounces(page) == 0, "keyboard R resets the ball")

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
