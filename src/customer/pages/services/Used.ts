/** How much a service uses of its space and of its traffic, as its panel told last. */
import type { Html } from "effect/ui/html";

import { Meter } from "#components/Control";
import type { Wording } from "#components/Words";
import type { Usage } from "#domain/Services";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

/** What is used up is red from here on. */
export const nearlyAll = 0.9;

export const sizeOf = ({ format }: Pick<Wording, "format">, megabytes: number): string =>
  format.fileSize(megabytes * 2 ** 20);

/** A size, and the limit of it if there is one. */
export const usedOf = (
  words: Pick<Wording, "format">,
  { services: { usage: own } }: CustomerTexts,
  used: number,
  limit: number | null,
): string => (limit === null ? sizeOf(words, used) : own.of(sizeOf(words, used), sizeOf(words, limit)));

/** Each of both that is known, with a bar where there is a limit. */
export const Meters = <M>(h: Html.H<M>, words: Wording, texts: CustomerTexts, usage: Usage) => {
  const { usage: own } = texts.services;
  const { diskLimit, diskMegabytes, trafficLimit, trafficMegabytes } = usage;
  const meter = (label: string, value: number | null, most: number | null) =>
    value !== null &&
    Meter(h, {
      label,
      end: usedOf(words, texts, value, most),
      value,
      most,
      isBad: most !== null && value >= most * nearlyAll,
    });
  return h.div
    .class("stack")
    .children(meter(own.space, diskMegabytes, diskLimit), meter(own.traffic, trafficMegabytes, trafficLimit));
};
