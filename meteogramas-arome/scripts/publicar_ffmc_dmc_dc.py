#!/usr/bin/env python3
"""Publicar valores numéricos FFMC/DMC/DC desde el WMS público operativo de EFFIS.

Si el servicio responde con un error XML, TIFF RGB, datos vacíos o valores
incoherentes, no se publican valores nuevos ni se inventan ceros.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import gzip
import io
import json
import os
from pathlib import Path
import tempfile

import numpy as np
import rasterio
import requests

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "datos" / "combustibles"
WMS_URL = "https://maps.effis.emergency.copernicus.eu/effis"
BOUNDING_BOX = (-1.679271175927163, 38.534098589468,
                0.1249959139165868, 40.363559526968)
WIDTH, HEIGHT = 240, 240
COMPONENTS = ("ffmc", "dmc", "dc")
LAYERS = ("mf010", "ecmwf007")
NODATA = -9999.0


def parse_tiff(payload: bytes, component: str) -> np.ndarray:
    if payload[:4] not in (b"II*\x00", b"MM\x00*"):
        raise ValueError(f"{component}: EFFIS no ha devuelto un TIFF binario")
    with rasterio.MemoryFile(payload) as mem, mem.open() as dataset:
        if dataset.width != WIDTH or dataset.height != HEIGHT or dataset.count != 1:
            raise ValueError(f"{component}: raster no monobanda con malla esperada")
        if dataset.dtypes[0] not in ("float32", "float64", "int16", "int32"):
            raise ValueError(f"{component}: TIFF no analítico ({dataset.dtypes[0]})")
        values = dataset.read(1, masked=True).filled(np.nan).astype("float32")
        values[~np.isfinite(values)] = np.nan
        if dataset.nodata is not None:
            values[values == dataset.nodata] = np.nan
        return values


def fetch_component(client, day, component: str, prefix: str) -> np.ndarray:
    params = {
        "SERVICE": "WMS",
        "VERSION": "1.1.1",
        "REQUEST": "GetMap",
        "LAYERS": f"{prefix}.{component}",
        "STYLES": "",
        "SRS": "EPSG:4326",
        "BBOX": ",".join(str(x) for x in BOUNDING_BOX),
        "WIDTH": WIDTH,
        "HEIGHT": HEIGHT,
        "FORMAT": "image/tiff",
        "TRANSPARENT": "true",
        "TIME": day,
    }
    response = client.get(WMS_URL, params=params, timeout=(15, 70))
    response.raise_for_status()
    if len(response.content) > 15_000_000:
        raise ValueError("TIFF EFFIS demasiado grande")
    return parse_tiff(response.content, component)


def validate_family(arrays) -> np.ndarray:
    ffmc, dmc, dc = (arrays[x] for x in COMPONENTS)
    if not all(a.shape == (HEIGHT, WIDTH) for a in arrays.values()):
        raise ValueError("Dimensiones EFFIS inconsistentes")
    valid = np.isfinite(ffmc) & (ffmc > 0) & (ffmc <= 101)
    valid &= np.isfinite(dmc) & (dmc >= 0) & (dmc < 4000)
    valid &= np.isfinite(dc) & (dc >= 0) & (dc < 10000)
    if np.count_nonzero(valid) < 100:
        raise ValueError("EFFIS no ha devuelto suficientes celdas válidas para Valencia")
    # Una cuadrícula constante con ceros es ausencia de datos; no un día sin peligro.
    if np.nanmax(ffmc[valid]) - np.nanmin(ffmc[valid]) < 0.0001:
        raise ValueError("FFMC EFFIS es constante; probable raster de relleno")
    return valid


def encode_floats(values: np.ndarray, valid: np.ndarray) -> bytes:
    output = np.full((HEIGHT, WIDTH), np.nan, dtype="<f4")
    output[valid] = values[valid]
    return gzip.compress(output.tobytes(order="C"), compresslevel=8, mtime=0)


def main():
    old_manifest = OUT / "manifest.json"
    previous = json.loads(old_manifest.read_text(encoding="utf-8")) if old_manifest.exists() else {}
    today = datetime.now(timezone.utc).date()
    selected = None
    with requests.Session() as client:
        for delta in range(0, 4):
            day = (today - timedelta(days=delta)).isoformat()
            if previous.get("fecha_dato") == day:
                print(f"EFFIS ya publicado para {day}. Sin cambios.")
                return
            for prefix in LAYERS:
                try:
                    rasters = {
                        name: fetch_component(client, day, name, prefix)
                        for name in COMPONENTS
                    }
                    valid = validate_family(rasters)
                    selected = (day, prefix, rasters, valid)
                    break
                except (requests.RequestException, OSError, ValueError) as err:
                    print(f"EFFIS {day} {prefix}: {type(err).__name__}: {str(err)[:200]}")
            if selected:
                break
    if not selected:
        # Falla explícitamente sin sobrescribir datos; el frontend indicará su antigüedad.
        raise RuntimeError("Sin raster FFMC/DMC/DC numérico válido en EFFIS (últimos 4 días)")
    day, prefix, rasters, valid = selected
    if previous.get("fecha_dato") and previous["fecha_dato"] >= day:
        print("El dato publicado es igual o más reciente; se conserva.")
        return
    manifest = {
        "fuente": "Copernicus EFFIS, sistema canadiense FWI",
        "modelo": "Météo-France" if prefix == "mf010" else "ECMWF",
        "resolucion_fuente": "~10 km" if prefix == "mf010" else "~8 km",
        "fecha_dato": day,
        "tipo_fecha": "pronóstico diario EFFIS para la fecha indicada",
        "consultado_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "bounds": [[BOUNDING_BOX[1], BOUNDING_BOX[0]],
                   [BOUNDING_BOX[3], BOUNDING_BOX[2]]],
        "width": WIDTH,
        "height": HEIGHT,
        "tipo": "float32-le-gzip",
        "nodata": "NaN",
        "archivos": {x: f"{x}.f32.gz" for x in COMPONENTS},
        "validos": int(np.count_nonzero(valid)),
        "advertencia": "Índices meteorológicos por celda de modelo, no mediciones puntuales.",
    }
    with tempfile.TemporaryDirectory() as workdir:
        tmp = Path(workdir)
        for key in COMPONENTS:
            (tmp / manifest["archivos"][key]).write_bytes(encode_floats(rasters[key], valid))
        OUT.mkdir(parents=True, exist_ok=True)
        for key in COMPONENTS:
            (tmp / manifest["archivos"][key]).replace(OUT / manifest["archivos"][key])
        pending = OUT / ".manifest.json.pending"
        pending.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        pending.replace(old_manifest)
    print(f"EFFIS publicado: {day} / {prefix}, celdas válidas {manifest['validos']}")


if __name__ == "__main__":
    main()
