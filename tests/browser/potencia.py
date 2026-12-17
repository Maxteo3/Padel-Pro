"""Offline roster and live power shot, using a fixed seed for the incoming lob."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader','--disable-dev-shm-usage'])
    errors=[]
    page=browser.new_page(offline=True,viewport={'width':1100,'height':650})
    page.set_default_timeout(60000)
    page.on('pageerror',lambda e:errors.append(str(e)))
    def snap(name):
        if os.getenv('SCREENSHOTS'):
            page.screenshot(path=str(Path(os.environ['SCREENSHOTS'])/(name+'.png')))
    page.add_init_script("""
    const rand=Math.random;Math.random=()=>window.fixed?22.01e-9:rand();
    window.pad={id:'Xbox Controller',connected:true,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0})),mapping:'standard'};
    Object.defineProperty(navigator,'getGamepads',{value:()=>window.connected?[pad]:[]});
    window.shots=new Set();new MutationObserver(()=>{
      const event=document.querySelector('.feed-item'); if(event)shots.add(event.innerText)
    }).observe(document,{childList:true,subtree:true})
    """)
    page.goto(Path("Padel-Pro.html").resolve().as_uri())
    page.wait_for_selector('.demo-player canvas')
    assert not page.locator('.look-switch').count()
    assert page.locator('.demos button').count()==5
    assert len(set(page.locator('.teams img').evaluate_all('imgs=>imgs.map(i=>i.src)')))==4
    page.get_by_role('button',name='Potente',exact=True).click()
    page.wait_for_selector('.demo-hint')
    page.wait_for_timeout(1100)
    snap('tour9-menu')
    for method in ['pad','keyboard']:
        if method=='pad':
            page.evaluate('window.connected=true')
            page.wait_for_selector('.pad-status.live')
        page.evaluate('window.fixed=true')
        if method=='pad':
            page.evaluate("""async()=>{const tick=()=>new Promise(r=>requestAnimationFrame(r));pad.buttons[9].pressed=true;await tick();await tick();pad.buttons[9].pressed=false;}""")
        else: page.get_by_text('Empezar partido').click()
        page.evaluate('window.fixed=false;shots.clear()')
        page.wait_for_selector('.scoreboard')
        def press(code):
            page.evaluate("""async code=>{
               const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
               const logs=[]; for(let i=0;i<180;i++){
                 logs.push(document.querySelector('.timing')?.innerText.slice(0,48));
                 const el=document.querySelector('.timing.ready');
                 if(el && (code==='Space'||code==='padServe'||el.querySelector('.attack-prompt'))){
                   if(code==='pad'||code==='padServe'){ const b=pad.buttons[code==='pad'?7:0];b.pressed=true;await frame();await frame();b.pressed=false;}
                   else{
                    window.dispatchEvent(new KeyboardEvent('keydown',{code}));
                    window.dispatchEvent(new KeyboardEvent('keyup',{code}));
                   }
                   return;
                 }
                 await frame();
               }
               throw Error('No power window '+JSON.stringify(Array.from(new Set(logs)))+' '+JSON.stringify(Array.from(shots)));
            }""",code)
        press('padServe' if method=='pad' else 'Space')
        page.wait_for_selector('.attack-prompt')
        assert page.locator('.attack-prompt kbd').inner_text()==('RT' if method=='pad' else 'R')
        snap('tour9-'+method+'-prompt')
        press('KeyR' if method=='keyboard' else 'pad')
        page.wait_for_function("shots.size>1",timeout=30000)
        assert 'Remate potente' in page.evaluate("Array.from(shots).join(' ')"), page.evaluate("Array.from(shots)")
        print(method,page.evaluate('Array.from(shots)'))
        snap('tour9-'+method+'-shot')
        page.keyboard.press('Escape')
        page.wait_for_selector('.match-stats')
        assert page.locator('.rally-plot i').count()>=3
        page.get_by_text('Terminar partido',exact=True).click()
        page.wait_for_selector('.demo-player canvas')
    assert not errors,errors
    browser.close()
    print("Tour 9 OK")
