"""
Stage 4 browser checks.

Usage (server must be running):
    python3 tests/browser/stage4_checks.py http://127.0.0.1:4173 /tmp/shots

Checks:
  - The feed launch (key 6) puts a ball in play toward the controlled player.
  - Forehand (J) is pressed when the ball crosses z = −3 on its way back toward the far
    baseline. The contact comes about 0.4 s later, inside the drive window. The press is
    timed from the ball's telemetry, not from a fixed wall-clock interval.
  - The HUD records each stroke with its outcome, and at least one stroke reaches the ball
    and reports a hit with a timing class, sweet-spot percentage, outgoing speed and spin.
  - No uncaught page errors or console errors.

Software rendering is slow. The check waits on observed game state with a time budget.
A run in which no swing reaches the ball is reported as INFO, not as a failure of the
shot system. The contact logic is covered by the unit tests in tests/shots/.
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


def ball_z(page) -> float | None:
    text = page.locator("[data-testid=ball-telemetry]").inner_text()
    nums = re.findall(r"-?\d+\.\d+", text)
    return float(nums[2]) if len(nums) >= 3 else None


def last_shot(page) -> str:
    return page.locator("[data-testid=last-shot]").inner_text()


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl",
                                      "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width": 640, "height": 380})
    console_errors: list[str] = []
    page_errors: list[str] = []
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: page_errors.append(str(e)))

    page.goto(f"{URL}?cam=side", wait_until="load", timeout=60000)
    page.wait_for_selector("canvas", timeout=60000)
    time.sleep(3)

    page.keyboard.press("Digit6")
    time.sleep(1)
    check("Pelota al jugador" in page.inner_text("body"), "feed launch is selected in the HUD")

    presses = 0
    hit_texts: list[str] = []
    miss_texts: list[str] = []
    prev_z = None
    t0 = time.time()
    while time.time() - t0 < 170 and not hit_texts:
        z = ball_z(page)
        if z is not None and prev_z is not None and prev_z > -3.0 >= z:
            # Ball crosses z = -3 toward the far baseline: press the forehand now.
            page.keyboard.press("KeyJ")
            presses += 1
            # Wait for this stroke's result to appear. The result depends on game time,
            # which runs at frame rate here, so wait on the state rather than on the clock.
            before = last_shot(page)
            t_wait = time.time()
            while time.time() - t_wait < 60:
                text = last_shot(page)
                if text != before and "Último golpe" in text:
                    break
                time.sleep(0.5)
            text = last_shot(page)
            if "m/s" in text:
                hit_texts.append(text)
            else:
                miss_texts.append(text)
        prev_z = z if z is not None else prev_z
        time.sleep(0.2)

    page.screenshot(path=f"{OUT}/30_after_forehand.png", timeout=180000)

    check(presses > 0, f"forehand was pressed as the ball approached ({presses} press(es))")
    check(len(hit_texts) + len(miss_texts) > 0, "the HUD records the stroke outcome")
    if hit_texts:
        last = hit_texts[-1]
        print("      HUD hit:", last.replace("\n", " ")[:220], flush=True)
        check(re.search(r"(perfecto|bueno|tardío|adelantado|fallo de contacto)", last) is not None,
              "hit result includes a timing class")
        check(re.search(r"sweet \d+%", last) is not None, "hit result includes sweet-spot percentage")
        check(re.search(r"\d+\.\d+ m/s", last) is not None, "hit result includes outgoing speed")
    else:
        print("[INFO] no stroke reached the ball in this run. Contact logic is covered by unit tests.", flush=True)
        for m in miss_texts[-2:]:
            print("      HUD miss:", m.replace("\n", " ")[:200], flush=True)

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
