import { config as loadEnv } from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

// WICHTIG: dotenv sucht die .env-Datei standardmässig im aktuellen
// Arbeitsverzeichnis (process.cwd()) - das ist aber nicht zwingend der
// Projektordner, z.B. wenn Claude Desktop den Server startet. Deshalb geben
// wir den Pfad hier explizit an, relativ zu dieser Datei (src/index.js),
// eine Ebene hoch zum Projekt-Hauptordner, wo die .env liegt.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnv({ path: path.join(__dirname, "..", ".env") });

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { anonymizeContacts, resolvePlaceholder } from "./anonymizer.js";

// Fake-Kontakte, die simulieren, was später echt aus Bexio kommen würde
// (Struktur orientiert sich an typischen Bexio-Kontaktfeldern: name, email,
// phone, address - plus eine id, die unverändert bleibt).
const FAKE_BEXIO_CONTACTS = [
  {
    id: 1,
    name: "Müller AG",
    email: "info@mueller-ag.ch",
    phone: "071 000 00 00",
    address: "Bahnhofstrasse 12, 9000 St. Gallen",
    revenue: 54320,
    purchasePrice: 32000,
    margin: 22320,
  },
  {
    id: 2,
    name: "Beispiel GmbH",
    email: "kontakt@beispiel-gmbh.ch",
    phone: "044 111 11 11",
    address: "Musterweg 5, 8000 Zürich",
    revenue: 78900,
    purchasePrice: 51000,
    margin: 27900,
  },
];

// 1. Server-Instanz erstellen: Name + Version, wird dem Client (z.B. Claude Desktop) angezeigt
const server = new McpServer({
  name: "bexio-mcp-anonymizer",
  version: "1.0.0",
});

// 2. Tool #1: einfaches Beispiel ohne externe Daten
// Zeigt das Grundprinzip: Name, Beschreibung, Input-Schema, Handler-Funktion
server.registerTool(
  "echo",
  {
    title: "Echo",
    description: "Gibt den übergebenen Text unverändert zurück. Dient nur zum Testen der Verbindung.",
    inputSchema: {
      text: z.string().describe("Der Text, der zurückgegeben werden soll"),
    },
  },
  async ({ text }) => {
    return {
      content: [{ type: "text", text: `Echo: ${text}` }],
    };
  }
);

// 3. Tool #2: Platzhalter für einen echten Datenabruf
// Hier würde später z.B. ein Aufruf gegen einen SAP-OData-Service stehen
server.registerTool(
  "get_material_info",
  {
    title: "Material-Info abrufen",
    description: "Gibt Infos zu einer Materialnummer zurück (aktuell nur Beispieldaten, kein echter SAP-Zugriff).",
    inputSchema: {
      materialNumber: z.string().describe("Die Materialnummer, z.B. '15001234'"),
    },
  },
  async ({ materialNumber }) => {
    // TODO: hier später echten Fetch gegen einen OData-Service einbauen
    const dummyData = {
      materialNumber,
      description: "Beispiel-Material (Dummy-Daten)",
      plant: "1000",
      status: "aktiv",
    };

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(dummyData, null, 2),
        },
      ],
    };
  }
);

// 4. Tool #3: anonymisierte Kontakte abrufen (aktuell Fake-Daten statt echtem Bexio-Call)
// Zeigt das eigentliche Kernstück des Projekts: Claude sieht NIE die echten
// Kundendaten, nur die Platzhalter.
server.registerTool(
  "get_anonymized_contacts",
  {
    title: "Anonymisierte Kontakte abrufen",
    description:
      "Gibt Kontakte zurück (aktuell Fake-Daten, später aus Bexio), wobei Name, E-Mail, Telefon und Adresse durch Platzhalter wie [KUNDE_1] ersetzt sind.",
    inputSchema: {},
  },
  async () => {
    const anonymized = anonymizeContacts(FAKE_BEXIO_CONTACTS);
    return {
      content: [{ type: "text", text: JSON.stringify(anonymized, null, 2) }],
    };
  }
);

