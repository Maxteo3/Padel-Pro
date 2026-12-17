"""Offline cup, touchscreen, point replay and local save in a mobile browser context."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),args=["--use-gl=angle","--use-angle=swiftshader","--enable-webgl","--ignore-gpu-blocklist","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
    errors=[]
    pg=browser.new_page(has_touch=True,is_mobile=True,offline=True,viewport={"width":812,"height":390})
    pg.set_default_timeout(95000)
    pg.on("pageerror",lambda e:errors.append(str(e)))
    pg.add_init_script("""
    const rand=Math.random; Math.random=()=>window.fixed?22.01e-9:rand();
    window.events=new Set(); new MutationObserver(()=>{
    const e=document.querySelector('.feed-item');if(e)events.add(e.innerText)
    }).observe(document,{childList:true,subtree:true});
    """)
    def snap(name):
        if os.getenv("SCREENSHOTS"):
            pg.screenshot(path=str(Path(os.environ["SCREENSHOTS"])/(name+".png")))
    def tap(name):
        pg.get_by_role('button',name=name,exact=True).tap()
    def saved():
        return pg.evaluate("JSON.parse(localStorage.getItem('padel-tour-career-1'))")
    pg.goto(Path("Padel-Pro.html").resolve().as_uri())
    tap("Torneo")
    pg.wait_for_selector(".cup-grid")
    snap("cup-small")
    assert pg.locator(".fixture").count()==7
    pg.set_viewport_size({'width':1280,'height':900})
    pg.wait_for_timeout(400)
    snap("cup")
    pg.set_viewport_size({'width':812,'height':390})
    pg.evaluate("window.fixed=true")
    tap("Jugar cuartos")
    pg.evaluate("window.fixed=false")
    pg.wait_for_selector(".scoreboard")
    c=saved()['cup']
    assert c['status']=='live' and len(c['rounds'][0])==4
    print('draw',c['rounds'][0][0])
    assert "COPA" in pg.locator('.scoreboard').inner_text().upper()
    pg.wait_for_selector(".touch-hit")
    snap("touch")
    # Hold the left pad, move, and release using native touch events
    dev=pg.context.new_cdp_session(pg)
    box=pg.locator(".touch-stick").bounding_box()
    x=box['x']+box['width']/2
    y=box['y']+box['height']/2
    def finger(event,pts):
        dev.send('Input.dispatchTouchEvent',{'type':event,'touchPoints':pts})
    finger('touchStart',[{'x':x,'y':y,'id':1}])
    finger('touchMove',[{'x':x+35,'y':y,'id':1}])
    pg.wait_for_function("document.querySelector('.touch-stick span').style.transform.includes('translate')")
    finger('touchEnd',[])
    pg.wait_for_function("!document.querySelector('.touch-stick span').style.transform")
    pg.wait_for_selector(".timing.ready")
    pg.locator('.touch-hit').tap(force=True)
    pg.wait_for_selector('.last-shot')
    print("tapped",pg.locator('.last-shot').inner_text())
    pg.wait_for_function("Array.from(document.querySelectorAll('.score-row b:last-child')).some(x=>x.innerText!=='0')")
    tap("Pausa")
    tap("Puntos y repeticiones")
    pg.wait_for_selector(".replay-court")
    assert pg.locator(".replay-court circle").count()==5
    pg.locator('.playback input').fill('0.5')
    pg.wait_for_selector('[aria-label="Reproducir"]')
    tap("Reproducir")
    pg.wait_for_timeout(400)
    pg.set_viewport_size({'width':1200,'height':780})
    snap('replay')
    print("replay",pg.locator(".replay").inner_text())
    tap('Volver')
    tap('Salir sin avanzar')
    assert saved()['matches']==0
    pg.reload()
    pg.set_viewport_size({'width':390,'height':844})
    tap('Torneo')
    snap('cup-portrait')
    assert saved()['cup']==c
    assert pg.locator('.lobby').evaluate("e=>e.scrollWidth<=e.clientWidth")
    tap('Jugar cuartos')
    pg.wait_for_selector(".scoreboard")
    snap('phone')
    tap("Pausa")
    tap("Salir sin avanzar")
    assert not errors,errors
    print("Copa, control táctil, repetición y guardado OK")
    browser.close()
