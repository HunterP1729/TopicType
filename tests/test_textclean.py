from topictyper.textclean import clean_extract, to_ascii

PROSE = "The mitochondrion is an organelle found in the cells of most eukaryotes, including animals."


def test_to_ascii_maps_punctuation_and_accents():
    assert to_ascii("“Café” – naïve…") == '"Cafe" - naive...'
    assert to_ascii("Straße æther") == "Strasse aether"
    assert to_ascii("中文 text") == " text"


def test_headings_removed_and_stop_sections_truncate():
    raw = f"{PROSE}\n\n== History ==\n{PROSE}\n\n== References ==\n{PROSE} Extra."
    assert clean_extract(raw) == [PROSE, PROSE]


def test_empty_parens_from_stripped_pronunciation():
    raw = "Photosynthesis ( FOH-) is a system of biological processes by which organisms convert light."
    raw = raw.replace("( FOH-)", "( )")
    assert clean_extract(raw) == [
        "Photosynthesis is a system of biological processes by which organisms convert light."
    ]


def test_drops_short_lines_and_number_tables():
    raw = "\n".join([
        "Short line.",
        "1990 1991 1992 1993 1994 1995 1996 1997 1998 12 13.",
        "A list item without terminal punctuation that goes on for a while here",
        PROSE,
    ])
    assert clean_extract(raw) == [PROSE]
