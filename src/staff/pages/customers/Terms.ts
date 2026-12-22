/** What is agreed with a customer apart from all others. What is switched here holds at once, and can be taken back. */
import { Switch } from "@nmnmcc/material/Switch";
import { Array, Equal, Schema, Struct } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { explain, Failure } from "#components/Failure";
import { Part } from "#components/Record";
import { Rights } from "#components/Rights";
import { told } from "#components/Submission";
import { undoable, undone } from "#components/Undo";
import { Words } from "#components/Words";
import { CustomerView } from "#domain/Accounts";
import { CustomerId } from "#domain/Ids";
import { GroupTerms, Term, Terms, TermsChange } from "#domain/Terms";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class ChangeTerms extends UiHttpApi.CommandService<ChangeTerms>()("staff/ChangeTerms", {
  ...commands,
  group: "customers",
  endpoint: "agree",
}) {}

const Message = UiSchema.TaggedEnum({
  Switched: { change: TermsChange },
  Agreed: {},
  Failed: { change: TermsChange, failure: Failure },
  TookBack: {},
  /** The customer has come from the server anew. */
  Loaded: {},
});

/** The terms that hold for everyone in the group of the customer, whatever is switched here. */
const givenBy = (group: (typeof CustomerView.Type)["group"]): ReadonlyArray<Term> =>
  group === null ? [] : Array.filter(Struct.keys(GroupTerms.fields), (term) => group[term]);

export const CustomerTerms = Html.component({
  name: "CustomerTerms",
  props: Schema.Struct({ id: CustomerId, terms: Terms, group: CustomerView.fields.group }),
  model: Schema.Struct({
    /** What was switched, until the server has it. */
    changed: TermsChange,
    /** How many of these changes are on their way. */
    underway: Schema.Int,
    /** How the last one stood before, for whoever takes it back. */
    before: Schema.NullOr(TermsChange),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, rights: Rights },
})
  .make({
    init: () => ({ changed: {}, underway: 0, before: null }),
    onPropsChange: ({ terms }, previous) => (Equal.equals(terms, previous.terms) ? undefined : Message.Loaded()),
    update: ($, message) => {
      const { model } = $;
      const { id, terms } = $.props;
      const { words } = $.reads;
      const agree = (change: TermsChange, before: TermsChange | null) =>
        $.set({ before, changed: { ...model.changed, ...change }, underway: model.underway + 1 }).run(
          ChangeTerms.make({ params: { id }, payload: change }).pipe(
            Command.match({
              onSuccess: () => Message.Agreed(),
              onFailure: (failure) => Message.Failed({ change, failure }),
            }),
          ),
        );
      const landed = { ...model, underway: model.underway - 1 };
      return Message.match(message, {
        Switched: ({ change }) =>
          agree(change, Struct.pick({ ...terms, ...model.changed }, Struct.keys<TermsChange>(change))),
        Agreed: () =>
          $.set(landed).send(
            ToastProvider,
            model.before === null ? told(words.messages.common.undone) : undoable(words, id),
          ),
        Failed: ({ change, failure }) =>
          $.set({
            ...landed,
            before: null,
            changed: Struct.omit(model.changed, Struct.keys<TermsChange>(change)),
          }).send(ToastProvider, told(explain(failure, words))),
        TookBack: () => (model.before === null ? model : agree(model.before, null)),
        Loaded: () => (model.underway === 0 ? { ...model, changed: {} } : model),
      });
    },
    subscriptions: ({ props }) => [undone(props.id, () => Message.TookBack())],
    view: (h, { changed }) => {
      const { rights, texts, words } = h.reads;
      const { term: names } = words.messages.vocabulary;
      const { byGroup, hints, title } = texts.customers.terms;
      const { group } = h.props;
      const terms = { ...h.props.terms, ...changed };
      const given = givenBy(group);
      return Part(
        h,
        { title },
        h.ul.class("terms").children(
          ...Array.map(Term.literals, (term) => {
            const isGiven = Array.contains(given, term);
            return h.li.key(term).children(
              Switch(h, {
                checked: isGiven || terms[term],
                label: names[term],
                // Whoever may not change it sees how it stands all the same.
                readOnly: isGiven || !rights.may("customers.change"),
                onToggle: (on) => Message.Switched({ change: { [term]: on } }),
              }),
              h.p.class("faint small").children(isGiven && group !== null ? byGroup(group.name) : hints[term]),
            );
          }),
        ),
      );
    },
  })
  .pipe(Component.provide(ChangeTerms.layer));
