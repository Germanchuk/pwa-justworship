/**
 * Вибір редактора — «⋯» → «Редактор» (`SONG-124`, `SONG-152`): шторка знизу.
 *
 *   Відкрити пісню як
 *   УСЯ ПІСНЯ   [📄] Аркуш — слова й акорди                 ✓
 *               [≡]  Смуга — усі доріжки на часі, як у DAW
 *   ДОРІЖКИ     [🎸] Таби · Акім — редактор табів
 *               [🥁] Кахон — у смузі
 *   [+ Нова доріжка]                                ← лише в правці (`SONG-79`)
 *
 * Доріжка табів відкриває свій редактор (`SONG-135`), решта — смугу: свого
 * редактора в них ще немає. «Нова доріжка» — вид і назва (`SONG-153`).
 */
import { useEffect, useState } from "react";
import { Check, FileText, Plus, Rows3, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { useCanEditContent } from "#modules/SingleSong/mode";
import { useCurrentUsername } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/hooks";
import { addLane, isBuiltinKind, KIND_NAMES, linesOf, songLanes, undoable, type CellKind, type LaneDef } from "../../model";
import { useActiveSong } from "../activeSong";
import { LANE_ICON } from "../laneIcons";
import { useDocVersion } from "../useLinesDoc";
import { chooseSongEditor, useChosenTabLane, useSongEditorKind, type SongEditorKind } from "../useSongFormat";

/** Назви редакторів усієї пісні (Герман 2026-12-13). */
const WHOLE: { kind: Exclude<SongEditorKind, "akim">; name: string; note: string; Icon: LucideIcon }[] = [
  { kind: "vertical", name: "Аркуш", note: "слова й акорди", Icon: FileText },
  { kind: "horizontal", name: "Смуга", note: "усі доріжки на часі, як у DAW", Icon: Rows3 },
];

/** Види нової доріжки — у тому порядку, як їх пропонує форма. */
const ADD_KINDS: readonly (CellKind | "text")[] = ["tab", "cajon", "piano", "blocks", "text"];

const ownEditor = (kind: LaneDef["kind"]) => kind === "tab";

/** Додані доріжки пісні й доріжка табів, що зараз у редакторі табів. */
function useLanes() {
  const song = useActiveSong();
  useDocVersion(song?.doc ?? null);
  const kind = useSongEditorKind();
  const chosen = useChosenTabLane();
  const lanes = song ? songLanes(song.doc).filter((l) => !isBuiltinKind(l.kind)) : [];
  const tabs = lanes.filter((l) => l.kind === "tab");
  const tab = kind === "akim" ? (tabs.find((l) => l.id === chosen) ?? tabs[0] ?? null) : null;
  return { song, kind, lanes, tab };
}

/** Як підписати редактор, у якому пісня зараз: «Аркуш», «Смуга», «Таби · Акім». */
export function useEditorName(): { name: string; Icon: LucideIcon } {
  const { kind, tab } = useLanes();
  if (kind === "akim") return { name: tab?.name || "Таби", Icon: LANE_ICON.tab };
  const whole = WHOLE.find((w) => w.kind === kind)!;
  return { name: whole.name, Icon: whole.Icon };
}

export function EditorPicker({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { song, kind, lanes, tab } = useLanes();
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
    chooseSongEditor(next, lane);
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
                if (ownEditor(laneKind)) pick("akim", id);
                else (setAdding(false), setAdded(id));
              }}
            />
          ) : (
            <>
              <DrawerTitle className="px-5 pt-3 pb-1 text-lg font-bold text-[#1e3a8a]">Відкрити пісню як</DrawerTitle>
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
                    note={ownEditor(l.kind) ? "редактор табів" : l.id === added ? "щойно додано · у смузі" : "у смузі — свого редактора ще немає"}
                    current={l.id === tab?.id}
                    onClick={() => (ownEditor(l.kind) ? pick("akim", l.id) : pick("horizontal"))}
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
                <p className="mt-2.5 px-2 text-sm text-stone-500">Вибір пам'ятається для цієї пісні на цьому пристрої.</p>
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
function NewLane({ onCancel, onCreate }: { onCancel: () => void; onCreate: (kind: CellKind | "text", name: string) => void }) {
  const me = useCurrentUsername() ?? null;
  const [kind, setKind] = useState<CellKind | "text">("tab");
  /** `null` — назва ще своя, за видом; людина почала писати — її. */
  const [typed, setTyped] = useState<string | null>(null);
  const auto = me ? `${KIND_NAMES[kind]} · ${me}` : KIND_NAMES[kind];
  const name = typed ?? auto;
  return (
    <div className="px-5 pt-3">
      <DrawerTitle className="pb-3 text-lg font-bold text-[#1e3a8a]">Нова доріжка</DrawerTitle>
      <div className="mb-1.5 text-[13px] font-bold text-stone-500">Вид</div>
      <div role="radiogroup" aria-label="Вид доріжки" className="grid grid-cols-3 gap-2">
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
        {ownEditor(kind) ? "Свій редактор: такт за тактом, з телефона." : "Видно в смузі; свого редактора в цього виду ще немає."}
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
      <p className="mx-0.5 mt-2 mb-4 text-[13px] leading-[18px] text-stone-500">Спільна для гурту. Сховати собі — як будь-яку доріжку.</p>
      <div className="flex gap-2.5">
        <button type="button" onClick={onCancel} className="glass h-11 flex-1 rounded-xl text-[15px] font-semibold text-stone-900">
          Скасувати
        </button>
        <button
          type="button"
          onClick={() => onCreate(kind, name.trim() || KIND_NAMES[kind])}
          className="h-11 flex-[1.6] rounded-xl bg-primary text-[15px] font-bold text-primary-foreground"
        >
          {ownEditor(kind) ? "Створити й відкрити" : "Створити"}
        </button>
      </div>
    </div>
  );
}
