import pathlib
import unittest

_VIEWS = pathlib.Path(__file__).resolve().parents[1] / "custom_components" / "blinkpi" / "views.py"


class CardHeadersTest(unittest.TestCase):
    def test_card_view_does_not_set_cors_origin(self):
        """AIOHTTP-cors asserts if ACAO is set on the response; HA aborts -> 502 over WAN."""
        src = _VIEWS.read_text()
        self.assertNotIn("Access-Control-Allow-Origin", src)


if __name__ == "__main__":
    unittest.main()
