import React, {useRef, useState} from "react";
import {EllipsisHorizontalIcon} from "@heroicons/react/24/outline";
import {ChevronRight, Columns2, FileText, Square} from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {buttonVariants} from "@/components/ui/button";
import {cn} from "@/lib/utils";
import {AudienceItems, useAudience} from "#modules/SongDocument/editor/notes/NotesAudienceSelect";
import {alignSheet, songLanes, sungTimes, undoable} from "#modules/SongDocument/model";
import {useActiveSong} from "#modules/SongDocument/editor/activeSong";
import {setDynamicsPanel, useDynamicsPanel} from "#modules/SongDocument/editor/dynamics/panel";
import {EditorPicker, useEditorName} from "#modules/SongDocument/editor/header/EditorPicker";
import {chooseSongEditor, useSongEditorKind} from "#modules/SongDocument/editor/useSongFormat";
import {addPane, keepOnlyPane, usePanes} from "#modules/SongDocument/views/layout";
import {useLimits} from "#modules/SongDocument/views/limits";
import {leadPane} from "#modules/SongDocument/views/place";
import {createDocument} from "../../services";
import {useCanEditContent} from "../../mode";
import {getActiveSongEditor} from "../SlateLyricsPlayground/songEditorRegistry";
import {useCurrentUsername} from "../SlateLyricsPlayground/elements/hooks";
import DeleteSongDialog from "./DeleteSong/DeleteSong";
import {MENU_TILE} from "./tile";

/**
 * Дії з піснею — «⋯» у шапці пісні (`SONG-151`, `APP-27`). Випадне меню з
 * підменю (до 2026-10-21 — нативний `<select>`, але вкладених списків він не
 * вміє). Підменю розгортаються ВСЕРЕДИНІ меню, з відступом, а не окремими
 * випадними списками збоку: на вузькому екрані тим нема куди стати, і вони
 * закривались від найменшого руху.
 *
 *   Аркуш                    ← одразу в Аркуш, лише поза ним (Герман 2026-12-18)
 *   Редактор   Таби ›        ← шторка з редакторами й доріжками пісні
 *                              (`SONG-124`, `EditorPicker`)
 *   Додати вигляд            ← ще один редактор поряд (`SONG-166`), поки є місце
 *   Один вигляд              ← лише коли виглядів кілька; тоді «Аркуш», «Редактор»
 *                              і «Показ» — у шапці кожного вигляду (`SONG-164`)
 *   Динаміка                 ← плаваюча панель фарбування (у будь-якому режимі)
 *   Узгодити Аркуш з вокалом ← уся пісня разом (`SONG-204`): лише в правці й коли
 *                              є доріжка вокалу та слова в тактах
 *   Завантажити .docx
 *   Показ ▸ Від іншого користувача ▸ учасники з галочками
 *   Видалити пісню           ← лише в правці
 */
