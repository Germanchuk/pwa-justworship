/**
 * Вибір редактора — «⋯» → «Редактор» (`SONG-124`, `SONG-152`): шторка знизу.
 *
 *   Відкрити пісню як
 *   УСЯ ПІСНЯ   [📄] Аркуш — слова й акорди                 ✓
 *               [≡]  Смуга — усі доріжки на часі, як у DAW
 *   ДОРІЖКИ     [🎸] Таби · Акім — редактор табів
 *               [🥁] Кахон — редактор ударних
 *               [⇅]  Гітара — редактор акустичної гітари
 *               [🎤] Вокал · Оля — редактор вокалу
 *               [≡]  Вигуки — у смузі
 *   [+ Нова доріжка]                                ← лише в правці (`SONG-79`)
 *
 * Таби, кахон, гітара й вокал відкривають свій редактор — табів (`SONG-135`),
 * ударних (`SONG-155`), гітари (`SONG-208`) і вокалу (`SONG-179`), текстові доріжки — смугу. Піаніно й прямокутників тут немає
 * (з 2026-12-18): у смузі клітинкових доріжок не показують, а свого
 * редактора в них немає — наявні лишаються в пісні, але ніде не видно.
 * «Нова доріжка» — вид і назва (`SONG-153`).
 */
import { useEffect, useState } from "react";
import { Check, FileText, Plus, Rows3, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { useCanEditContent } from "#modules/SingleSong/mode";
import { useCurrentUsername } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/hooks";
import { addLane, isBuiltinKind, KIND_NAMES, linesOf, songLanes, undoable, type AddedKind, type LaneKind } from "../../model";
import { useActiveSong } from "../activeSong";
import { LANE_ICON } from "../laneIcons";
import { useDocVersion } from "../useLinesDoc";
import { editedLane, hasOwnEditor } from "../staff/shared";
import { chooseSongEditor, useChosenLane, useSongEditorKind, type SongEditorKind } from "../useSongFormat";
import { usePane } from "../../views/pane";
import { usePanes } from "../../views/layout";

const usePaneCount = () => usePanes().length;

/** Назви редакторів усієї пісні (Герман 2026-12-13). */
const WHOLE: { kind: Exclude<SongEditorKind, "lane">; name: string; note: string; Icon: LucideIcon }[] = [
  { kind: "vertical", name: "Аркуш", note: "слова й акорди", Icon: FileText },
  { kind: "horizontal", name: "Смуга", note: "усі доріжки на часі, як у DAW", Icon: Rows3 },
];

/** Види нової доріжки — у тому порядку, як їх пропонує форма. */
const ADD_KINDS = ["tab", "cajon", "guitar", "vocal", "text"] as const satisfies readonly AddedKind[];
type NewKind = (typeof ADD_KINDS)[number];
/** Що сказати про вид у формі нової доріжки. */
const KIND_ABOUT: Record<NewKind, string> = {
  tab: "Свій редактор: такт за тактом, з телефона.",
  cajon: "Свій редактор: удари сіткою кроків, як у драм-машині.",
  guitar: "Свій редактор: бій і перебір сіткою кроків. Ноти дає акорд пісні.",
  vocal: "Свій редактор: нота на кожен склад слів. Доріжка на голос; ритм — спільний, а ноти другого можна побудувати з мелодії.",
  text: "Видно в смузі; свого редактора в цього виду ще немає.",
};

/** Що написати під доріжкою зі своїм редактором. */
const EDITOR_NOTE: Partial<Record<LaneKind, string>> = { tab: "редактор табів", cajon: "редактор ударних", guitar: "редактор акустичної гітари", vocal: "редактор вокалу" };

/** Додані доріжки пісні й доріжка, що зараз у редакторі доріжки (та, що на екрані). */
function useLanes() {
  const song = useActiveSong();
  useDocVersion(song?.doc ?? null);
  const kind = useSongEditorKind();
  const chosen = useChosenLane();
  // Доріжки, яким є де бути: зі своїм редактором (таби, кахон, гітара, вокал) і текстові — у смузі.
  const lanes = song ? songLanes(song.doc).filter((l) => !isBuiltinKind(l.kind) && (hasOwnEditor(l.kind) || l.kind === "text")) : [];
  const staff = kind === "lane" && song ? editedLane(song.doc, chosen) : null;
  return { song, kind, lanes, staff };
}

/** Як підписати редактор, у якому пісня зараз: «Аркуш», «Смуга», «Таби · Акім», «Кахон». */
export function useEditorName(): { name: string; Icon: LucideIcon } {
  const { kind, staff } = useLanes();
  if (kind === "lane") return { name: staff?.lane?.name || KIND_NAMES[staff?.kind ?? "tab"], Icon: LANE_ICON[staff?.kind ?? "tab"] };
  const whole = WHOLE.find((w) => w.kind === kind)!;
  return { name: whole.name, Icon: whole.Icon };
}

type PickerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Замість зміни редактора — інше з вибраним: «Додати вигляд» (`SONG-166`). */
  onPick?: (kind: SongEditorKind, lane: string | null) => void;
  title?: string;
};

