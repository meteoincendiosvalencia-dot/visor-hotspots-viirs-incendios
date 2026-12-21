#!/usr/bin/env python3
"""Consulta manual de la tabla pública de caudales CHJ, sin eludir verificaciones."""
import json
import math
import re
import sys
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import build_opener, HTTPRedirectHandler, Request
from zoneinfo import ZoneInfo
from lxml import html as lxml_html

URL = "https://saih.chj.es/aforos"
OUT = Path(__file__).resolve().parents[1] / "hidrologia-saih/datos/caudales_saih.json"
LOCAL = ZoneInfo("Europe/Madrid")

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def download():
    req = Request(URL, headers={"Accept": "text/html", "User-Agent": "MetVlc-ConsultaManual/1.0"})
    try:
        with build_opener(NoRedirect).open(req, timeout=30) as resp:
            if resp.headers.get_content_type() != "text/html":
                raise ValueError("SAIH: respuesta no HTML")
            raw = resp.read(5_000_001)
            charset = resp.headers.get_content_charset() or "utf-8"
    except HTTPError as exc:
        if exc.code in (301, 302, 303, 307, 308, 401, 403, 429):
            raise ValueError(f"SAIH HTTP {exc.code}: acceso redirigido/restringido o limitado. No se intenta superar la verificación.") from None
        raise ValueError(f"SAIH HTTP {exc.code}") from None
    except (URLError, TimeoutError):
        raise ValueError("SAIH: error de red o tiempo de espera agotado.") from None
    if len(raw) > 5_000_000:
        raise ValueError("SAIH: respuesta demasiado grande")
    return raw.decode(charset, errors="strict")

def normalized(s):
    return " ".join("".join(c for c in unicodedata.normalize("NFD", s.upper()) if unicodedata.category(c) != "Mn").split())

def num(s):
    s = s.strip()
    if not re.fullmatch(r"(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?", s):
        return None
    value = float(s.replace(".", "").replace(",", "."))
    return value if math.isfinite(value) else None

def cell_text(cell):
    return " ".join(cell.text_content().split())

def status(cell):
    s = normalized(cell_text(cell))
    if "SIN DATO ACTUAL" in s:
        return "SIN DATO ACTUAL"
    if "EN FALLO" in s:
        return "EN FALLO"
    if s in ("OK", "CORRECTO", "\uf00c", "✓", "✔"):
        return "OK"
    for tag in cell.iter():
        titles = [normalized(str(tag.get(k, ""))) for k in ("title", "aria-label")]
        if any(t in ("OK", "CORRECTO") for t in titles):
            return "OK"
        classes = set(tag.get("class", "").split())
        if classes.intersection({"fa-check", "fa-check-circle", "fa-circle-check"}):
            return "OK"
    return "SIN ESTADO VERIFICADO"

def parse(html, now):
    root = lxml_html.fromstring(html)
    tables = root.xpath("//table[@id='tablaCaudales']")
    if len(tables) != 1:
        raise ValueError("SAIH: tabla no disponible. Posible comprobación de acceso; se conserva la captura anterior.")
    rows = tables[0].xpath(".//tr")
    if not rows or "UMBRAL AMARILLO" not in normalized(" ".join(rows[0].itertext())):
        raise ValueError("SAIH: cabecera de tabla no reconocida.")
    records = []
    keys = set()
    for tr in rows[1:]:
        cells = tr.xpath("./td")
        if len(cells) < 8:
            continue
        name, variable, value, yellow, orange, red, clock = [cell_text(c) for c in cells[:7]]
        if not name or not normalized(variable).startswith("CAUDAL"):
            raise ValueError("SAIH: fila de datos no reconocida.")
        key = normalized(name)
        if key in keys:
            raise ValueError("SAIH: estación duplicada.")
        keys.add(key)
        time_match = re.search(r"\b(?:[01]\d|2[0-3]):[0-5]\d\b", clock)
        records.append(dict(name=name, variable=variable, value=num(value),
                            thresholds=[num(yellow), num(orange), num(red)],
                            time=time_match.group() if time_match else None,
                            status=status(cells[7])))
    if not 70 <= len(records) <= 500:
        raise ValueError(f"SAIH: {len(records)} filas, cobertura inferior a la esperada.")
    recent = 0
    for r in records:
        if r["status"] != "OK" or r["value"] is None or not r["time"]:
            continue
        hour, minute = map(int, r["time"].split(":"))
        measured = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
        if measured > now:
            measured -= timedelta(days=1)
        if now.astimezone(timezone.utc)-measured.astimezone(timezone.utc) <= timedelta(minutes=60):
            recent += 1
    if recent < len(records) * 0.6:
        raise ValueError(f"SAIH: solo {recent}/{len(records)} caudales válidos recientes; no se publica la captura.")
    return dict(version=1, status="published", source="SAIH CHJ · tabla pública de caudales",
                source_url=URL, captured_at=now.astimezone(timezone.utc).isoformat(timespec="seconds"),
                generated=now.strftime("%d/%m/%Y, %H:%M:%S"), records=records)

def main():
    if OUT.exists():
        previous = json.loads(OUT.read_text(encoding="utf-8"))
        if previous.get("captured_at"):
            elapsed = datetime.now(timezone.utc) - datetime.fromisoformat(previous["captured_at"])
            if elapsed < timedelta(minutes=15):
                raise ValueError("Última captura publicada hace menos de 15 minutos. No se realiza otra consulta.")
    html = download()
    snapshot = parse(html, datetime.now(LOCAL))
    temp = OUT.with_suffix(".tmp")
    temp.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    temp.replace(OUT)
    print(f"SAIH: {len(snapshot['records'])} registros validados, publicación preparada.")

if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError) as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