export const SongActions = () => {
  const username = useCurrentUsername();
  const canEdit = useCanEditContent();
  const dynamics = useDynamicsPanel();
  const editor = useEditorName();
  const editorKind = useSongEditorKind();
  const sheet = editorKind === "vertical";
  const [picker, setPicker] = useState(false);
  const [adding, setAdding] = useState(false);
  const panes = usePanes();
  const {max} = useLimits();
  const multi = panes.length > 1;
  const audience = useAudience();
  const deleteDialog = useRef<HTMLDialogElement>(null);
  /** Яке підменю розгорнуте: «Показ» чи ще й «Від іншого користувача» в ньому. */
  const [depth, setDepth] = useState(0);

  return (
    <>
      <DropdownMenu onOpenChange={(open) => !open && setDepth(0)}>
        <DropdownMenuTrigger
          aria-label="Дії з піснею"
          title="Дії з піснею"
          className={cn(buttonVariants({variant: "ghost", size: "icon"}), MENU_TILE)}
        >
          <EllipsisHorizontalIcon className="size-7" />
        </DropdownMenuTrigger>
        <DropdownMenuContent side="bottom" align="end" className="min-w-56">
          {!sheet && !multi && (
            <DropdownMenuItem onSelect={() => chooseSongEditor("vertical")}>
              <FileText className="text-[#1e3a8a]" />
              Аркуш
            </DropdownMenuItem>
          )}
          {/* Шторка — після того, як меню закрилось: інакше воно забирає фокус і дотики назад собі. */}
          {!multi && (
            <DropdownMenuItem onSelect={() => setTimeout(() => setPicker(true))}>
              <editor.Icon className="text-[#1e3a8a]" />
              <span className="flex-1">Редактор</span>
              <span className="max-w-28 truncate text-muted-foreground">{editor.name}</span>
              <ChevronRight />
            </DropdownMenuItem>
          )}
          {panes.length < max && (
            <DropdownMenuItem onSelect={() => setTimeout(() => setAdding(true))}>
              <Columns2 className="text-[#1e3a8a]" />
              Додати вигляд
            </DropdownMenuItem>
          )}
          {multi && (
            <DropdownMenuItem onSelect={() => keepOnlyPane(leadPane() ?? panes[0].id)}>
              <Square className="text-[#1e3a8a]" />
              Один вигляд
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem checked={dynamics} onCheckedChange={(on) => setDynamicsPanel(!!on)}>
            Динаміка
          </DropdownMenuCheckboxItem>
          <DropdownMenuSeparator />
          {canEdit && <AlignSheet />}
          <DropdownMenuItem onSelect={() => createDocument(getActiveSongEditor(), username)}>
            Завантажити .docx
          </DropdownMenuItem>
          {audience && !multi && (
            <>
              <Unfold open={depth >= 1} onToggle={() => setDepth(depth >= 1 ? 0 : 1)}>
                Показ
              </Unfold>
              {depth >= 1 && (
                <div className="pl-3">
                  <Unfold open={depth >= 2} onToggle={() => setDepth(depth >= 2 ? 1 : 2)}>
                    Від іншого користувача
                  </Unfold>
                  {depth >= 2 && (
                    <div className="pl-3">
                      <AudienceItems audience={audience} header={false} />
                    </div>
                  )}
                </div>
              )}
            </>
          )}
          {canEdit && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => deleteDialog.current?.showModal()}>
                Видалити пісню
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {/* Поза кнопкою: інакше діалог успадкував би її стилі тексту. */}
      {canEdit && <DeleteSongDialog dialogRef={deleteDialog} />}
      <EditorPicker open={picker} onOpenChange={setPicker} />
      <EditorPicker
        open={adding}
        onOpenChange={setAdding}
        title="Додати вигляд"
        // Перший вигляд, що був «за екраном», отримує свій редактор явно — той, що зараз на екрані.
        onPick={(kind, lane) => addPane(kind, lane, editorKind)}
      />
    </>
  );
};

/** «Узгодити Аркуш з вокалом» — на вимогу й одним кроком скасування; після того, як меню закрилось: довга пісня займає екран до секунди й більше. */
function AlignSheet() {
  const song = useActiveSong();
  if (!song || !songLanes(song.doc).some((l) => l.kind === "vocal") || !sungTimes(song).some((l) => l.length)) return null;
  return <DropdownMenuItem onSelect={() => setTimeout(() => undoable(song, () => alignSheet(song)), 50)}>Узгодити Аркуш з вокалом</DropdownMenuItem>;
}

/** Пункт, що розгортає підменю під собою; меню при цьому лишається відкритим. */
const Unfold = ({open, onToggle, children}: {open: boolean; onToggle: () => void; children: React.ReactNode}) => (
  <DropdownMenuItem aria-expanded={open} onSelect={(e) => (e.preventDefault(), onToggle())}>
    <span className="flex-1">{children}</span>
    <ChevronRight className={cn("transition-transform", open && "rotate-90")} />
  </DropdownMenuItem>
);
