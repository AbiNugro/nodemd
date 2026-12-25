"""Exercise scheduling, reviews, and backups on a fresh NodeMD account."""
import json
from playwright.sync_api import sync_playwright, expect
from browser_account import register, create_space, import_notes

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("response", lambda r: errors.append((r.status, r.url)) if r.status >= 400 else None)
    page.clock.install()
    register(page, "Raka Putra")
    create_space(page, "Computer Science")

    def button(label):
        return page.get_by_role("button", name=label, exact=True).first

    def navigate(label):
        page.locator("nav.cluster button").filter(has_text=label).first.click()

    def card(question, answer):
        button("New flashcard").click()
        page.get_by_label("Question", exact=True).fill(question)
        page.get_by_label("Answer", exact=True).fill(answer)
        button("Create flashcard").click()

    navigate("Study")
    expect(page.locator(".studyHero")).to_contain_text("Build your first deck")
    navigate("Home")
    import_notes(page, {"Decision Trees": "A tree splits data by feature values.",
                        "Data Structures": "Each node can have multiple children."})
    navigate("All Notes")
    page.locator(".noteRow").filter(has_text="Decision Trees").locator("button").first.click()
    card("What is a leaf node?", "A terminal node that gives a prediction.")
    navigate("Study")
    card("What is the root of a tree?", "The topmost node.")
    card("How do decision trees split data?", "By comparing feature values.")
    card("What does pruning do?", "Removes branches to reduce overfitting.")
    expect(page.locator(".cardRow")).to_have_count(4)
    button("Edit flashcard").click()
    page.get_by_label("Question", exact=True).fill("What is a leaf in a decision tree?")
    button("Save changes").click()
    expect(page.locator(".studyHero")).to_contain_text("4 cards due")
    navigate("Home")
    page.locator(".reviewQueue button").filter(has_text="4 flashcards due").click()
    expect(page.locator(".recall")).to_contain_text("What is a leaf in a decision tree?")
    page.keyboard.press("Space")
    expect(page.locator(".recall")).to_contain_text("A terminal node")
    page.keyboard.press("1")
    for rating in ["Hard", "Good", "Easy"]:
        page.locator(".reviewSession button.primary").click()
        page.locator(".ratingGrid button").filter(has_text=rating).click()
    expect(page.locator(".recall")).to_contain_text("4 cards reviewed")
    button("Done").click()
    expect(page.locator(".studyHero")).to_contain_text("All caught up")
    expect(page.locator(".sessionRow")).to_have_count(1)
    page.wait_for_timeout(1100)
    page.reload(wait_until="networkidle")
    expect(page.locator(".sessionRow")).to_have_count(1)
    expect(page.locator(".cardRow")).to_have_count(4)
    page.clock.fast_forward(605000)
    expect(page.locator(".studyHero")).to_contain_text("1 card due")
    button("Settings").click()
    button("Workspace Data").click()
    with page.expect_download() as backup:
        button("Export workspace").click()
    data = json.loads(backup.value.path().read_text(encoding="utf8"))
    assert [c["interval_days"] for c in data["cards"]] == [0, 1, 2, 4]
    assert data["cards"][0]["due"] - data["cards"][0]["last_review"] == 600000
    page.locator("input[type=file]").set_input_files({
        "name": "NodeMD.json", "mimeType": "application/json", "buffer": json.dumps(data).encode()
    })
    button("Confirm").click()
    navigate("Study")
    expect(page.locator(".sessionRow")).to_have_count(1)
    button("Toggle theme").click()
    page.set_viewport_size({"width": 360, "height": 800})
    assert page.locator(".scroll:has(.studyPage)").evaluate("el => el.scrollWidth <= el.clientWidth")
    button("Start review").click()
    page.locator(".reviewSession button.primary").click()
    expect(page.locator(".ratingGrid button")).to_have_count(4)
    assert page.locator(".scroll:has(.studyPage)").evaluate("el => el.scrollWidth <= el.clientWidth")
    page.locator(".ratingGrid button").filter(has_text="Good").click()
    button("Done").click()
    button("Delete flashcard").click()
    button("Confirm").click()
    expect(page.locator(".cardRow")).to_have_count(3)
    page.set_viewport_size({"width": 1440, "height": 900})
    page.locator(".cardPrompt").first.click()
    button("Open note").click()
    page.locator(".top [aria-label='More options']").click()
    page.locator(".popover button").filter(has_text="Move to Trash").click()
    navigate("Study")
    expect(page.locator(".cardRow")).to_have_count(0)
    navigate("Trash")
    page.locator(".row button").filter(has_text="Restore").first.click()
    navigate("Study")
    expect(page.locator(".cardRow")).to_have_count(3)
    page.wait_for_timeout(1100)
    page.reload(wait_until="networkidle")
    expect(page.locator(".cardRow")).to_have_count(3)
    expect(page.locator(".sessionRow")).to_have_count(2)
    assert not errors, errors
    print("Flashcards, scheduling, backup, mobile review passed")
    browser.close()
