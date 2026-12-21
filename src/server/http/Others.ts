/** The scripts of other makers, from the address of the pages, where the policy lets them in. */
import { Effect, Struct } from "effect";
import { HttpRouter } from "effect/http";

import { nameOfStatistics, type OthersView } from "#domain/Others";
import type { Settings } from "#domain/Settings";
import { addressIn } from "#domain/Site";

import { office } from "../Operation.ts";
import { statisticsScript } from "../Others.ts";
import { answer, versioned } from "./Look.ts";

const paths = { statistics: "/look/statistics.js", own: "/look/own.js" } as const;

const javascript = "text/javascript; charset=utf-8";

/** What a page for customers runs of other makers. Each address says which version it is of. */
export const othersOf = Effect.fnUntraced(function* (
  url: string,
  { ownScript, statistics, statisticsAsks }: Settings,
): Effect.fn.Return<OthersView> {
  const at = (path: string, code: string) => addressIn({ url }, versioned(path, [code]));
  return {
    scripts: [
      ...(statistics === null
        ? []
        : [
            {
              src: at(paths.statistics, yield* statisticsScript(statistics)),
              name: nameOfStatistics[statistics._tag],
              asks: statisticsAsks,
              counts: true,
              identifies: false,
            },
          ]),
      ...(ownScript === null
        ? []
        : [
            {
              ...Struct.pick(ownScript, ["name", "asks", "identifies"]),
              src: at(paths.own, ownScript.code),
              counts: false,
            },
          ]),
    ],
  };
});

const statistics = Effect.gen(function* () {
  const { settings } = yield* office;
  return yield* answer(settings.statistics === null ? "" : yield* statisticsScript(settings.statistics), javascript);
});

const own = Effect.flatMap(office, ({ settings }) => answer(settings.ownScript?.code ?? "", javascript));

export const layer = HttpRouter.addAll([
  HttpRouter.route("GET", paths.statistics, statistics),
  HttpRouter.route("GET", paths.own, own),
]);
