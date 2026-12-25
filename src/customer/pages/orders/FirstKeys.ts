/** With what somebody signs in who has just become a customer, and what is still missing of it. */
import { Array } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { SignInView } from "#domain/Credentials";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { queries } from "../../Client.ts";
import { CustomerRoute, type SecurityPart } from "../../routes.ts";

export class GetKeys extends UiHttpApi.QueryService<GetKeys>()("customer/GetKeys", {
  ...queries,
  group: "self",
  endpoint: "signIn",
}) {}

/** Whether nothing but a mail lets them in, as it is for whoever has just ordered for the first time. */
export const hasNoKey = ({ passkeys, passwordSince }: SignInView): boolean =>
  passwordSince === null && Array.isReadonlyArrayEmpty(passkeys);

export const FirstKeys = <M>(h: Html.H<M>, words: Wording, { orders }: CustomerTexts, { email }: SignInView) => {
  const { mail, passkeys, password, ways } = words.messages.entrance.security;
  const rows: Array.NonEmptyReadonlyArray<{ name: string; details: string; missing: SecurityPart | null }> = [
    { name: mail.title, details: email, missing: null },
    { name: passkeys.title, details: "–", missing: "passkey" },
    { name: password.title, details: "–", missing: "password" },
  ];
  return Part(
    h,
    { title: ways.title },
    Table(h, words, {
      rows,
      key: ({ name }) => name,
      columns: [
        { name: ways.way, cell: ({ name }) => name },
        { name: ways.details, cell: ({ details }) => details },
        {
          name: null,
          isShort: true,
          cell: ({ missing }) =>
            missing === null
              ? ways.isOn
              : h.a.attr("href", CustomerRoute.Security.href({ search: { edit: missing } })).children(orders.setUp),
        },
      ],
    }),
  );
};
