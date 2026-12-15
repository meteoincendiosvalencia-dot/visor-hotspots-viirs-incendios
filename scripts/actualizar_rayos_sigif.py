#!/usr/bin/env python3
"""Actualización EXCLUSIVAMENTE MANUAL del visor de rayos SIGIF.
Acepta URLs HTTPS de KML/KMZ oficiales. Acumula y depura 72 horas UTC.
Nunca fabrica puntos ni actualiza datos si la fuente no es comprobable.
"""
import argparse
import datetime as dt
import io
import json
import pathlib
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "rayos" / "datos"
ALLOWED = ("prevencionincendiosgva.es",)
MAX_BYTES = 15_000_000


def allowed_url(value):
    parsed = urllib.parse.urlsplit(value.strip())
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not any(host == d or host.endswith("." + d) for d in ALLOWED):
        raise ValueError("Solo se admiten URLs HTTPS oficiales prevencionincendiosgva.es")
    if parsed.username or parsed.password or parsed.port:
        raise ValueError("URL con credenciales o puerto no admitido")
    return value.strip()


def fetch(url):
    url = allowed_url(url)
    req = urllib.request.Request(url, headers={"User-Agent": "MetVlc-Ray-Importer/1.0", "Accept": "application/vnd.google-earth.kmz,application/vnd.google-earth.kml+xml,application/xml,*/*"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        allowed_url(resp.geturl())
        content = resp.read(MAX_BYTES + 1)
    if len(content) > MAX_BYTES:
        raise ValueError("El archivo supera el límite de tamaño")
    return content


def children_named(elem, name):
    return [x for x in elem.iter() if x.tag.split("}")[-1] == name]


def get_text(elem, name):
    for x in children_named(elem, name):
        if x.text and x.text.strip():
            return x.text.strip()
    return None


def datetime_utc(value):
    if not value:
        return None
    candidate = str(value).strip()
    if candidate.endswith("Z"):
        candidate = candidate[:-1] + "+00:00"
    try:
        date = dt.datetime.fromisoformat(candidate)
        if date.tzinfo is None:
            return None  # Zona horaria desconocida: no inventar UTC
        return date.astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z")
    except ValueError:
        return None


def parse_kml(content):
    root = ET.fromstring(content)
    # SIGIF entrega un Document KML como raíz, sin envoltorio <kml>.
    # Es válido para la fuente; cuando no hay Placemarks hay cero impactos.
    tag = root.tag.split("}")[-1]
    if tag not in ("kml", "Document", "Folder") or not root.tag.startswith("{http://www.opengis.net/kml/2.2}"):
        raise ValueError("Documento XML recibido no es KML SIGIF válido")
    features = []
    for mark in children_named(root, "Placemark"):
        pts = children_named(mark, "Point")
        if not pts:
            continue
        coords = get_text(pts[0], "coordinates")
        if not coords:
            continue
        try:
            lon, lat = map(float, coords.split()[0].split(",")[:2])
        except (ValueError, IndexError):
            continue
        if not (-2.5 < lon < 1.9 and 37.2 < lat < 41.2):
            continue
        timestamp = datetime_utc(get_text(mark, "when") or get_text(mark, "begin"))
        name = get_text(mark, "name") or ""
        description = get_text(mark, "description") or ""
        features.append({
            "type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": {"fecha_utc": timestamp, "nombre": name[:120], "descripcion": description[:300]}
        })
    return features


def from_payload(raw):
    if zipfile.is_zipfile(io.BytesIO(raw)):
        result = []
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            members = [x for x in z.infolist() if x.filename.lower().endswith(".kml")]
            if len(members) > 20:
                raise ValueError("KMZ con demasiados documentos KML")
            if sum(x.file_size for x in members) > MAX_BYTES * 3:
                raise ValueError("KMZ descomprimido demasiado grande")
            if not members:
                raise ValueError("KMZ sin KML")
            for m in members:
                result.extend(parse_kml(z.read(m)))
        return result
    return parse_kml(raw)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--urls", required=True, help="URLs oficiales separadas por salto de línea, punto y coma o coma")
    parser.add_argument("--allow-empty", action="store_true", help="Autoriza publicación vacía solamente cuando se ha verificado el contenido")
    args = parser.parse_args()
    urls = [x.strip() for x in args.urls.replace(";", "\n").replace(",", "\n").splitlines() if x.strip()]
    if not urls or len(urls) > 7:
        raise ValueError("Proporciona entre 1 y 7 enlaces oficiales KML/KMZ")
    now = dt.datetime.now(dt.timezone.utc)
    cutoff = now - dt.timedelta(hours=72)
    existing_path = OUT / "rayos_historico.geojson"
    old = json.loads(existing_path.read_text(encoding="utf-8")) if existing_path.exists() else {"features": []}
    collected = list(old.get("features") or [])
    total_downloaded = 0
    for url in urls:
        parts = from_payload(fetch(url))
        total_downloaded += len(parts)
        collected.extend(parts)
        print(f"Fuente validada: {urllib.parse.urlsplit(url).hostname}, {len(parts)} puntos")
    if total_downloaded == 0 and not args.allow_empty:
        print(
            "AVISO: descarga SIGIF correcta; KML/KMZ válido con 0 impactos. "
            "No se publica una nueva captura ni se eliminan los datos anteriores. "
            "Para confirmar y publicar una captura vacía, activa allow_empty."
        )
        return
    unique = {}
    for item in collected:
        p = item.get("properties") or {}
        date = datetime_utc(p.get("fecha_utc"))
        if not date:
            continue  # Sin hora fiable no se puede certificar pertenencia a últimas 72 h
        instant = dt.datetime.fromisoformat(date.replace("Z", "+00:00"))
        if not (cutoff <= instant <= now + dt.timedelta(minutes=5)):
            continue
        c = item.get("geometry", {}).get("coordinates", [])
        if len(c) < 2:
            continue
        key = (round(float(c[0]), 5), round(float(c[1]), 5), date)
        p["fecha_utc"] = date
        unique[key] = item
    items = sorted(unique.values(), key=lambda x:x["properties"]["fecha_utc"], reverse=True)
    geo = {"type": "FeatureCollection", "features": items}
    latest = items[0]["properties"]["fecha_utc"] if items else None
    manifest = {
        "version": 1, "status": "published", "source": "SIGIF / GVA",
        "source_url": "https://meteo.prevencionincendiosgva.es/Rayos",
        "captured_at": now.isoformat().replace("+00:00", "Z"),
        "last_observation_at": latest, "n": len(items),
        "downloaded_points": total_downloaded,
        "empty_kml_confirmed": total_downloaded == 0,
        "notes": "Importación manual oficial KML/KMZ. Ventana móvil 72 h. Un KML sin puntos no prueba que la red de detección esté operativa. Sin registros ficticios."
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "rayos_historico.geojson").write_text(json.dumps(geo, ensure_ascii=False, separators=(",", ":"))+"\n", encoding="utf-8")
    (OUT / "manifest_rayos.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    print(f"Publicación: {len(items)} rayos en 72 h; última descarga {latest!r}")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("IMPORTACIÓN CANCELADA; se mantienen los datos anteriores:", exc, file=sys.stderr)
        sys.exit(1)
