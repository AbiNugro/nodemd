"""Browse the same workspace tree on desktop and mobile."""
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
    create_space(page, "Library")
    explorer = page.locator(".explorer")

    def button(name, scope=explorer):
        return scope.get_by_role("button", name=name, exact=True)

    def browse():
        button("Files", page.locator(".sidebar")).click()

    browse()
    expect(explorer).to_contain_text("This folder is empty")
    data = BytesIO()
    with ZipFile(data, "w") as archive:
        archive.writestr("Course/Week 2/Practice.md", "Try it")
        archive.writestr("Course/Week 1/Intro.md", "Start here")
        archive.writestr("Course/Week 10/", "")
        archive.writestr("Course/schedule.csv", "Day,Topic")
        archive.writestr("Course/Outline.markdown", "Course outline")
        archive.writestr("Course/Index.md", "Index")
        archive.writestr("Root.md", "At root")
    button("Import").click()
    page.get_by_label("Markdown files", exact=True).set_input_files(
        {"name": "Library.zip", "mimeType": "application/zip", "buffer": data.getvalue()}
    )
    button("Import 6", page).click()
    expect(page.locator(".prose")).to_contain_text("At root")
    button("Saved", page).wait_for()
    browse()
    expect(explorer.locator("li")).to_have_count(2)
    button("Course").click()
    expect(explorer.locator("li")).to_have_count(6)
    with page.expect_download() as download:
        button("schedule.csv").click()
    assert download.value.path().read_bytes() == b"Day,Topic"
    search = explorer.get_by_role("searchbox")
    search.fill("week")
    expect(explorer.locator("li")).to_have_count(3)
    search.fill("")
    button("Week 1").click()
    page.reload(wait_until="networkidle")
    expect(button("Intro.md")).to_be_visible()
    button("Up one folder").click()
    expect(button("Outline.markdown")).to_be_visible()
    page.screenshot(path=OUT / "files.png", animations="disabled")
    page.set_viewport_size({"width": 390, "height": 844})
    expect(button("Week 10")).to_be_visible()
    assert explorer.evaluate("el => el.scrollWidth <= el.clientWidth")
    page.screenshot(path=OUT / "files-mobile.png", animations="disabled")
    button("Week 10").click()
    expect(explorer).to_contain_text("This folder is empty")
    button("New folder").click()
    page.locator("dialog input").first.fill("Examples")
    button("Create", page).click()
    expect(button("Examples")).to_be_visible()
    button("New note").click()
    page.locator("dialog").get_by_label("Note title").fill("Index")
    button("Create", page).click()
    page.locator(".cm-content").wait_for()
    page.set_viewport_size({"width": 1280, "height": 850})
    browse()
    button("Course").click()
    button("Week 10").click()
    button("Up one folder").click()
    page.set_viewport_size({"width": 1280, "height": 850})
    order = explorer.get_by_label("Sort files")
    names = explorer.locator("li span.truncate")
    order.select_option("Name A–Z")
    expect(names).to_have_text(["Week 1", "Week 2", "Week 10", "Index.md", "Outline.markdown", "schedule.csv"])
    order.select_option("Name Z–A")
    expect(names.first).to_have_text("Week 10")
    order.select_option("Manual")
    button("Move up Week 1").click()
    with page.expect_response(lambda r: r.request.method == "PATCH" and "fileOrder" in r.request.post_data) as saved:
        button("Move down Outline.markdown").click()
    assert saved.value.ok
    page.reload(wait_until="networkidle")
    expect(order).to_have_value("Manual")
    expect(names).to_have_text(["Week 1", "Week 2", "Week 10", "Index.md", "Outline.markdown", "schedule.csv"])
    expect(page.locator(".sidebar .branch [data-category] span.truncate").first).to_have_text("Week 1")
    expect(button("Move down Week 10")).to_be_disabled()
    order.select_option("Original")
    expect(names.first).to_have_text("Week 2")
    def select(name):
        explorer.get_by_role("checkbox", name="Select " + name, exact=True).check()

    select("Index.md")
    search.fill("week")
    select("all visible items")
    expect(explorer.get_by_role("status")).to_have_text("3 selected")
    search.fill("")
    expect(explorer.locator("input:checked")).to_have_count(0)
    for name in ["Week 1", "Index.md", "schedule.csv"]:
        select(name)
    page.screenshot(path=OUT / "files-selected.png", animations="disabled")
    with page.expect_download() as archive:
        button("Export ZIP").click()
    with ZipFile(archive.value.path()) as zipped:
        assert sorted(zipped.namelist()) == ["Index.md", "Week 1/", "Week 1/Intro.md", "schedule.csv"]
        assert zipped.read("schedule.csv") == b"Day,Topic"
    button("Move").click()
    dialog = page.locator("dialog")
    expect(dialog.locator("option", has_text="Week 1").filter(has_not_text="Week 10")).to_have_count(0)
    dialog.get_by_label("Parent category").select_option(label="Course / Week 10")
    button("Move", dialog).click()
    expect(dialog.get_by_role("alert")).to_contain_text("Name already in use")
    expect(explorer.locator("li")).to_have_count(6)
    dialog.get_by_label("Parent category").select_option(label="Course / Week 2")
    with page.expect_response(lambda r: r.request.method == "PATCH" and "attachments" in r.request.post_data) as moved:
        button("Move", dialog).click()
    assert moved.value.ok
    expect(explorer.locator("li")).to_have_count(3)
    button("Week 2").click()
    page.reload(wait_until="networkidle")
    expect(button("Index.md")).to_be_visible()
    with page.expect_download() as download:
        button("schedule.csv").click()
    assert download.value.path().read_bytes() == b"Day,Topic"
    select("Index.md")
    select("Practice.md")
    button("Add tags").click()
    dialog.get_by_label("Tags").fill("Reviewed")
    button("Save", dialog).click()
    button("Trash selected").click()
    expect(explorer.locator("li")).to_have_count(2)
    button("Undo", page.locator(".toast")).click()
    expect(explorer.locator("li")).to_have_count(4)
    assert not errors, errors
    browser.close()
    print("File explorer passed")
