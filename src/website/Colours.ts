/** Tells the parts of code apart. The colours themselves are in the style of the site. */
import { Array, Effect, Option, pipe, String } from "effect";
import type { View } from "effect/ui";
import { createCssVariablesTheme, createHighlighter } from "shiki";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";

import type { Markup } from "./Sheet.ts";

const languages = ["bash", "http", "ini", "json", "nginx", "sql", "ts"] as const;

/** Each kind of word has the name of its kind as its colour, such as `var(--code-token-string)`. */
const theme = createCssVariablesTheme({ name: "kinds", variablePrefix: "--code-" });

export type Paint = (h: Markup, language: Option.Option<string>, code: string) => View.Content<never>;

export const paint: Effect.Effect<Paint> = Effect.map(
  // The other engine is a program in WebAssembly, and takes three times as long for the same colours.
  Effect.promise(() =>
    createHighlighter({ themes: [theme], langs: [...languages], engine: createJavaScriptRegexEngine() }),
  ),
  ({ codeToTokens }) =>
    (h, language, code) =>
      pipe(
        Option.filter(language, (name): name is (typeof languages)[number] =>
          Array.some(languages, (known) => known === name),
        ),
        Option.match({
          onNone: () => h.code(code),
          onSome: (lang) =>
            // As one list, since code can have more words than a call takes arguments.
            h.code(
              Array.flatMap(codeToTokens(code, { lang, theme: "kinds" }).tokens, (line, index) => [
                ...(index === 0 ? [] : ["\n"]),
                ...Array.map(line, ({ color = "", content }) =>
                  Option.match(String.match(/token-(\w+(?:-\w+)*)\)/)(color), {
                    onNone: () => content,
                    onSome: ([, kind = ""]) => h.span.class(kind).children(content),
                  }),
                ),
              ]),
            ),
        }),
      ),
);
