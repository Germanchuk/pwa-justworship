import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

import { collectLabels } from "../src/lib/telemetry/collectLabels";

const ID = "virtual:ui-labels";

const sourcesIn = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.|(^|\/)tests\/|changelog\.ts$/.test(file))
    .map((file) => readFileSync(join(dir, file), "utf8"));

/** Підписи з коду (`collectLabels`) — модулем, який читає телеметрія. */
export function uiLabels(): Plugin {
  return {
    name: "ui-labels",
    resolveId: (id) => (id === ID ? `\0${ID}` : undefined),
    load: (id) => (id === `\0${ID}` ? `export default ${JSON.stringify(collectLabels(sourcesIn(join(process.cwd(), "src"))))}` : undefined),
  };
}
