"""Import a real directory tree through Chrome's native drag events and folder picker."""
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright
from browser_account import OUT, create_space, register

with sync_playwright() as pw, TemporaryDirectory() as temp:
    browser = pw.chromium.launch(channel="chrome")
    page = browser.new_page(viewport={"width": 1280, "height": 850})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    register(page)
    create_space(page, "Learning")
    session = page.context.new_cdp_session(page)

    def button(label):
        return page.get_by_role("button", name=label, exact=True)

    def drop(target, source, capture=False):
        target.scroll_into_view_if_needed()
        box = target.bounding_box()
        for event in ["dragEnter", "dragOver", "drop"]:
            session.send("Input.dispatchDragEvent", {
                "type": event,
                "x": box["x"] + box["width"] / 2,
                "y": box["y"] + box["height"] / 2,
                "data": {"items": [], "files": [str(source)], "dragOperationsMask": 1},
            })
            if event == "dragOver" and capture:
                expect(page.locator(".toast")).to_contain_text("Drop to import")
                page.screenshot(path=OUT / "folder-drag.png", animations="disabled")

    root = Path(temp) / "Folder A"
    for name in ["Basics", "Exercises", "Projects", "References"]:
        (root / name).mkdir(parents=True)
    deep = root / "Exercises" / "Chapter 1" / "Trees"
    deep.mkdir(parents=True)
    (root / "Basics" / "Intro.md").write_text("First introduction")
    (deep / "Intro.MD").write_bytes("Inside trees\r\n\r\n  🌳\r\n".encode())
    (deep / "Practice.markdown").write_text("Practice questions")
    (deep / "image.png").write_bytes(b"ignored")

    dialog = page.locator("dialog")
    drop(page.locator("main"), root, capture=True)
    expect(button("Import 3")).to_be_enabled()
    expect(dialog).to_contain_text("Folder A/Exercises/Chapter 1/Trees/Practice.markdown")
    expect(dialog).to_contain_text("7 new categories")
    expect(dialog).to_contain_text("1 skipped")
    expect(dialog).not_to_contain_text("share a name")
    page.screenshot(path=OUT / "after-folder-import.png", animations="disabled")
    button("Import 3").click()
    button("Saved").wait_for()
    page.reload(wait_until="networkidle")
    tree = page.locator(".sidebar")

    def expand(name):
        folder = tree.get_by_role("button", name=name, exact=True)
        if folder.get_attribute("aria-expanded") == "false":
            folder.click()

    for name in ["Folder A", "Exercises", "Chapter 1", "Trees", "Basics"]:
        expand(name)
    expect(tree.locator("[data-category]")).to_have_count(7)
    expect(tree.get_by_role("button", name="Intro", exact=True)).to_have_count(2)
    tree.get_by_role("button", name="Practice", exact=True).click()
    expect(page.locator(".prose")).to_contain_text("Practice questions")
    expect(page.locator(".crumb button")).to_have_text(["Learning", "Folder A", "Exercises", "Chapter 1", "Trees"])
    button("Saved").wait_for()
    page.screenshot(path=OUT / "after-folder-tree.png")

    page.set_viewport_size({"width": 390, "height": 844})
    drop(page.locator("main"), root)
    expect(button("Import 3")).to_be_enabled()
    assert dialog.evaluate("el => el.scrollWidth <= el.clientWidth")
    button("Cancel").click()
    page.set_viewport_size({"width": 1280, "height": 850})

    button("Import Markdown").click()
    with page.expect_file_chooser() as picker:
        button("Browse folder").click()
    picker.value.set_files(root)
    expect(dialog).to_contain_text("share a name")
    expect(dialog).not_to_contain_text("new categories")
    dialog.get_by_label("Duplicate names").select_option("Skip")
    button("Import 3").click()
    expect(page.locator(".toast")).to_have_text("No files imported")
    expect(tree.get_by_role("button", name="Intro", exact=True)).to_have_count(2)

    drop(tree.get_by_role("button", name="Projects", exact=True), deep)
    expect(button("Import 2")).to_be_enabled()
    expect(dialog.locator("select").nth(1).locator("option:checked")).to_have_text("Folder A / Projects")
    button("Import 2").click()
    expect(page.locator(".crumb button")).to_have_text(["Learning", "Folder A", "Projects", "Trees"])
    expect(tree.locator("[data-category]")).to_have_count(8)

    button("Import Markdown").click()
    drop(dialog.locator(".drop"), deep / "image.png")
    expect(dialog.get_by_role("alert")).to_contain_text("No Markdown files")
    drop(dialog.locator(".drop"), root)
    expect(button("Import 3")).to_be_enabled()
    button("Cancel").click()
    expect(tree.locator("[data-category]")).to_have_count(8)

    batch = Path(temp) / "Batch"
    batch.mkdir()
    for i in range(105):
        (batch / f"Note {i}.md").write_text("Batch note")
    drop(page.locator("main"), batch)
    expect(button("Import 105")).to_be_enabled()
    button("Cancel").click()

    broken = Path(temp) / "Broken"
    broken.mkdir()
    (broken / "Good.md").write_text("Do not import partially")
    (broken / "Bad.md").write_bytes(b"a\x00b")
    drop(page.locator("main"), broken)
    button("Import 2").click()
    expect(dialog.get_by_role("alert")).to_contain_text("Bad.md")
    button("Cancel").click()
    expect(tree.locator("[data-category]")).to_have_count(8)

    source = tree.locator(".treeRow").filter(has=button("Exercises"))
    destination = tree.locator(".treeRow").filter(has=button("References"))
    destination.scroll_into_view_if_needed()
    source.drag_to(destination)
    expect(button("References")).to_have_attribute("aria-expanded", "true")
    source.locator("+ .branch").get_by_role("button", name="Practice", exact=True).click()
    expect(page.locator(".crumb button")).to_have_text(
        ["Learning", "Folder A", "References", "Exercises", "Chapter 1", "Trees"]
    )
    drop(tree.get_by_role("button", name="Basics", exact=True), deep / "Intro.MD")
    dialog.get_by_label("Duplicate names").select_option("Replace existing")
    button("Import 1").click()
    expect(page.locator(".prose")).to_contain_text("Inside trees")
    expect(page.locator(".crumb button")).to_have_text(["Learning", "Folder A", "Basics"])
    drop(tree.get_by_role("button", name="Basics", exact=True), deep / "Intro.MD")
    button("Import 1").click()
    expect(page.locator(".document > h1")).to_have_text("Intro (2)")

    assert not errors, errors
    browser.close()
    print("Folder drop, nested paths, reload, folder picker, duplicates and cancellation passed")
