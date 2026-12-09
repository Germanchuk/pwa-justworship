/**
 * Клавіші історії на сторінці пісні (`COLLAB-11`): Ctrl/⌘+Z — скасувати,
 * Ctrl/⌘+Shift+Z і Ctrl+Y — повернути. В обох редакторах і режимах, хоч би
 * де був фокус: на смузі, кнопці, в тексті пісні.
 *
 * Поле вводу (назва, текст примітки чи задуму, слова в смузі) скасовує
 * набране в самому собі — як будь-яке поле. Вертикальний редактор свої ⌘Z і
 * ⌘⇧Z (на Windows — Ctrl) ловить сам (slate-react, `view.undo`) — сюди доходить
 * решта, як-от Ctrl+Z на Mac.
 */
import { useEffect } from "react";
import { redo, undo, type Song } from "../model";

/** Поля, що скасовують своє самі. */
const TEXT_INPUT = /^(text|search|url|tel|email|password|number)$/;

function ownsHistory(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  if (target instanceof HTMLInputElement) return TEXT_INPUT.test(target.type);
  // Текст пісні у вертикальному редакторі — наш; інший редагований вміст — свій.
  return target.isContentEditable && !target.closest("[data-slate-editor]");
}

/** Що просить клавіша: скасувати, повернути чи нічого з цього. */
export function historyKey(e: Pick<KeyboardEvent, "code" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">): "undo" | "redo" | null {
  if (e.altKey || !(e.ctrlKey || e.metaKey)) return null;
  if (e.code === "KeyZ") return e.shiftKey ? "redo" : "undo";
  if (e.code === "KeyY" && e.ctrlKey && !e.metaKey && !e.shiftKey) return "redo";
  return null;
}

export function useUndoKeys(song: Song) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      const action = historyKey(e);
      if (!action || ownsHistory(e.target)) return;
      e.preventDefault();
      if (action === "undo") undo(song);
      else redo(song);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [song]);
}