// 5. Tool #4: Platzhalter zurück auflösen
// Simuliert das, was später intern passieren würde, kurz bevor ein von
// Claude generiertes Angebot mit echten Kundendaten nach Bexio zurückgeschrieben wird.
server.registerTool(
  "resolve_placeholder",
  {
    title: "Platzhalter auflösen",
    description:
      "Löst einen Platzhalter (z.B. '[KUNDE_1]') wieder in die echten, zugrunde liegenden Daten auf. Nur zum internen Testen der Anonymisierungs-Logik gedacht.",
    inputSchema: {
      placeholder: z.string().describe("Der Platzhalter, z.B. '[KUNDE_1]'"),
    },
  },
  async ({ placeholder }) => {
    try {
      const original = resolvePlaceholder(placeholder);
      return {
        content: [{ type: "text", text: JSON.stringify(original, null, 2) }],
      };
    } catch (err) {
      return {
        content: [{ type: "text", text: `Fehler: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// 6. Tool #5: aggregierte Dashboard-Statistiken
// WICHTIG: Hier wird bewusst NICHT anonymisiert - aber auch nicht,
// weil wir schlampig wären, sondern weil eine reine Summe/Durchschnitt
// über alle Kunden hinweg keinen einzelnen Kunden identifizierbar macht.
// Die Rechnung läuft mit den ECHTEN Zahlen (FAKE_BEXIO_CONTACTS, später
// echtes Bexio), aber Claude bekommt nur das fertige Endergebnis - nie
// die Zahlen pro einzelnem Kunden. Das ist der Weg, wie trotz voller
// Anonymisierung auf Kundenebene trotzdem Dashboards möglich bleiben.
server.registerTool(
  "get_dashboard_stats",
  {
    title: "Dashboard-Statistiken abrufen",
    description:
      "Berechnet aggregierte Kennzahlen (Gesamtumsatz, Durchschnittsmarge, Anzahl Kunden) über alle Kontakte. Rechnet intern mit echten Zahlen, gibt aber nur das aggregierte Endergebnis zurück - keine Einzelkunden-Werte.",
    inputSchema: {},
  },
  async () => {
    const totalRevenue = FAKE_BEXIO_CONTACTS.reduce((sum, c) => sum + c.revenue, 0);
    const totalMargin = FAKE_BEXIO_CONTACTS.reduce((sum, c) => sum + c.margin, 0);
    const avgMargin = totalMargin / FAKE_BEXIO_CONTACTS.length;

    const stats = {
      anzahlKunden: FAKE_BEXIO_CONTACTS.length,
      gesamtumsatz: totalRevenue,
      gesamtmarge: totalMargin,
      durchschnittlicheMargeProKunde: Math.round(avgMargin),
    };

    return {
      content: [{ type: "text", text: JSON.stringify(stats, null, 2) }],
    };
  }
);

// Globale Fehler-Handler: ohne die kann ein unerwarteter Fehler den Prozess
// "still" beenden, ohne dass irgendwo eine Meldung auftaucht - das macht
// Debugging fast unmöglich. Mit diesen zwei Handlern landet jeder Fehler
// wenigstens in der Log-Datei (Claude Desktop schreibt console.error/stderr
// automatisch mit).
process.on("uncaughtException", (err) => {
  console.error("UNCAUGHT EXCEPTION:", err);
});
process.on("unhandledRejection", (reason) => {
  console.error("UNHANDLED REJECTION:", reason);
});

// 7. Tool #6: Diagnose - prüft, ob die Bexio-Umgebungsvariablen gesetzt sind.
// Zeigt NIE die echten Werte an, nur ob sie überhaupt vorhanden sind -
// nützlich, um Konfigurationsfehler zu finden, bevor der eigentliche
// OAuth-Code gebaut wird.
server.registerTool(
  "check_bexio_config",
  {
    title: "Bexio-Konfiguration prüfen",
    description:
      "Prüft, ob die nötigen Umgebungsvariablen für die Bexio-Anbindung gesetzt sind (zeigt nie die echten Werte, nur ob vorhanden).",
    inputSchema: {},
  },
  async () => {
    const status = {
      BEXIO_CLIENT_ID: process.env.BEXIO_CLIENT_ID ? "gesetzt" : "FEHLT",
      BEXIO_CLIENT_SECRET: process.env.BEXIO_CLIENT_SECRET ? "gesetzt" : "FEHLT",
      BEXIO_REDIRECT_URI: process.env.BEXIO_REDIRECT_URI || "FEHLT",
    };
    return {
      content: [{ type: "text", text: JSON.stringify(status, null, 2) }],
    };
  }
);

// 8. Server über stdio starten (lokale Verbindung, z.B. mit Claude Desktop)
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("MCP Server läuft (stdio)...");
}

main().catch((err) => {
  console.error("Fehler beim Start des Servers:", err);
  process.exit(1);
});
