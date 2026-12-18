"""Prueba controlada de ICON-EU sobre Valencia, independiente de GFS/ECMWF.

1 petición sin reintentos agresivos. HTTP 429 -> advertencia de límite temporal
del proveedor, no se confunde con un fallo del modelo. Otros errores sí fallan.
"""
from __future__ import annotations

import json
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

FIELDS = (
    "temperature_2m,temperature_850hPa,temperature_500hPa,"
    "relative_humidity_2m,relative_humidity_700hPa,"
    "wind_speed_10m,wind_gusts_10m,precipitation"
)


def main():
    params = {
        "latitude": "39.4699",
        "longitude": "-0.3763",
        "hourly": FIELDS,
        "forecast_days": "2",
        "models": "dwd_icon_eu",
        "timezone": "Europe/Madrid",
        "wind_speed_unit": "kmh",
    }
    url = "https://api.open-meteo.com/v1/dwd-icon?" + urlencode(params)
    try:
        with urlopen(Request(url, headers={
            "User-Agent": "Meteogramas-MetVlc-ICON-EU-check/1.0"
        }), timeout=35) as response:
            data = json.loads(response.read())
    except HTTPError as exc:
        if exc.code == 429:
            print("AVISO: Open-Meteo limitó la validación externa (HTTP 429); "
                  "disponibilidad ICON-EU no confirmada en esta ejecución.")
            return
        raise
    except URLError as exc:
        print("AVISO: conexión externa temporalmente no disponible; "
              f"validación real no confirmada: {exc}")
        return
    if data.get("error"):
        raise RuntimeError(f"Open-Meteo rechaza ICON-EU: {data.get('reason')}")
    h = data.get("hourly", {})
    tiempos = h.get("time")
    assert isinstance(tiempos, list) and 24 <= len(tiempos) <= 48, (
        f"ICON-EU: número de pasos inesperado {len(tiempos) if tiempos else 0}")
    for variable in FIELDS.split(","):
        valores = h.get(variable)
        if not isinstance(valores, list) or len(valores) != len(tiempos):
            raise AssertionError(f"ICON-EU: falta variable {variable}")
        presentes = [v for v in valores if isinstance(v, (int, float))]
        if not presentes:
            raise AssertionError(f"ICON-EU: valores ausentes en {variable}")
        print(f"ICON-EU {variable}: {len(presentes)}/{len(valores)} horas válidas")
    print("ICON-EU verificado: fuente DWD, datos de las ocho variables en Valencia.")


if __name__ == "__main__":
    main()
