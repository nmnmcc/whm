import { assert, describe, it } from "@effect/vitest";
import { Array, String } from "effect";

import {
  type Counterpart,
  counterpartsOf,
  inParagraphs,
  isCurrent,
  paragraphsOf,
  progressOf,
  translationOf,
} from "#domain/ArticleTexts";

const text = (...paragraphs: ReadonlyArray<string>) => Array.join(paragraphs, "\n\n");

const then = text("Open the page.", "Enter ns1.example.com.", "It takes a day.");
const now = text("Open the page.", "Enter ns1.example.net.", "It takes a day.", "Write to us if it does not work.");
const german = text("Öffnen Sie die Seite.", "Geben Sie ns1.example.com ein.", "Es dauert einen Tag.");

const row = (original: string | null, source: string | null, own: string): Counterpart => ({
  original,
  source,
  text: own,
});

describe("The paragraphs of an article", () => {
  it("are parted by empty lines, but for those in code and in a list", () => {
    assert.deepStrictEqual(paragraphsOf(""), []);
    assert.deepStrictEqual(paragraphsOf("\n\nOne\nmore\n \n\nTwo\n"), ["One\nmore", "Two"]);
    assert.deepStrictEqual(paragraphsOf("```sh\na\n\n~~~\nb\n```\n\nAfter"), ["```sh\na\n\n~~~\nb\n```", "After"]);
    assert.deepStrictEqual(paragraphsOf("- One\n\n  More of it\n- Two\n\nAfter"), [
      "- One\n\n  More of it\n- Two",
      "After",
    ]);
    // Code that nobody has ended goes on to the last line.
    assert.deepStrictEqual(paragraphsOf("~~~\na\n\nb"), ["~~~\na\n\nb"]);
    assert.strictEqual(inParagraphs("One\n\n\n\nTwo\n"), "One\n\nTwo");
    assert.strictEqual(inParagraphs(then), then);
  });

  it("stand beside their translation, with what was changed, added and taken out", () => {
    assert.deepStrictEqual(counterpartsOf({ body: german, source: then }, now), [
      row("Open the page.", "Open the page.", "Öffnen Sie die Seite."),
      row("Enter ns1.example.net.", "Enter ns1.example.com.", "Geben Sie ns1.example.com ein."),
      row("It takes a day.", "It takes a day.", "Es dauert einen Tag."),
      row("Write to us if it does not work.", null, ""),
    ]);
    assert.deepStrictEqual(counterpartsOf({ body: german, source: then }, text("Open the page.", "It takes a day.")), [
      row("Open the page.", "Open the page.", "Öffnen Sie die Seite."),
      row(null, "Enter ns1.example.com.", "Geben Sie ns1.example.com ein."),
      row("It takes a day.", "It takes a day.", "Es dauert einen Tag."),
    ]);
    // A new translation begins with the original alone, and one of which nobody knows the original loses nothing.
    assert.deepStrictEqual(counterpartsOf({ body: "", source: "" }, "One\n\nTwo"), [
      row("One", null, ""),
      row("Two", null, ""),
    ]);
    assert.deepStrictEqual(counterpartsOf({ body: "Eins\n\nZwei", source: "" }, "One"), [
      row("One", null, "Eins\n\nZwei"),
    ]);
    assert.deepStrictEqual(counterpartsOf({ body: "Eins\n\nund noch etwas", source: "One" }, "One"), [
      row("One", "One", "Eins\n\nund noch etwas"),
    ]);
  });

  it("become a translation again, without those that nobody has translated", () => {
    const rows = counterpartsOf({ body: german, source: then }, now);
    assert.deepStrictEqual(translationOf(rows), { body: german, source: then });
    assert.deepStrictEqual(Array.map(rows, isCurrent), [true, false, true, false]);
    // One that is translated again is one of the original as it is now, and an empty line does not make two of it.
    const renewed = Array.map(rows, (one) =>
      isCurrent(one) ? one : { ...one, source: one.original, text: "Geben Sie\n\nns1.example.net ein." },
    );
    const { body, source } = translationOf(renewed);
    assert.strictEqual(source, now);
    assert.lengthOf(paragraphsOf(body), 4);
    assert.isTrue(String.includes("Geben Sie\nns1.example.net ein.")(body));
  });

  it("tell how far a translation has come", () => {
    const title = "A domain";
    const against = (body: string, own = title) => progressOf({ title: own, body: then }, { title, body });
    assert.deepStrictEqual(against(then), { state: "current", current: 3, all: 3 });
    assert.deepStrictEqual(against(`${then}\n\nMore`), { state: "incomplete", current: 3, all: 4 });
    assert.deepStrictEqual(against(now), { state: "outdated", current: 2, all: 4 });
    assert.deepStrictEqual(against("Open the page."), { state: "outdated", current: 1, all: 1 });
    assert.deepStrictEqual(against(then, "Another title"), { state: "outdated", current: 3, all: 3 });
    assert.deepStrictEqual(against(text("It takes a day.", "Open the page.", "Enter ns1.example.com.")), {
      state: "outdated",
      current: 3,
      all: 3,
    });
  });
});
