/** How somebody puts the parts of their first page in order. Buttons move them, which works without a mouse as well. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { Arranged, type Part, PartLook } from "#domain/Arrangement";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";
import { Arrange } from "./Counts.ts";

/** What has a page of its own has the name of that page. */
export const partNames = ({ overview, titles }: StaffTexts): Readonly<Record<Part, string>> => ({
  ...overview.parts,
  automation: titles.DailyWork,
  balances: titles.Balances,
  health: titles.Health,
  servers: titles.Servers,
});

export const ArrangeForm = Form.make("ArrangeForm", {
  input: Arranged,
  command: Arrange,
  args: (payload) => ({ payload }),
});

export const arranging = <M>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  form: Fields.Parts<typeof Arranged.Encoded>,
) => {
  const { catalog, overview: own } = texts;
  const names = partNames(texts);
  const fields = Fields.of(h, words, form);
  const parts = fields.cell("parts");
  return fields.form(
    h.p(own.about),
    h.ol.class("stack").children(
      ...Array.map(Form.entriesOf(parts), (cell, index) => {
        const name = names[cell.value.part];
        const move = (by: -1 | 1, label: string, icon: string) =>
          fields.changesBeside(
            icon,
            label,
            Form.moved(parts, index, by),
            index + by >= 0 && index + by < parts.value.length,
          );
        return h.li
          .key(cell.value.part)
          .class("row-apart")
          .children(
            fields.select(Form.at(cell, "look"), {
              label: name,
              options: Array.map(PartLook.literals, (value) => ({ value, label: own.look[value] })),
            }),
            h.div
              .class("row")
              .children(
                move(-1, catalog.order.up(name), "arrow_upward"),
                move(1, catalog.order.down(name), "arrow_downward"),
              ),
          );
      }),
    ),
    fields.finish(words.messages.common.save, StaffRoute.Overview.href()),
  );
};
