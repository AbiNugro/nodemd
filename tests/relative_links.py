"""Follow Markdown and wiki paths in a ZIP and verify their graph connections."""
from io import BytesIO
from zipfile import ZipFile
from playwright.sync_api import expect, sync_playwright
from browser_account import OUT, create_space, register

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    page = browser.new_page(viewport={"width": 1280, "height": 850})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    register(page)
    create_space(page, "Learning")
    data = BytesIO()
    with ZipFile(data, "w") as archive:
        archive.writestr("Book/A/Intro.md", "Local chapter")
        archive.writestr("Book/B/Intro.md", "Other chapter")
        archive.writestr("Book/A/Unit 1/École.markdown", "First line\n\n" + "Text\n\n" * 30 + "## Test heading\n\nTarget section")
        archive.writestr("Book/Unused.md", "Code samples should not link here")
        archive.writestr("Book/A/Start.md", """[Local](./Intro.md)

[[../B/Intro|Other]] · [[Unit 1/École|Lesson]]

[Section](Unit%201/%C3%89cole.markdown#test-heading)

[Other reference][ref]

[ref]: ../B/Intro.md

[Broken](../../../Book/Unused.md) · [[../missing/Intro]]

![Not a link](../Unused.md)

`[Ignored](../Unused.md)`

~~~
[[../Unused]]
~~~
""")

    def button(label):
        return page.get_by_role("button", name=label, exact=True)

    page.locator(".startSpace").get_by_role("button", name="Import Markdown").click()
    page.get_by_label("Markdown files", exact=True).set_input_files(
        {"name": "Book.zip", "mimeType": "application/zip", "buffer": data.getvalue()}
    )
    button("Import 5").click()
    prose = page.locator(".prose")
    expect(prose).to_contain_text("Lesson")
    button("Saved").wait_for()
    page.reload(wait_until="networkidle")
    expect(page.locator(".relations .row")).to_have_count(3)
    expect(prose.locator(".wiki.missing")).to_have_count(1)
    page.screenshot(path=OUT / "relative-links.png", animations="disabled")
    for label in ["Broken", "../missing/Intro"]:
        prose.get_by_text(label, exact=True).click()
        expect(page.locator(".toast")).to_contain_text("not found")
        expect(page.locator("dialog")).to_have_count(0)
    for label, target in [("Local", "Local chapter"), ("Other", "Other chapter"),
                          ("Other reference", "Other chapter"), ("Lesson", "Target section"),
                          ("Section", "Target section")]:
        prose.get_by_text(label, exact=True).click()
        expect(prose).to_contain_text(target)
        expect(page.locator(".relations .row")).to_contain_text("Backlink")
        if label == "Section":
            expect(prose.locator("h2")).to_be_in_viewport()
        page.locator(".relations .row button").first.click()
        expect(prose).to_contain_text("Lesson")
    button("Graph View").click()
    expect(page.locator(".legend")).to_contain_text("5 notes · 3 connections")
    button("Files").click()
    explorer = page.locator(".explorer")
    dialog = page.locator("dialog")

    def entry(name):
        return explorer.get_by_role("button", name=name, exact=True)

    def action(name, label):
        entry("Options for " + name).click()
        page.locator(".popover").get_by_text(label, exact=True).click()

    def rename(name):
        dialog.get_by_label("Name", exact=True).fill(name)
        dialog.get_by_role("button", name="Save").click()

    entry("Book").click()
    action("B", "Rename, icon & color")
    rename("Other folder")
    entry("Other folder").click()
    action("Intro.md", "Rename")
    rename("Intro 2")
    entry("Up one folder").click()
    entry("A").click()
    action("Start.md", "Move")
    dialog.get_by_label("Parent category").select_option(label="Book")
    with page.expect_response(lambda r: r.request.method == "PATCH" and "Start" in r.request.post_data) as moved:
        dialog.get_by_role("button", name="Move", exact=True).click()
    assert moved.value.ok
    entry("Up one folder").click()
    page.reload(wait_until="networkidle")
    entry("Start.md").click()
    expect(page.locator(".relations .row")).to_have_count(3)
    prose.get_by_text("Other", exact=True).click()
    expect(prose).to_contain_text("Other chapter")
    button("Book actions").click()
    with page.expect_download() as archive:
        button("Export folder as ZIP").click()
    with ZipFile(archive.value.path()) as zipped:
        body = zipped.read("Book/Start.md").decode()
        assert "[Local](./A/Intro.md)" in body, body
        assert "[[Other folder/Intro 2|Other]]" in body, body
        assert "[ref]: Other%20folder/Intro%202.md" in body, body
        assert "[Section](A/Unit%201/%C3%89cole.markdown#test-heading)" in body, body
        assert "[Broken](../../../Book/Unused.md)" in body
        assert "~~~\n[[../Unused]]\n~~~" in body
        assert "[Ignored](../Unused.md)" in body
    assert not errors, errors
    browser.close()
    print("Relative paths, wiki aliases, heading links, backlinks and graph passed")
