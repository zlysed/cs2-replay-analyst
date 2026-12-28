"""Texte in beiden Sprachen. Gespeichert wird immer beides, ausgewählt erst bei der Anzeige."""
LANGS = ("de", "en")


def T(de: str, en: str) -> dict:
    return {"de": de, "en": en}


def pick(value, lang: str):
    """Ersetzt in beliebig verschachtelten Daten jedes Textpaar durch den Text der Sprache."""
    if isinstance(value, dict):
        if value.keys() == {"de", "en"}:
            return value[lang]
        return {k: pick(v, lang) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [pick(v, lang) for v in value]
    return value


def system_lang() -> str:
    """Deutsch, wenn es in der Sprachliste von Windows steht, sonst Englisch."""
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Control Panel\International\User Profile") as key:
            names = winreg.QueryValueEx(key, "Languages")[0]
    except (ImportError, OSError):
        return "en"
    return "de" if any(n.lower().split("-")[0] == "de" for n in names) else "en"
