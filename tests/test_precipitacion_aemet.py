import unittest
from datetime import datetime, timezone, timedelta
from scripts.actualizar_precipitacion_aemet import build_snapshot, hour, precip

NOW = datetime(2026,12,20,11,45,tzinfo=timezone.utc)
END = NOW.replace(minute=0)
CAT = {"A":{}}
def series(end=END,n=24,value=0.5):
    return [{"idema":"A","fint":(end-timedelta(hours=i)).isoformat(),"prec":value} for i in range(n)]
class RainTests(unittest.TestCase):
    def snap(self, raw, previous=None, now=NOW):
        return build_snapshot(raw,CAT,previous or {},now)
    def test_complete_and_missing(self):
        r=self.snap(series())["stations"]["A"]["totals"]
        self.assertEqual(r["1h"],.5)
        self.assertEqual(r["24h"],12)
        self.assertEqual(r["day"],6)
        self.assertIsNone(r["48h"])
        self.assertIsNone(r["72h"])
    def test_missing_not_zero(self):
        arr=series();arr[3]["prec"]=None
        r=self.snap(arr)["stations"]["A"]["totals"]
        self.assertIsNone(r["4h"])
        self.assertEqual(r["1h"],.5)
        self.assertIsNone(r["24h"])
    def test_zero(self):
        self.assertEqual(self.snap(series(value=0))["stations"]["A"]["totals"]["24h"],0)
    def test_history_merge(self):
        older=END-timedelta(hours=24)
        first=self.snap(series(older),now=NOW-timedelta(hours=24))
        merged=self.snap(series(),first)
        self.assertEqual(merged["stations"]["A"]["totals"]["48h"],24)
        self.assertIsNone(merged["stations"]["A"]["totals"]["72h"])
        third=self.snap(series(END+timedelta(hours=24)),merged,NOW+timedelta(hours=24))
        self.assertEqual(third["stations"]["A"]["totals"]["72h"],36)
    def test_gap(self):
        older=END-timedelta(hours=25)
        first=self.snap(series(older),now=NOW-timedelta(hours=25))
        self.assertIsNone(self.snap(series(),first)["stations"]["A"]["totals"]["48h"])
    def test_duplicate_conflict(self):
        arr=series()+[{**series()[0],"prec":4}]
        self.assertIsNone(self.snap(arr)["stations"]["A"]["totals"]["1h"])
    def test_invalid_prec_and_time(self):
        self.assertIsNone(precip(-1))
        self.assertIsNone(precip(True))
        self.assertIsNone(hour("2026-12-20T11:10:00"))
        self.assertEqual(hour("2026-12-20T11:00:00+0000"),END)
    def test_stale_rejected(self):
        with self.assertRaises(ValueError):
            self.snap(series(END-timedelta(hours=4)))
if __name__=="__main__":
    unittest.main()
