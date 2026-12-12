"""Yahoo US listing codes shared by stock analysis and quote refresh."""

def listing_exchange(raw):
    return {"NMS":"NASDAQ", "NGM":"NASDAQ", "NCM":"NASDAQ", "NYQ":"NYSE"}.get(raw)
