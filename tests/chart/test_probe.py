import json, unittest
from probe import make_chart, verify

class ProbeTest(unittest.TestCase):
    def test_image(self):
        for direction in ('up','down'):
            image = make_chart(direction,'83742')
            self.assertTrue(image.startswith(b'\x89PNG'))
            self.assertNotIn(b'83742',image)
        self.assertNotEqual(make_chart('up','83742'),make_chart('down','83742'))

    def test_match(self):
        answer = '{"direction":"up","label":"83742"}'
        self.assertTrue(verify(answer, 'up','83742'))
        self.assertFalse(verify(answer, 'down','83742'))
        self.assertFalse(verify(answer, 'up','83741'))

    def test_bad_response(self):
        for reply in ('', 'null', '[]','{}','{"label":"83742","direction":"up","extra":1}'):
            self.assertFalse(verify(reply,'up','83742'))
