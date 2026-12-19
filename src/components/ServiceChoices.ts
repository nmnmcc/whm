/** The services that a question can be about. */
import { Array, pipe, Schema } from "effect";

import type { ServiceEntry } from "#domain/Services";
import { OpenServiceStatus } from "#domain/Vocabulary";

import type { Wording } from "./Words.ts";

const isOpen = Schema.is(OpenServiceStatus);

/** Those that have not ended, each with what it is for. */
export const serviceChoices = (
  { format, translate }: Wording,
  services: ReadonlyArray<Pick<ServiceEntry, "domain" | "id" | "product" | "status">>,
) =>
  pipe(
    services,
    Array.filter(({ status }) => isOpen(status)),
    Array.map(({ domain, id, product }) => ({
      value: id,
      label: domain === null ? translate(product) : `${translate(product)} · ${format.host(domain)}`,
    })),
  );
