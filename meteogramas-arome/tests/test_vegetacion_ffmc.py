"""Pruebas offline del lector EFFIS: no requieren red."""
import gzip
import importlib.util
import io
from pathlib import Path
import unittest

import numpy as np
from rasterio.io import MemoryFile
from rasterio.transform import from_bounds


SCRIPT = Path(__file__).resolve().parents[1] / "scripts/publicar_ffmc_dmc_dc.py"
spec = importlib.util.spec_from_file_location("effis_numerico", SCRIPT)
effis = importlib.util.module_from_spec(spec)
spec.loader.exec_module(effis)


class TestEFFIS(unittest.TestCase):
    def arrays(self):
        yy, xx = np.indices((effis.HEIGHT, effis.WIDTH))
        return {
            "ffmc": (80 + 10 * xx / effis.WIDTH).astype("float32"),
            "dmc": (20 + yy / effis.HEIGHT * 30).astype("float32"),
            "dc": (200 + xx / effis.WIDTH * 160).astype("float32"),
        }

    def test_roundtrip(self):
        arrays = self.arrays()
        valid = effis.validate_family(arrays)
        self.assertEqual(int(valid.sum()), effis.HEIGHT * effis.WIDTH)
        data = effis.encode_floats(arrays["ffmc"], valid)
        decoded = np.frombuffer(gzip.decompress(data), dtype="<f4")
        self.assertAlmostEqual(float(decoded[0]), 80.0)

    def test_reject_empty(self):
        arrays = {key: np.zeros((effis.HEIGHT, effis.WIDTH), dtype="float32")
                  for key in effis.COMPONENTS}
        with self.assertRaises(ValueError):
            effis.validate_family(arrays)

    def test_reject_xml_as_tiff(self):
        with self.assertRaisesRegex(ValueError, "TIFF binario"):
            effis.parse_tiff(b"<ServiceException>no data</ServiceException>", "ffmc")

    def test_decode_float_geotiff(self):
        raster = self.arrays()["dc"]
        with MemoryFile() as mem:
            with mem.open(driver="GTiff", height=effis.HEIGHT, width=effis.WIDTH,
                          count=1, dtype="float32", crs="EPSG:4326",
                          transform=from_bounds(*effis.BOUNDING_BOX,
                                                effis.WIDTH, effis.HEIGHT)) as dst:
                dst.write(raster, 1)
            raw = mem.read()
        result = effis.parse_tiff(raw, "dc")
        self.assertAlmostEqual(float(result[0, 0]), 200.0, places=2)


if __name__ == "__main__":
    unittest.main()
