"""Draw og.png (the link preview image) with the site's own share card.

Usage (from the repository folder): python3 tools/make_og.py
Needs: pip install playwright pillow && playwright install chromium
"""
import asyncio, base64, functools, http.server, io, os, threading
from urllib.parse import quote
from PIL import Image
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUILD = "b=bodies-10,heads-10,wings-10,generators-05&c=c9782e,d8e2e6&n=" + quote("나만의 우주선을 조립해 보세요")


async def main(port):
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await (await browser.new_context(viewport={"width": 1440, "height": 1000}, locale="ko-KR")).new_page()
        await page.goto(f"http://localhost:{port}/index.html#{BUILD}")
        await page.wait_for_function("typeof window.__renderCard === 'function'")
        data = await page.evaluate("window.__renderCard(false)")
        await browser.close()
    image = Image.open(io.BytesIO(base64.b64decode(data.split(",")[1]))).convert("RGB")
    image.resize((1200, 675), Image.LANCZOS).save(os.path.join(ROOT, "og.png"))
    print("wrote og.png")


if __name__ == "__main__":
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    server = http.server.ThreadingHTTPServer(("localhost", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        asyncio.run(main(server.server_address[1]))
    finally:
        server.shutdown()
