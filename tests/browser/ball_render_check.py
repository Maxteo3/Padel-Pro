"""
Verifies the ball is actually rendered. Hides the HUD, captures the canvas with no
ball, then with the ball in the air, and counts pixels that changed. The scene is
static apart from the ball and its shadow, so any change comes from them.

Uses the debug camera (?cam=side, about 7.5 m). At the default distance the ball
is sub-pixel and its pixels cannot be reliably separated from its shadow.

Usage: python3 tests/browser/ball_render_check.py http://127.0.0.1:4173 /tmp/shots
Requires Pillow (pip install pillow).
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


def changed_pixels(png_a: bytes, png_b: bytes) -> int:
    a = Image.open(io.BytesIO(png_a)).convert("RGB")
    b = Image.open(io.BytesIO(png_b)).convert("RGB")
    pa, pb = a.load(), b.load()
    w, h = a.size
    n = 0
    for y in range(h):
        for x in range(w):
            if pa[x, y] != pb[x, y]:
                n += 1
    return n


def telemetry_y(page):
    text = page.locator("[data-testid=ball-telemetry]").inner_text()
    m = re.findall(r"-?\d+\.\d+", text)
    return float(m[1]) if len(m) >= 2 else None


with sync_playwright() as p:
    browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl",
                                      "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width": 800, "height": 470})
    sep = "&" if "?" in URL else "?"
    page.goto(f"{URL}{sep}cam=side", wait_until="load", timeout=60000)
    page.wait_for_selector("canvas", timeout=60000)
    time.sleep(3)
    page.add_style_tag(content=".hud-panel,.hud-title{display:none !important}")
    time.sleep(1)

    before_png = page.screenshot(timeout=180000)

    page.keyboard.press("Space")  # HUD is hidden, so use the real shortcut
    # Wait until the ball is clearly airborne (y > 1 m), then capture.
    t0 = time.time()
    airborne = False
    while time.time() - t0 < 90:
        y = telemetry_y(page)
        if y is not None and y > 1.0:
            airborne = True
            break
        time.sleep(0.2)
    png = page.screenshot(timeout=180000)
    in_air = changed_pixels(before_png, png)
    with open(f"{OUT}/04_ball_airborne_hud_hidden.png", "wb") as f:
        f.write(png)
    print(f"airborne: {airborne}, pixels changed by the ball and its shadow: {in_air}")

    browser.close()

# Threshold: the ball spans several pixels from the side camera, plus its shadow.
ok = airborne and in_air >= 10
print("[PASS]" if ok else "[FAIL]", "ball is rendered in the canvas while airborne")
sys.exit(0 if ok else 1)
