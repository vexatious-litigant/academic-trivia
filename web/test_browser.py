import os, threading, http.server
from pathlib import Path
from playwright.sync_api import sync_playwright
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),http.server.SimpleHTTPRequestHandler)
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('CHROME'),args=['--disable-gpu'])
 for w,h in [(1280,900),(390,844),(320,650)]:
  ctx=browser.new_context(viewport=dict(width=w,height=h))
  page=ctx.new_page()
  errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.set_default_timeout(3000)
  page.goto('http://127.0.0.1:%s/docs/'%server.server_port)
  page.evaluate('document.fonts.ready')
  page.wait_for_timeout(180)
  print(errors,page.title(),flush=True)
  def click(a):
   page.locator('[data-action="'+a+'"]').first.click()
   assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),a
  assert page.evaluate("""bank.every(q =>
    [q.a,...q.aliases].every(a => grade(q,a)) &&
    q.wrong.every(w=>!grade(q,w)) &&
    new Set([q.a,...q.wrong].map(normalize)).size===4)""")
  assert page.evaluate("bank.filter(q=>q.explanation).length") >= 868
  page.evaluate("""() => {
    const q=bank.find(q=>q.explanation);
    state.session={id:q.id,setup:structuredClone(state.setup),records:[]};
    draw();
  }""")
  recovered=page.evaluate('questions[state.session.id]')
  page.fill('input',recovered['a'])
  page.press('input','Enter')
  assert page.locator('.notice .explanation').text_content()==recovered['explanation']
  click('end');click('finish')
  assert page.locator('.review .explanation').text_content()==recovered['explanation']
  page.evaluate('localStorage.clear()')
  page.reload()
  click('level 3');click('subjects');click('cat science');click('cat history');click('apply');click('start')
  q=page.evaluate('questions[state.session.id]')
  assert q['level']==3 and q['cat'] in ['science','history']
  page.fill('input',q['a'])
  page.press('input','Enter')
  assert '3 / 3' in page.inner_text('main')
  click('next');click('reveal')
  page.reload()
  assert page.locator('.answer').count()==4
  pick=page.evaluate('state.session.choices.indexOf(questions[state.session.id].a)')
  click('pick '+str(pick))
  assert '4.5 / 6' in page.inner_text('main')
  click('end');click('finish');click('ledger');click('review 0');click('home')
  click('mode practice');click('subjects');click('all');click('apply');click('level 0');click('start')
  page.evaluate('navigator.serviceWorker.ready.then(()=>true)')
  ctx.set_offline(True);page.reload()
  click('skip');click('next');click('end');click('finish');click('bank')
  assert page.evaluate('seen.size')==4
  click('reset');click('clearSeen');click('home')
  click('mode exam');click('start')
  for i in range(10):
   click('skip');click('next' if i<9 else 'finish')
  assert page.evaluate('seen.size')==10
  assert not errors,errors
  ctx.close()
 print('Browser tests passed')
