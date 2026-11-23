"""
Screenshot the running web console (uvicorn on :8000) with Playwright:
the city scene (white model + roads + traffic flow + navigating robot)
and the default procedural scene.

Prereq:  python -m uvicorn server.app:app --port 8000  (gs env)
Run:     python -m tests.generate_console_screenshots
"""

import os
import sys

from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8000"
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "docs", "screenshots")


def _wait_live(page, timeout_ms: int = 15000):
    page.wait_for_selector('.status[data-s="live"]', timeout=timeout_ms)


def shoot_city(page):
    page.goto(BASE)
    page.wait_for_selector("select")
    # environment -> 城市街景(mini city + 交通流)
    page.select_option("select", "city")
    page.click("text=连接仿真")
    _wait_live(page)
    # let the traffic flow and the robot drive a bit
    page.click("text=播放")
    page.wait_for_timeout(4000)
    stage = page.locator(".stage")
    stage.screenshot(
        path=os.path.join(OUT_DIR, "console_city_view.png"))
    # full-page variant with config / metrics panels
    page.screenshot(
        path=os.path.join(OUT_DIR, "console_city_full.png"))
    page.click("text=暂停")


def shoot_procedural(page):
    page.goto(BASE)
    page.wait_for_selector("select")
    page.click("text=连接仿真")
    _wait_live(page)
    page.click("text=播放")
    page.wait_for_timeout(2500)
    page.locator(".stage").screenshot(
        path=os.path.join(OUT_DIR, "console_procedural_view.png"))
    page.click("text=暂停")


def shoot_ego(page):
    """City scene with the autonomous ego vehicle driving a cross-city
    route (A* + Pure Pursuit) through the traffic flow."""
    page.goto(BASE)
    page.wait_for_selector("select")
    page.select_option("select", "city")
    page.click("text=连接仿真")
    _wait_live(page)
    page.click("text=播放")
    # let the ego vehicle drive a visible stretch of its 700 m route
    page.wait_for_timeout(12000)
    panel = page.locator(".metrics").inner_text()
    stage = page.locator(".stage")
    stage.screenshot(path=os.path.join(OUT_DIR, "console_ego_drive.png"))
    page.screenshot(path=os.path.join(OUT_DIR, "console_ego_full.png"))
    page.click("text=暂停")
    return panel


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1600, "height": 950})
        try:
            panel = shoot_ego(page)
            print("[OK] console_ego_drive.png / console_ego_full.png")
            print("PANEL>>>", panel.replace("\n", " | ")[:400])
            shoot_city(page)
            print("[OK] console_city_view.png / console_city_full.png")
            shoot_procedural(page)
            print("[OK] console_procedural_view.png")
        finally:
            browser.close()


if __name__ == "__main__":
    main()
