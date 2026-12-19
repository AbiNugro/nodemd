"""Check explicitly confirmed legacy import in a fresh Chromium context."""
from playwright.sync_api import sync_playwright, expect
from browser_account import register, OUT

OUT.mkdir(exist_ok=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    page = browser.new_page(viewport={"width":390, "height":844})
    errors = []
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("response",lambda r:print(r.status,r.url,flush=True) if r.status>=400 else None)
    register(page)
    page.screenshot(path=OUT / "empty-mobile.png")
    page.get_by_role("button",name="Import an existing workspace").click()
    page.evaluate("""async () => {
        const sample={id:'legacy',space:'',parent:'',name:'Old workspace',color:'#5954e8',icon:'Book'}
        const data={spaces:[sample],categories:[],tags:[],edges:[],notes:[{
            ...sample,id:'myNote',space:'legacy',name:'Imported note',body:'    code block\\r\\n\\r\\n',
            favorite:true,status:'Learning',tags:[],created:1,updated:2,opened:3
        }]}
        const req=indexedDB.open('keyval-store',1);
        req.onupgradeneeded=()=>req.result.createObjectStore('keyval');
        await new Promise((resolve,reject)=>{
            req.onsuccess=()=>{const tx=req.result.transaction('keyval','readwrite');
            tx.objectStore('keyval').put(data,'nodemd-v1');tx.oncomplete=()=>resolve();tx.onerror=reject}
        })
    }""")
    page.get_by_role("button",name="Import previous browser workspace").click()
    page.get_by_role("button",name="Cancel").click()
    page.get_by_role("button",name="Import previous browser workspace").click()
    with page.expect_response(lambda r: r.request.method=="PATCH" and "myNote" in r.request.post_data) as saved:
        page.get_by_role("button",name="Confirm").click()
    assert saved.value.status==200, saved.value.text()[:300]
    page.reload(wait_until="networkidle")
    page.get_by_role("button",name="Notes",exact=True).click()
    page.locator(".noteRow button:has-text('Imported note')").click()
    expect(page.locator(".prose pre")).to_contain_text("code block")
    assert not errors,errors
    print('Legacy import and reload on mobile passed')
    browser.close()
