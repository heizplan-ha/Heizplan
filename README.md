# Heizplan für Home Assistant

Wochenpläne für Heizkörperthermostate, ähnlich wie bei Netatmo. Die Oberfläche ist auf Deutsch und hat in Home Assistant eine eigene Seite „Heizung“ in der Seitenleiste.

- **Wochenübersicht:** 7 farbige Balken (Mo–So), einmal für alle Räume
- **Tag bearbeiten:** Block antippen und Stufe wählen, die Grenzen zwischen den Blöcken mit dem Finger ziehen (15-Minuten-Raster), den Tag auf andere Tage übertragen
- **Stufen frei festlegen:** bis zu 6 Stufen mit Name und Farbe (anfangs Komfort, Eco, Nacht); die Temperatur jeder Stufe stellst du pro Raum in der Stufen-Karte ein
- **Mehrere Pläne:** z. B. „Normal“, „HomeOffice“, „Living“. Jeder Plan hat eine gemeinsame Woche für alle Räume; einzelne Räume können eigene Zeiten bekommen. Pläne lassen sich ansehen und bearbeiten, ohne sie zu aktivieren
- **Abwesend:** alle Räume auf eine Temperatur (7 °C als Frostschutz), bis auf Weiteres, für eine Dauer oder bis zu einem Zeitpunkt
- **Länger weg:** Ist 12 Stunden lang niemand zu Hause (einstellbar), fragt eine Nachricht auf dem Handy, ob „Abwesend“ starten soll; ein Tipp in der Nachricht genügt. So gestartet endet „Abwesend“ von selbst, sobald jemand nach Hause kommt; von Hand gestartet gilt es wie eingestellt. Gezählt werden alle Personen, denen in Home Assistant ein Gerät zur Ortung zugeordnet ist. Nachts wartet die Frage bis zum Ende der Nachtruhe
- **Boost:** einen Raum für 30 Minuten bis 3 Stunden wärmer stellen
- **Hand-Änderung:** Wer am Thermostat dreht, bekommt diese Temperatur für 2 Stunden (einstellbar), danach gilt wieder der Plan
- **Fenster offen:** Ist ein zugeordneter Fensterkontakt länger als 60 Sekunden offen, geht die Heizung im Raum aus. Nach dem Schließen bleibt sie noch 5 Minuten aus, damit Wände und Möbel die frische Luft erst etwas anwärmen (beides unter Einrichten → Weitere Einstellungen änderbar)
- **Auf der Übersicht:** Eine Verknüpfung „Heizung“ auf der Startseite von Home Assistant führt direkt zur Seite. Solange geheizt wird, zeigt sie eine Flamme in Orange. Welcher Raum heizt, steht auf der Seite „Heizung“: dort erscheint die Flamme neben dem Raumnamen. Abschaltbar unter Einrichten → Weitere Einstellungen; braucht die automatisch erzeugte Übersicht
- **Warnungen:** Heizplan meldet, wenn ein Thermostat die Temperatur nicht übernimmt, ein Raum nicht warm wird, ein Fenster lange offen steht, ein Akku schwach ist oder ein Gerät nicht erreichbar ist. Die Meldungen stehen in der Glocke von Home Assistant, oben auf der Seite „Heizung“ und auf Wunsch per Companion App auf dem Handy. Nachts werden sie gesammelt, und offene Probleme erinnern einmal am Tag. Schwellen und Nachtruhe stellst du unter Einrichten → Warnungen ein

Vorrang, wenn mehreres gleichzeitig gilt: Fenster offen, dann Abwesend, dann Boost oder Hand-Änderung (die jüngere gilt), zuletzt der Wochenplan. Pro Raum zeigt die Seite, was gerade gilt und was darunter ruht.

Alles läuft lokal in Home Assistant, ohne Cloud. Gespeichert wird in `.storage/heizplan`.

## Installation

1. Einstellungen → Marketplace → **Add from link** → `https://github.com/heizplan-ha/Heizplan`, Typ **Integration** → Install.
2. Home Assistant neu starten.
3. Einstellungen → Geräte & Dienste → Integration hinzufügen → **Heizplan**.
4. Links in der Seitenleiste erscheint **Heizung**. Dort die Räume anlegen.

Am Thermostat selbst muss ein eigener Zeitplan ausgeschaltet sein (bei Bosch: Betriebsmodus „Manuell“), sonst stellt das Thermostat seine eigenen Temperaturen ein.

## Entwicklung

```bash
uv venv --python 3.14 .venv && uv pip install --python .venv/bin/python homeassistant pytest
.venv/bin/python -m pytest -q tests          # Plan-Logik
.venv/bin/hass -c dev/config                 # Test-HA auf Port 8199 mit nachgebildeten Thermostaten und Fenstern
```
