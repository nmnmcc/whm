/** Who takes care of a ticket, how urgent it is, and what is to become of it. What is changed here holds at once. */
import { Array, Option, pipe, Schema, String, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { IconButton } from "#components/Button";
import { SelectField, Switch, TextField } from "#components/Control";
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
        name: string,
        label: string,
        value: A,
        options: ReadonlyArray<{ readonly value: A; readonly label: string }>,
        change: (value: A) => TicketEdit,
      ) =>
        SelectField(h, words, {
          id: h.id(name),
          name,
          label,
          isRequired: true,
          options: Array.map(options, (option) => ({ value: option.value ?? nothing, label: option.label })),
          value: value ?? nothing,
          onPick: (picked) =>
            pipe(
              Array.findFirst(options, (option) => (option.value ?? nothing) === picked),
              Option.map((option) => Message.Chosen({ filing: change(option.value) })),
              Option.getOrUndefined,
            ),
        });

      const shown = h.fieldset
        .class("stack filing")
        // Whoever may not change tickets sees how it is filed all the same.
        .attr("disabled", rights.may() ? undefined : "")
        .children(
          choosing("status", tickets.state, filing.status, statusesIn(words, statuses), (status) => ({ status })),
          choosing(
            "assignee",
            tickets.assignee,
            filing.assigneeId,
            [
              { value: null, label: tickets.nobody },
              ...colleaguesIn(colleagues, visit.session, tickets.me, ...(assignee === null ? [] : [assignee])),
            ],
            (assigneeId) => ({ assigneeId }),
          ),
          choosing(
            "department",
            tickets.department,
            filing.departmentId,
            departmentsIn(words, departments),
            (departmentId) => ({
              departmentId,
            }),
          ),
          choosing(
            "priority",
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
                      h.span.class("tag").children(
                        known,
                        IconButton(h, {
                          icon: "close",
                          label: own.removeTag(known),
                          isBare: true,
                          onPress: Message.Chosen({
                            filing: { tags: Array.filter(filing.tags, (other) => other !== known) },
                          }),
                        }),
                      ),
                    ),
                  ),
                ),
            h.form
              .attr("method", "post")
              // One word is no page of its own, so the key that sends a form adds it.
              .on("submit", Message.Ended())
              .on("focusout", Message.Ended())
              .children(
                TextField(h, words, {
                  id: h.id("tag"),
                  name: "tag",
                  label: own.addTag,
                  isRequired: true,
                  value: tag,
                  problem: isWrong ? own.tagsHint : undefined,
                  onUpdate: (text) => Message.Typed({ text }),
                }),
              ),
          ),
          Switch(h, {
            isChecked: filing.pinned,
            label: tickets.pinned,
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
                          "service",
                          own.service,
                          filing.serviceId,
                          [{ value: null, label: words.messages.common.none }, ...serviceChoices(words, services)],
                          (serviceId) => ({ serviceId }),
                        ),
                    ),
                }),
              choosing(
                "closedBy",
                vocabulary.ticketField.closedBy,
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
