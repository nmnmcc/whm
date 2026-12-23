/** Who takes care of a ticket, how urgent it is, and what is to become of it. What is changed here holds at once. */
import { InputChip } from "@nmnmcc/material/Chip";
import { Switch } from "@nmnmcc/material/Switch";
import { TextField } from "@nmnmcc/material/TextField";
import { Array, Option, pipe, Schema, String, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Choice } from "#components/Choice";
import { Rights } from "#components/Rights";
import { serviceChoices } from "#components/ServiceChoices";
import { Unfold } from "#components/Unfold";
import { Words } from "#components/Words";
import { CustomerId } from "#domain/Ids";
import { StaffTicketView, TicketEdit, TicketFiling } from "#domain/Support";
import { Tags } from "#domain/Text";
import { Closers, Priority } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListCustomerServices } from "../customers/Records.ts";
import { Choices, colleaguesIn, departmentsIn, statusesIn } from "./Desk.ts";
import { ServicesOf } from "./ServicesOf.ts";

export class EditTicket extends UiHttpApi.CommandService<EditTicket>()("staff/EditTicket", {
  ...commands,
  group: "staffTickets",
  endpoint: "edit",
}) {}

export const filingOf = ({ assignee, service, status, ...ticket }: StaffTicketView): TicketFiling => ({
  ...Struct.pick(ticket, ["subject", "departmentId", "priority", "pinned", "tags", "closedBy", "copies"]),
  status: status.id,
  assigneeId: assignee?.id ?? null,
  serviceId: service?.id ?? null,
});

const Message = UiSchema.TaggedEnum({
  Chosen: { filing: TicketEdit },
  Typed: { text: Schema.String },
  /** What is typed of a tag is all of it. */
  Ended: {},
});
const Events = UiSchema.TaggedEnum({ Changed: { filing: TicketEdit } });

const readTags = Schema.decodeOption(Tags);

/** The key of the choice of none, as an empty one would stand for a choice that was not made yet. */
const nothing = "-";

