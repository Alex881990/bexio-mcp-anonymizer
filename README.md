# Bexio MCP Anonymizer

MCP-Server (Model Context Protocol) in Node.js, der Claude an die Schweizer KMU-Software Bexio anbinden soll, **ohne dass echte Kundendaten das Unternehmen verlassen**. Entstanden als Projekt für ein kleines Schweizer Unternehmen.

## Idee

Bevor Kontaktdaten an das Sprachmodell gehen, ersetzt der Server alle sensiblen Felder durch Platzhalter wie `[KUNDE_1]`. Die Zuordnung Platzhalter → Originaldaten bleibt lokal in einer SQLite-Datenbank. Erst kurz bevor ein Ergebnis, zum Beispiel ein Angebot, zurück nach Bexio geschrieben wird, werden die Platzhalter wieder aufgelöst.

- **Anonymisiert:** Name, E-Mail, Telefon, Adresse sowie Finanzzahlen pro Kunde (Umsatz, Einkaufspreis, Marge)
- **Erhalten:** die Kontakt-ID, damit Aktionen wie „Angebot für Kontakt 42“ möglich bleiben
- **Aggregiert statt anonymisiert:** Dashboard-Kennzahlen werden serverseitig mit den echten Zahlen berechnet; das Modell sieht nur Summen und Durchschnitte, nie Werte einzelner Kunden

## Tools

| Tool | Zweck |
|---|---|
| `get_anonymized_contacts` | Kontakte mit Platzhaltern statt echten Daten (aktuell Testdaten, später Bexio-API) |
| `resolve_placeholder` | Löst einen Platzhalter wieder in die Originaldaten auf (interner Test) |
| `get_dashboard_stats` | Gesamtumsatz, Gesamtmarge, Durchschnittsmarge und Anzahl Kunden, nur aggregiert |
| `check_bexio_config` | Prüft, ob die OAuth-Zugangsdaten gesetzt sind, ohne sie anzuzeigen |
| `get_material_info` | Platzhalter für eine spätere ERP-/OData-Anbindung |
| `echo` | Verbindungstest |

## Technik

- Node.js 22+ (ES-Module), `@modelcontextprotocol/sdk`, `zod` für die Eingabeschemas
- Persistenz mit dem eingebauten Modul `node:sqlite`, damit die Zuordnung einen Neustart übersteht (kein natives npm-Paket nötig, daher problemlos unter Windows)
- Zugangsdaten über `.env` (siehe `.env.example`); `.env` und die Datenbank sind in `.gitignore`
- Globale Fehlerbehandlung, Logging über stderr

## Installation

```bash
npm install
cp .env.example .env   # Werte eintragen, sobald Bexio-Zugangsdaten vorhanden sind
npm start
```

In Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "bexio-mcp-anonymizer": {
      "command": "node",
      "args": ["/absoluter/pfad/zu/bexio-mcp-anonymizer/src/index.js"]
    }
  }
}
```

Danach Claude Desktop neu starten und zum Beispiel fragen: *„Zeig mir die anonymisierten Kontakte und das Dashboard.“*

## Status und nächste Schritte

MVP mit Testdaten. Offen sind die OAuth-Anbindung an die Bexio-API, ein Tool zum Erstellen von Angeboten, das Verfallen alter Platzhalter und getrennte Zuordnungen pro Benutzer.

---

Alex Sierra · [alexsierra.ch](https://alexsierra.ch)

## Entstehung

Entwickelt im Juli 2026. Im Dezember 2026 auf GitHub veröffentlicht.
