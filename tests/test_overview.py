import importlib

overview = importlib.import_module("custom_components.heizplan.overview")

OTHER = {"type": "summary", "key": "light"}


def test_anlegen_und_umschalten():
    home, enabled, added = overview.merge({"favorite_entities": ["a.b"], "shortcuts": [OTHER]}, True, False, False)
    assert (enabled, added) == (True, True)
    assert home["shortcuts"] == [overview.shortcut(False), OTHER]
    assert home["favorite_entities"] == ["a.b"]
    home, *_ = overview.merge(home, True, True, True)
    assert home["shortcuts"] == [overview.shortcut(True), OTHER]


def test_abschalten_und_selbst_entfernt():
    home = {"shortcuts": [overview.shortcut(True), OTHER]}
    assert overview.merge(home, False, True, True) == ({"shortcuts": [OTHER]}, False, False)
    assert overview.merge({"shortcuts": [OTHER]}, True, True, True) == ({"shortcuts": [OTHER]}, False, False)
