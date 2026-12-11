"""Run on a local 1-532 export and the pre-change browser PDF."""
import sys
import pymupdf

with pymupdf.open(sys.argv[1]) as document, pymupdf.open(sys.argv[2]) as before:
    assert len(document) == 1
    page = document[0]
    for dpi in (72, 300):
        assert page.get_pixmap(dpi=dpi).digest == before[0].get_pixmap(dpi=dpi).digest
    for term in ["320,000,000", "400,000,000", "일시상각충당금", "조정유형", "소득처분"]:
        hits = page.search_for(term)
        assert hits, term
        if term == "일시상각충당금":
            assert hits[0].y1 < page.rect.height * .12
