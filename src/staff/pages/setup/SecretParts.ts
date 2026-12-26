/** The secrets that other programs share with wsctl: which of them work, a new one, and how long the one before does. */
import { Array, Redacted } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import type * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import { Opening } from "#components/Opening";
import { Part } from "#components/Record";
import { Day, Moment } from "#components/Show";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { Replacement, SecretView } from "#domain/Secrets";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { OverlapField } from "../../Overlap.ts";

/** Those that work now. The present one can be replaced, and the others can be ended. */
export const SecretList = <M, C extends View.Content<M, any>>(
  h: Html.H<M>,
  words: Wording,
  { connections: own, profile: { keys } }: StaffTexts,
  {
    ending,
    name,
    replacing,
    secrets,
  }: {
    readonly secrets: ReadonlyArray<SecretView>;
    /** What it is called at the program. */
    readonly name: string;
    /** Where the form for another one is. */
    readonly replacing: string;
    /** The button that ends one. */
    readonly ending: (secret: SecretView) => C;
  },
) => {
  const { format } = words;
  return Part(
    h,
    { title: name },
    Table(h, words, {
      rows: secrets,
      key: ({ id }) => id,
      empty: { add: null },
      columns: [
        { name: keys.createdAt, cell: ({ createdAt }) => Day(h, words, format.dayOf(createdAt)) },
        { name: own.shared.createdBy, cell: ({ createdBy }) => createdBy ?? "–" },
        ...(Array.some(secrets, ({ lastUsedAt }) => lastUsedAt !== null)
          ? [
              {
                name: keys.lastUsedAt,
                cell: ({ lastUsedAt }: SecretView) => (lastUsedAt === null ? keys.never : Moment(h, words, lastUsedAt)),
              },
            ]
          : []),
        { name: keys.expiresAt, cell: ({ endsAt }) => (endsAt === null ? keys.endless : Moment(h, words, endsAt)) },
        {
          name: null,
          isShort: true,
          cell: (secret) =>
            h.div.children(
              secret.endsAt !== null
                ? ending(secret)
                : Opening(h, { props: { label: own.replace, href: replacing, look: "text" } }),
            ),
        },
      ],
    }),
  );
};

/** What the form for another secret asks. */
export const ReplacementInputs = <M>(
  words: Wording,
  texts: StaffTexts,
  fields: Fields.Fields<M, Replacement>,
  days: Form.Cell<Replacement["days"], Replacement>,
  back: string,
) =>
  fields.form(
    OverlapField(words, texts, fields, days, { label: texts.connections.shared.former, endsAnyway: null }),
    fields.finish(texts.connections.replace, back),
  );

/** A secret that was just made and is not shown again, with what goes with it. `next` is what one does once it is in its place. */
export const FreshSecret = <M, C extends View.Content<M, any>>(
  h: Html.H<M>,
  { connections: { shared } }: StaffTexts,
  {
    beside = [],
    name,
    next,
    secret,
  }: {
    readonly name: string;
    readonly secret: Redacted.Redacted;
    /** What else the program has to know. */
    readonly beside?: ReadonlyArray<readonly [string, string]>;
    readonly next: C;
  },
) =>
  h.div
    .class("stack")
    .attr("role", "status")
    .children(
      h.dl.children(
        ...Array.flatMap([...beside, [name, Redacted.value(secret)] as const], ([label, text]) => [
          h.dt.key(`${label} name`).children(label),
          h.dd.key(label).children(h.code(Copyable(h, { key: label, props: { text } }))),
        ]),
      ),
      h.p.class("faint").children(shared.onlyOnce),
      next,
    );
