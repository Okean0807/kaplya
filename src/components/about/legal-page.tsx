import { LegalText } from "@/components/about/legal-text";
import { LEGAL_DOCUMENTS, type LegalId } from "@/legal/documents";

/** The same text under its own address. The drop is not started here, so its save is neither read nor written. */
export function LegalPage({ id }: { id: LegalId }) {
  const other: LegalId = id === "impressum" ? "datenschutz" : "impressum";
  const link = "inline-flex min-h-10 items-center text-biolume underline underline-offset-2";
  return (
    <main className="kaplya-legal-page min-h-full px-4 py-6 text-mist sm:py-10">
      <div className="mx-auto max-w-3xl">
        <nav className="flex flex-wrap items-center justify-between gap-x-6 text-sm">
          <a href="/" className={link}>
            ← К капле
          </a>
          <a href={LEGAL_DOCUMENTS[other].path} className={link}>
            {other === "impressum" ? "Impressum" : "Datenschutz"}
          </a>
        </nav>
        <h1 lang="de" className="mb-2 mt-4 break-words font-display text-3xl leading-tight text-white sm:text-5xl">
          {LEGAL_DOCUMENTS[id].title}
        </h1>
        <LegalText id={id} />
      </div>
    </main>
  );
}
