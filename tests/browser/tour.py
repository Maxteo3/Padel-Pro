"""Playwright integration test for the standalone edition.
Run from the project root with Python 3 and Playwright Chromium installed.
Optionally set CHROMIUM_PATH to use a local Chromium executable.
"""
from playwright.sync_api import sync_playwright
from pathlib import Path
import sys, os

def openpage(p,w,h):
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=["--use-gl=angle","--use-angle=swiftshader","--enable-webgl","--ignore-gpu-blocklist","--enable-unsafe-swiftshader","--disable-dev-shm-usage"])
 pg=b.new_page(viewport={'width':w,'height':h},device_scale_factor=1)
 pg.on('pageerror',lambda e:errors.append(str(e)))
 return b,pg
errors=[]
with sync_playwright() as p:
 b,pg=openpage(p,1000,600)
 pg.set_default_timeout(60000)
 pg.add_init_script("""
 window.pad={id:'Xbox Controller',connected:true,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0})),mapping:"standard"};
 Object.defineProperty(navigator,'getGamepads',{value:()=>[window.pad],configurable:true});
 window.sources=0;window.oscs=0;window.voices=[];
 const Orig=window.AudioContext;window.AudioContext=class extends Orig{
 constructor(...x){super(...x);window.ac=this;}
 createOscillator(){window.oscs=(window.oscs||0)+1;return super.createOscillator()}
 createBufferSource(){window.sources=(window.sources||0)+1;const voice=super.createBufferSource();voices.push(voice);return voice}
 createDynamicsCompressor(){let c=super.createDynamicsCompressor(),a=this.createAnalyser(),data=new Float32Array(a.fftSize);c.connect(a);window.peak=0;setInterval(()=>{a.getFloatTimeDomainData(data);window.peak=Math.max(peak,...data)},25);return c;}
 };
 window.btn=async i=>{const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));window.pad.buttons[i].pressed=true;await frame();window.pad.buttons[i].pressed=false;await frame();};
 window.events=new Set(); new MutationObserver(()=>{const e=document.querySelector('.feed-item');if(e)events.add(e.innerText)}).observe(document,{childList:true,subtree:true});
 """)
 def btn(i):
  pg.evaluate('i=>btn(i)',i)
 def prefs():return pg.evaluate("JSON.parse(localStorage['padel-pro-tour-v1'])")
 def click(t):pg.get_by_text(t,exact=True).first.click()
 def snap(t):
  if os.getenv('SCREENSHOTS'):
   pg.screenshot(path=str(Path(os.environ['SCREENSHOTS'])/('ui2-'+t+'.png')))
 def audio():return pg.evaluate('[ac.state,oscs,sources,peak]')
 pg.goto(Path(sys.argv[1] if len(sys.argv)>1 else 'Padel-Pro.html').resolve().as_uri())
 pg.wait_for_selector('.pad-status.live')
 # This test is about menus and controls; the first-match guide is tested in tutorial.py.
 pg.evaluate("localStorage.setItem('padel-pro-tutorial-visto','1')")
 pg.wait_for_timeout(1000);snap('small')
 btn(12);print('first',pg.evaluate('document.activeElement.innerText'));btn(12);print('up',pg.evaluate('document.activeElement.innerText'));btn(0)
 assert pg.locator('.settings').count()==1
 btn(1)
 btn(5);pg.wait_for_selector('.fixtures')
 assert pg.locator('.fixture').count()==6
 click('Argentina vs. España')
 assert prefs()['lineup']==['dario','leo','nico','bruno']
 btn(5);click('Parejas originales')
 click('Clasificación');snap('ranking')
 assert pg.locator('.ranking tbody tr').count()==24
 assert pg.locator('.ranking img').evaluate_all('images=>images.every(i=>i.naturalWidth>0)')
 rows=pg.locator('.ranking tbody tr').evaluate_all('rows=>rows.map(row=>[...row.cells].map(c=>c.innerText))')
 assert len({r[1] for r in rows})==24 and any('Martín Ortega' in r for r in rows)
 assert [int(r[-1]) for r in rows]==sorted([int(r[-1]) for r in rows],reverse=True)
 assert all(int(r[-1])==round(sum(map(int,r[3:6]))/3) for r in rows)
 assert 'FIP' not in pg.locator('.ranking').inner_text()
 btn(13)
 pg.wait_for_function("document.querySelector('.ranking').scrollTop>0")
 pg.locator('.ranking').evaluate('el=>el.scrollTop=el.scrollHeight')
 snap('ranking-end')
 click('Controles');snap('pad')
 change=pg.locator('button[aria-label="Cambiar Saque y golpe"]')
 change.click(); btn(7)
 print('RT',change.inner_text())
 assert prefs()['pad']['hit']==7
 click('Ajustes');click('Punto de oro al empatar 40-40')
 pg.locator('button[aria-label="Bajar volumen"]').click()
 pg.evaluate('window.peak=0;voices.length=0')
 click('Probar sonido');pg.wait_for_timeout(350); snap('settings')
 assert pg.evaluate('voices.length===4 && new Set(voices.map(v=>v.buffer)).size===4 && voices.every(v=>!v.loop)')
 print('samples',pg.evaluate('voices.map(v=>v.buffer.duration)'))
 print('audio',audio());assert audio()[3]>.005
 click('Listo');click('Mejor de 3');click('Élite')
 pg.locator('.team-0 button').first.click()
 btn(5)
 pg.locator('.choices .athlete-card').filter(has_text='Darío Vega').hover()
 pg.wait_for_timeout(800);snap('select')
 pg.locator('.choices .athlete-card').filter(has_text='Darío Vega').click()
 print('saved',prefs())
 pg.evaluate("localStorage['padel-pro-tour-v1']=JSON.stringify({...JSON.parse(localStorage['padel-pro-tour-v1']),tour:5,pace:'turbo'})")
 pg.reload();pg.wait_for_selector('.pad-status.live')
 assert 'Darío' in pg.locator('.team-0 button').first.inner_text()
 assert pg.get_by_text('Mejor de 3').get_attribute('aria-pressed')=='true'
 assert '85 %' in pg.locator('.extra').inner_text()
 click('Controles');assert change.inner_text().strip()=='RT'
 btn(1);btn(9)
 pg.wait_for_selector('.scoreboard')
 print('match',pg.locator('.scoreboard').inner_text(),audio())
 assert 'Vega' in pg.locator('.scoreboard').inner_text()
 print('timing',pg.locator('.timing').inner_text())
 assert 'RT' in pg.locator('.timing').inner_text()
 pg.evaluate('pad.axes[0]=-.85;pad.buttons[5].pressed=true;')
 pg.evaluate('''async()=>{for(let i=0;i<50;i++){if(document.querySelector(".timing.ready"))break;await new Promise(resolve=>requestAnimationFrame(resolve))} pad.axes[0]=0;pad.buttons[5].pressed=false;await btn(7)}''')
 print('pressed',audio());assert pg.evaluate('voices.every(v=>!v.loop)')
 pg.wait_for_function("events.size>0",timeout=70000)
 print('events',pg.evaluate('Array.from(events)'),audio());snap('point')
 btn(4); assert prefs()['wide']
 btn(9);pg.wait_for_selector('.break');snap('pause')
 assert pg.locator('.rally-plot i').count() >= 1
 click('Ajustes')
 assert 'pace' not in prefs() and 'Velocidad de la pelota' not in pg.locator('.settings').inner_text()
 click('Ninguna');btn(1);btn(1)
 pg.wait_for_selector('.scoreboard')
 assert prefs()['guide']=='off'
 assert pg.locator('.timing').count()==0
 pg.evaluate('pad.connected=false')
 pg.wait_for_selector('.break');print('disconnect, auto pause verified')
 click('Terminar partido')
 pg.wait_for_selector('.go')
 assert pg.locator('.pad-status.live').count()==0
 assert pg.evaluate('voices.length>0 && voices.every(v=>!v.loop)')
 assert not errors,errors
 print('passed')
 b.close()
