# Do'konlar ajralganini sinaydi: asosiy do'kon ma'lumoti bor bazada ?d=demo ochiladi va hamma bo'limlarda
# asosiy do'kondan hech narsa ko'rinmasligi, sotuv esa faqat shops/demo/ ga yozilishi tekshiriladi.
# Yana: muddat eslatmasi, tugagan muddat oynasi va «Obunani uzaytirish» so'rovi.
# Ishlatish: python3 tools/smoke/shops.py [skrinshot papkasi]
import sys, os, subprocess, time, tempfile, shutil
from playwright.sync_api import sync_playwright
R=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
rd=lambda p: open(f'{R}/{p}',encoding='utf-8').read()
head=rd('src/vendor/firebase-head.js'); stub=rd('tools/smoke/firebase-stub.js')
DEMO='''
var __q=new URLSearchParams(location.search), __days=Number(__q.get("kun")||20);
__D.shops={demo:{name:"Nodira Non",plan:"trial",activeUntil:__now+__days*864e5,ownerDevice:"u1",
 meta:{settings:{shopName:"Nodira Non",staff:[{id:"o1",name:"Nodira",role:"owner",hash:"abcdefghijklmnopqrst",login:"nodira"}],theme:{v:2}}},
 sessions:{u1:{role:"owner",staffId:"o1",exp:__now+864e5,perms:{}}},devices:{u1:{ts:__now}}}};
__D["shops/demo/products"]={n1:{name:"Obi non",price:4000,cost:2500,qty:40,cat:"Non"}};
'''
s=rd('index.html'); assert s.count(head)==1, "index.html eskirgan: npm run build"
i=stub.index('var __P='); stub=stub[:i]+DEMO+stub[i:]
sess='''<head><script>localStorage.setItem("eco@demo.device",JSON.stringify("u1"));localStorage.setItem("eco@demo.sess",JSON.stringify({id:"o1",k:"abcdefghijklmnop",until:Date.now()+864e5}));</script>'''
d=tempfile.mkdtemp(); open(f'{d}/index.html','w',encoding='utf-8').write(s.replace(head,stub).replace('<head>',sess,1))
for f in ['logo.png','manifest.json','icon-192.png']: shutil.copy(f'{R}/{f}',d)
shutil.copytree(f'{R}/fonts',f'{d}/fonts')
srv=subprocess.Popen([sys.executable,'-m','http.server','8133','-d',d],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
TABS="bosh sotuv tovarlar mijozlar taminot hisobot inventar kassa marketing tahlil buyurtma sozlama".split()
ALIEN=["Tungi krem","Keratin","Piling","Dilnoza","Saber","Test Do'kon","Eco Aroma'","1 050 000"]   # asosiy do'kondagilar
shots=sys.argv[1] if len(sys.argv)>1 else None
bad=[]
def check(name,ok,info=''):
    print(('OK   ' if ok else 'XATO ')+name,info)
    if not ok: bad.append(name)
try:
  with sync_playwright() as p:
    exe='/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None
    b=p.chromium.launch(executable_path=exe,args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':1366,'height':800}); errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)[:200]))
    pg.goto('http://localhost:8133/index.html?d=demo&kun=20'); pg.wait_for_timeout(2000)
    for t in TABS:
        pg.evaluate(f'(b=>b&&b.click())(document.querySelector(\'[data-tab="{t}"]\'))'); pg.wait_for_timeout(300)
        txt=pg.inner_text('body'); hit=[a for a in ALIEN if a in txt]
        check(f'bo\'lim {t}: begona ma\'lumot yo\'q',not hit and not errs and 'Nodira Non' in txt,' '.join(hit+errs)); errs.clear()
        if shots and t=='sozlama': pg.evaluate('document.querySelector("#xBotToken").scrollIntoView({block:"center"})'); pg.screenshot(path=f'{shots}/shop-sozlama.png')
    check('20 kun qolganda eslatma yo\'q',pg.locator('#xSub').count()==0)
    pg.evaluate('document.querySelector(\'[data-tab="sotuv"]\').click()'); pg.wait_for_timeout(300)
    check('o\'z tovari ko\'rinadi','Obi non' in pg.inner_text('#main'))
    pg.get_by_text('Obi non').first.click(); pg.wait_for_timeout(200); pg.keyboard.press('F4'); pg.wait_for_timeout(200); pg.keyboard.press('F9'); pg.wait_for_timeout(800)
    w=[x[1] for x in pg.evaluate('window.__writes')]
    check('sotuv yozildi',any('/sales/' in x for x in w),str(len(w))+' ta yozuv')
    check('hamma yozuv faqat shops/demo/ ichida',bool(w) and all(x.startswith('shops/demo/') for x in w),' '.join(x for x in w if not x.startswith('shops/demo/')))
    pg.goto('http://localhost:8133/index.html?d=demo&kun=3'); pg.wait_for_timeout(2000)
    check('3 kun qolganda eslatma','3 kundan keyin' in pg.inner_text('#xSub'))
    if shots: pg.screenshot(path=f'{shots}/shop-3kun.png')
    pg.click('#xSub button'); pg.wait_for_timeout(300)
    check('uzaytirish so\'rovi',['set','payReq/demo'] in pg.evaluate('window.__writes') and "So'rov yuborildi" in pg.inner_text('#xSub'))
    pg.set_viewport_size({'width':390,'height':844}); pg.goto('http://localhost:8133/index.html?d=demo&kun=-1'); pg.wait_for_timeout(1500)
    t=pg.inner_text('#main'); check('muddat tugagan: kassa yopiq, tugma bor','Obuna muddati tugagan' in t and 'Obunani uzaytirish' in t and 'Obi non' not in t)
    if shots: pg.screenshot(path=f'{shots}/shop-tugadi.png')
    pg.click('#main button'); pg.wait_for_timeout(300)
    check('tugaganda ham so\'rov ketadi',['set','payReq/demo'] in pg.evaluate('window.__writes'))
    check('JS xatosi yo\'q',not errs,' '.join(errs))
    b.close()
finally:
  srv.terminate(); shutil.rmtree(d,ignore_errors=True)
sys.exit(1 if bad else 0)
