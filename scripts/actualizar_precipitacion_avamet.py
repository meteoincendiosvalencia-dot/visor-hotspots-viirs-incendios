#!/usr/bin/env python3
"""Una única consulta manual a la tabla pública MXO de precipitación.
No se publica una captura inválida; no se consultan fichas individuales.
"""
import argparse
import json
import re
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from zoneinfo import ZoneInfo
from lxml import html as lxml_html
from urllib.request import build_opener, HTTPRedirectHandler, Request

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "hidrologia-saih" / "datos"
SOURCE = "https://www.avamet.org/mxo-mxo-prec.php"
KEYS = {"day": 1, "month": 4, "year": 5, "1h": 6, "4h": 7, "8h": 8, "12h": 9, "24h": 10, "48h": 11, "72h": 12}
EXPECTED = ["Dehui", "Intensitat", "Tipuspluja", "Mesact.", "Anyact.", "1hora", "4hores", "8hores", "12hores", "24hores", "48hores", "72hores"]

def number(s):
    s = str(s).strip().replace("\xa0", "").replace(" ", "")
    if re.fullmatch(r"\d{1,3}(?:\.\d{3})+(?:,\d+)?", s):
        s = s.replace(".", "")
    if not re.fullmatch(r"\d+(?:[,.]\d+)?", s):
        return None
    v = float(s.replace(",", "."))
    return v if 0 <= v <= 20000 else None

def measured(s, now):
    try:
        dt = datetime.strptime(s.strip(), "%d-%m-%Y %H:%M")
        local = dt.replace(tzinfo=ZoneInfo("Europe/Madrid"))
        # Durante la hora ambigua del cambio a invierno no inferir un instante.
        if local.utcoffset() != local.replace(fold=1).utcoffset():
            return None
        dt = local.astimezone(timezone.utc)
        return dt if dt <= now + timedelta(minutes=5) else None
    except (ValueError, AttributeError):
        return None

def code_from(href):
    p = urlparse(href)
    if p.netloc and p.hostname not in ("www.avamet.org", "avamet.org"):
        return None
    if not p.path.endswith("mxo_i.php"):
        return None
    return parse_qs(p.query).get("id", [None])[0]

def parse_html(html, catalog, now):
    doc = lxml_html.fromstring(html)
    result = {}
    for table in doc.xpath('//table[@id="mxoCompletaN_0" or @id="mxoCompleta"]'):
        headers = [re.sub(r"\s+", "", th.text_content()) for th in table.xpath("./thead//th")]
        if not any(headers[i:i+12] == EXPECTED for i in range(len(headers))):
            continue
        for row in table.xpath("./tbody/tr | ./tr"):
            cells = row.xpath("./td")
            if len(cells) != 14:
                continue
            links = cells[0].xpath(".//a[@href]")
            code = next((c for a in links if (c := code_from(a.get("href"))) in catalog), None)
            if code not in catalog:
                continue
            is_saih = bool(cells[0].xpath('.//img[@alt="SAIH"]'))
            if is_saih != (catalog[code]["network"] == "SAIH"):
                continue
            stamp = cells[-1].get("title", "")
            if not stamp:
                stamp = next((i.get("title") for i in cells[-1].xpath(".//img[@title]")), "") or cells[-1].text_content()
            dt = measured(stamp, now)
            if dt is None:
                continue
            totals = {key: number(cells[idx].text_content()) for key, idx in KEYS.items()}
            if not any(v is not None for v in totals.values()):
                continue
            record = {"measured_at_utc": dt.isoformat(), "totals": totals}
            if code not in result or record["measured_at_utc"] > result[code]["measured_at_utc"]:
                result[code] = record
    return result

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--html", type=Path)
    source.add_argument("--descargar", action="store_true")
    parser.add_argument("--salida", type=Path, default=DATA/"precipitacion.json")
    args = parser.parse_args()
    catalog = {s["code"]: s for s in json.loads((DATA/"estaciones_precipitacion.json").read_text())["stations"]}
    now = datetime.now(timezone.utc)
    if args.descargar:
        # Una sola petición, sin reintentos, sin redirecciones.
        class NoRedirect(HTTPRedirectHandler):
            def redirect_request(self, req, fp, code, msg, headers, newurl):
                return None
        opener = build_opener(NoRedirect)
        request = Request(SOURCE, headers={"User-Agent":"MetVlc-Observacion/1.0; consulta manual puntual"})
        with opener.open(request, timeout=30) as response:
            if response.status != 200:
                raise RuntimeError(f"AVAMET HTTP {response.status}")
            html = response.read(15_000_001)
            if len(html) > 15_000_000:
                raise RuntimeError("Respuesta demasiado grande")
    else:
        html = args.html.read_bytes()
    stations = parse_html(html, catalog, now)
    recent = sum(0 <= (now-datetime.fromisoformat(r["measured_at_utc"])).total_seconds() <= 5400 for r in stations.values())
    if len(stations) < max(10, len(catalog)//2) or recent < 5:
        raise RuntimeError(f"Captura rechazada: {len(stations)} estaciones, {recent} recientes. Se conserva la anterior.")
    if not any(s["totals"]["24h"] is not None for s in stations.values()):
        raise RuntimeError("No hay acumulados 24 h")
    snapshot = {"version":1,"status":"published","source":"AVAMET · MeteoXarxaOnline / SAIH CHJ",
                "source_url":SOURCE,"captured_at":now.isoformat(timespec="seconds"),"stations":stations}
    tmp = args.salida.with_suffix(".tmp")
    tmp.write_text(json.dumps(snapshot, ensure_ascii=False, separators=(",",":"))+"\n", encoding="utf-8")
    tmp.replace(args.salida)
    print(f"Captura validada: {len(stations)}/{len(catalog)}; recientes: {recent}")

if __name__ == "__main__":
    main()
