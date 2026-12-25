"""Verify PDF reading, local study tools, export and restore on a fresh account."""
import json
from playwright.sync_api import sync_playwright, expect
from browser_account import register, create_space, import_notes, OUT

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    source = browser.new_page()
    source.set_content("""
        <style>body{margin:70px;font:17px/1.6 Arial;color:#242735}small{color:#5954e8}
        h1{font-size:36px;margin:12px 0}h2{font-size:23px}aside{background:#efefff;padding:18px}</style>
        <small>COMPUTER SCIENCE &nbsp; / &nbsp; 04</small>
        <h1>Decision Trees</h1>
        <p>A decision tree divides data into smaller groups.</p>
        <h2>From features to predictions</h2>
        <p>Each internal node tests a feature. A leaf gives the prediction.</p>
        <aside>Think of a tree as a series of questions. Each answer takes you along a branch toward a leaf.</aside>
        <h2>Reducing complexity</h2>
        <p>Pruning removes branches to reduce overfitting. A smaller tree can generalize better to unseen examples.</p>
        <h1 style="break-before:page">Classification</h1><p>Classify a new example by following a path.</p>""")
    pdf = source.pdf(print_background=True)
    source.close()
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("response", lambda r: errors.append((r.status, r.url)) if r.status >= 400 else None)

    def button(name):
        return page.get_by_role("button", name=name, exact=True).first

    def nav(name):
        page.locator("nav.cluster button").filter(has_text=name).first.click()

    def snap(name):
        page.mouse.move(5, 5)
        page.wait_for_timeout(400)
        page.screenshot(path=OUT / ("phase5-after-" + name + ".png"), animations="disabled")
        print(name, errors)

    register(page, "Raka Putra")
    create_space(page, "Computer Science")
    import_notes(page, {"Decision Trees": "A decision tree divides data into smaller groups. Each internal node tests a feature. A leaf gives the prediction. Pruning removes branches to reduce overfitting."})
    nav("All Notes")
    page.locator(".noteRow button").first.click()
    page.wait_for_selector(".prose")
    snap("reader")
    button("Learning assistant").click()
    button("Summarize locally").click()
    expect(page.locator(".assistantForm .materialText")).to_contain_text("tree")
    snap("assistant")
    button("Close").click()
    button("Attach PDF").click()
    page.locator("dialog input[type=file]").set_input_files({"name":"Decision Trees.pdf","mimeType":"application/pdf","buffer":pdf})
    button("Open PDF").click()
    page.wait_for_timeout(1600)
    snap("open")
    target = page.locator(".textLayer span").filter(has_text="A decision tree divides").first
    target.wait_for(timeout=9000)
    target.evaluate("(el) => window.getSelection().selectAllChildren(el)")
    button("Highlight").click()
    page.get_by_label("Annotation comment").fill("A split creates smaller groups of related examples.")
    button("green").click()
    with page.expect_response(lambda r: r.request.method == "PATCH" and "smaller groups of related" in r.request.post_data) as patch:
        button("Save annotation").click()
    assert patch.value.ok, patch.value.text()[:500]
    expect(page.locator(".pdfHighlight span").first).to_be_visible()
    snap("highlight")
    button("Zoom in").click()
    target.wait_for()
    expect(page.locator(".pdfHighlight span").first).to_be_visible()
    first = target.bounding_box()
    highlight = page.locator(".pdfHighlight span").first.bounding_box()
    assert abs(first["x"] - highlight["x"]) < 3 and abs(first["y"] - highlight["y"]) < 3
    button("Next page").click()
    expect(page.locator(".textLayer")).to_contain_text("Classification")
    button("Page note").click()
    page.get_by_label("Annotation comment").fill("Review classification examples.")
    button("Save annotation").click()
    button("Page 1").click()
    button("Fit page width").click()
    target.wait_for()
    button("Add to note").click()
    button("Flashcard").click()
    expect(page.get_by_label("Answer", exact=True)).to_have_value("A decision tree divides data into smaller groups.\n\nA split creates smaller groups of related examples.")
    page.get_by_label("Question", exact=True).fill("What does a decision tree do?")
    button("Create flashcard").click()
    page.wait_for_timeout(1300)
    page.reload(wait_until="networkidle")
    target.wait_for()
    expect(page.locator(".pdfPanel article")).to_have_count(2)
    snap("pdf")
    button("Linked note").click()
    expect(page.locator(".prose")).to_contain_text("smaller groups of related examples")
    page.set_viewport_size({"width":360,"height":800})
    snap("mobile")
    page.locator(".pdfAttachment").click()
    target.wait_for()
    snap("mobile-pdf")
    button("Toggle annotations").click()
    expect(page.locator(".pdfPanel article")).to_have_count(2)
    button("Close annotations").click()
    page.set_viewport_size({"width":1440,"height":900})
    nav("Study")
    with page.expect_download() as cards:
        button("Export cards for Anki").click()
    assert "decision tree" in cards.value.path().read_text(encoding="utf8")
    button("Settings").click()
    button("Workspace Data").click()
    with page.expect_download() as backup:
        button("Export workspace").click()
    data = json.loads(backup.value.path().read_text(encoding="utf8"))
    assert data["documents"][0]["file"].startswith("JVBER")
    nav("PDFs")
    snap("library")
    button("Delete PDF").click()
    button("Confirm").click()
    expect(button("Choose PDF")).to_be_visible()
    page.wait_for_timeout(900)
    button("Settings").click()
    button("Workspace Data").click()
    page.locator("input[type=file]").set_input_files({"name":"backup.json","mimeType":"application/json","buffer":json.dumps(data).encode()})
    button("Confirm").click()
    nav("PDFs")
    page.locator(".cardPrompt").first.click()
    target.wait_for()
    expect(page.locator(".pdfPanel article")).to_have_count(2)
    page.wait_for_timeout(1000)
    page.reload(wait_until="networkidle")
    target.wait_for()
    # Enable the provider UI on the isolated test page and intercept all assistant requests.
    calls = []

    def answer(route):
        calls.append(route.request.post_data_json)
        route.fulfill(json={"answer": "The passage describes a split into smaller groups."})

    page.route("**/api/workspace/assistant", answer)
    page.locator("#app").evaluate("el => Object.assign(el.dataset, {model:'test-model',provider:'model.test'})")
    target.evaluate("(el) => window.getSelection().selectAllChildren(el)")
    button("Highlight").wait_for()
    button("Assistant").click()
    button("Explain in simple terms").click()
    assert not calls
    button("Send to AI").click()
    expect(page.locator(".assistantForm .materialText")).to_contain_text("describes a split")
    assert calls == [{"source":"A decision tree divides data into smaller groups.","question":"Explain in simple terms"}]
    page.locator(".assistantForm").get_by_role("button", name="Add to note").click()
    button("Linked note").click()
    expect(page.locator(".prose")).to_contain_text("describes a split")
    nav("PDFs")
    button("Import PDF").click()
    page.locator("dialog input[type=file]").set_input_files({"name":"Broken.pdf","mimeType":"application/pdf","buffer":b"incorrect file contents"})
    button("Open PDF").click()
    expect(page.locator("dialog [role=alert]")).to_contain_text("Could not open")
    button("Close").click()
    expect(page.locator(".cardPrompt")).to_have_count(1)
    assert not errors, errors
    print("PDF, annotations, local assistant, flashcard, Anki export, backup and restore passed")
    browser.close()
