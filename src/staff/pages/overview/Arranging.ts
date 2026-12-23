/** How the cards of the first page are arranged: each by its own menu, and the whole page by the one beside its title. */
import { Array, Record, Schema } from "effect";

import * as More from "#components/More";
import { Arrangement, looking, moved, Part } from "#domain/Arrangement";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { Arrange } from "./Counts.ts";

/** What has a page of its own has the name of that page. */
export const partNames = ({ overview, titles }: StaffTexts): Readonly<Record<Part, string>> => ({
  ...overview.parts,
  automation: titles.DailyWork,
  balances: titles.Balances,
  board: titles.Board,
  health: titles.Health,
  servers: titles.Servers,
});

const Placed = Schema.Struct({ part: Part, all: Arrangement });
type Placed = typeof Placed.Type;

const arranging = <Subject>(to: (subject: Subject) => Arrangement) =>
  More.doing({ command: Arrange, args: (subject: Subject) => ({ payload: { parts: to(subject) } }) });

/** The menu of a card. */
export const PartMenu = More.make("PartMenu", Placed, {
  fold: arranging(({ all, part }: Placed) => looking(all, part, "folded")),
  unfold: arranging(({ all, part }: Placed) => looking(all, part, "open")),
  earlier: arranging(({ all, part }: Placed) => moved(all, part, "earlier")),
  later: arranging(({ all, part }: Placed) => moved(all, part, "later")),
  hide: arranging(({ all, part }: Placed) => looking(all, part, "hidden")),
});

/** The menu of the page: each part that is hidden comes back by its name, and all of it as the role has it. */
export const PageMenu = More.make("PageMenu", Arrangement, {
  ...Record.fromIterableWith(Part.literals, (part) => [
    part,
    arranging((all: Arrangement) => looking(all, part, "open")),
  ]),
  asRole: arranging((): Arrangement => []),
});

export const hiddenIn = (all: Arrangement): ReadonlyArray<Part> =>
  Array.flatMap(all, ({ look, part }) => (look === "hidden" ? [part] : []));
