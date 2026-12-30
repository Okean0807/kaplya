import { MessageSquareText } from "lucide-react";
import { LEGAL } from "@/legal/config";
import { LEGAL_DOCUMENTS, type LegalId } from "@/legal/documents";
import { ITCH } from "@/ui/build-target";
import { opensHere } from "@/ui/feedback";

export type AboutId = LegalId | "feedback";

/** «Отзыв · Impressum · Datenschutz»: on the start screen and in the help. The links have real addresses for a new tab. */
export function AboutLinks({ onOpen }: { onOpen: (id: AboutId) => void }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-1 gap-y-1 text-sm">
      <button type="button" onClick={() => onOpen("feedback")} className="mr-1 flex h-10 items-center gap-2 rounded-full border border-biolume/60 bg-black/25 px-4 font-medium text-biolume hover:bg-biolume hover:text-biolume-ink">
        <MessageSquareText className="size-4" />
        Feedback
      </button>
      {(["impressum", "datenschutz"] as const).map((id) => (
        <a
          key={id}
          lang="de"
          // the build for itch.io has no such page: a new tab gets the one of the site
          href={(ITCH ? LEGAL.projectUrl : "") + LEGAL_DOCUMENTS[id].path}
          {...(ITCH ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          onClick={(e) => {
            if (!opensHere(e)) return;
            e.preventDefault();
            onOpen(id);
          }}
          className="flex h-10 items-center px-2 text-mist underline decoration-mist/40 underline-offset-4 hover:text-white"
        >
          {id === "impressum" ? "Impressum" : "Datenschutz"}
        </a>
      ))}
    </div>
  );
}
