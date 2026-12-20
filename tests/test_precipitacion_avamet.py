import unittest
from datetime import datetime, timezone
from scripts.actualizar_precipitacion_avamet import parse_html, number, EXPECTED

NOW = datetime(2026, 12, 20, 10, 0, tzinfo=timezone.utc)
CAT = {"c10m050e80":{"network":"SAIH"}, "c18m158e01":{"network":"AVAMET"}}
def row(code, marker="", stamp="20-12-2026 10:30"):
    values = ["0,0","","","25,1","1.023,4","0,0","—","2,1","3,2","4,7","4,8","6,0"]
    return '<tr><td><a href="mxo_i.php?id='+code+'">Station</a>'+marker+'</td>'+''.join('<td>'+x+'</td>' for x in values)+'<td title="'+stamp+'"><img></td></tr>'
def table(id, rows, headers=EXPECTED):
    return '<table id="'+id+'"><thead><tr>'+''.join('<th>'+x+'</th>' for x in headers)+'</tr></thead><tbody>'+rows+'</tbody></table>'

class ParseTests(unittest.TestCase):
    def test_two_networks_and_periods(self):
        html=table("mxoCompletaN_0",row("c18m158e01"))+table("mxoCompleta",row("c10m050e80",'<img alt="SAIH">'))
        result=parse_html(html,CAT,NOW)
        self.assertEqual(len(result),2)
        r=result["c10m050e80"]
        self.assertEqual(r["totals"]["24h"],4.7)
        self.assertEqual(set(r["totals"]), {"day", "1h", "4h", "8h", "12h", "24h", "48h", "72h"})
        self.assertEqual(r["totals"]["1h"],0)
        self.assertIsNone(r["totals"]["4h"])
        self.assertEqual(r["measured_at_utc"],"2026-12-20T09:30:00+00:00")
    def test_reject_changed_columns(self):
        self.assertFalse(parse_html(table("mxoCompleta",row("c10m050e80",'<img alt="SAIH">'),list(reversed(EXPECTED))),CAT,NOW))
    def test_reject_wrong_network_and_timestamp(self):
        self.assertFalse(parse_html(table("mxoCompleta",row("c10m050e80")+row("c18m158e01",stamp="")),CAT,NOW))
    def test_no_rankings(self):
        self.assertFalse(parse_html(table("mxoExtremsprec",row("c18m158e01")),CAT,NOW))
    def test_number(self):
        self.assertEqual(number("1.234,5"),1234.5)
        self.assertIsNone(number("—"))
        self.assertIsNone(number("-1,0"))

if __name__ == "__main__":
    unittest.main()
