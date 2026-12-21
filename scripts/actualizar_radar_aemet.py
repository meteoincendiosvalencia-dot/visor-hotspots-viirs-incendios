"""Compose AEMET regional radar colour classes, only CLL and FTN."""
import ast
import datetime as dt
import io
import json
import re
import tarfile
from pathlib import Path

import numpy as np
import requests
from PIL import Image
from rasterio.io import MemoryFile
from rasterio.transform import from_bounds
from rasterio.warp import transform_bounds, reproject, Resampling

URL = "https://www.aemet.es/es/api-eltiempo/radar/download/PPI"
OUT = Path("hidrologia-saih/datos/radar")
# Fixed Web Mercator grid suitable for Leaflet, covering the basin and surroundings.
WEST, SOUTH, EAST, NORTH = -4.5, 36.0, 2.5, 42.0
BOUNDS = transform_bounds("EPSG:4326", "EPSG:3857", WEST, SOUTH, EAST, NORTH)
WIDTH, HEIGHT = (round((BOUNDS[2]-BOUNDS[0])/600), round((BOUNDS[3]-BOUNDS[1])/600))
TRANSFORM = from_bounds(*BOUNDS, WIDTH, HEIGHT)
SITES = ("CLL", "FTN")
PRODUCTS = {"reflectividad": ("PPI.Z_005_240", 90, "dBZ"),
            "acumulado_1h": ("RN1.1HR_CAPPI", 180, "mm"),
            "acumulado_6h": ("RNN.6HR_CAPPI", 480, "mm")}
LIMIT = 80 * 1024 * 1024
UTC = dt.timezone.utc
MAX_REFLECTIVITY_SKEW_MINUTES = 10
SITE_NAMES = {"CLL": "Valencia-Cullera", "FTN": "Murcia-Fortuna"}

def download():
    data = bytearray()
    with requests.get(URL, timeout=(15, 75), stream=True,
                      headers={"User-Agent": "MetVlc radar manual/1.0"}) as response:
        response.raise_for_status()
        for block in response.iter_content(65536):
            data.extend(block)
            if len(data) > LIMIT:
                raise ValueError("Archivo radar demasiado grande")
    print(f"Descarga AEMET: {len(data):,} bytes")
    return bytes(data)

def index_files(archive):
    result = {}
    for member in archive.getmembers():
        if not member.isfile() or not (0 < member.size <= LIMIT):
            continue
        match = re.fullmatch(r"down_(CLL|FTN)(\d{12})\.(.+)\.tif", Path(member.name).name)
        if not match:
            continue
        site, timestamp, product = match.groups()
        instant = dt.datetime.strptime(timestamp, "%y%m%d%H%M%S").replace(tzinfo=UTC)
        result[(site, product, instant)] = member
    return result

def select_observations(files, product, now, max_age, max_skew):
    """Prefer a recent simultaneous pair, otherwise a close pair or a single radar."""
    dates = {}
    for site in SITES:
        available = sorted({date for s, p, date in files if s == site and p == product}, reverse=True)
        dates[site] = [date for date in available if -5 <= (now-date).total_seconds()/60 <= max_age]
        print(f"{site} {product}: {len(available)} archivos; recientes: {len(dates[site])}; "
              f"último: {available[0].isoformat() if available else 'ninguno'}")
    common = set(dates[SITES[0]]) & set(dates[SITES[1]])
    if common:
        instant = max(common)
        return {site: instant for site in SITES}
    if max_skew:
        pairs = [(a, b) for a in dates[SITES[0]] for b in dates[SITES[1]]
                 if abs((a-b).total_seconds()) <= max_skew*60]
        if pairs:
            a, b = max(pairs, key=lambda pair: (min(pair), -abs((pair[0]-pair[1]).total_seconds())))
            return {SITES[0]: a, SITES[1]: b}
    available = [(date, site) for site in SITES for date in dates[site]]
    if not available:
        return {}
    instant, site = max(available)
    return {site: instant}


def palette_from(ds):
    data = ast.literal_eval(ds.tags()["ESCALA"])
    result = []
    for entry in data["Lista RGBA"]:
        lo, hi = entry["Valores"]
        rgba = tuple(int(x) for x in entry["RGBA"])
        if len(rgba) != 4 or any(not 0 <= x <= 255 for x in rgba):
            raise ValueError("Paleta RGBA inválida")
        result.append((float(lo), float(hi) if hi != "" else None, rgba))
    if not result:
        raise ValueError("Paleta vacía")
    return sorted(result, key=lambda x: x[0])

