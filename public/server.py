import json
import html
import os
import re
import urllib.parse
import urllib.request
from urllib.error import HTTPError, URLError
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA_FILE = Path(os.environ.get("IIDE_DATA_FILE", ROOT / ".server-data" / "trips.json"))
DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SUPABASE_PUBLISHABLE_KEY = os.environ.get("SUPABASE_PUBLISHABLE_KEY", "")


def has_supabase_storage():
    if bool(SUPABASE_URL) != bool(SUPABASE_PUBLISHABLE_KEY):
        raise RuntimeError("Both SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be configured")
    return bool(SUPABASE_URL)


def supabase_request(method, endpoint, body=None, prefer=None):
    if not has_supabase_storage():
        raise RuntimeError("Supabase storage is not configured")
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    headers = {
        "apikey": SUPABASE_PUBLISHABLE_KEY,
        "Accept": "application/json",
    }
    if body is not None:
        headers["Content-Type"] = "application/json"
    if prefer:
        headers["Prefer"] = prefer
    request = urllib.request.Request(
        f"{SUPABASE_URL}/rest/v1/{endpoint}",
        data=data,
        headers=headers,
        method=method,
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            response_body = response.read()
    except (HTTPError, URLError, TimeoutError) as error:
        detail = error.read().decode("utf-8", errors="replace") if isinstance(error, HTTPError) else str(error)
        raise RuntimeError(f"Supabase request failed: {detail}") from error
    return json.loads(response_body.decode("utf-8")) if response_body else None
TELEGRAM_CHANNEL = "IT_2026_stydentka"


def parse_compact_number(value):
    cleaned = value.strip().replace(" ", "").replace(",", "").upper()
    multiplier = 1
    if cleaned.endswith("K"):
        cleaned, multiplier = cleaned[:-1], 1000
    elif cleaned.endswith("M"):
        cleaned, multiplier = cleaned[:-1], 1000000
    elif cleaned.endswith("B"):
        cleaned, multiplier = cleaned[:-1], 1000000000
    try:
        return int(float(cleaned) * multiplier)
    except ValueError:
        return 0


def normalize_telegram_channel(value):
    raw = str(value or "").strip()
    if raw.startswith("@"):
        raw = raw[1:]
    parsed = urllib.parse.urlparse(raw if "://" in raw else f"https://{raw}")
    if parsed.hostname and parsed.hostname.lower() in {"t.me", "www.t.me", "telegram.me", "www.telegram.me"}:
        raw = parsed.path.strip("/")
    raw = raw.split("/", 1)[0].strip()
    if not re.fullmatch(r"[A-Za-z0-9_]{5,32}", raw):
        raise ValueError("Введіть посилання на публічний канал Telegram")
    return raw


def fetch_telegram_posts(channel):
    channel = normalize_telegram_channel(channel)
    request = urllib.request.Request(
        f"https://t.me/s/{urllib.parse.quote(channel)}",
        headers={"User-Agent": "Mozilla/5.0", "Accept-Language": "uk-UA,en;q=0.8"},
    )
    with urllib.request.urlopen(request, timeout=15) as response:
        source = response.read().decode("utf-8", errors="replace")

    title_match = re.search(r"<title>(.*?)\s*[–-]\s*Telegram</title>", source)
    title = html.unescape(title_match.group(1)).strip() if title_match else channel
    posts = []
    for wrap in re.split(r'<div class="tgme_widget_message_wrap[^"]*"', source)[1:]:
        post_match = re.search(r'data-post="([^"/]+/(\d+))"', wrap)
        if not post_match:
            continue
        post_id, post_number = post_match.groups()
        views_match = re.search(
            r'<span class="tgme_widget_message_views">([\d.,KMB]+)</span>', wrap
        )
        date_match = re.search(r'<time datetime="([^"]+)"', wrap)
        reaction_values = re.findall(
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
            text = html.unescape(re.sub(r"<[^>]+>", " ", text))
            text = re.sub(r"\s+", " ", text).strip()
        else:
            text = f"Допис #{post_number}"
        posts.append({
            "id": post_id,
            "title": text[:100] if text else f"Допис #{post_number}",
            "date": date_match.group(1)[:10] if date_match else "",
            "views": parse_compact_number(views_match.group(1)) if views_match else 0,
            "reactions": sum(parse_compact_number(value) for value in reaction_values),
            "clicks": 0,
        })

    return {"channel": channel, "title": title, "posts": posts}


def read_trips():
    if has_supabase_storage():
        rows = supabase_request("GET", "trips?select=trip&order=updated_at.desc") or []
        return [row["trip"] for row in rows]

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


def save_trip(trip):
    if has_supabase_storage():
        supabase_request(
            "POST",
            "trips?on_conflict=id",
            [{"id": trip["id"], "trip": trip}],
            prefer="resolution=merge-duplicates,return=minimal",
        )
        return
    trips = [item for item in read_trips() if item.get("id") != trip["id"]]
    trips.append(trip)
    write_trips(trips)


def delete_trip(trip_id):
    if has_supabase_storage():
        query = urllib.parse.urlencode({"id": f"eq.{trip_id}"})
        supabase_request("DELETE", f"trips?{query}", prefer="return=minimal")
        return
    write_trips([item for item in read_trips() if item.get("id") != trip_id])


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
        if path == "/api/health":
            self.send_json(200, {"ok": True, "service": "iide"})
        elif path == "/api/trips":
            try:
                self.send_json(200, read_trips())
            except Exception as error:
                self.send_json(502, {"error": str(error)})
        elif path == "/api/telegram":
            try:
                query = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                requested_channel = query.get("channel", [TELEGRAM_CHANNEL])[0]
                self.send_json(200, fetch_telegram_posts(requested_channel))
            except Exception as error:
                self.send_json(502, {"error": f"Не вдалося отримати дані Telegram: {error}"})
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

        try:
            save_trip(trip)
        except Exception as error:
            self.send_json(502, {"error": str(error)})
            return
        self.send_json(200, {"ok": True, "trip": trip})

    def do_DELETE(self):
        path = urllib.parse.urlparse(self.path).path
        prefix = "/api/trips/"
        if not path.startswith(prefix):
            self.send_json(404, {"error": "Not found"})
            return

        trip_id = urllib.parse.unquote(path[len(prefix):])
        try:
            delete_trip(trip_id)
        except Exception as error:
            self.send_json(502, {"error": str(error)})
            return
        self.send_json(200, {"ok": True})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8765"))
    server = ThreadingHTTPServer(("0.0.0.0", port), IideHandler)
    print(f"Iide server listening on port {port}", flush=True)
    server.serve_forever()
