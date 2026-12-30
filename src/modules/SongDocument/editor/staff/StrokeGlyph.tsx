/**
 * Удар гітари по всіх струнах (`SONG-209`): стрілка на всю висоту — куди йде
 * рука, — а глухий — хрестик на тонкій рисці. Займає місце батька; ширша за
 * нього — виходить за краї порівну.
 */
import type { GuitarStroke } from "../../playback/timeline";
import { INK } from "./shared";

export function StrokeGlyph({ stroke, size = 9 }: { stroke: GuitarStroke; size?: number }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center">
      {stroke === "up" && <Head size={size} d="M5 0 10 9H0z" />}
      <div className="min-h-0 flex-1" style={{ width: stroke === "mute" ? 1 : size / 3, background: INK }} />
      {stroke === "down" && <Head size={size} d="M5 9 10 0H0z" />}
      {stroke === "mute" && (
        <>
          <svg viewBox="0 0 10 10" width={size} height={size} className="my-px shrink-0" stroke={INK} strokeWidth={2.4} strokeLinecap="round" aria-hidden>
            <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" />
          </svg>
          <div className="min-h-0 w-px flex-1" style={{ background: INK }} />
        </>
      )}
    </div>
  );
}

const Head = ({ size, d }: { size: number; d: string }) => (
  <svg viewBox="0 0 10 9" width={size} height={size * 0.9} className="shrink-0" fill={INK} aria-hidden>
    <path d={d} />
  </svg>
);
