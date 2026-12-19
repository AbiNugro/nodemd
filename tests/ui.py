from playwright.sync_api import sync_playwright
from pathlib import Path
import os
out=Path('storage/evidence')
out.mkdir(exist_ok=True)
with sync_playwright() as p:
 b=p.chromium.launch(channel="chrome",headless=True)
 t=b.new_page(viewport=dict(width=1440,height=900))
 t.set_default_timeout(15000)
 t.on("pageerror",lambda e:print('ERROR',e,e.stack))
 t.on("console",lambda m:print(m.type,m.text[:240]) if m.type in ('warning','error') else None)
 from browser_account import register,create_space,import_notes
 register(t)
 create_space(t,"Study")
 import_notes(t,{"Machine Learning":"## Notes\n\n```mermaid\nflowchart LR\nA --> B\n```"},learning=True)
 def shot(name):
  t.wait_for_timeout(255)
  t.screenshot(path=out/f'{w}-{name}.png')
  if t.evaluate('document.documentElement.scrollWidth>innerWidth || [...document.querySelectorAll("main,.page,.document,.top,.docBar,.settings,dialog")].some(e=>e.scrollWidth>e.clientWidth+1)'):print('OVERFLOW',w,name)
 def click(s):t.locator(s).first.click()
 def btn(name):t.get_by_role('button',name=name,exact=True).first.click()
 def nav(s):
  if w<1024:click('.top button')
  click('nav.cluster button:has-text("'+s+'")')
 def esc():t.keyboard.press('Escape')
 for w,h in [(1440,900),(360,800),(768,1024),(1366,768),(1024,768),(390,844),(1920,1080)]:
  print(w,flush=True)
  t.set_viewport_size(dict(width=w,height=h))
  t.wait_for_selector('.covers')
  shot('home')
  if w<1024:click('.top button');shot('drawer');esc()
  t.keyboard.press('Control+k');shot('palette');esc()
  btn('Import');shot('import');esc()
  nav('All Notes');shot('notes')
  click('.noteRow button:has-text("Machine Learning")')
  t.wait_for_selector('.prose')
  shot('reader')
  if w==1440:
   t.wait_for_selector('.diagram svg')
   print('diagram',t.locator('.diagram svg').count())
   t.locator('.diagram').scroll_into_view_if_needed();shot('diagram')
  t.locator('.document').evaluate('e=>e.parentElement.scrollTop=0')
  btn('Edit');t.wait_for_selector('.cm-content');shot('editor')
  if w>=768:btn('Split');shot('split')
  nav('Graph View');t.wait_for_selector('.graph canvas',state='attached');t.wait_for_function('''()=>[...document.querySelectorAll('.graph canvas')].some(c=>c.height&&c.getContext('2d')?.getImageData(0,0,c.width,c.height).data.some(v=>v>0))''');shot('graph')
  nav('Learning Roadmap');shot('roadmap')
  if w<1024:click('.top button')
  click('footer [aria-label=Settings]');shot('settings')
  nav('Home');click('[aria-label="Toggle theme"]');shot('dark');click('[aria-label="Toggle theme"]')
  click('[aria-label="Close tab"]')
 b.close()