export function EditorPicker({ open, onOpenChange, onPick, title = "Відкрити пісню як" }: PickerProps) {
  const { song, kind: shown, lanes, staff: shownStaff } = useLanes();
  // Додаємо новий вигляд — поточного серед варіантів немає.
  const kind = onPick ? null : shown;
  const staff = onPick ? null : shownStaff;
  // Список у шапці вигляду міняє редактор цього вигляду (`SONG-166`); у «⋯» — того, якого торкались останнім.
  const paneId = usePane()?.pane.id;
  const paneCount = usePaneCount();
  const canEdit = useCanEditContent();
  const [adding, setAdding] = useState(false);
  /** Щойно додана доріжка без свого редактора — підписана в списку. */
  const [added, setAdded] = useState<string | null>(null);

  useEffect(() => {
    if (open) return;
    setAdding(false);
    setAdded(null);
  }, [open]);

  const pick = (next: SongEditorKind, lane: string | null = null) => {
    if (onPick) onPick(next, lane);
    else chooseSongEditor(next, lane, paneId);
    onOpenChange(false);
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent aria-describedby={undefined} className="rounded-t-[20px] bg-[#f8f5eb] text-[#1e3a8a]" style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
        <div className="mx-auto w-full max-w-md overflow-y-auto">
          {adding && song ? (
            <NewLane
              onCancel={() => setAdding(false)}
              onCreate={(laneKind, name) => {
                let id = "";
                undoable(song, () => (id = addLane(song, laneKind, linesOf(song), name)));
                if (hasOwnEditor(laneKind)) pick("lane", id);
                else (setAdding(false), setAdded(id));
              }}
            />
          ) : (
            <>
              <DrawerTitle className="px-5 pt-3 pb-1 text-lg font-bold text-[#1e3a8a]">{title}</DrawerTitle>
              <div className="px-3">
                <Group>Уся пісня</Group>
                {WHOLE.map((w) => (
                  <Row key={w.kind} Icon={w.Icon} name={w.name} note={w.note} current={kind === w.kind} onClick={() => pick(w.kind)} />
                ))}
                {lanes.length > 0 && <Group>Доріжки</Group>}
                {lanes.map((l) => (
                  <Row
                    key={l.id}
                    Icon={LANE_ICON[l.kind]}
                    name={l.name || KIND_NAMES[l.kind]}
                    note={EDITOR_NOTE[l.kind] ?? (l.id === added ? "щойно додано · у смузі" : "у смузі")}
                    current={l.id === staff?.lane?.id}
                    onClick={() => (hasOwnEditor(l.kind) ? pick("lane", l.id) : pick("horizontal"))}
                  />
                ))}
                {canEdit ? (
                  <button
                    type="button"
                    onClick={() => setAdding(true)}
                    className="mt-1.5 flex w-full items-center gap-3 rounded-xl border-[1.5px] border-dashed border-stone-400 px-2 py-1.5 text-left active:bg-black/5"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center">
                      <Plus className="size-5" />
                    </span>
                    <span className="text-base font-bold">Нова доріжка</span>
                  </button>
                ) : (
                  <p className="mt-2 px-2 text-sm text-stone-500">Додати доріжку — у режимі правки.</p>
                )}
                <p className="mt-2.5 px-2 text-sm text-stone-500">
                  {onPick || paneCount > 1 ? "Вигляди пристрій пам'ятає однаково для всіх пісень, доріжки — для кожної." : "Вибір пам'ятається для цієї пісні на цьому пристрої."}
                </p>
              </div>
            </>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}

const Group = ({ children }: { children: string }) => (
  <div className="mt-2.5 mb-0.5 px-2 text-xs font-bold tracking-wider text-stone-500 uppercase">{children}</div>
);

function Row({ Icon, name, note, current, onClick }: { Icon: LucideIcon; name: string; note: string; current: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={current || undefined}
      className={cn("flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left active:bg-black/5", current && "bg-[#1e3a8a]/[0.07]")}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-[#1e3a8a]/[0.07]">
        <Icon className="size-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-base leading-[22px] font-bold">{name}</span>
        <span className="truncate text-[13px] leading-[18px] text-stone-500">{note}</span>
      </span>
      {current && <Check className="size-5 shrink-0 text-[#3b82f6]" strokeWidth={2.6} />}
    </button>
  );
}

/** Нова доріжка: вид і назва «<Вид> · нік» (`SONG-153`). */
function NewLane({ onCancel, onCreate }: { onCancel: () => void; onCreate: (kind: NewKind, name: string) => void }) {
  const me = useCurrentUsername() ?? null;
  const [kind, setKind] = useState<NewKind>("tab");
  /** `null` — назва ще своя, за видом; людина почала писати — її. */
  const [typed, setTyped] = useState<string | null>(null);
  const auto = me ? `${KIND_NAMES[kind]} · ${me}` : KIND_NAMES[kind];
  const name = typed ?? auto;
  return (
    <div className="px-5 pt-3">
      <DrawerTitle className="pb-3 text-lg font-bold text-[#1e3a8a]">Нова доріжка</DrawerTitle>
      <div className="mb-1.5 text-[13px] font-bold text-stone-500">Вид</div>
      <div role="radiogroup" aria-label="Вид доріжки" className="grid grid-cols-5 gap-1.5">
        {ADD_KINDS.map((k) => {
          const Icon = LANE_ICON[k];
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={k === kind}
              onClick={() => setKind(k)}
              className={cn(
                "flex h-16 flex-col items-center justify-center gap-1 rounded-xl text-[13px] font-bold",
                k === kind ? "border-2 border-[#1e3a8a] bg-white" : "border border-black/15",
              )}
            >
              <Icon className="size-[22px]" />
              {KIND_NAMES[k]}
            </button>
          );
        })}
      </div>
      <p className="mx-0.5 mt-2.5 mb-3.5 min-h-9 text-[13px] leading-[18px] text-stone-600">
        {KIND_ABOUT[kind]}
      </p>
      <label htmlFor="new-lane-name" className="mb-1.5 block text-[13px] font-bold text-stone-500">
        Назва
      </label>
      <input
        id="new-lane-name"
        value={name}
        onChange={(e) => setTyped(e.target.value)}
        className="h-11 w-full rounded-xl border-[1.5px] border-[#3b82f6] bg-white px-3.5 text-base font-semibold text-[#1e3a8a] outline-none"
      />
      <p className="mx-0.5 mt-2 mb-4 text-[13px] leading-[18px] text-stone-500">Спільна для гурту.{kind !== "vocal" && " Сховати собі — як будь-яку доріжку."}</p>
      <div className="flex gap-2.5">
        <button type="button" onClick={onCancel} className="glass h-11 flex-1 rounded-xl text-[15px] font-semibold text-stone-900">
          Скасувати
        </button>
        <button
          type="button"
          onClick={() => onCreate(kind, name.trim() || KIND_NAMES[kind])}
          className="h-11 flex-[1.6] rounded-xl bg-primary text-[15px] font-bold text-primary-foreground"
        >
          {hasOwnEditor(kind) ? "Створити й відкрити" : "Створити"}
        </button>
      </div>
    </div>
  );
}
