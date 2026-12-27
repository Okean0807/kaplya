import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/about/legal-page";
import { LEGAL } from "@/legal/config";
import { LEGAL_DOCUMENTS } from "@/legal/documents";

export const Route = createFileRoute("/impressum")({
  head: () => ({
    meta: [{ title: `${LEGAL_DOCUMENTS.impressum.title} · Kaplya` }, { name: "description", content: LEGAL_DOCUMENTS.impressum.subtitle }],
    links: [{ rel: "canonical", href: `${LEGAL.projectUrl}/impressum` }],
  }),
  component: Impressum,
});

function Impressum() {
  return <LegalPage id="impressum" />;
}
