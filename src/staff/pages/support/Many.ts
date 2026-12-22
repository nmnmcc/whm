/** What staff do with several tickets of the list at once. */
import { Checkbox } from "@nmnmcc/material/Checkbox";
import { Array, Layer, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { TicketId } from "#domain/Ids";
import { SomeTickets, type StaffTicketEntry, TicketsHandling } from "#domain/Support";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";

const group = "staffTickets";

class HandleTickets extends UiHttpApi.CommandService<HandleTickets>()("staff/HandleTickets", {
  ...commands,
  group,
  endpoint: "handle",
}) {}
class RemoveTickets extends UiHttpApi.CommandService<RemoveTickets>()("staff/RemoveTickets", {
  ...commands,
  group,
  endpoint: "removeSome",
}) {}

const Deed = Schema.Literals([...TicketsHandling.fields.does.literals, "remove", "block"]);

/** What only those may do who may delete tickets. */
const destroys: ReadonlyArray<typeof Deed.Type> = ["remove", "block"];

const Chosen = Schema.Struct({
  tickets: SomeTickets.fields.tickets.check(Schema.isMinLength(1)),
  does: Deed,
});
type Chosen = typeof Chosen.Type;

const Handle: Form.Sender<Chosen, void, HandleTickets | RemoveTickets> = {
  success: HandleTickets.success,
  make: ({ does, tickets }) =>
    does === "remove" || does === "block"
      ? RemoveTickets.make({ payload: { tickets, block: does === "block" } })
      : HandleTickets.make({ payload: { does, tickets } }),
};

/** It knows which tickets are shown, as one that has left the list meanwhile is not meant any more. */
export const ManyForm = Form.about("ManyForm", Schema.Array(TicketId), {
  input: Chosen,
  command: Handle,
  args: ({ does, tickets }, shown) => ({ does, tickets: Array.intersection(tickets, shown) }),
  forget: (values) => ({ ...values, tickets: [] }),
  isFleeting: true,
});

export const nothingChosen: typeof Chosen.Encoded = { tickets: [], does: "close" };

type Parts = Fields.Parts<typeof Chosen.Encoded>;

/** The box by which a ticket of the list is chosen. */
export const Choice = <M>(
  h: Html.H<M>,
  { support: { tickets: own } }: StaffTexts,
  form: Parts,
  { id, subject }: Pick<StaffTicketEntry, "id" | "subject">,
) => {
  const chosen = Form.at(form.whole, "tickets");
  const path = `${chosen.path}.${id}`;
  return form.control(h, path, (within, tell) =>
    Checkbox(within, {
      checked: Array.contains(chosen.value, id),
      ariaLabel: own.choose(subject),
      name: path,
      onToggle: (isChosen) =>
        tell(chosen.set(isChosen ? [...chosen.value, id] : Array.filter(chosen.value, (other) => other !== id))),
    }),
  );
};

/** What is to be done with those that are chosen. */
export const Handling = <M>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  form: Parts,
  mayDelete: boolean,
) => {
  const fields = Fields.of(h, words, form);
  const { tickets: own } = texts.support;
  const does = fields.cell("does");
  return h.div.class("form").children(
    fields.select(does, {
      label: own.deed,
      hint:
        does.value === "close" || does.value === "pin" || does.value === "unpin"
          ? undefined
          : own.deedHints[does.value],
      options: Array.map(
        Array.filter(Deed.literals, (deed) => mayDelete || !Array.contains(destroys, deed)),
        (value) => ({ value, label: own.deeds[value] }),
      ),
    }),
    fields.submit(own.go),
  );
};

export const manyLayer = Layer.mergeAll(HandleTickets.layer, RemoveTickets.layer);
