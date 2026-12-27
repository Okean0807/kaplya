import { LEGAL } from "./config.ts";

/** Texts of the legal pages as plain data: the window in the app and the page with its own address show the same words. */
export type LegalId = "impressum" | "datenschutz";
export type Link = { text: string; href: string };
export type Line = readonly (string | Link)[];
export type Block = { p: Line } | { lines: readonly Line[] } | { list: readonly Line[] };
export type Section = { title: string; blocks: readonly Block[] };
export type LegalDocument = { id: LegalId; path: `/${LegalId}`; title: string; subtitle: string; russian: string; sections: readonly Section[]; updated: string };

const mail: Link = { text: LEGAL.email, href: `mailto:${LEGAL.email}` };
const telegram: Link = { text: LEGAL.telegramHandle, href: LEGAL.telegramUrl };
const github: Link = { text: "GitHub", href: LEGAL.githubRepoUrl };
const p = (...line: Line): Block => ({ p: line });

const address: readonly Line[] = [[LEGAL.operatorName], [LEGAL.streetAddress], [LEGAL.postalCity]];

const impressum: LegalDocument = {
  id: "impressum",
  path: "/impressum",
  title: "Impressum",
  subtitle: "Angaben gemäß § 5 DDG (Digitale-Dienste-Gesetz)",
  russian: "Кто отвечает за сайт и как с ним связаться. Капля — учебная и развлекательная симуляция, не медицинская консультация. Все болезни, лекарства и биологические процессы сильно упрощены.",
  sections: [
    { title: "Anbieter", blocks: [{ lines: address }] },
    { title: "Kontakt", blocks: [{ lines: [["E-Mail: ", mail], ["Telegram: ", telegram]] }] },
    { title: "Verantwortlich für den Inhalt", blocks: [p(`${LEGAL.operatorName}, Anschrift wie oben`)] },
    {
      title: "Art des Angebots",
      blocks: [p("Kaplya ist ein privates, nichtkommerzielles Projekt zu Bildungs- und Unterhaltungszwecken. Es gibt keine Werbung, keine Käufe und keine Benutzerkonten.")],
    },
    {
      title: "Kein medizinischer Rat",
      blocks: [
        p("Bildungs- und Unterhaltungssimulation, keine medizinische Beratung. Alle dargestellten Krankheiten, Medikamente und biologischen Prozesse sind stark vereinfachte Modelle."),
        p("Bei gesundheitlichen Fragen wenden Sie sich bitte an eine Ärztin oder einen Arzt."),
      ],
    },
    {
      title: "Haftung für Links",
      blocks: [p("Dieses Angebot enthält Links zu externen Websites Dritter, auf deren Inhalte kein Einfluss besteht. Für diese fremden Inhalte wird keine Gewähr übernommen; verantwortlich ist stets der jeweilige Anbieter. Zum Zeitpunkt der Verlinkung waren keine Rechtsverstöße erkennbar. Werden solche bekannt, wird der Link umgehend entfernt.")],
    },
  ],
  updated: LEGAL.lastUpdated,
};

