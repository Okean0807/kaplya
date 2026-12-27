import { LegalText } from "@/components/about/legal-text";
import { LangSwitch } from "@/components/lang-switch";
import { useLang, usePageLang } from "@/i18n/use-lang";
import { LEGAL_DOCUMENTS, LEGAL_NAME, type LegalId } from "@/legal/documents";

/** The same text under its own address. The drop is not started here, so its save is neither read nor written. */
export function LegalPage({ id }: { id: LegalId }) {
  const name = LEGAL_NAME[useLang()][id];
  usePageLang(`${name} · Kaplya`);
  const other: LegalId = id === "impressum" ? "datenschutz" : "impressum";
  const link = "inline-flex min-h-10 items-center text-biolume underline underline-offset-2";
  return (
    <main className="kaplya-legal-page min-h-full px-4 py-6 text-mist sm:py-10">
      <div className="mx-auto max-w-3xl">
        <nav className="flex flex-wrap items-center justify-between gap-x-6 text-sm">
          <a href="/" className={link}>
            ← К капле
          </a>
          <LangSwitch small />
          <a href={LEGAL_DOCUMENTS[other].path} className={link}>
            {other === "impressum" ? "Impressum" : "Datenschutz"}
          </a>
        </nav>
        <h1 className="mb-2 mt-4 break-words font-display text-3xl leading-tight text-white sm:text-5xl">
          {name}
        </h1>
        <LegalText id={id} />
      </div>
    </main>
  );
}
