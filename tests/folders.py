"""Import a real directory tree through Chrome's native drag events and folder picker."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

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
    (deep / "ignored.bin").write_bytes(b"ignored")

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

    def export_folder(name, capture=False):
        button(name + " actions").first.click()
        if capture:
            page.screenshot(path=OUT / "after-folder-export.png", animations="disabled")
        with page.expect_download() as download:
            page.locator(".popover").get_by_text("Export folder as ZIP", exact=True).click()
        assert download.value.suggested_filename == name + ".zip"
        if capture:
            download.value.save_as(OUT / "folder-example.zip")
        return ZipFile(download.value.path())

    with export_folder("Folder A", capture=True) as archive:
        expected = {
            path.relative_to(root.parent).as_posix() + ("/" if path.is_dir() else ""):
                b"" if path.is_dir() else path.read_bytes()
            for path in [root, *root.rglob("*")] if path.suffix != ".bin"
        }
        assert sorted(archive.namelist()) == sorted(expected)
        for path, body in expected.items():
            assert archive.read(path) == body, path
    with export_folder("Projects") as archive:
        assert archive.namelist() == ["Projects/"]

    button("Import Markdown").click()
    for name in ["../outside.md", "/absolute.md", "a/../../b.md"]:
        unsafe = Path(temp) / "unsafe.zip"
        with ZipFile(unsafe, "w") as archive:
            archive.writestr("keep.md", "No partial imports")
            archive.writestr(name, "Unsafe")
        dialog.get_by_label("Markdown files").set_input_files(unsafe)
        expect(dialog.get_by_role("alert")).to_contain_text("invalid or duplicate path")
        expect(dialog.locator(".primary")).to_be_disabled()
    unsafe.write_bytes(b"broken")
    drop(dialog.locator(".drop"), unsafe)
    expect(dialog.get_by_role("alert")).to_contain_text("Could not read ZIP")
    dialog.get_by_label("Markdown files").set_input_files(OUT / "folder-example.zip")
    expect(button("Import 3")).to_be_enabled()
    expect(dialog).to_contain_text("Folder A/Projects/")
    expect(dialog).not_to_contain_text("new categories")
    button("Cancel").click()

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
    drop(dialog.locator(".drop"), deep / "ignored.bin")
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

    button("Exercises actions").click()
    button("Open category").click()
    with page.expect_download() as download:
        button("Export folder as ZIP").click()
    assert download.value.suggested_filename == "Exercises.zip"
    with ZipFile(download.value.path()) as archive:
        assert sorted(archive.namelist()) == [
            "Exercises/", "Exercises/Chapter 1/", "Exercises/Chapter 1/Trees/",
            "Exercises/Chapter 1/Trees/Intro.MD", "Exercises/Chapter 1/Trees/Practice.markdown",
        ]
    button("Exercises actions").click()
    button("Move to Trash").click()
    with export_folder("Folder A") as archive:
        assert "Folder A/References/" in archive.namelist()
        assert not any("Exercises" in path for path in archive.namelist())
        assert archive.read("Folder A/Basics/Intro.MD") == (deep / "Intro.MD").read_bytes()
        assert "Folder A/Basics/Intro (2).MD" in archive.namelist()

    for title in ["A/B", "A:B", "CON"]:
        button("References actions").click()
        page.locator(".popover").get_by_text("Add note", exact=True).click()
        dialog.get_by_label("Note title").fill(title)
        button("Create").click()
        page.locator(".cm-content").click()
        page.keyboard.insert_text(title)
    with export_folder("References") as archive:
        assert archive.read("References/A_B.md") == b"A/B"
        assert archive.read("References/A_B (2).md") == b"A:B"
        assert archive.read("References/_CON.md") == b"CON"
    drop(tree.get_by_role("button", name="References", exact=True), OUT.resolve() / "folder-example.zip")
    expect(dialog).to_contain_text("7 new categories")
    button("Import 3").click()
    button("Saved").wait_for()
    with export_folder("References") as archive:
        for path, body in expected.items():
            assert archive.read("References/" + path) == body, path
    assert not errors, errors
    browser.close()
    print("Folder import, reload, nested ZIP round trip, subtree and trash exclusion passed")
