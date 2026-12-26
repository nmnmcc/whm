/** Prints the documents of the demo in the browser, with the fonts that each of them needs. */
import { Array, Cache, Cause, Duration, Effect, Layer, Option, Predicate, Schema, Stream } from "effect";
import { HttpClient } from "effect/http";

import { type Font, traitsOf } from "#server/documents/Fonts";
import { drawing } from "#server/documents/Picture";
import { print } from "#server/documents/Print";
import { Printer } from "#server/documents/Printer";
import { Printable } from "#server/documents/Sheet";

/** The files of the fonts. The one with the letters of most languages is always needed, and the others seldom. */
export const fontFiles = {
  base: "fonts/base.ttf",
  eastAsian: "fonts/cjk.otf",
};

/** Asks for the fonts below an address, each of them when the first document needs it. */
export const layer = (files: URL) =>
  Layer.effect(
    Printer,
    Effect.gen(function* () {
      const client = HttpClient.filterStatusOk(yield* HttpClient.HttpClient);
      const fonts = yield* Cache.make({
        capacity: 10,
        timeToLive: Duration.infinity,
        lookup: (file: string) =>
          client.get(new URL(file, files)).pipe(
            Effect.flatMap(({ arrayBuffer }) => arrayBuffer),
            Effect.map((buffer) => new Uint8Array(buffer)),
            Effect.map((source): Font => ({ name: file, source, ...traitsOf(source) })),
          ),
      });
      /** The fonts that a document needs. */
      const libraryFor = Effect.fnUntraced(function* (printable: Printable) {
        const text = yield* Schema.encodeEffect(Schema.fromJsonString(Printable))(printable);
        const base = yield* Cache.get(fonts, fontFiles.base);
        const isEnough = Array.every(Array.fromIterable(text), base.has);
        return {
          base,
          eastAsian: isEnough ? base : yield* Cache.get(fonts, fontFiles.eastAsian),
          others: [],
        };
      });
      const draw = yield* drawing(({ source }) =>
        Effect.orDie(Effect.fromOption(Option.liftPredicate(source, Predicate.isUint8Array))),
      );
      return Printer.of({
        print: Effect.fn("Printer.print")(function* (printable) {
          const library = yield* libraryFor(printable);
          return yield* Stream.orDie(
            Stream.fromAsyncIterable(print(printable, library), (cause) => new Cause.UnknownError(cause)),
          ).pipe(Stream.filter(Predicate.isUint8Array), Stream.mkUint8Array);
        }, Effect.orDie),
        draw: Effect.fn("Printer.draw")(
          (printable) => Effect.flatMap(libraryFor(printable), (library) => draw(printable, library)),
          Effect.orDie,
        ),
      });
    }),
  );
