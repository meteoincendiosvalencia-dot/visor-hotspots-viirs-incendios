"""Comprobación real de las variables Open-Meteo para GFS, ECMWF y AROME."""
import json
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

BASE = "https://api.open-meteo.com/v1"
VARS = (
    "temperature_2m,temperature_850hPa,temperature_500hPa,"
    "relative_humidity_2m,relative_humidity_700hPa,"
    "wind_speed_10m,wind_gusts_10m,precipitation"
)
AROME_MAIN = (
    "temperature_2m,relative_humidity_2m,dew_point_2m,"
    "vapour_pressure_deficit,precipitation,wind_speed_10m,"
    "wind_direction_10m,wind_gusts_10m,cape"
)
AROME_DAILY = (
    "temperature_2m_max,temperature_2m_min,relative_humidity_2m_max,"
    "relative_humidity_2m_min,precipitation_sum,wind_gusts_10m_max,"
    "wind_direction_10m_dominant,vapour_pressure_deficit_max,"
    "cape_max,sunrise,sunset"
)


def get(endpoint, model, hours, extra=None):
    params = {
        "latitude": "39.4699",
        "longitude": "-0.3763",
        "models": model,
        "forecast_days": "2" if model.startswith("meteofrance_arome") else "10",
        "timezone": "Europe/Madrid",
        "wind_speed_unit": "kmh",
        "hourly": hours,
    }
    params.update(extra or {})
    url = f"{BASE}/{endpoint}?{urlencode(params)}"
    error = None
    for attempt in range(3):
        try:
            with urlopen(Request(url, headers={"User-Agent": "MetVlc-API-verification/1.0"}),
                         timeout=30) as resp:
                response = json.loads(resp.read())
            if response.get("error"):
                raise RuntimeError(response.get("reason", "Error de Open-Meteo"))
            return response
        except (URLError, HTTPError, RuntimeError) as exc:
            error = exc
            print(f"{model}: intento {attempt + 1}, error {exc}")
            time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"No se ha podido validar {model}: {error}")


def check(name, data, variables):
    h = data.get("hourly", {})
    assert isinstance(h.get("time"), list) and h["time"], f"{name}: sin horas"
    for variable in variables.split(","):
        x = h.get(variable)
        assert isinstance(x, list) and len(x) == len(h["time"]), (
            f"{name}: campo no presente {variable}"
        )
        assert any(v is not None for v in x), f"{name}: campo vacío {variable}"
    if not name.startswith("meteofrance"):
        assert len(h["time"]) >= 168, f"{name}: horizonte global insuficiente"
        for upper in ("temperature_850hPa", "temperature_500hPa", "relative_humidity_700hPa"):
            assert any(v is not None for v in h[upper][-24:]), f"{name}: falta {upper} al final"
    print(f"{name}: OK {len(h['time'])} horas, {len(variables.split(','))} variables")


def main():
    data = get("forecast", "ncep_gfs_seamless", VARS)
    check("ncep_gfs_seamless", data, VARS)
    data = get("forecast", "ecmwf_ifs025", VARS)
    check("ecmwf_ifs025", data, VARS)
    arome = "meteofrance_arome_france0025"
    data = get("meteofrance", arome, VARS)
    check(arome + " pressure", data, VARS)
    main = get("meteofrance", arome, AROME_MAIN, {
        "daily": AROME_DAILY,
        "current": "temperature_2m,relative_humidity_2m,dew_point_2m,"
                   "precipitation,wind_speed_10m,wind_direction_10m,"
                   "wind_gusts_10m,surface_pressure",
    })
    check(arome + " primary", main, AROME_MAIN)
    assert main.get("daily", {}).get("time"), "AROME: sin resumen diario"
    print("Las fuentes y los campos requeridos están disponibles.")


if __name__ == "__main__":
    main()
