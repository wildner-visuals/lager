## 29.12.2026: Design-Runde (lager-v74)
- Oben eine Karte: „x Produkte bestellen“ mit Namen oder „Alles da“, dazu ein Füllstands-Balken. Kacheln sagen den Zustand in Worten. Warum: Rot allein sagt nicht, was zu tun ist, und hilft bei Farbschwäche nicht.
- Eingeräumtes fliegt in sein Fach, Häkchen im Speichern-Knopf (`feinschliff.js`). Gebucht wird sofort.
- Geprüft am Mac in Handybreite mit erfundenem Bestand, Datenbank gesperrt. Nicht geprüft: iPhone, echte Datenbank.

## 29.12.2026: Schreibschutz vorbereitet (lager-v73)
- Die App kann jetzt mit Lager-Code speichern. Aktiv wird das erst, wenn Julius `supabase-lager-schreibschutz.sql` im Supabase-Projekt „Öffentlich“ ausführt; bis dahin läuft alles wie bisher. Warum: Bisher kann jeder mit dem Link den Bestand ändern, ein Code nur in der App wäre im Quelltext lesbar.
- Danach fragt jedes Gerät beim ersten Speichern einmal nach dem Code. Lesen bleibt ohne Code möglich.
- Geprüft: Simulation (ohne Schutz, richtiger Code, erst falsch, abgebrochen). Nicht geprüft: echte Datenbank, iPhone. Offen: Kammer hat dieselbe Lücke; der Code der Verantwortlichen in `app.js` schützt nur die Ansicht.

## 25.12.2026: Optik-Prüfrunde (lager-v71)
- Offene Fenster liegen jetzt über den Knöpfen „Support“ und „Code/Account“. Warum: die Knöpfe lagen oben auf dem geöffneten Formular.
- Geprüft am Mac in Handybreite ohne Netz. Nicht geprüft: iPhone, angemeldet mit echten Daten.

## 24.12.2026 nachts: Fehlerbehebung (lager-v70)
- Buchung wird bei Netzabriss nicht mehr doppelt abgezogen (Schreibversuch wird gemerkt), dazu Kamera, Import, Speicher voll, Flaschen je Kasten, Fehlerseiten im Cache. Warum: Bestände wurden falsch.
- Geprüft am Mac mit erfundenen Daten. Nicht geprüft: iPhone, angemeldet mit echten Daten.

## 22.12.2026 abends: Lebender Hintergrund
- Neu: `szene.js` (gemeinsamer Baustein aus `_gemeinsam`), Motiv: Kisten. Warum: Julius wollte alle Apps und Websites schöner, mit Animation im Hintergrund; jede soll ein eigenes, passendes Motiv haben.
- 30 Bilder pro Sekunde, Pause beim Scrollen und im Hintergrund, Standbild bei „Bewegung reduzieren“. Warum: Akku und Lesbarkeit.
- Geprüft am Mac (headless, hell und dunkel, erfundene Daten). Nicht geprüft: iPhone, Akkuverbrauch, angemeldete Ansicht mit echten Daten.

# Status: Lager

## 17.12.2026, Optik-Runde 2 (Service Worker v53)
- „Entnommen“ ist der grüne Hauptknopf, „Zurück ins Lager“ hat nur einen Rahmen. Warum: Entnehmen ist der häufigste Weg, und Gelb soll nur noch „bald bestellen“ heißen.
- Die Randfarbe in der Bestandsliste folgt der Ampel der Kacheln. Warum: Vorher waren alle Ränder braun und sahen der Warnfarbe ähnlich. Vorbild geprüft: Sortly (niedriger Bestand als eigener, sofort erkennbarer Zustand).
- Einheitliche Strich-Symbole statt Emojis auf Knöpfen und Überschriften. Produkt-Emojis bleiben, weil sie frei wählbar sind.
- Kacheln: Name und Zahl stehen nebeneinander auf gleicher Höhe, auch mit Reichweite-Zeile.
- Graue Texte dunkler, Sicherungs-Knöpfe zurückhaltender, Kopfbild und Symbol ohne gelbe Flaschen.
- Getestet mit erfundenen Daten, hell und dunkel. Nicht getestet: echtes iPhone, echte Kamera.

## 21.12.2026 Feinschliff-Durchgang
- Knöpfe reagieren beim Antippen, sauberere Überschriften, sichtbarer Tastaturfokus; wo vorhanden: Support/Account scrollen mit statt zu verdecken, Anmelde-Tor in App-Farbe mit Symbol. Warum: Julius wollte alle Apps schöner und feiner. Geprüft: Mac (headless, erfundene Daten), nicht am iPhone.

## 22.12.2026, Prüfung und Feinheiten (SW v66)
- Behoben: „Heute entnommen“ rechnete in UTC (nachts falscher Tag) und zählte zurückgenommene Buchungen mit; „Jetzt nachgezählt“ war ein ungestylter Systemknopf; geladene Sicherungen mit Lücken ergaben „NaN“.
- Neu: Vorschau „Nach Entnommen: …“ im Produktfenster, Zahl der zu bestellenden Produkte am Reiter „Lager“.
- Warum: tiefe Prüfung, Wunsch Julius. Offen: echtes iPhone und Kamera nicht getestet; Admin-Code steht noch auf dem Standardwert im Quelltext (bitte selbst ändern).
