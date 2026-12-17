"""Browser test for the first-match guide and the career backup.
Run from the project root:  python3 tests/browser/tutorial.py Padel-Pro.html
Optionally set CHROMIUM_PATH to use a local Chromium executable.
"""
import json, os, sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
URL = Path(sys.argv[1] if len(sys.argv) > 1 else 'Padel-Pro.html').resolve().as_uri()
tmp = tempfile.mkdtemp()
errors=[]; out={}
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"), args=["--use-gl=angle","--use-angle=swiftshader","--enable-webgl","--ignore-gpu-blocklist","--enable-unsafe-swiftshader"])
        ctx = b.new_context(viewport={"width":1000,"height":660}, accept_downloads=True)
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append("console:"+m.text[:160]) if m.type=="error" else None)
        pg.on("dialog", lambda d: d.accept())
        pg.goto(URL, wait_until="load", timeout=60000)
        pg.wait_for_timeout(800)
        # 1. First match: the guide opens, and its last card starts the match.
        pg.get_by_text("Empezar partido", exact=False).first.click()
        pg.wait_for_selector(".tutorial", timeout=5000)
        out["tutorial_opens"] = True
        
        for _ in range(5): pg.locator(".tutorial-card").get_by_role("button", name="Siguiente", exact=True).click()
        out["last_title"] = pg.locator("#tutorial-title").inner_text()
        
        pg.locator(".tutorial-card").get_by_role("button", name="Empezar partido").click()
        pg.wait_for_selector(".scoreboard", timeout=20000)
        out["match_started_after_tutorial"] = True
        out["seen_flag"] = pg.evaluate("localStorage.getItem('padel-pro-tutorial-visto')")
        # 2. Second visit: no guide before the match.
        pg.goto(URL, wait_until="load", timeout=60000); pg.wait_for_timeout(600)
        pg.get_by_text("Empezar partido", exact=False).first.click()
        pg.wait_for_selector(".scoreboard", timeout=20000)
        out["second_time_direct"] = pg.locator(".tutorial").count() == 0
        # 3. Controls page reopens it.
        pg.goto(URL, wait_until="load", timeout=60000); pg.wait_for_timeout(600)
        pg.locator("nav").get_by_role("button", name="Controles").click()
        pg.get_by_role("button", name="Ver cómo se juega").click()
        out["controls_opens"] = pg.locator(".tutorial").count() == 1
        pg.locator(".tutorial-card").get_by_role("button", name="Cerrar").click()
        # 4. Career backup on the tournament page.
        pg.locator("nav").get_by_role("button", name="Torneo").click()
        pg.wait_for_selector(".career-backup", timeout=5000)
        with pg.expect_download() as d:
            pg.get_by_role("button", name="Exportar carrera").click()
        path = d.value.path(); data = json.load(open(path))
        out["export_format"] = data.get("format"); out["export_version"] = data.get("version")
        bad = os.path.join(tmp, "bad.json"); open(bad,"w").write('{"hola":1}')
        pg.locator(".career-import input").set_input_files(bad)
        pg.wait_for_timeout(400)
        out["bad_file_message"] = pg.locator(".career-backup [role=status]").inner_text()
        data["progress"]["xp"] = 900; data["progress"]["matches"] = 9
        good = os.path.join(tmp, "good.json"); json.dump(data, open(good,"w"))
        pg.locator(".career-import input").set_input_files(good)
        pg.wait_for_timeout(400)
        out["good_file_message"] = pg.locator(".career-backup [role=status]").inner_text()
        out["level_after_import"] = pg.locator(".career-line h2").first.inner_text()
        out["saved_xp"] = pg.evaluate("JSON.parse(localStorage.getItem('padel-tour-career-1')).xp")
        
        b.close()
finally:
    pass
print(json.dumps(out, ensure_ascii=False, indent=1))
assert out == {
    "tutorial_opens": True, "last_title": "El saque", "match_started_after_tutorial": True, "seen_flag": "1",
    "second_time_direct": True, "controls_opens": True, "export_format": "padel-pro-tour-carrera", "export_version": 1,
    "bad_file_message": "El archivo no es una copia de la carrera.", "good_file_message": "Carrera restaurada.",
    "level_after_import": "Nivel 4", "saved_xp": 900,
}, out
assert not errors, errors
print("passed")
