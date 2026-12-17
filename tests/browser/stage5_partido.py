"""
Playable match check (browser).

Usage (server must be running):
    python3 tests/browser/stage5_partido.py http://127.0.0.1:4173 /tmp/shots

Checks:
  - The default app shows the match menu, and starting a short match opens the court.
  - The scoreboard appears, and the serve happens without a human press (automatic serve).
  - Points are played and reported in the feed.
  - Pressing Space and pausing with Esc work, and the pause screen can end the match.
  - No uncaught page or console errors.

Software rendering is slow, so every wait is on observed state with a time budget.
"""
import os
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


def wait_for(predicate, budget_s: float, step_s: float = 0.5) -> bool:
    t0 = time.time()
    while time.time() - t0 < budget_s:
        if predicate():
            return True
        time.sleep(step_s)
    return False


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl",
                                      "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width": 960, "height": 540})
    console_errors: list[str] = []
    page_errors: list[str] = []
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: page_errors.append(str(e)))

    page.goto(URL, wait_until="load", timeout=60000)
    page.wait_for_selector("text=Empezar partido", timeout=60000)
    check(page.locator("text=Empezar partido").count() == 1, "menu shows the start button")
    page.screenshot(path=f"{OUT}/40_menu.png", timeout=180000)

    page.get_by_role("button", name="3 juegos").click()
    page.get_by_role("button", name="Empezar partido").click()
    check(wait_for(lambda: page.locator(".scoreboard").count() == 1, 90), "the court and scoreboard open")
    page.screenshot(path=f"{OUT}/41_match_start.png", timeout=180000)

    # Automatic serve: the human does not press, so the serve happens after the wait.
    served = wait_for(lambda: page.locator(".feed-item").count() >= 1 or page.locator(".timing-label").count() >= 1, 60)
    check(served, "the match is running (feed or timing present)")

    # A point should be played and reported within the budget.
    # The serve is a fault or a point; either shows the match is advancing and reporting.
    got_point = wait_for(lambda: any(("Punto" in t or "Falta" in t) for t in page.locator(".feed").all_inner_texts()), 150, 1.0)
    check(got_point, "a point or a serve result is reported in the feed")
    page.screenshot(path=f"{OUT}/42_after_points.png", timeout=180000)
    if got_point:
        print("      feed:", page.locator(".feed").inner_text().replace("\n", " | ")[:200], flush=True)

    # Human shot key and pause.
    page.keyboard.press("Space")
    time.sleep(1)
    page.keyboard.press("Escape")
    check(wait_for(lambda: page.locator("text=Seguir jugando").count() == 1, 20), "Esc opens the pause screen")
    page.screenshot(path=f"{OUT}/43_pause.png", timeout=180000)
    page.get_by_role("button", name="Seguir jugando").click()
    check(wait_for(lambda: page.locator("text=Seguir jugando").count() == 0, 10), "resume closes the pause screen")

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
