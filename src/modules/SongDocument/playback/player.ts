/**
 * Програвач доріжок (ADR-0009): особиста репетиція, лише на цьому пристрої.
 *
 * Планує наперед, рядок за рядком: коли до початку наступного рядка лишається
 * `LOOKAHEAD`, бере його план зі свіжої пісні (`linePlan`) і ставить усі його
 * події на точний час аудіоконтексту. Тож правка рядка, до якого голка ще не
 * дійшла, уже звучить, а рядок, що грає, доїжджає як був. Рядок на повторі
 * перечитується на кожному колі. Темп і сховані доріжки теж читаються
 * порядково: зміна діє з наступного рядка.
 *
 * Перед стартом — відлік в один такт, якщо його не вимкнули (`countIn`); перший
 * ▶ ще й чекає семпли (`loadSamples`, вокал — лише рояль), без них доріжка
 * мовчить. Програвання глушить мій локальний дрон (у навушниках був би другий
 * клік); хоста звуку не чіпає.
 *
 * Редактор для Акіма грає не рядками, а **послідовністю** проміжків (тактів,
 * `Sequence`): по черзі, раз чи по колу; що грати далі, міняє `setSequence` —
 * з кінця такту, що звучить. Редактор вокалу ще й сам каже, що звучить у
 * рядку (`plan`): партію, акорди й долі, у які клацає метроном (`click`).
 *
 * Синглтон: звук один на пристрій, а кнопки й голка живуть у різних місцях.
 */
import * as Tone from "tone";
import DronePlayer from "#modules/SingleSong/services/DronePlayer/DronePlayer";
import { wakeAudio } from "#utils/wakeAudio";
import { DEFAULT_BPM } from "#modules/SingleSong/services/songChords/songDefaults";
import { barTicks, readMeta, Song, TICKS } from "../model";
import { createKit, loadSamples, type Kit, type Samples } from "./instruments";
import { joinedAt, linePlan, nextLine, tickSeconds, type LinePlan, type Span } from "./timeline";

export type PlayState = "idle" | "count" | "playing";
/** Проміжки по черзі (такти редактора для Акіма); `cycle` — по колу, без нього — раз. */
export type Sequence = { spans: Span[]; cycle: boolean };
/** Де зараз голка: рядок і тік від його початку. */
export type Needle = { line: number; tick: number };
/** Склади без ноти звучать усі на одній висоті: без паузи між ними, с, межі складів — а отже й ритму — не чути. */
const OPEN_GAP = 0.03;

/** Клік, що звучить разом із партією (`PLAY-71`), дБ: гучність відліку, який клацає сам, під голосом губиться. */
const METRONOME_DB = 6;

/** Нота вокалу, що звучить: крок доріжки й висота; `null` — ноти ще не вибрали. */
export type Voice = { key: string; midi: number | null };

type Start = {
  song: Song;
  from: Span;
  /** Що крутити, коли повтор увімкнено; без нього — увесь рядок старту. */
  loop?: Span;
  /** Сховані людиною доріжки — не звучать (читається порядково). */
  hidden: () => readonly string[];
  /** Особистий темп у відсотках (читається порядково). */
  percent: () => number;
  /** Грати лише ці проміжки (`from` тоді — перший з них); повтор (↻) смуги їх не чіпає. */
  sequence?: Sequence;
  /** Що звучить у рядку пісні (читається порядково); без нього — видимі доріжки (`linePlan`). */
  plan?: (line: number) => LinePlan | null;
  /** Семпли, яких вистачить плану; без них — усі. */
  samples?: () => Promise<Samples>;
  /** Такт відліку перед стартом; `false` — грати одразу. */
  countIn?: boolean;
  /** Чи клацати в долі плану (`PLAY-71`), — питаю перед кожною. */
  click?: () => boolean;
};

/** Скільки секунд наперед планувати. */
const LOOKAHEAD = 0.25;
const TICK_MS = 25;

type Played = { span: Span; at: number; end: number; spt: number };

