/**
 * Розбудити звук із дотику (`PLAY-15`, `PLAY-73`) — замість голого `Tone.start()`.
 *
 * iPhone буває каже, що контекст `running`, а його годинник стоїть (вади WebKit
 * 263627, 276687, не виправлені станом на грудень 2026): тоді мовчить усе, а
 * програвач, що живе за тим годинником, стоїть на місці до перезапуску
 * застосунку. Тож вірю не стану, а годиннику: не йде — присипляю й буджу, не
 * допомогло — беру новий контекст.
 *
 * Новий контекст Safari дозволяє лише з дотику, а після очікувань дотик уже
 * минув. Тому годинник, що стоїть від минулого разу, впізнаю одразу, ще в ньому.
 *
 * Хто тримає вузли довше за одне програвання, звіряє їхній контекст зі
 * спільним: після заміни старі вузли німі.
 */
import * as Tone from "tone";

type Ctx = ReturnType<typeof Tone.getContext>;

/** Скільки чекати, доки годинник рушить: Bluetooth-навушники прокидаються не одразу. */
const START_MS = 1000;
/** Скільки годинник може стояти між двома дотиками, поки це ще не вада. */
const STILL_MS = 300;

/** Що показував годинник минулого разу. */
let seen: { ctx: Ctx; time: number; at: number } | null = null;
const look = (ctx: Ctx) => void (seen = { ctx, time: ctx.currentTime, at: performance.now() });

/** Чи рушив годинник за `START_MS`. */
async function ticking(ctx: Ctx): Promise<boolean> {
  const from = ctx.currentTime;
  for (const until = performance.now() + START_MS; performance.now() < until; ) {
    await new Promise((done) => setTimeout(done, 10));
    if (ctx.currentTime !== from) return true;
  }
  return false;
}

/** `resume()` на iPhone буває не відповідає ніколи — чекаю не його, а годинника. */
const resume = (ctx: Ctx) => void Promise.resolve(ctx.resume()).catch((error) => console.warn("audio: resume", error));

function replaced(old: Ctx): Ctx {
  console.warn("audio: clock is stuck, new context");
  const ctx = new Tone.Context();
  Tone.setContext(ctx);
  resume(ctx);
  (old.rawContext as unknown as AudioContext).close().catch(() => {}); // старий тримав би звук телефона за собою
  return ctx;
}

/** Звук прокинувся й годинник іде; не вийшло — помилка. Викликати з обробника дотику. */
export async function wakeAudio(): Promise<void> {
  let ctx = Tone.getContext();
  const stuck = seen?.ctx === ctx && ctx.state === "running" && ctx.currentTime === seen.time && performance.now() - seen.at > STILL_MS;
  if (stuck) ctx = replaced(ctx);
  else resume(ctx);

  let runs = await ticking(ctx);
  if (!runs && !stuck && ctx === Tone.getContext()) {
    const raw = ctx.rawContext as unknown as AudioContext;
    raw.suspend().catch(() => {});
    resume(ctx);
    runs = await ticking(ctx);
    if (!runs && ctx === Tone.getContext()) runs = await ticking((ctx = replaced(ctx)));
  }
  // Поки чекали, контекст замінив інший дотик — вирішує той, що є тепер.
  if (ctx !== Tone.getContext()) return wakeAudio();
  look(ctx);
  if (!runs) throw new Error("audio clock does not run");
}
