import { Fragment } from "react";
import { useLang } from "@/i18n/use-lang";
import { leaves, LEGAL_DOCUMENTS, type Block, type LegalId, type Line } from "@/legal/documents";

function Words({ line }: { line: Line }) {
  return line.map((x, i) =>
    typeof x === "string" ? (
      <Fragment key={i}>{x}</Fragment>
    ) : (
      <a key={i} href={x.href} {...(leaves(x.href) ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="break-words text-biolume underline underline-offset-2">
        {x.text}
      </a>
    ),
  );
}

function Part({ block }: { block: Block }) {
  if ("p" in block)
    return (
      <p>
        <Words line={block.p} />
      </p>
    );
  if ("lines" in block)
    return (
      <address className="not-italic">
        {block.lines.map((l, i) => (
          <span key={i} className="block">
            <Words line={l} />
          </span>
        ))}
      </address>
    );
  return (
    <ul className="list-disc pl-5">
      {block.list.map((l, i) => (
        <li key={i}>
          <Words line={l} />
        </li>
      ))}
    </ul>
  );
}

/** Impressum or Datenschutz without its title: the window and the page have titles of their own. */
export function LegalText({ id }: { id: LegalId }) {
  const doc = LEGAL_DOCUMENTS[id];
  const lang = useLang();
  return (
    <div lang="de" className="text-[15px] leading-relaxed">
      <p className="text-sm text-muted">{doc.subtitle}</p>
      {lang === "de" ? null : (
        <div lang={lang} className="mt-3 flex flex-col gap-2 rounded-xl bg-black/25 px-3 py-2.5 text-sm">
          <p>{lang === "ru" ? doc.russian : doc.english}</p>
          {doc.more ? (
            <p>
              <Words line={doc.more[lang]} />
            </p>
          ) : null}
        </div>
      )}
      {doc.sections.map((s) => (
        <section key={s.title} className="mt-5 flex flex-col gap-2">
          <h3 className="text-base font-semibold text-white">
            {s.title}
            {lang === "de" ? null : (
              <span lang={lang} className="block text-sm font-normal text-biolume">
                {s[lang]}
              </span>
            )}
          </h3>
          {s.blocks.map((b, i) => (
            <Part key={i} block={b} />
          ))}
        </section>
      ))}
      <p className="mt-6 text-sm text-muted">Stand: {doc.updated}</p>
    </div>
  );
}
