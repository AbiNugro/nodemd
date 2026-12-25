"""Import, edit, download and restore local attachments."""
from base64 import b64decode
import json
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

    def drop(target, source):
        target.scroll_into_view_if_needed()
        box = target.bounding_box()
        for event in ["dragEnter", "dragOver", "drop"]:
            session.send("Input.dispatchDragEvent", {
                "type": event,
                "x": box["x"] + box["width"] / 2,
                "y": box["y"] + box["height"] / 2,
                "data": {"items": [], "files": [str(source)], "dragOperationsMask": 1},
            })

    def export_folder(name):
        button(name + " actions").click()
        with page.expect_download() as download:
            page.locator(".popover").get_by_text("Export folder as ZIP", exact=True).click()
        return ZipFile(download.value.path())

    image = b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
    materials = Path(temp) / "Materials.zip"
    with ZipFile(materials, "w") as archive:
        archive.writestr("Materials/assets/map 1.png", image)
        archive.writestr("Materials/assets/handout.txt", b"Attachment contents")
        archive.writestr("Materials/week/Guide.md", "![Map](../assets/map%201.png)\n\n[Download](../assets/handout.txt)")
    drop(page.locator("main"), materials)
    button("Import 3").click()
    expect(page.locator(".document > h1")).to_have_text("Guide")
    button("Saved").wait_for()
    page.reload(wait_until="networkidle")
    expect(page.locator(".prose img")).to_have_js_property("naturalWidth", 1)
    with page.expect_download() as handout:
        page.get_by_role("link", name="Download", exact=True).click()
    assert handout.value.path().read_bytes() == b"Attachment contents"
    assert handout.value.suggested_filename == "handout.txt"
    button("Edit").click()
    page.locator(".cm-content").click()
    page.keyboard.press("Control+End")
    page.keyboard.press("Enter")
    page.keyboard.press("Enter")
    with page.expect_file_chooser() as picker:
        button("Attach files").click()
    picker.value.set_files({"name": "sample.txt", "mimeType": "text/plain", "buffer": b"example"})
    expect(page.locator(".cm-content")).to_contain_text("[sample.txt](sample.txt)")
    page.keyboard.press("Enter")
    page.locator(".cm-content").evaluate("""(el, bytes) => {
        const data = new DataTransfer()
        data.items.add(new File([new Uint8Array(bytes)], 'clip.png', {type:'image/png'}))
        el.dispatchEvent(new ClipboardEvent('paste', {clipboardData:data, bubbles:true, cancelable:true}))
    }""", list(image))
    expect(page.locator(".cm-content")).to_contain_text("![clip.png](clip.png)")
    photo = Path(temp) / "clip.png"
    photo.write_bytes(image)
    drop(page.locator(".cm-content"), photo)
    expect(page.locator(".cm-content")).to_contain_text("clip%20%282%29.png")
    button("Read").click()
    button("Saved").wait_for()
    page.wait_for_function("Array.from(document.querySelectorAll('.prose img')).filter(i => i.naturalWidth === 1).length === 3")
    page.screenshot(path=OUT / "attachments.png", animations="disabled")
    with export_folder("Materials") as archive:
        assert archive.read("Materials/assets/map 1.png") == image
        assert archive.read("Materials/assets/handout.txt") == b"Attachment contents"
        assert archive.read("Materials/week/clip.png") == archive.read("Materials/week/clip (2).png") == image
        assert archive.read("Materials/week/sample.txt") == b"example"
    button("Settings").click()
    button("Workspace Data").click()
    with page.expect_download() as backup:
        button("Export workspace").click()
    data = json.loads(backup.value.path().read_text(encoding="utf8"))
    assert len(data["attachments"]) == 5
    assert all(item["file"] for item in data["attachments"])
    button("assets actions").click()
    button("Open category").click()
    expect(button("Download attachment")).to_have_count(2)
    button("Delete attachment").first.click()
    button("Confirm").click()
    expect(button("Download attachment")).to_have_count(1)
    page.wait_for_timeout(900)
    button("Settings").click()
    button("Workspace Data").click()
    page.locator("input[type=file]").set_input_files({"name":"backup.json","mimeType":"application/json","buffer":json.dumps(data).encode()})
    button("Confirm").click()
    page.wait_for_timeout(900)
    page.reload(wait_until="networkidle")
    with export_folder("Materials") as archive:
        assert archive.read("Materials/assets/map 1.png") == image
        assert archive.read("Materials/assets/handout.txt") == b"Attachment contents"
    button("Materials actions").click()
    page.locator(".popover").get_by_text("Duplicate", exact=True).click()
    with export_folder("Materials copy") as archive:
        assert archive.read("Materials copy/assets/map 1.png") == image
        assert archive.read("Materials copy/week/sample.txt") == b"example"
    button("Files").click()
    explorer = page.locator(".explorer")
    explorer.get_by_role("button", name="Materials", exact=True).click()
    explorer.get_by_role("button", name="assets", exact=True).click()
    explorer.get_by_role("button", name="Options for map 1.png").click()
    button("Rename").click()
    page.locator("dialog").get_by_label("Name", exact=True).fill("map #2.png")
    button("Save").click()
    expect(explorer).to_contain_text("map #2.png")
    explorer.get_by_label("Select all visible items").check()
    source = explorer.locator("li").filter(has_text="map #2.png")
    destination = page.locator(".sidebar .treeRow").filter(has=button("week"))
    with page.expect_response(lambda r: r.request.method == "PATCH" and "attachments" in r.request.post_data
                              and "handout.txt" in r.request.post_data) as moved:
        source.drag_to(destination)
    assert moved.value.ok
    expect(explorer).to_contain_text("This folder is empty")
    page.reload(wait_until="networkidle")
    with export_folder("Materials") as archive:
        guide = archive.read("Materials/week/Guide.md").decode()
        assert "![Map](map%20%232.png)" in guide, guide
        assert "[Download](handout.txt)" in guide, guide
        assert archive.read("Materials/week/map #2.png") == image
    with export_folder("Materials copy") as archive:
        assert "../assets/map%201.png" in archive.read("Materials copy/week/Guide.md").decode()
    assert not errors, errors
    browser.close()
    print("Attachment import, clipboard, drop, ZIP and backup restore passed")
