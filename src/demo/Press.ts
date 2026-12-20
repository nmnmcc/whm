/** Prints the documents of the demo in the browser, with the fonts that each of them needs. */
import { Array, Cache, Cause, Duration, Effect, Layer, Predicate, Record, Schema, Stream } from "effect";
import { HttpClient } from "effect/http";

import { type Font, type Han, traitsOf } from "#server/documents/Fonts";
import { print } from "#server/documents/Layout";
import { Printer } from "#server/documents/Printer";
import { Printable } from "#server/documents/Sheet";

/** The files of the fonts. The one with the letters of most languages is always needed, and the others seldom. */
export const fontFiles = {
  base: "fonts/base.ttf",
  eastAsian: (han: Han) => `fonts/${han}.otf` as const,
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
      return Printer.of({
        print: Effect.fn("Printer.print")(function* (printable) {
          const text = yield* Schema.encodeEffect(Schema.fromJsonString(Printable))(printable);
          const base = yield* Cache.get(fonts, fontFiles.base);
          const isEnough = Array.every(Array.fromIterable(text), base.has);
          const drawn = isEnough
            ? []
            : Array.dedupe(Array.flatMap(printable.sheets, ({ buyer, han, seller }) => [han, seller.han, buyer.han]));
          const found = Record.fromEntries(
            yield* Effect.forEach(drawn, (han) =>
              Effect.map(Cache.get(fonts, fontFiles.eastAsian(han)), (font) => [han, font] as const),
            ),
          );
          const library = {
            base,
            eastAsian: (han: Han): Font => found[han] ?? base,
            others: [],
          };
          return yield* Stream.orDie(
            Stream.fromAsyncIterable(print(printable, library), (cause) => new Cause.UnknownError(cause)),
          ).pipe(Stream.filter(Predicate.isUint8Array), Stream.mkUint8Array);
        }, Effect.orDie),
      });
    }),
  );