/** `next` звучить одразу після `played` і в пісні: далі в рядку або з початку одного з наступних (повтор — ні). */
const follows = (played: Span | null, next: Span) =>
  !!played && (next.line === played.line ? next.from === played.to : next.line > played.line && next.from === 0);

class LanePlayer {
  private state: PlayState = "idle";
  private listeners = new Set<() => void>();
  private session: {
    start: Start;
    kit: Kit;
    timer: ReturnType<typeof setInterval>;
    /** Коли починається ще не запланований рядок. */
    cursor: number;
    next: Span | null;
    /** Послідовність, що грає, і котрий її проміжок запланований останнім. */
    seq: Sequence | null;
    seqAt: number;
    played: Played[];
    /** Заплановані ноти вокалу — від `at` до `end`. */
    voices: (Voice & { at: number; end: number })[];
    /** Долі попереду, с. Клік ставлю, лише коли доля вже близько: вмикач метронома діє одразу, а не з наступного такту. */
    beatsAhead: number[];
    /** Коли закінчується відлік. */
    countEnd: number;
    beat: number;
    beats: number;
  } | null = null;
  /** Повтор увімкнено (↻) — і до старту, і після ■; знімає його вимикач чи вихід із пісні (`reset`). */
  private repeat = false;
  /** Що крутиться по колу зараз — лише поки грає з повтором. */
  private loopSpan: Span | null = null;
  private generation = 0;

  getState = () => this.state;
  repeating = () => this.repeat;

  listen = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  start = async (start: Start) => {
    this.stop();
    const generation = ++this.generation;
    const [, samples] = await Promise.all([
      wakeAudio(),
      (start.samples ?? loadSamples)().catch((error): Samples => (console.warn("lane playback: samples", error), {})),
    ]);
    if (generation !== this.generation) return;
    DronePlayer.getInstance().stop();

    const ctx = Tone.getContext();
    const { timeSignature } = readMeta(start.song.doc);
    const spt = this.spt(start);
    const unitTicks = TICKS / (Number(timeSignature.split("/")[1]) || 4);
    const beats = start.countIn === false ? 0 : Math.max(1, Math.round(barTicks(timeSignature) / unitTicks));
    const kit = createKit(samples, start.click && METRONOME_DB);
    // Після інструментів: на слабкому телефоні їх збирають понад 100 мс, і без відліку перші ноти спізнились би.
    const t0 = ctx.currentTime + 0.12;
    for (let i = 0; i < beats; i++) kit.click(t0 + i * unitTicks * spt);
    const countEnd = t0 + beats * unitTicks * spt;
    const seq = start.sequence?.spans.length ? start.sequence : null;
    this.session = {
      start,
      kit,
      timer: setInterval(() => this.schedule(), TICK_MS),
      cursor: countEnd,
      next: seq ? seq.spans[0] : start.from,
      seq,
      seqAt: 0,
      played: [],
      voices: [],
      beatsAhead: [],
      countEnd,
      beat: unitTicks * spt,
      beats,
    };
    this.loopSpan = this.repeat && !seq ? (start.loop ?? { ...start.from, from: 0 }) : null;
    this.setState(beats ? "count" : "playing");
    this.schedule();
  };

  stop = () => {
    this.generation += 1;
    const s = this.session;
    if (!s) return;
    clearInterval(s.timer);
    s.kit.dispose();
    this.session = null;
    this.loopSpan = null;
    this.setState("idle");
  };

  /** Пішли з пісні: тиша, повтор знято. */
  reset = () => {
    this.repeat = false;
    this.stop();
    this.notify();
  };

