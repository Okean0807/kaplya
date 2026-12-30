import { useRef, useState, type ReactNode } from "react";
import { Bug, Check, Copy, Mail, Send } from "lucide-react";
import { Sheet } from "@/components/about/sheet";
import { LEGAL } from "@/legal/config";
import { copyOf, FEEDBACK_KINDS, githubUrl, mailUrl, MAX_TEXT, techLines, type FeedbackKind, type Tech } from "@/ui/feedback";

/** Copies without a clipboard permission too: some browsers inside messengers have none. */
async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement("textarea");
    box.value = text;
    box.style.position = "fixed";
    box.style.opacity = "0";
    document.body.append(box);
    box.select();
    const done = document.execCommand("copy");
    box.remove();
    return done;
  }
}

/** `readTech` is asked only while the box is ticked. */
export function FeedbackSheet({ readTech, onClose }: { readTech: () => Tech; onClose: () => void }) {
  const [kind, setKind] = useState<FeedbackKind>("bug");
  const [text, setText] = useState("");
  const [tech, setTech] = useState<Tech | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const now = { kind, text, tech };
  const empty = text.trim() === "";
  const issue = githubUrl(now);

  /** Without a word there is nothing to send. */
  const ready = (e?: { preventDefault: () => void }) => {
    if (!empty) return true;
    e?.preventDefault();
    setNote({ text: "Сначала напиши пару слов.", bad: true });
    field.current?.focus();
    return false;
  };
  const toClipboard = async (after: string) => {
    const done = await copy(copyOf(now));
    setNote(done ? { text: after } : { text: "Не получилось скопировать. Выдели текст и скопируй его вручную.", bad: true });
  };
  const away = { target: "_blank", rel: "noopener noreferrer" } as const;

  return (
    <Sheet title="Обратная связь" onClose={onClose}>
      <div role="radiogroup" aria-label="Тип сообщения" className="grid grid-cols-3 gap-2">
        {FEEDBACK_KINDS.map((k) => (
          <button
            key={k.id}
            type="button"
            role="radio"
            aria-checked={kind === k.id}
            onClick={() => setKind(k.id)}
            className={`flex min-h-14 flex-col items-center justify-center rounded-2xl px-1 text-sm font-medium ${kind === k.id ? "bg-biolume text-biolume-ink" : "bg-black/30 text-mist hover:bg-black/45"}`}
          >
            <span aria-hidden="true" className="text-lg leading-6">
              {k.icon}
            </span>
            {k.name}
          </button>
        ))}
      </div>
      <textarea
        ref={field}
        value={text}
        maxLength={MAX_TEXT}
        rows={4}
        aria-label="Сообщение"
        placeholder={FEEDBACK_KINDS.find((k) => k.id === kind)!.hint}
        onChange={(e) => {
          setText(e.target.value);
          setNote(null);
        }}
        className="mt-3 block w-full resize-y rounded-2xl border border-line bg-ink p-3 text-base text-white placeholder:text-muted focus:border-biolume focus:outline-none"
      />
      <label className="mt-2 flex min-h-10 cursor-pointer items-start gap-3 py-1 text-sm leading-snug">
        <input type="checkbox" checked={tech !== null} onChange={(e) => setTech(e.target.checked ? readTech() : null)} className="mt-0.5 size-5 shrink-0 accent-biolume" />
        Приложить технические данные (версия, режим Вода/Кровь, 2D/3D, размер экрана, FPS)
      </label>
      {tech ? <p className="mb-1 ml-8 text-xs leading-relaxed text-muted">{techLines(tech).join(" · ")}</p> : null}

      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <Way icon={<Mail className="size-5" />} name="Отправить на E-Mail" href={mailUrl(now)} {...away} onClick={(e) => void ready(e)} main />
        <Way
          icon={<Send className="size-5" />}
          name={`Написать в Telegram (${LEGAL.telegramHandle})`}
          href={LEGAL.telegramUrl}
          {...away}
          onClick={() => {
            // Telegram does not take a ready text, so it travels in the clipboard
            if (!empty) void toClipboard("Текст скопирован: вставь его в чат Telegram.");
          }}
        />
        <Way
          icon={<Bug className="size-5" />}
          name="Создать задачу на GitHub"
          href={issue.url}
          {...away}
          onClick={(e) => {
            if (ready(e) && issue.cut) void toClipboard("Для ссылки текст слишком длинный. Он скопирован целиком: вставь его в задачу.");
          }}
        />
        <button type="button" onClick={() => void (ready() && toClipboard("Скопировано."))} className={WAY}>
          <Copy className="size-5" />
          Скопировать текст
        </button>
      </div>
      <p role="status" className={`mt-3 flex min-h-6 items-center gap-2 text-sm ${note?.bad ? "text-coral" : "text-biolume"}`}>
        {note && !note.bad ? <Check className="size-4 shrink-0" /> : null}
        {note?.text}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-muted">Само окно ничего не отправляет. Задача на GitHub видна всем, для неё нужен аккаунт.</p>
    </Sheet>
  );
}

const WAY = "flex min-h-12 w-full items-center gap-3 rounded-2xl bg-black/30 px-4 py-2 text-left text-sm font-medium leading-snug text-mist hover:bg-black/45 hover:text-white [&>svg]:shrink-0";

function Way({ icon, name, main = false, ...link }: { icon: ReactNode; name: string; main?: boolean } & React.ComponentProps<"a">) {
  return (
    <a {...link} className={main ? `${WAY} !bg-biolume !text-biolume-ink` : WAY}>
      {icon}
      {name}
    </a>
  );
}
