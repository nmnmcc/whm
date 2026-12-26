/** Who signs in with a service, and with what else they get in. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { ProviderPeopleFilter } from "#domain/Identities";
import { IdentityProviderId } from "#domain/Ids";

import { queries } from "../../Client.ts";
import { UserLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListPeople extends UiHttpApi.QueryService<ListPeople>()("staff/ListProviderPeople", {
  ...queries,
  group: "identityProviders",
  endpoint: "people",
}) {}

export const SignInPeople = Html.component({
  name: "SignInPeople",
  props: Schema.Struct({
    id: IdentityProviderId,
    filter: ProviderPeopleFilter,
    /** The form in front of the page that shows them, which stays open as one turns their pages. */
    within: Schema.optionalKey(Schema.Literal("off")),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    people: { query: ListPeople, args: ({ props: { filter, id } }) => ({ params: { id }, query: filter }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const own = texts.setup.identityProviders;
      const { filter, id, within } = h.props;
      const { before, ...rest } = filter;
      return Loaded(h, words, h.queries.people, (page) =>
        h.div.class("stack").children(
          Table(h, words, {
            rows: page.entries,
            key: (person) => person.id,
            empty: { text: own.nobody, add: null },
            columns: [
              { name: texts.setup.name, cell: (person) => UserLink(h, visit, person) },
              { name: texts.customers.duplicates.traits.email, isName: true, cell: ({ email }) => email },
              {
                name: own.lastUsed,
                isShort: true,
                cell: ({ lastUsedAt }) => (lastUsedAt === null ? null : Moment(h, words, lastUsedAt)),
              },
              {
                name: own.others,
                cell: ({ others }) => format.list(Array.map(others, (way) => messages.vocabulary.signInWay[way])),
              },
            ],
          }),
          Pager(h, words, before, nextOf(page), (more) =>
            StaffRoute.IdentityProvider.href({
              params: { id },
              search: { ...(within !== undefined && { do: within }), ...rest, ...more },
            }),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide(ListPeople.layer));
