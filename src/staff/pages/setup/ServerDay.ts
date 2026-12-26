/** How a server did in the last 24 hours: its panel, and what else takes connections there. */
import type { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import { Status } from "#components/Show";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { SystemView } from "#domain/Systems";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

import { Slots } from "../overview/Systems.ts";
import { State } from "./ConnectionParts.ts";

export const ServerDay = <M>(h: Html.H<M>, words: Wording, texts: StaffTexts, systems: ReadonlyArray<SystemView>) => {
  const { health } = texts.health;
  const own = texts.setup.servers;
  return Part(
    h,
    { title: health.day },
    Table(h, words, {
      rows: systems,
      key: ({ what }) => (what._tag === "Server" ? what.check : what._tag),
      empty: { add: null },
      columns: [
        {
          name: health.part,
          cell: ({ what }) =>
            what._tag === "Server"
              ? words.messages.vocabulary.serverPart[what.check]
              : what._tag === "Panel"
                ? moduleName(what.module, words.naming)
                : null,
        },
        {
          name: texts.setup.state,
          isShort: true,
          cell: ({ secretEndsOn, state, trouble }) =>
            state === null
              ? Status(h, "quiet", health.unasked)
              : State(h, words, texts, { state, trouble, secretEndsOn }),
        },
        { name: own.responses, cell: ({ slots }) => Slots(h, words, texts, slots) },
        {
          name: own.availability,
          isNumber: true,
          cell: ({ asked, missed }) => (asked === 0 ? "–" : words.format.share(asked - missed, asked)),
        },
      ],
    }),
  );
};
