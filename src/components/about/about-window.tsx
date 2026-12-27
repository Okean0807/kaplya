import type { AboutId } from "@/components/about/about-links";
import { FeedbackSheet } from "@/components/about/feedback-sheet";
import { LegalText } from "@/components/about/legal-text";
import { Sheet } from "@/components/about/sheet";
import { LEGAL_NAME } from "@/legal/documents";
import { useLang } from "@/i18n/use-lang";
import type { Tech } from "@/ui/feedback";

/** The window that is open over the drop: feedback or one of the legal texts. */
export function AboutWindow({ id, readTech, onClose }: { id: AboutId; readTech: () => Tech; onClose: () => void }) {
  const lang = useLang();
  if (id === "feedback") return <FeedbackSheet readTech={readTech} onClose={onClose} />;
  return (
    <Sheet title={LEGAL_NAME[lang][id]} onClose={onClose} wide>
      <LegalText id={id} />
    </Sheet>
  );
}
