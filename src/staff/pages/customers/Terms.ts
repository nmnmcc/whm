/** What is agreed with a customer apart from all others. What is switched here holds at once, and can be taken back. */
import { Array, Schema, Struct } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { Switch } from "#components/Control";
import { explain, Failure } from "#components/Failure";
import { GoingOn } from "#components/GoingOn";
import { Part } from "#components/Record";
import { Rights } from "#components/Rights";
import { told } from "#components/Toasts";
import { undoable, undone } from "#components/Undo";
import * as Wish from "#components/Wish";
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
  Failed: { change: TermsChange, before: TermsChange, failure: Failure },
  TookBack: {},
});

/** The terms that hold for everyone in the group of the customer, whatever is switched here. */
const givenBy = (group: (typeof CustomerView.Type)["group"]): ReadonlyArray<Term> =>
  group === null ? [] : Array.filter(Struct.keys(GroupTerms.fields), (term) => group[term]);

export const CustomerTerms = Html.component({
  name: "CustomerTerms",
  props: Schema.Struct({ id: CustomerId, terms: Terms, group: CustomerView.fields.group }),
  model: Wish.Wish(TermsChange),
  message: Message,
  reads: { words: Words, texts: Texts, rights: Rights, going: GoingOn },
})
  .make({
    init: () => Wish.none,
    update: ($, message) => {
      const { model } = $;
      const { id, terms } = $.props;
      const { going, words } = $.reads;
      const agree = (change: TermsChange, isBack: boolean) => {
        const wish = Wish.wished(terms, model, going, change);
        const { before } = wish;
        return $.set({ ...wish, before: isBack ? null : before }).run(
          ChangeTerms.make({ params: { id }, payload: change }).pipe(
            Command.match({
              onSuccess: () => Message.Agreed(),
              onFailure: (failure) => Message.Failed({ change, before, failure }),
            }),
          ),
        );
      };
      return Message.match(message, {
        Switched: ({ change }) => agree(change, false),
        Agreed: () =>
          $.set(Wish.granted(model, going)).send(
            ToastProvider,
            model.before === null ? told(words.messages.common.undone) : undoable(words, id),
          ),
        Failed: ({ before, change, failure }) =>
          $.set(Wish.refused(model, going, change, before)).send(ToastProvider, told(explain(failure, words))),
        TookBack: () => (model.before === null ? model : agree(model.before, true)),
      });
    },
    subscriptions: ({ props }) => [undone(props.id, () => Message.TookBack())],
    view: (h, wish) => {
      const { going, rights, texts, words } = h.reads;
      const { term: names } = words.messages.vocabulary;
      const { byGroup, title } = texts.customers.terms;
      const { group } = h.props;
      const terms = Wish.shown(h.props.terms, wish, going);
      const given = givenBy(group);
      return Part(
        h,
        { title },
        h.ul.class("terms").children(
          ...Array.map(Term.literals, (term) => {
            const isGiven = Array.contains(given, term);
            return h.li.key(term).children(
              Switch(h, {
                isChecked: isGiven || terms[term],
                label: names[term],
                about: isGiven && group !== null ? byGroup(group.name) : undefined,
                // Whoever may not change it sees how it stands all the same.
                isOff: isGiven || !rights.may("customers.change"),
                onToggle: (on) => Message.Switched({ change: { [term]: on } }),
              }),
            );
          }),
        ),
      );
    },
  })
  .pipe(Component.provide(ChangeTerms.layer));
