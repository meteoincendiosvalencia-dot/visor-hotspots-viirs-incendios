#!/usr/bin/env python3
"""Actualización manual de embalses desde el último parte semanal oficial CHJ.

No es un API SAIH tiempo real. Fuente XML oficial = índice de PDF;
los volúmenes solo se extraen del PDF fechado. Publica JSON únicamente
si la extracción es coherente y el parte es reciente.
"""
import json
import re
import io
from pypdf import PdfReader
import urllib.parse
import urllib.request
from datetime import date, datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "datos" / "embalses_semanales.json"
INDEX = "https://www.chj.es/reutilizacion/estadoEmbalses.xml"
MAX_SIZE = 8_000_000
UA = "MetVlc/1.0 (estudio hidrologico; contacto web SAIH oficial)"

def read(url, limit=MAX_SIZE):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/xml, application/pdf, */*;q=0.1"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        final = urllib.parse.urlparse(resp.geturl())
        if final.scheme != "https" or final.hostname not in {"www.chj.es", "chj.es"}:
            raise RuntimeError(f"Redirección inesperada: {resp.geturl()}")
        data = resp.read(limit+1)
        if len(data) > limit:
            raise RuntimeError("Respuesta CHJ mayor que límite permitido")
        return data

def latest_pdf(index_xml, today):
    root = ElementTree.fromstring(index_xml)
    if root.tag != "Tema":
        raise RuntimeError("XML de la CHJ con estructura desconocida")
    candidates = []
    for node in root.iter("Dato"):
        s = (node.text or "").strip()
        unquoted = urllib.parse.unquote(s)
        found = re.findall(r"(?<!\d)((?:19|20)\d{6})(?!\d)", unquoted)
        if not found or not unquoted.lower().endswith(".pdf"):
            continue
        try:
            day = datetime.strptime(found[-1], "%Y%m%d").date()
        except ValueError:
            continue
        if day > today:
            continue
        parsed = urllib.parse.urlparse(s.replace("http://", "https://", 1))
        if parsed.hostname not in {"www.chj.es", "chj.es"}:
            continue
        candidates.append((day, s.replace("http://", "https://", 1)))
    if not candidates:
        raise RuntimeError("El XML no incluye partes oficiales fechados")
    candidates.sort(key=lambda x: x[0], reverse=True)
    day,url=candidates[0]
    if (today-day).days > 16:
        raise RuntimeError(f"El último parte es antiguo ({day}); se conserva el JSON anterior")
    return day,url

def parse_number(s):
    return float(s.replace(".", "").replace(",", "."))

# La primera página del parte semanal contiene una tabla con 5 columnas.
# Los nombres están separados de los cuatro valores por espacios tabulares.
ROW = re.compile(
    r"^\s*(.+?)\s{2,}(\d[\d.]*,\d+)\s+(\d[\d.]*,\d+)"
    r"\s+(\d[\d.]*,\d+)%\s+([+-]?\d[\d.]*,\d+)\s*$"
)

def parse_report(pdf):
    if not pdf.startswith(b"%PDF"):
        raise RuntimeError("La CHJ no devolvió un PDF")
    reader = PdfReader(io.BytesIO(pdf))
    if not reader.pages:
        raise RuntimeError("PDF sin páginas")
    txt = reader.pages[0].extract_text(extraction_mode="layout", layout_mode_space_vertically=False) or ""
    if len(txt) < 400:
        raise RuntimeError("PDF sin texto extraíble en la primera página")
    # PDF original publicado en la web: sin OCR y sin transcribir valores.
    values=[]
    for line in txt.splitlines():
        found=ROW.match(line)
        if not found:
            continue
        name,capacity,stored,percent,change=found.groups()
        name=" ".join(name.strip().upper().split())
        if name.startswith(("TOTAL", "SISTEMA")):
            continue
        cap,vol,pct,delta=map(parse_number,(capacity,stored,percent,change))
        if not (0 < cap < 2000 and 0 <= vol <= cap*1.5 and 0 <= pct <= 150):
            continue
        if abs(100*vol/cap-pct)>3 and cap>=2:
            raise RuntimeError(f"Porcentaje incompatible en {name}: {vol}/{cap}={pct}%")
        values.append(dict(name=name,capacity_hm3=cap,volume_hm3=vol,percent=pct,change_week_hm3=delta))
    names=[v["name"] for v in values]
    if len(values)<18 or len(set(names))!=len(names) or not {"FORATA","CONTRERAS"}.issubset(names):
        print("PRIMEROS 2600 CARACTERES del texto PDF para diagnóstico:",txt[:2600])
        raise RuntimeError(f"Extracción del parte no validada: {len(values)} embalses, {len(set(names))} nombres únicos")
    return values,txt

def main():
    today=datetime.now(ZoneInfo("Europe/Madrid")).date()
    index=read(INDEX, 2_500_000)
    if not index.lstrip().startswith(b"<"):
        raise RuntimeError("La fuente oficial ha dejado de responder con XML")
    report_day,url=latest_pdf(index,today)
    print("Parte CHJ:",report_day,"URL:",url)
    pdf=read(url)
    rows,_=parse_report(pdf)
    doc={
        "source":"Confederación Hidrográfica del Júcar (CHJ)",
        "source_type":"parte semanal oficial (NO tiempo real SAIH)",
        "source_url":url,
        "report_date":report_day.isoformat(),
        "retrieved_at_utc":datetime.now(timezone.utc).isoformat(),
        "data_time_local":"08:00 Europe/Madrid (lunes del parte)",
        "unit":"hm³",
        "entries":rows
    }
    OUT.parent.mkdir(parents=True,exist_ok=True)
    new_text=json.dumps(doc,ensure_ascii=False,indent=2)+"\n"
    if OUT.exists():
        old=json.loads(OUT.read_text(encoding="utf-8"))
        if old.get("report_date") == doc["report_date"]:
            print("Parte ya publicado, no actualizar timestamp artificialmente")
            return
    OUT.write_text(new_text,encoding="utf-8")
    print(f"JSON actualizado: {OUT.relative_to(ROOT)}; entradas: {len(rows)}; fecha parte: {report_day}")

if __name__=="__main__":
    main()
