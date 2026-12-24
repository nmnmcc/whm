/** The fields of one record of a domain, which are those of its kind. */
import { Array, Match } from "effect";

import { noNumber } from "#domain/Problem";
import type { RecordKind, ZoneRecord } from "#domain/Zone";
import { usualTtl } from "#domain/ZoneFile";

import type { Fields } from "../Fields.ts";
import * as Form from "../Form.ts";
import type { Wording } from "../Words.ts";

export type Written = typeof ZoneRecord.Encoded;

/** A record of a kind, for a name. */
export const blank = (
  kind: RecordKind,
  { host, ttl }: Pick<Written, "host" | "ttl"> = { host: "", ttl: usualTtl },
): Written => {
  const all = { host, ttl };
  const server = { target: "", priority: 10 };
  return Match.value(kind).pipe(
    Match.withReturnType<Written>(),
    Match.whenOr("A", "AAAA", (_tag) => ({ ...all, _tag, address: "" })),
    Match.when("CNAME", (_tag) => ({ ...all, _tag, target: "" })),
    Match.when("MX", (_tag) => ({ ...all, ...server, _tag })),
    Match.when("TXT", (_tag) => ({ ...all, _tag, text: "" })),
    Match.when("SRV", (_tag) => ({ ...all, ...server, _tag, weight: 0, port: noNumber })),
    Match.when("Redirect", (_tag) => ({ ...all, _tag, url: "", isPermanent: false })),
    Match.when("Frame", (_tag) => ({ ...all, _tag, url: "" })),
    Match.exhaustive,
  );
};

export const recordFields = <M, Whole extends object>(
  { messages }: Wording,
  fields: Fields<M, Whole>,
  record: Form.Cell<Written, Whole>,
) => {
  const own = messages.registry.records;
  type Line<A> = Form.Cell<A, Whole>;

  const server = <A extends { readonly target: string; readonly priority: number }>(line: Line<A>, label: string) => [
    fields.text(Form.at(line, "target"), { label }),
    fields.integer(Form.at(line, "priority"), { label: own.priority, hint: own.priorityHint }),
  ];
  const line = <A extends Written>(value: A): Line<A> => ({ ...record, value });
  return {
    kind: (kinds: ReadonlyArray<RecordKind>) =>
      fields.select(
        {
          path: `${record.path}.kind`,
          value: record.value._tag,
          set: (kind) => record.set(blank(kind, record.value)),
        },
        {
          label: own.kind,
          isDemanded: true,
          options: Array.map(kinds, (value) => ({ value, label: own.kinds[value] })),
        },
      ),
    host: (domain: string) =>
      fields.text(Form.at(record, "host"), { label: own.host, hint: own.hostHint, unit: `.${domain}` }),
    ttl: () => fields.integer(Form.at(record, "ttl"), { label: own.ttl }),
    /** What it says of its name. */
    value: () =>
      Match.valueTags(record.value, {
        A: (value) => [fields.text(Form.at(line(value), "address"), { label: own.address })],
        AAAA: (value) => [fields.text(Form.at(line(value), "address"), { label: own.address })],
        CNAME: (value) => [fields.text(Form.at(line(value), "target"), { label: own.target.CNAME })],
        MX: (value) => server(line(value), own.target.MX),
        TXT: (value) => [fields.text(Form.at(line(value), "text"), { label: own.text })],
        SRV: (value) => [
          ...server(line(value), own.target.SRV),
          fields.integer(Form.at(line(value), "weight"), { label: own.weight }),
          fields.integer(Form.at(line(value), "port"), { label: own.port }),
        ],
        Redirect: (value) => [
          fields.text(Form.at(line(value), "url"), { label: own.url, type: "url" }),
          fields.checkbox(Form.at(line(value), "isPermanent"), { label: own.isPermanent }),
        ],
        Frame: (value) => [fields.text(Form.at(line(value), "url"), { label: own.url, type: "url" })],
      }),
  };
};
