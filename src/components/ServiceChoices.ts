/** The services that a question can be about. */
import { Array, pipe, Schema } from "effect";

import type { ServiceEntry } from "#domain/Services";
import { OpenServiceStatus } from "#domain/Vocabulary";

import type { Wording } from "./Words.ts";

const isOpen = Schema.is(OpenServiceStatus);

/** One of them, with what it is for. */
export const serviceChoice = (
  { format, translate }: Wording,
  { domain, id, product }: Pick<ServiceEntry, "domain" | "id" | "product">,
) => ({
  value: id,
  label: domain === null ? translate(product) : `${translate(product)} · ${format.host(domain)}`,
});

/** Those that have not ended. */
export const serviceChoices = (
  words: Wording,
  services: ReadonlyArray<Pick<ServiceEntry, "domain" | "id" | "product" | "status">>,
) =>
  pipe(
    services,
    Array.filter(({ status }) => isOpen(status)),
    Array.map((service) => serviceChoice(words, service)),
  );