  /**
   * Повтор (↻) увімкнути чи зняти. Не грає — лише перемикач: з ним ▶ крутить
   * рядок старту. Грає — крутить `span`, а без нього рядок під голкою (на
   * відліку — рядок старту); діє з кінця рядка, що звучить.
   */
  setLoop = (on: boolean, span?: Span) => {
    this.repeat = on;
    const s = this.session;
    if (s) {
      const line = this.needle()?.line ?? s.start.from.line;
      const plan = linePlan(s.start.song, line, s.start.hidden());
      this.loopSpan = on ? (span ?? (plan ? { line, from: 0, to: plan.length } : null)) : null;
      // Ще не запланований наступний рядок — уже повтор.
      if (this.loopSpan) s.next = this.loopSpan;
      else {
        const last = s.played[s.played.length - 1];
        s.next = last ? nextLine(s.start.song, last.span.line, s.start.hidden()) : s.next;
      }
    }
    this.notify();
  };

  /**
   * Редактор для Акіма: далі грати `seq` — з кінця проміжку, вже запланованого
   * (такту, що звучить); порожня — на ньому й кінець. Лише для програвання,
   * почату з послідовністю.
   */
  setSequence = (seq: Sequence) => {
    const s = this.session;
    if (!s?.seq) return;
    s.seq = seq;
    s.seqAt = 0;
    s.next = seq.spans[0] ?? null;
  };

  /** Проміжок, запланований останнім (звучить чи от-от); до кінця відліку — `null`. */
  lastSpan = (): Span | null => this.session?.played[this.session.played.length - 1]?.span ?? null;

  /** Голка зараз (чи `ago` секунд тому); `null` — не грає або йде відлік. */
  needle = (ago = 0): Needle | null => {
    const s = this.session;
    if (!s) return null;
    const now = Tone.getContext().currentTime - ago;
    const p = s.played.find((x) => x.at <= now && now < x.end);
    return p ? { line: p.span.line, tick: p.span.from + (now - p.at) / p.spt } : null;
  };

  /**
   * Де була голка, коли тапнули `ago` секунд тому (`SONG-203`). На першу долю
   * тиснуть і трохи наперед, тож за пів долі до кінця відліку — це вже старт;
   * раніше — `null`.
   */
  tapped = (ago: number): Needle | null => {
    const s = this.session;
    const early = s ? s.countEnd - Tone.getContext().currentTime + ago : 0;
    if (!s || early <= 0) return this.needle(ago);
    return early < s.beat / 2 ? { line: s.start.from.line, tick: s.start.from.from } : null;
  };

  /** Нота вокалу, що звучить зараз, — та сама, доки не скінчиться; пауза чи не грає — `null`. */
  voice = (): Voice | null => {
    const now = Tone.getContext().currentTime;
    return this.session?.voices.find((v) => v.at <= now && now < v.end) ?? null;
  };

  /** Скільки долей відліку лишилось (4, 3, 2, 1); `null` — відліку немає. */
  countLeft = (): number | null => {
    const s = this.session;
    if (!s?.beats) return null;
    const left = s.countEnd - Tone.getContext().currentTime;
    return left > 0 ? Math.min(s.beats, Math.ceil(left / s.beat)) : null;
  };

  private spt(start: Start) {
    const { bpm, timeSignature } = readMeta(start.song.doc);
    return tickSeconds(bpm > 0 ? bpm : DEFAULT_BPM, timeSignature, Math.max(10, start.percent()));
  }

