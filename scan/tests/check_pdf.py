"""Check a downloaded scan after a browser test. Pass an optional reference PDF."""
import sys
import pymupdf

with pymupdf.open(sys.argv[1]) as actual:
    assert len(actual) == 1
    page = actual[0]
    assert page.get_images(), "No rendered image in the exported PDF"
    assert page.search_for(sys.argv[2]), "Expected text missing from OCR"
    if len(sys.argv) > 3:
        with pymupdf.open(sys.argv[3]) as reference:
            assert page.rect == reference[0].rect
            for dpi in (72, 300):
                assert page.get_pixmap(dpi=dpi).digest == reference[0].get_pixmap(dpi=dpi).digest
