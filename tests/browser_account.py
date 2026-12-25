"""Create a fresh user per browser run. Never use an existing workspace for these tests."""
import os
import secrets
from pathlib import Path

BASE = os.getenv("NODEMD_URL", "http://localhost:8000").rstrip("/")
OUT = Path("storage/evidence")


def register(page, name="Test Reader", capture=False):
    email = f"node-check-{secrets.token_hex(10)}@example.test"
    password = secrets.token_urlsafe(24)
    print("Test account", email, flush=True)
    page.set_default_navigation_timeout(90000)
    page.set_default_timeout(30000)
    page.goto(BASE + "/", wait_until="networkidle")
    if capture:
        page.screenshot(path=OUT / "login.png")
    page.get_by_role("link", name="Create account").click()
    page.locator("[name=name]").fill(name)
    page.locator("[name=email]").fill(email)
    page.locator("[name=password]").fill(password)
    page.locator("[name=password_confirmation]").fill(password)
    page.get_by_role("button", name="Create account").click()
    page.wait_for_selector(".startSpace, [role=alert]", timeout=90000)
    if not page.locator(".startSpace").count():
        raise AssertionError(page.locator("body").inner_text()[:300])
    page.get_by_role("button", name="Create learning space").wait_for()
    return email, password


def create_space(page, name):
    page.get_by_role("button", name="Create learning space").click()
    page.locator("dialog input").first.fill(name)
    with page.expect_response(lambda r: r.request.method == "PATCH" and name in r.request.post_data) as saved:
        page.locator("dialog button.primary").click()
    assert saved.value.status == 200
    page.get_by_role("heading", name=name, exact=True).wait_for()


def import_notes(page, notes, learning=False):
    page.locator(".startSpace button:has-text('Import Markdown')").click()
    page.get_by_label("Markdown files", exact=True).set_input_files([
        {"name": name + ".md", "mimeType":"text/markdown", "buffer":body.encode()}
        for name,body in notes.items()
    ])
    if learning:
        page.locator('dialog select').nth(2).select_option("Learning")
    page.locator('dialog button.primary').click()
    page.wait_for_selector(".document")
    page.locator('.tabs [aria-label="Close tab"]').first.click()
    page.locator("nav.cluster button:has-text('Home')").click()

