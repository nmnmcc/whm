/** Releases of wsctl, and whether one is newer than the version that runs. */
import { Number, Option, Order, Schema, String } from "effect";

/** What a version is made of, as in 1.2.3. */
export interface Version {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

const byNumbers = Order.Struct({ major: Order.Number, minor: Order.Number, patch: Order.Number });

/** The version that a tag of a release names, with a `v` before it or without. Other tags, such as those of tests, name none. */
export const versionOf = (tag: string): Option.Option<Version> =>
  Option.flatMap(
    String.match(/^v?(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/u)(tag),
    ([, major = "", minor = "", patch = ""]) =>
      Option.all({ major: Number.parse(major), minor: Number.parse(minor), patch: Number.parse(patch) }),
  );

export const isNewer: (version: Version, than: Version) => boolean = Order.isGreaterThan(byNumbers);

/** A release that is newer than what runs here. */
export const NewRelease = Schema.Struct({
  /** Such as `1.2.0`. */
  version: Schema.String,
  /** The version of what runs here. */
  running: Schema.String,
  /** Its page, which says what is new. */
  address: Schema.String,
  publishedAt: Schema.DateTimeUtc,
});
export type NewRelease = typeof NewRelease.Type;
