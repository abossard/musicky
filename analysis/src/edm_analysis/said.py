"""A text for the person as data. The browser makes the sentence, see app/words."""


def said(say, **values):
    return {"say": say, "values": values}
