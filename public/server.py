import json
import os
import urllib.parse
import urllib.request
import re
import html
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA_FILE = Path(os.environ.get("IIDE_DATA_FILE", ROOT / ".server-data" / "trips.json"))
DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
TELEGRAM_CHANNEL = "IT_2026_stydentka"


def fetch_telegram_posts(channel):
    url = f"https://t.me/s/{urllib.parse.quote(channel)}"
    request = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0",
            "Accept-Language": "uk-UA,en;q=0.8",
        },
    )
    with urllib.request.urlopen(request, timeout=15) as response:
        source = response.read().decode("utf-8", errors="replace")

    title_match = re.search(r"<title>(.*?)\s*[–-]\s*Telegram</title>", source)
    title = html.unescape(title_match.group(1)).strip() if title_match else channel
    wraps = re.split(r'<div class="tgme_widget_message_wrap[^"]*"', source)[1:]
    posts = []

    for wrap in wraps:
        post_match = re.search(r'data-post="([^"/]+/(\d+))"', wrap)
        if not post_match:
            continue
        post_id = post_match.group(1)
        post_number = post_match.group(2)
        view_match = re.search(
            r'<span class="tgme_widget_message_views">([\d.,KMB]+)</span>',
            wrap,
        )
        date_match = re.search(r'<time datetime="([^"]+)"', wrap)
        reaction_matches = re.findall(
            r'<span class="tgme_reaction">.*?<b[^>]*>.*?</b>.*?(\d[\d.,]*)</span>',
            wrap,
            flags=re.DOTALL,
        )

        text_match = re.search(
            r'<div class="tgme_widget_message_text[^"]*"[^>]*>(.*?)</div>\s*</div>',
            wrap,
            flags=re.DOTALL,
        )
        if text_match:
            text = re.sub(r"<br\s*/?>", " ", text_match.group(1))
            text = re.sub(r"<[^>]+>", " ", text)
            text = html.unescape(text)
            text = re.sub(r"\s+", " ", text).strip()
        else:
            text = f"Допис #{post_number}"

        views = parse_compact_number(view_match.group(1)) if view_match else 0
        reactions = sum(parse_compact_number(value) for value in reaction_matches)
        date = date_match.group(1)[:10] if date_match else ""
        posts.append({
            "id": post_id,
            "title": text[:100] if text else f"Допис #{post_number}",
            "date": date,
            "views": views,
            "reactions": reactions,
            "clicks": 0,
        })

    return {"channel": channel, "title": title, "posts": posts}


def parse_compact_number(value):
    cleaned = value.strip().replace(" ", "").replace(",", "").upper()
    multiplier = 1
    if cleaned.endswith("K"):
        cleaned = cleaned[:-1]
        multiplier = 1000
    elif cleaned.endswith("M"):
        cleaned = cleaned[:-1]
        multiplier = 1000000
    elif cleaned.endswith("B"):
        cleaned = cleaned[:-1]
        multiplier = 1000000000
    try:
        number = float(cleaned)
        return int(number * multiplier)
    except ValueError:
        return 0


def read_trips():
    try:
        if not DATA_FILE.exists():
            DATA_FILE.write_text("[]", encoding="utf-8")
        value = json.loads(DATA_FILE.read_text(encoding="utf-8"))
        return value if isinstance(value, list) else []
    except Exception:
        return []


def write_trips(trips):
    temp = DATA_FILE.with_suffix(".tmp")
    temp.write_text(json.dumps(trips, ensure_ascii=False), encoding="utf-8")
    temp.replace(DATA_FILE)


class IideHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_json(self, status, value):
        body = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_json(204, {})

    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        if path == "/api/telegram":
            try:
                self.send_json(200, fetch_telegram_posts(TELEGRAM_CHANNEL))
            except Exception as error:
                self.send_json(502, {"error": f"Не вдалося отримати дані Telegram: {error}"})
        elif path == "/api/health":
            self.send_json(200, {"ok": True, "service": "iide"})
        elif path == "/api/trips":
            self.send_json(200, read_trips())
        else:
            super().do_GET()

    def do_PUT(self):
        path = urllib.parse.urlparse(self.path).path
        prefix = "/api/trips/"
        if not path.startswith(prefix):
            self.send_json(404, {"error": "Not found"})
            return

        trip_id = urllib.parse.unquote(path[len(prefix):])
        try:
            length = int(self.headers.get("Content-Length", "0"))
            trip = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            self.send_json(400, {"error": "Invalid JSON"})
            return

        if trip.get("id") != trip_id:
            self.send_json(400, {"error": "Trip ID does not match request URL"})
            return
        if not str(trip.get("routeName", "")).strip() or not str(trip.get("nextStop", "")).strip():
            self.send_json(400, {"error": "Route and next stop are required"})
            return

        trips = [item for item in read_trips() if item.get("id") != trip_id]
        trips.append(trip)
        write_trips(trips)
        self.send_json(200, {"ok": True, "trip": trip})

    def do_DELETE(self):
        path = urllib.parse.urlparse(self.path).path
        prefix = "/api/trips/"
        if not path.startswith(prefix):
            self.send_json(404, {"error": "Not found"})
            return

        trip_id = urllib.parse.unquote(path[len(prefix):])
        trips = [item for item in read_trips() if item.get("id") != trip_id]
        write_trips(trips)
        self.send_json(200, {"ok": True})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8765"))
    server = ThreadingHTTPServer(("0.0.0.0", port), IideHandler)
    print(f"Iide server listening on port {port}", flush=True)
    server.serve_forever()
