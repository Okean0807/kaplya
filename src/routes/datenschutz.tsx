import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/about/legal-page";
import { LEGAL } from "@/legal/config";
import { LEGAL_DOCUMENTS } from "@/legal/documents";

export const Route = createFileRoute("/datenschutz")({
  head: () => ({
    meta: [{ title: `${LEGAL_DOCUMENTS.datenschutz.title} · Kaplya` }, { name: "description", content: LEGAL_DOCUMENTS.datenschutz.subtitle }],
    links: [{ rel: "canonical", href: `${LEGAL.projectUrl}/datenschutz` }],
  }),
  component: Datenschutz,
});

function Datenschutz() {
  return <LegalPage id="datenschutz" />;
}
