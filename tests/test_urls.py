import importlib.util
import pathlib
import unittest

_P = pathlib.Path(__file__).resolve().parents[1] / 'custom_components' / 'blinkpi' / 'ranges.py'
_spec = importlib.util.spec_from_file_location('blinkpi_ranges', _P)
_mod = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_mod)
frigate_range_url = _mod.frigate_range_url


class FrigateRangeUrlTest(unittest.TestCase):
    def test_unix_range(self):
        self.assertEqual(
            frigate_range_url('http://192.168.1.99:5001/', 'front_door', 1000.4, 1010.6),
            'http://192.168.1.99:5001/api/front_door/start/1000/end/1010/clip.mp4',
        )

    def test_camera_quoted(self):
        self.assertEqual(
            frigate_range_url('http://h:1', 'front door', 5, 6),
            'http://h:1/api/front%20door/start/5/end/6/clip.mp4',
        )


if __name__ == '__main__':
    unittest.main()
