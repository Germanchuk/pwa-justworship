/**
 * «Побудувати голос» (`SONG-213`) — шторка редактора вокалу: другий голос до
 * мелодії іншої доріжки.
 *
 *   Побудувати голос
 *   МЕЛОДІЯ   [Вокал · Оля] [Вокал 2]              ← лише коли їх кілька
 *   ГОЛОС     [Жіночий, вищий   E♭4–G4]            ← які ноти вийдуть
 *             [Жіночий, нижчий  не поміщається]    ← вибрати не можна
 *   ДЕ СПІВАЄ [Куплет] [Приспів ✓] [Бридж ✓]       ← деінде голос мовчить
 *   [Скасувати] [Побудувати]
 *
 * Партії рахуються всі одразу: чи поміщається голос, залежить від мелодії й
 * частин. Записується вибрана — одним кроком скасування.
 */
import { useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { KIND_NAMES, setVoiceRecipe, undoable, vocalLines, vocalStepsOf, voiceRecipe, type LaneDef, type Song } from "../../model";
import { melodiesFor, singPart, sungSections, usualSections, VOICE_PARTS, voiceTask, writeVoice } from "../../harmony/buildVoice";
import { noteName } from "./pitch";

/** `onBuilt` — ключ першого складу, який голос тепер співає: до нього й гортаємо. */
type Props = { song: Song; lane: LaneDef; flats: boolean; onClose: () => void; onBuilt: (key: string) => void };

export function VoiceBuilder(props: Props) {
  return (
    <Drawer open onOpenChange={(open) => !open && props.onClose()}>
      <DrawerContent aria-describedby={undefined} className="rounded-t-[20px] bg-[#f8f5eb] text-[#1e3a8a]" style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
        <div className="mx-auto w-full max-w-md overflow-y-auto px-5 pt-3">
          <DrawerTitle className="pb-1 text-lg font-bold text-[#1e3a8a]">Побудувати голос</DrawerTitle>
          <Form {...props} />
        </div>
      </DrawerContent>
    </Drawer>
  );
}

const pitch = (midi: number, flats: boolean) => `${noteName(midi, flats)}${Math.floor(midi / 12) - 1}`;

function Form({ song, lane, flats, onClose, onBuilt }: Props) {
  // Пісню читаємо раз, коли відкрили: чужі правки під руками списків не міняють, а пишеться все одно з того, що є тоді.
  const [melodies] = useState(() => melodiesFor(song, lane.id));
  const [recipe] = useState(() => voiceRecipe(song.doc, lane.id));
  const [melody, setMelody] = useState(() => (melodies.find((l) => l.id === recipe?.melody) ?? melodies[0])?.id ?? "");
  const sections = useMemo(() => (melody ? sungSections(song, melody) : []), [song, melody]);
  const [off, setOff] = useState<ReadonlySet<number>>(() => {
    const usual = usualSections(song, lane.id, sections);
    return new Set(sections.filter((s) => !usual.includes(s)).map((s) => s.ln));
  });
  const [part, setPart] = useState<string | null>(recipe?.part ?? null);
  const lines = useMemo(() => new Set(sections.filter((s) => !off.has(s.ln)).flatMap((s) => s.lines)), [sections, off]);
  const options = useMemo(() => {
    if (!melody) return [];
    const task = voiceTask(song, lane.id, melody, lines);
    return VOICE_PARTS.map((p) => {
      const { sung, fits } = singPart(task, p);
      const notes = sung.flatMap((midi) => midi ?? []);
      return { ...p, fits, span: notes.length ? `${pitch(Math.min(...notes), flats)}–${pitch(Math.max(...notes), flats)}` : "" };
    });
  }, [song, lane.id, melody, lines, flats]);
  const chosen = options.find((o) => o.id === part && o.fits) ?? options.find((o) => o.fits);
  const again = vocalLines(vocalStepsOf(song.doc, lane.id)!).some((line) => line.some((s) => s.built));

  const build = () => {
    if (!chosen) return;
    undoable(song, () => {
      const steps = vocalStepsOf(song.doc, lane.id);
      if (!steps || !vocalStepsOf(song.doc, melody)) return; // доріжку тим часом прибрали
      const task = voiceTask(song, lane.id, melody, lines);
      writeVoice(steps, task, singPart(task, chosen).sung);
      setVoiceRecipe(song.doc, lane.id, { part: chosen.id, melody });
    });
    const first = vocalLines(vocalStepsOf(song.doc, lane.id)!).flat().find((s) => s.built && s.midi !== null);
    if (first) onBuilt(first.key);
    onClose();
  };

  return (
    <>
      {melodies.length > 1 && (
        <Group title="Мелодія">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Мелодія">
            {melodies.map((l) => (
              <Chip key={l.id} role="radio" on={l.id === melody} onClick={() => setMelody(l.id)}>
                {l.name || KIND_NAMES.vocal}
              </Chip>
            ))}
          </div>
        </Group>
      )}
      <Group title="Голос">
        <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Голос">
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={o.id === chosen?.id}
              disabled={!o.fits}
              onClick={() => setPart(o.id)}
              className={cn("flex h-14 flex-col justify-center rounded-xl px-3 text-left disabled:opacity-45", o.id === chosen?.id ? "border-2 border-[#1e3a8a] bg-white" : "border border-black/15")}
            >
              <span className="truncate text-[15px] leading-5 font-bold">{o.name}</span>
              <span className="text-[13px] leading-[18px] text-stone-500">{o.fits ? o.span : lines.size ? "не поміщається" : "—"}</span>
            </button>
          ))}
        </div>
      </Group>
      <Group title="Де співає">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Де співає">
          {sections.map((s) => (
            <Chip
              key={s.ln}
              role="checkbox"
              on={!off.has(s.ln)}
              onClick={() => setOff((was) => (was.has(s.ln) ? new Set([...was].filter((ln) => ln !== s.ln)) : new Set([...was, s.ln])))}
            >
              {s.name}
            </Chip>
          ))}
        </div>
      </Group>
      <p className="mt-3 mb-4 text-[13px] leading-[18px] text-stone-600">
        {!lines.size ? "Виберіть хоча б одну частину." : again ? "У решті частин голос мовчить. Ноти, виправлені руками, лишаться." : "У решті частин голос мовчить. Кожну ноту потім можна виправити."}
      </p>
      <div className="flex gap-2.5">
        <button type="button" onClick={onClose} className="glass h-11 flex-1 rounded-xl text-[15px] font-semibold text-stone-900">
          Скасувати
        </button>
        <button type="button" disabled={!chosen} onClick={build} className="h-11 flex-[1.6] rounded-xl bg-primary text-[15px] font-bold text-primary-foreground disabled:opacity-45">
          {again ? "Перебудувати" : "Побудувати"}
        </button>
      </div>
    </>
  );
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mt-3">
    <h3 className="mb-1.5 text-[13px] font-bold text-stone-500">{title}</h3>
    {children}
  </section>
);

function Chip({ role, on, onClick, children }: { role: "radio" | "checkbox"; on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={on}
      onClick={onClick}
      className={cn("h-10 max-w-full truncate rounded-xl px-3.5 text-[15px] font-semibold", on ? "border-2 border-[#1e3a8a] bg-white" : "border border-black/15 text-stone-500")}
    >
      {children}
    </button>
  );
}