def classify(archive, member, expected_units):
    with archive.extractfile(member) as f, MemoryFile(f.read()) as mem, mem.open() as ds:
        if ds.count != 4 or ds.crs is None or ds.tags().get("DATA_TYPE_UNITS") != expected_units:
            raise ValueError(f"Formato o unidad no compatible: {member.name}")
        palette = palette_from(ds)
        # Reproject nearest-neighbour; no mixing of categorical radar colours.
        rgba = np.zeros((4, HEIGHT, WIDTH), dtype=np.uint8)
        for band in range(4):
            reproject(source=ds.read(band+1), destination=rgba[band],
                      src_transform=ds.transform, src_crs=ds.crs,
                      dst_transform=TRANSFORM, dst_crs="EPSG:3857",
                      resampling=Resampling.nearest)
        # Background is semi-transparent grey, outside coverage alpha~0.
        # Only opaque, closely matching palette pixels represent a displayed echo.
        opaque = rgba[3] >= 235
        rgb = rgba[:3].astype(np.int32)
        best = np.full((HEIGHT, WIDTH), 3*256**2, dtype=np.int32)
        rank = np.zeros((HEIGHT, WIDTH), dtype=np.uint8)
        for i, (_, _, color) in enumerate(palette, 1):
            delta = rgb - np.asarray(color[:3], dtype=np.int32)[:, None, None]
            dist = (delta*delta).sum(axis=0)
            take = opaque & (dist < best) & (dist <= 24**2)
            rank[take] = i
            best[take] = dist[take]
        print(f"{Path(member.name).name}: {np.count_nonzero(rank):,} píxeles de eco")
        return rank, palette

def main():
    now = dt.datetime.now(UTC)
    OUT.mkdir(parents=True, exist_ok=True)
    manifest_path = OUT / "manifest.json"
    prev = {}
    if manifest_path.exists():
        prev = json.loads(manifest_path.read_text())
        age = (now - dt.datetime.fromisoformat(prev["captured_at"])).total_seconds()
        if age < 600:
            print("Captura anterior hace menos de 10 minutos: no se descarga.")
            return
    with tarfile.open(fileobj=io.BytesIO(download()), mode="r:gz") as archive:
        files = index_files(archive)
        print(f"GeoTIFF CLL/FTN reconocidos: {len(files)}")
        if not files:
            print("Ejemplos de nombres del archivo:", [Path(m.name).name for m in archive.getmembers() if m.isfile()][:12])
        print("Productos encontrados:", ", ".join(sorted({p for _, p, _ in files})) or "ninguno")
        payload, products, updates = {}, {}, {}
        previous_products = prev.get("products", {})
        for key, (product, max_age, unit) in PRODUCTS.items():
            previous = previous_products.get(key)
            selected = select_observations(files, product, now, max_age,
                                           MAX_REFLECTIVITY_SKEW_MINUTES if key == "reflectividad" else 0)
            if not selected or (previous and (OUT / (key+".png")).is_file()
                                and min(selected.values()) < dt.datetime.fromisoformat(previous["observed_at"])):
                reason = "Sin observaciones recientes compatibles" if not selected else "La captura disponible es anterior a la publicada"
                print(f"::warning::{key}: {reason}")
                if previous and (OUT / (key+".png")).is_file():
                    products[key] = previous
                    updates[key] = {"status": "retained", "reason": reason}
                else:
                    updates[key] = {"status": "unavailable", "reason": reason}
                continue
            instant = min(selected.values())  # conservative timestamp: oldest radar
            ranks, palette = None, None
            for site, observed in selected.items():
                current, current_palette = classify(archive, files[(site, product, observed)], unit)
                if palette is not None and palette != current_palette:
                    raise ValueError(f"{key}: escalas incompatibles")
                ranks = current if ranks is None else np.maximum(ranks, current)
                palette = current_palette
            coverage = "combined" if len(selected) == len(SITES) else "partial"
            skew = int((max(selected.values())-instant).total_seconds()/60)
            if coverage == "partial":
                print(f"::warning::{key}: cobertura parcial; solo {SITE_NAMES[next(iter(selected))]}")
            elif skew:
                print(f"::warning::{key}: imágenes separadas {skew} min")
            lut = np.array([(0,0,0,0)] + [entry[2] for entry in palette], dtype=np.uint8)
            image = Image.fromarray(lut[ranks], mode="RGBA")
            stream = io.BytesIO()
            image.save(stream, format="PNG", optimize=True)
            filename = key + ".png"
            payload[filename] = stream.getvalue()
            products[key] = {"image": filename, "observed_at": instant.isoformat(), "unit": unit,
                             "max_age_minutes": max_age, "echo_pixels": int(np.count_nonzero(ranks)),
                             "coverage": coverage, "skew_minutes": skew,
                             "source_observed_at": {SITE_NAMES[s]: t.isoformat() for s,t in selected.items()},
                             "legend": [{"min": lo, "max": hi, "rgba": c} for lo,hi,c in palette]}
            updates[key] = {"status": "updated"}
            print(f"{key}: {instant.isoformat()} / {coverage} / {len(payload[filename]):,} bytes")
        manifest = {"source":"AEMET", "radars":list(SITE_NAMES.values()),
                    "captured_at": now.isoformat(), "bounds":[[SOUTH,WEST],[NORTH,EAST]],
                    "projection":"EPSG:3857", "method":"máximo de clases de color; sin suma; cobertura parcial identificada",
                    "products":products, "updates":updates}
        # Preserve last validated images if the new files are unavailable.
        for filename, data in payload.items():
            (OUT/filename).write_bytes(data)
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+"\n")
        print(f"Actualización procesada: {len(payload)}/{len(PRODUCTS)} productos nuevos; consultar avisos y fechas.")

if __name__ == "__main__":
    main()