const datenschutz: LegalDocument = {
  id: "datenschutz",
  path: "/datenschutz",
  title: "Datenschutzerklärung",
  subtitle: "Informationen nach Art. 13 DSGVO · Конфиденциальность",
  russian: "Капля хранится только в твоём браузере. Трекеров, рекламы и cookies нет. Хостинг Vercel ведёт обычный технический журнал запросов. Отзыв уходит, только если ты сам его отправишь.",
  sections: [
    { title: "1. Verantwortlicher", blocks: [{ lines: [...address, ["E-Mail: ", mail]] }] },
    {
      title: "2. Hosting und Server-Logfiles",
      blocks: [
        p("Diese Website wird bei der Vercel Inc., 440 N Barranca Avenue #4133, Covina, CA 91723, USA, gehostet. Beim Aufruf verarbeitet Vercel technisch notwendige Daten in Server-Logfiles:"),
        { list: [["IP-Adresse"], ["Datum und Uhrzeit der Anfrage"], ["aufgerufene Adresse und Statuscode"], ["Browser und Betriebssystem (User-Agent)"]] },
        p("Zweck ist die Auslieferung, Stabilität und Sicherheit der Website. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO; das berechtigte Interesse liegt im sicheren und fehlerfreien Betrieb. Die Daten werden nicht mit anderen Daten zusammengeführt und nur so lange gespeichert, wie es für diese Zwecke erforderlich ist."),
        p("Dabei können Daten in die USA übermittelt werden. Grundlage sind das EU-US Data Privacy Framework (Art. 45 DSGVO) und ergänzend die Standardvertragsklauseln (SCC, Art. 46 DSGVO). Mehr dazu: ", { text: "Datenschutzhinweise von Vercel", href: "https://vercel.com/legal/privacy-notice" }, "."),
      ],
    },
    {
      title: "3. Lokale Speicherung im Browser",
      blocks: [
        p("Der Spielstand des Tropfens, Lesezeichen sowie Einstellungen wie Modus, Ansicht und Ton werden ausschließlich lokal in Ihrem Browser gespeichert (localStorage und IndexedDB). Sie werden nicht an einen Server übertragen."),
        p("Die Speicherung ist erforderlich, damit der Tropfen beim nächsten Besuch weiterlebt (§ 25 Abs. 2 Nr. 2 TDDDG). Sie können diese Daten jederzeit löschen, indem Sie die Websitedaten in Ihrem Browser entfernen."),
        p("Wenn Sie selbst einen Link mit einem Experiment teilen, stehen dessen Einstellungen in der Adresse des Links."),
      ],
    },
    {
      title: "4. Kontakt und Feedback",
      blocks: [
        p("Das Feedback-Fenster sendet selbst nichts. Ihre Nachricht wird erst übermittelt, wenn Sie sie aktiv per E-Mail, über Telegram oder auf GitHub absenden. Technische Angaben (Version, Modus, Ansicht, Bildschirmgröße, FPS) werden nur beigefügt, wenn Sie das Kästchen ankreuzen."),
        p("Ihre Angaben werden ausschließlich zur Bearbeitung Ihrer Rückmeldung verwendet und gelöscht, sobald sie dafür nicht mehr benötigt werden und keine gesetzlichen Pflichten entgegenstehen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO; das berechtigte Interesse liegt in der Beantwortung und in der Verbesserung des Projekts."),
        p("Für den gewählten Kanal gelten zusätzlich die Bestimmungen des Anbieters: E-Mail (", { text: "Google", href: "https://policies.google.com/privacy" }, "), ", { text: "Telegram", href: "https://telegram.org/privacy" }, ", ", { text: "GitHub", href: "https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement" }, ". Dabei können Daten außerhalb der EU verarbeitet werden. Einträge auf ", github, " sind öffentlich sichtbar."),
      ],
    },
    {
      title: "5. Cookies und Tracking",
      blocks: [p("Es werden keine Cookies gesetzt. Tracker von Drittanbietern, Analyse-Dienste und Werbe-Cookies werden nicht verwendet. Schriften und Skripte werden vom eigenen Server geladen, nicht von fremden CDNs. Ein Cookie-Banner ist daher nicht erforderlich.")],
    },
    {
      title: "6. Ihre Rechte",
      blocks: [
        p("Sie haben nach der DSGVO folgende Rechte:"),
        { list: [["Auskunft (Art. 15)"], ["Berichtigung (Art. 16)"], ["Löschung (Art. 17)"], ["Einschränkung der Verarbeitung (Art. 18)"], ["Datenübertragbarkeit (Art. 20)"], ["Widerspruch gegen Verarbeitungen auf Grundlage von Art. 6 Abs. 1 lit. f (Art. 21)"], ["Beschwerde bei einer Aufsichtsbehörde (Art. 77)"]] },
        p("Eine formlose Nachricht an ", mail, " genügt. Zuständige Aufsichtsbehörde:"),
        { lines: [["Der Landesbeauftragte für den Datenschutz Niedersachsen"], ["Prinzenstraße 5"], ["30159 Hannover"], [{ text: "www.lfd.niedersachsen.de", href: "https://www.lfd.niedersachsen.de" }]] },
      ],
    },
    {
      title: "7. Keine Pflicht, keine automatisierten Entscheidungen",
      blocks: [p("Sie sind nicht verpflichtet, personenbezogene Daten bereitzustellen; ohne die Übermittlung der IP-Adresse kann die Website jedoch nicht ausgeliefert werden. Automatisierte Entscheidungen einschließlich Profiling (Art. 22 DSGVO) finden nicht statt.")],
    },
  ],
  updated: LEGAL.lastUpdated,
};

export const LEGAL_DOCUMENTS: Record<LegalId, LegalDocument> = { impressum, datenschutz };

/** A link of these pages that leaves the site opens a tab of its own, so the drop goes on living. */
export const leaves = (href: string): boolean => /^https?:/.test(href);

/** All words of a document, for the tests and for a search. */
export const textOf = (d: LegalDocument): string => {
  const line = (l: Line) => l.map((x) => (typeof x === "string" ? x : x.text)).join("");
  const block = (b: Block) => ("p" in b ? line(b.p) : ("lines" in b ? b.lines : b.list).map(line).join("\n"));
  return [d.title, d.subtitle, d.russian, ...d.sections.flatMap((s) => [s.title, ...s.blocks.map(block)]), d.updated].join("\n");
};
