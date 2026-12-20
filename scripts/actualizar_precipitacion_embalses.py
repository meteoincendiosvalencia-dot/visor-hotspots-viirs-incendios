"""Captura manual de acumulados publicados por Embalses.net (sin fechas individuales)."""
import json
import math
from datetime import datetime, timezone, timedelta
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit, parse_qs
from urllib.request import build_opener, HTTPRedirectHandler, Request

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "hidrologia-saih/datos/precipitacion_embalses.json"
INVENTORY = OUT.with_name("estaciones.geojson")
SOURCE = "https://www.embalses.net/cuenca-7-jucar.html"

class MapData(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if values.get("id") == "mapa" and values.get("data-mapa-datos"):
            self.links.append(values["data-mapa-datos"])

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def get(url):
    request = Request(url, headers={"User-Agent": "MetVlc-hidrologia (captura manual; enlace y atribucion en visor)"})
    with build_opener(NoRedirect()).open(request, timeout=30) as response:
        body = response.read(4_000_001)
        if len(body) > 4_000_000:
            raise ValueError("Respuesta demasiado grande")
        return body.decode("utf-8")

def data_url(html):
    parser = MapData()
    parser.feed(html)
    if len(parser.links) != 1:
        raise ValueError("No se encuentra el enlace de datos del mapa")
    url = urljoin(SOURCE, parser.links[0])
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.netloc != "www.embalses.net" or parts.path != "/mapa-puntos.php" or parse_qs(parts.query).get("ambito") != ["cuenca-7"]:
        raise ValueError("Enlace de datos inesperado")
    return url

def row_lists(obj):
    if isinstance(obj, list):
        if any(isinstance(r, list) and len(r) >= 9 and r[2] == "P" for r in obj):
            yield obj
        else:
            for v in obj:
                yield from row_lists(v)
    elif isinstance(obj, dict):
        for v in obj.values():
            yield from row_lists(v)

def distance(a, b):
    x, y = map(math.radians, a)
    X, Y = map(math.radians, b)
    t = math.sin((Y-y)/2)**2 + math.cos(y)*math.cos(Y)*math.sin((X-x)/2)**2
    return 12742 * math.asin(math.sqrt(min(1, t)))

def number(v):
    return v if type(v) in (float, int) and math.isfinite(v) and v >= 0 else None

def build_snapshot(payload, inventory, captured_at):
    lists = list(row_lists(payload))
    if len(lists) != 1:
        raise ValueError("Formato de puntos inesperado")
    targets = [f for f in inventory["features"] if f["properties"]["tipo"] in ("embalse", "aforo")]
    catalog, stations = [], {}
    for row in lists[0]:
        if not isinstance(row, list) or len(row) < 9 or row[2] != "P":
            continue
        lon, lat, _, ident, name, h24, h1, h6, h12 = row[:9]
        code = str(ident)
        if not code.isascii() or not code.isdigit() or not isinstance(name, str) or not name.strip():
            raise ValueError("Identificador de estación inesperado")
        if type(lon) not in (int,float) or type(lat) not in (int,float) or not (-4 <= lon <= 3 and 36 <= lat <= 43):
            raise ValueError("Coordenadas inesperadas")
        related = sorted(
            ({"name": f["properties"]["nombre"], "distance_km": distance([lon, lat], f["geometry"]["coordinates"])} for f in targets),
            key=lambda r:r["distance_km"])
        related = [dict(r, distance_km=round(r["distance_km"],1)) for r in related if r["distance_km"] <= 25][:3]
        if not related:
            continue
        totals = dict(zip(("1h","6h","12h","24h"), map(number, (h1,h6,h12,h24))))
        valid = [v for v in totals.values() if v is not None]
        if any(b + 0.11 < a for a,b in zip(valid,valid[1:])):
            totals = dict.fromkeys(totals)
        if code in stations:
            raise ValueError("Estación duplicada")
        catalog.append({"code":code,"name":name,"coordinates":[lon,lat],"related":related})
        stations[code] = {"measured_at_utc":None,"totals":totals}
    if not catalog or not any(any(v is not None for v in r["totals"].values()) for r in stations.values()):
        raise ValueError("Sin datos útiles; se conserva captura anterior")
    return {"status":"published","source":"Embalses.net · Júcar","source_url":SOURCE,
            "captured_at":captured_at,"measurement_time_verified":False,"selection_radius_km":25,
            "catalog":catalog,"stations":stations}

def main():
    if OUT.exists():
        previous = json.loads(OUT.read_text())
        previous_time = datetime.fromisoformat(previous["captured_at"].replace("Z","+00:00"))
        if datetime.now(timezone.utc) - previous_time < timedelta(minutes=30):
            print("Captura reciente, no se realizan peticiones (mínimo 30 minutos)")
            return
    html = get(SOURCE)
    payload = json.loads(get(data_url(html)))
    snapshot = build_snapshot(payload,json.loads(INVENTORY.read_text()),datetime.now(timezone.utc).isoformat())
    temp = OUT.with_suffix(".tmp")
    temp.write_text(json.dumps(snapshot,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    temp.replace(OUT)
    print(f"Embalses.net: {len(snapshot['catalog'])} estaciones; fecha individual no disponible")

if __name__ == "__main__":
    main()
