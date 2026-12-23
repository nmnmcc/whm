/** The first page as a role has it. Buttons put its parts in order, which works without a mouse as well. */
import { Array } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { Arranged, completed, PartLook, visibleWith } from "#domain/Arrangement";
import { RoleId } from "#domain/Ids";
import type { RoleView } from "#domain/Staff";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { partNames } from "../overview/Arranging.ts";

export class ArrangeRole extends UiHttpApi.CommandService<ArrangeRole>()("staff/ArrangeRole", {
  ...commands,
  group: "admins",
  endpoint: "arrangeRole",
}) {}

export const ArrangeForm = Form.about("ArrangeForm", RoleId, {
  input: Arranged,
  command: ArrangeRole,
  args: (payload, id) => ({ params: { id }, payload }),
});

/** What those with the role can see of the page. The rest is of no use to them. */
export const arrangedFor = ({ overview, permissions }: typeof RoleView.Type): typeof Arranged.Encoded => ({
  parts: visibleWith(permissions, completed(overview)),
});

export const arranging = <M>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  form: Fields.Parts<typeof Arranged.Encoded>,
) => {
  const { catalog, overview, setup } = texts;
  const names = partNames(texts);
  const fields = Fields.of(h, words, form);
  const parts = fields.cell("parts");
  return fields.form(
    h.p(setup.roles.arrangementHint),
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
              options: Array.map(PartLook.literals, (value) => ({ value, label: overview.look[value] })),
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
    fields.finish(words.messages.common.save, StaffRoute.Roles.href()),
  );
};
