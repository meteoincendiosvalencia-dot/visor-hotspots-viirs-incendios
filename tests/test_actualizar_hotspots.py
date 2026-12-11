import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import actualizar_hotspots as app

class TestHotspots(unittest.TestCase):
    def test_duplicates_and_age_filter(self):
        now=datetime(2026,12,11,16,0,tzinfo=timezone.utc)
        data='latitude,longitude,acq_date,acq_time,confidence,frp\n39.5,-0.8,2026-12-11,1200,n,3.8\n39.5,-0.8,2026-12-11,1200,n,3.8\n'
        result=app.parse_csv(data,'NOAA-20',now)
        self.assertEqual(len(result),2)
        self.assertEqual(len(app.unique(result)),1)
        self.assertEqual(result[0]['properties']['frp_mw'],3.8)
    def test_invalid_csv_rejected(self):
        now=datetime(2026,12,11,16,0,tzinfo=timezone.utc)
        with self.assertRaises(RuntimeError):app.parse_csv('<html>error</html>','NOAA-20',now)
        with self.assertRaises(RuntimeError):app.parse_csv('error,msg\n1,invalid','NOAA-21',now)
    def test_atomic_output_shapes(self):
        with tempfile.TemporaryDirectory() as td:
            out=Path(td)/'hotspots'
            with patch.object(app,'OUT',out):
                app.write_products({'hotspots_24h.geojson':{'type':'FeatureCollection','features':[]}},
                  {'version':1,'status':'published'})
                self.assertEqual(json.loads((out/'hotspots_24h.geojson').read_text())['features'],[])
                self.assertEqual(json.loads((out/'manifest_hotspots.json').read_text())['status'],'published')
    def test_timestamp_age_limit(self):
        now=datetime(2026,12,11,16,0,tzinfo=timezone.utc)
        old=now-timedelta(hours=200)
        data='latitude,longitude,acq_date,acq_time\n39.5,-0.8,'+old.strftime('%Y-%m-%d')+','+old.strftime('%H%M')+'\n'
        self.assertEqual(len(app.parse_csv(data,'NOAA-20',now)),0)

if __name__=='__main__':unittest.main()
