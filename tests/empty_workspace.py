from playwright.sync_api import sync_playwright, expect
from browser_account import BASE, OUT, register, create_space

OUT.mkdir(exist_ok=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    page = browser.new_page(viewport={"width":360,"height":800})
    errors = []
    page.on("pageerror", lambda e:errors.append(str(e)))
    page.on("response", lambda r:errors.append(str(r.status)) if r.status >= 400 else None)
    register(page)

    def button(label):
        return page.get_by_role("button",name=label,exact=True)

    def check_empty():
        page.reload(wait_until="networkidle")
        button("Create learning space").wait_for()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        expect(page.locator(".sidebar")).to_have_count(0)
        account = page.locator("#app").get_attribute("data-account")
        data = page.request.get(BASE+"/api/workspace", headers={"X-Account-Id":account}).json()["data"]
        assert all(data[k] == [] for k in ("spaces","categories","notes","edges","tags"))

    def confirm_removal():
        with page.expect_response(lambda r:r.request.method=="PATCH" and '"remove":{"spaces":[' in r.request.post_data) as response:
            button("Confirm").click()
        assert response.value.ok
        check_empty()

    check_empty()
    page.screenshot(path=OUT / "empty-mobile.png")
    button("Create learning space").click()
    button("Cancel").click()
    create_space(page,"Research")
    page.reload(wait_until="networkidle")
    page.get_by_role("heading",name="Research").wait_for()
    page.set_viewport_size({"width":1280,"height":800})
    page.locator(".switch").click()
    button("Manage spaces").click()
    button("Delete").click()
    confirm_removal()
    create_space(page,"Reading")
    button("Settings").click()
    button("Workspace Data").click()
    button("Clear workspace").click()
    confirm_removal()
    assert not errors, errors
    print("Empty registration, cancellation, create, reload, delete last space, clear and persistence passed")
    browser.close()