  private schedule() {
    const s = this.session;
    if (!s) return;
    const now = Tone.getContext().currentTime;
    if (this.state === "count" && now >= s.countEnd) this.setState("playing");
    let skipped = 0;
    while (s.next && s.cursor < now + LOOKAHEAD) {
      const span = s.next;
      const plan = s.start.plan ? this.ownPlan(s.start.plan(span.line), span) : linePlan(s.start.song, span.line, s.start.hidden());
      const to = plan ? Math.min(span.to, plan.length) : 0;
      if (!plan || to <= span.from) {
        // Рядок зник чи вкоротився під ногами — далі, а повтор без часу — кінець; послідовність, де часу немає ніде, — теж.
        if (s.seq) s.next = ++skipped > s.seq.spans.length ? null : this.afterSeq(s);
        else s.next = this.loopSpan ? null : nextLine(s.start.song, span.line, s.start.hidden());
        continue;
      }
      const spt = this.spt(s.start);
      const flows = follows(this.lastSpan(), span);
      plan.hits.forEach((hit) => {
        if (hit.tick < span.from || hit.tick >= to) return;
        const time = s.cursor + (hit.tick - span.from) * spt;
        // Нота такту, що йде в наступний рядок, звучить і там (`SONG-174`); проміжок скінчився раніше за рядок — обрізаємо.
        if (hit.kind === "tab") s.kit.tab(hit.string, hit.fret, time, hit.length ? (to < plan.length ? Math.min(hit.length, to - hit.tick) : hit.length) * spt : 0);
        else if (hit.kind === "cajon") s.kit.cajon(hit.hit, time);
        else if (hit.kind === "hand") s.kit.hand(hit.chord, time);
        else if (hit.kind === "guitar") s.kit.guitar(hit.play, hit.notes, time);
        else if (hit.kind === "note") s.kit.note(hit.midi, time, hit.length ? Math.min(hit.length, to - hit.tick) * spt : 0);
        else if (hit.kind === "voice") {
          const seconds = this.rings(s, hit, to) * spt;
          s.kit.voice(hit.midi, time, hit.open ? seconds - OPEN_GAP : seconds, hit.back && hit.lane);
          if (!hit.back) s.voices.push({ key: hit.key, midi: hit.open ? null : hit.midi, at: time, end: time + seconds });
        }
        // Акорд із попереднього рядка ще звучить — вдруге його не беруть.
        else if (!hit.tail || !flows) s.kit.chord(hit.name, this.rings(s, hit, to) * spt, time);
      });
      plan.beats?.forEach((tick) => {
        if (tick >= span.from && tick < to) s.beatsAhead.push(s.cursor + (tick - span.from) * spt);
      });
      const end = s.cursor + (to - span.from) * spt;
      s.played.push({ span: { ...span, to }, at: s.cursor, end, spt });
      s.played = s.played.filter((p) => p.end > now - 1);
      s.voices = s.voices.filter((v) => v.end > now);
      s.cursor = end;
      s.next = s.seq ? this.afterSeq(s) : (this.loopSpan ?? nextLine(s.start.song, span.line, s.start.hidden()));
    }
    while (s.beatsAhead[0] < now + LOOKAHEAD) {
      const at = s.beatsAhead.shift()!;
      if (at >= now && s.start.click?.()) s.kit.click(at);
    }
    if (!s.next && now >= s.cursor) this.stop(); // пісня скінчилась
  }

  /** Свій план рядка (вокал): попередній проміжок закінчився не тут — підхоплюю те, що вже тягнеться. */
  private ownPlan(plan: LinePlan | null, span: Span): LinePlan | null {
    return !plan || follows(this.lastSpan(), span) ? plan : joinedAt(plan, span.from);
  }

  /**
   * Скільки тіків звучить нота чи акорд рядка, що грає до тіку `to`: послідовність (такти) йде далі без розриву —
   * тягнеться й через риску, а акорд — і в наступний рядок.
   */
  private rings(s: { seq: Sequence | null; seqAt: number }, { tick, length }: { tick: number; length: number }, to: number): number {
    const spans = s.seq?.spans ?? [];
    let end = to;
    for (let i = s.seqAt + 1; end < tick + length && spans[i] && follows(spans[i - 1], spans[i]); i++) end += spans[i].to - spans[i].from;
    return Math.min(length, end - tick);
  }

  /** Наступний проміжок послідовності; скінчилась без кола — `null`. */
  private afterSeq(s: { seq: Sequence | null; seqAt: number }): Span | null {
    if (!s.seq) return null;
    s.seqAt += 1;
    if (s.seqAt >= s.seq.spans.length) {
      if (!s.seq.cycle) return null;
      s.seqAt = 0;
    }
    return s.seq.spans[s.seqAt];
  }

  private setState(state: PlayState) {
    if (this.state === state) return;
    this.state = state;
    this.notify();
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }
}

export const lanePlayer = new LanePlayer();
