// anonymizer.js
// Kernidee: Echte Kundendaten (strukturierte Felder) werden durch Platzhalter
// ersetzt, bevor sie an Claude gehen. Das Mapping (Platzhalter -> echte Daten)
// wird in einer SQLite-Datenbank-Datei gespeichert, damit es auch einen
// Server-Neustart übersteht (z.B. wenn Claude ein Angebot mit Platzhaltern
// generiert hat und wir vor dem Zurückschreiben nach Bexio die echten Daten
// wieder einsetzen müssen - das kann auch Tage später erst passieren).
//
// Nutzt das eingebaute node:sqlite Modul (ab Node 22 verfügbar, aktuell noch
// als "experimental" markiert - deshalb die Warnung beim Start, das ist normal
// und kein Fehler). Kein zusätzliches npm-Paket nötig, dadurch keine Probleme
// mit nativen Kompilierungs-Tools auf Windows.

import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Datenbank liegt in einem "data"-Ordner neben src/, nicht im src-Ordner
// selbst - so bleibt Code und Daten sauber getrennt.
const dataDir = path.join(__dirname, "..", "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new DatabaseSync(path.join(dataDir, "mapping.db"));

// Tabelle nur anlegen, falls sie noch nicht existiert (schadet bei
// wiederholtem Start nicht, IF NOT EXISTS macht das sicher).
db.exec(`
  CREATE TABLE IF NOT EXISTS mapping (
    placeholder TEXT PRIMARY KEY,
    original_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  )
`);

// Die Felder, die bei einem Kontakt als sensibel gelten und ersetzt werden.
// Das ist bewusst eine feste Liste, keine Text-Erkennung (Bexio liefert
// strukturierte Felder, kein Fliesstext - deshalb reicht Feld-für-Feld-Ersetzen).
// WICHTIG: auch Finanzzahlen (revenue, purchasePrice, margin) gelten hier
// als sensibel und werden komplett anonymisiert - Claude bekommt auf
// Einzelkunden-Ebene NIE die echte Zahl zu sehen, nur den Platzhalter.
// (Ausnahme: Verkaufspreise auf einem NEUEN Angebot - die behandeln wir
// später in einem eigenen, separaten Tool anders, weil der Kunde diese
// Preise ohnehin zu Gesicht bekommt.)
const SENSITIVE_FIELDS = [
  "name",
  "email",
  "phone",
  "address",
  "revenue",
  "purchasePrice",
  "margin",
];

/**
 * Ermittelt den nächsten freien Platzhalter-Index, indem einfach gezählt
 * wird, wie viele Einträge schon in der Datenbank stehen. Für unseren
 * Anwendungsfall (kein Löschen von Einträgen) reicht das locker.
 */
function nextCounter() {
  const row = db.prepare("SELECT COUNT(*) AS anzahl FROM mapping").get();
  return row.anzahl + 1;
}

/**
 * Nimmt einen einzelnen Kontakt (z.B. aus Bexio) und ersetzt die sensiblen
 * Felder durch einen gemeinsamen Platzhalter. Alle sensiblen Felder EINES
 * Kontakts bekommen denselben Platzhalter-Index, damit der Zusammenhang
 * (das ist alles derselbe Kunde) für Claude erhalten bleibt, ohne dass
 * echte Daten sichtbar sind. Das Original wird dauerhaft in SQLite abgelegt.
 */
function anonymizeContact(contact) {
  const placeholder = `[KUNDE_${nextCounter()}]`;

  db.prepare(
    "INSERT INTO mapping (placeholder, original_json, created_at) VALUES (?, ?, ?)"
  ).run(placeholder, JSON.stringify(contact), new Date().toISOString());

  const anonymized = { ...contact };
  for (const field of SENSITIVE_FIELDS) {
    if (field in anonymized) {
      anonymized[field] = placeholder;
    }
  }

  // Die id/Nummer (z.B. Kontakt-ID) bleibt bewusst erhalten - die ist für
  // spätere Aktionen (z.B. "erstelle ein Angebot für Kontakt-ID 42") nötig
  // und für sich allein nicht aussagekräftig genug, um jemanden zu identifizieren.
  return anonymized;
}

/**
 * Nimmt eine Liste von Kontakten und anonymisiert jeden einzeln.
 */
function anonymizeContacts(contacts) {
  return contacts.map(anonymizeContact);
}

/**
 * Löst einen Platzhalter wieder in die echten Daten auf.
 * Wird gebraucht, kurz bevor etwas (z.B. ein fertiges Angebot) zurück
 * nach Bexio geschrieben wird. Funktioniert auch nach einem Server-Neustart,
 * weil das Mapping jetzt in einer Datei liegt statt nur im Arbeitsspeicher.
 */
function resolvePlaceholder(placeholder) {
  const row = db
    .prepare("SELECT original_json FROM mapping WHERE placeholder = ?")
    .get(placeholder);

  if (!row) {
    throw new Error(
      `Unbekannter Platzhalter: ${placeholder}. Entweder falsch geschrieben, oder es gibt (noch) keinen Eintrag dafür in der Datenbank.`
    );
  }
  return JSON.parse(row.original_json);
}

/**
 * Nur zu Debug-/Test-Zwecken: zeigt, wie viele Zuordnungen aktuell
 * gespeichert sind.
 */
function mappingSize() {
  const row = db.prepare("SELECT COUNT(*) AS anzahl FROM mapping").get();
  return row.anzahl;
}

export { anonymizeContact, anonymizeContacts, resolvePlaceholder, mappingSize };

// TODO für später (sobald es mit echtem Bexio losgeht):
// - Platzhalter nach einer gewissen Zeit "verfallen" lassen (z.B. nach 24h aus der DB löschen)
// - Bei mehreren Nutzern: Mapping pro Nutzer/Session getrennt halten (z.B. eigene Spalte "user_id")
// - data/mapping.db unbedingt in .gitignore aufnehmen - das ist die Datei mit den echten Kundendaten!
