/** The accounts that whoever is signed in gets into, as the menu at the end of the bar has them. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { MenuLink, MenuPart } from "#components/Menu";
import { type Wording, Words } from "#components/Words";
import { setOf } from "#domain/ContactRights";
import type { OwnMembership } from "#domain/Users";

import { queries } from "./Client.ts";
import { CustomerRoute } from "./routes.ts";
import { opening } from "./Tab.ts";
import { Texts } from "./Texts.ts";
import { Visit } from "./Visit.ts";

export class ListAccounts extends UiHttpApi.QueryService<ListAccounts>()("customer/ListAccounts", {
  ...queries,
  group: "self",
  endpoint: "accounts",
}) {}

/** As what somebody gets into an account. */
export const roleIn = (
  { messages: { rights: own, vocabulary } }: Wording,
  { rights }: Pick<OwnMembership, "rights">,
): string => (rights === null ? own.owner : vocabulary.permissionSet[setOf(rights.permissions)]);

/** Leads into an account, in the tab where it is pressed and in no other one. */
export const entryOf = (id: OwnMembership["id"]) =>
  ({ href: opening(CustomerRoute.Home.href(), id), rel: "external" }) as const;

export const OwnAccounts = Html.component({
  name: "OwnAccounts",
  props: Schema.Struct({
    /** Whether the menu has been opened. Nobody asks for them before. */
    isShown: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { accounts: { query: ListAccounts, args: ({ props: { isShown } }) => (isShown ? {} : undefined) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { isShown } = h.props;
      const { texts, visit, words } = h.reads;
      const { accounts: own } = texts.account;
      return h.div.class("menu-parts").children(
        MenuPart(
          h,
          null,
          isShown &&
            Loaded(h, words, h.queries.accounts, (accounts) =>
              h.div.children(
                ...Array.map(accounts, (account) => {
                  const { id, name, needsSecondStep, unpaid } = account;
                  const role = roleIn(words, account);
                  return MenuLink(h, {
                    label: name,
                    about: needsSecondStep
                      ? own.secondStep
                      : unpaid === null || unpaid.overdue === 0
                        ? role
                        : `${role} · ${own.overdue(words.format.count(unpaid.overdue))}`,
                    isCurrent: id === visit.session?.id,
                    ...(needsSecondStep ? { href: CustomerRoute.Security.href() } : entryOf(id)),
                  }).key(id);
                }),
              ),
            ),
        ),
        MenuPart(
          h,
          null,
          MenuLink(h, { label: own.all, href: CustomerRoute.Accounts.href() }),
          visit.site.registration !== "closed" &&
            MenuLink(h, { label: own.add, href: CustomerRoute.Accounts.href({ search: { do: "new" } }) }),
        ),
      );
    },
  })
  .pipe(Component.provide(ListAccounts.layer));