export const Filing = Html.component({
  name: "Filing",
  props: Schema.Struct({
    /** How the ticket is filed, with what is on its way to the server. */
    filing: TicketFiling,
    /** Whoever takes care of it, who may be no colleague any more, and the customer whose services it may be about. */
    assignee: StaffTicketView.fields.assignee,
    customerId: Schema.NullOr(CustomerId),
    choices: Choices,
  }),
  model: Schema.Struct({
    /** What is typed of the next tag. */
    tag: Schema.String,
    /** Whether it can be none, which is only told once somebody is done with it. */
    isWrong: Schema.Boolean,
  }),
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit, rights: Rights },
})
  .make({
    init: () => ({ tag: "", isWrong: false }),
    update: ($, message) => {
      /** Adds the words of a text to the tags. */
      const add = (text: string) => {
        const words = pipe(text, String.split(/[\s,;、]+/u), Array.filter(String.isNonEmpty));
        if (Array.isReadonlyArrayEmpty(words)) return { tag: "", isWrong: false };
        return Option.match(readTags(Array.dedupe([...$.props.filing.tags, ...Array.map(words, String.toLowerCase)])), {
          onNone: () => ({ tag: text, isWrong: true }),
          onSome: (tags) => $.set({ tag: "", isWrong: false }).emit(Events.Changed({ filing: { tags } })),
        });
      };
      return Message.match(message, {
        Chosen: ({ filing }) => $.emit(Events.Changed({ filing })),
        // A space ends a tag, and a list of them can be pasted.
        Typed: ({ text }) => (/[\s,;、]$/u.test(text) ? add(text) : { tag: text, isWrong: false }),
        Ended: () => add($.model.tag),
      });
    },
    view: (h, { isWrong, tag }) => {
      const { rights, texts, visit, words } = h.reads;
      const { vocabulary } = words.messages;
      const { newTicket, ticket: own, tickets } = texts.support;
      const { assignee, choices, customerId, filing } = h.props;
      const { colleagues, departments, statuses } = choices;

      const choosing = <A extends string | null>(
        label: string,
        value: A,
        options: ReadonlyArray<{ readonly value: A; readonly label: string }>,
        change: (value: A) => TicketEdit,
      ) =>
        Choice(h, {
          key: label,
          props: {
            label,
            options: Array.map(options, (option) => ({ value: option.value ?? nothing, label: option.label })),
            value: value ?? nothing,
          },
          onEmit: {
            Picked: ({ value: picked }) =>
              pipe(
                Array.findFirst(options, (option) => (option.value ?? nothing) === picked),
                Option.map((option) => Message.Chosen({ filing: change(option.value) })),
                Option.getOrUndefined,
              ),
            Typed: () => undefined,
          },
        });

      const shown = h.fieldset
        .class("stack")
        // Whoever may not change tickets sees how it is filed all the same.
        .attr("disabled", rights.may() ? undefined : "")
        .children(
          choosing(tickets.state, filing.status, statusesIn(words, statuses), (status) => ({ status })),
          choosing(
            tickets.assignee,
            filing.assigneeId,
            [
              { value: null, label: tickets.nobody },
              ...colleaguesIn(colleagues, visit.session, tickets.me, ...(assignee === null ? [] : [assignee])),
            ],
            (assigneeId) => ({ assigneeId }),
          ),
          choosing(tickets.department, filing.departmentId, departmentsIn(words, departments), (departmentId) => ({
            departmentId,
          })),
          choosing(
            newTicket.priority,
            filing.priority,
            Array.map(Priority.literals, (value) => ({ value, label: vocabulary.priority[value] })),
            (priority) => ({ priority }),
          ),
          h.div.class("stack stack-s").children(
            Array.isReadonlyArrayNonEmpty(filing.tags) &&
              h.ul
                .class("row")
                .attr("aria-label", own.tags)
                .children(
                  ...Array.map(filing.tags, (known) =>
                    h.li.key(known).children(
                      InputChip(h, {
                        label: known,
                        removeLabel: own.removeTag(known),
                        onRemove: Message.Chosen({
                          filing: { tags: Array.filter(filing.tags, (other) => other !== known) },
                        }),
                      }),
                    ),
                  ),
                ),
            h.form
              .attr("method", "post")
              // One word is no page of its own, so the key that sends a form adds it.
              .on("submit", Message.Ended())
              .children(
                TextField(h, {
                  key: "tag",
                  name: "tag",
                  style: "outlined",
                  fullWidth: true,
                  label: own.addTag,
                  autocomplete: "off",
                  value: tag,
                  error: isWrong,
                  errorText: own.tagsHint,
                  errorIconLabel: words.messages.common.error,
                  onUpdate: (text) => Message.Typed({ text }),
                  onBlur: Message.Ended(),
                }),
              ),
          ),
          Switch(h, {
            checked: filing.pinned,
            label: own.pinned,
            onToggle: (pinned) => Message.Chosen({ filing: { pinned } }),
          }),
          Unfold(
            h,
            own.more,
            h.div.class("stack").children(
              customerId !== null &&
                ServicesOf(h, {
                  props: { chosen: customerId },
                  view: ({ services }) =>
                    h.div.children(
                      Array.isReadonlyArrayNonEmpty(services) &&
                        choosing(
                          own.service,
                          filing.serviceId,
                          [{ value: null, label: words.messages.common.none }, ...serviceChoices(words, services)],
                          (serviceId) => ({ serviceId }),
                        ),
                    ),
                }),
              choosing(
                own.closedBy,
                filing.closedBy,
                [
                  { value: null, label: own.asDepartment },
                  ...Array.map(Closers.literals, (value) => ({ value, label: vocabulary.closers[value] })),
                ],
                (closedBy) => ({ closedBy }),
              ),
            ),
          ),
        );
      return h.section.class("card stack").children(h.h2(own.filing), shown);
    },
  })
  .pipe(Component.provide(ListCustomerServices.layer));
