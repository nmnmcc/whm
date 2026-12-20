/**
 * What is around the text of every mail, and the one place that decides how
 * mails look. Mail programs ignore style sheets, so every part says how it
 * looks itself. The logo and the colours of the operator belong here.
 */
import { Array, pipe, String } from "effect";

import type { Language } from "#domain/Language";

import { escaped } from "../Markup.ts";

const font = "font-family: sans-serif; line-height: 1.5";
const faint = "color: #666; font-size: 0.85em";
const line = "1px solid #ddd";

/** The parts of a mail from top to bottom. All but the subject are HTML, and any of them may be empty. */
export interface Parts {
  readonly subject: string;
  /** Where people write their answer. */
  readonly border: string;
  readonly header: string;
  readonly content: string;
  readonly footer: string;
}

const part = (style: string) => (content: string) =>
  content === "" ? "" : `<div style="${style}">\n${content}\n</div>`;

export const framed = ({ border, content, footer, header, subject }: Parts, language: Language): string => {
  const body = pipe(
    [
      part(faint)(border),
      part(`border-bottom: ${line}`)(header),
      content,
      part(`${faint}; border-top: ${line}; margin-top: 2em`)(footer),
    ],
    Array.filter(String.isNonEmpty),
    Array.join("\n"),
  );
  return `<!doctype html>
<html lang="${language}">
<head><meta charset="utf-8"><title>${escaped(subject)}</title></head>
<body style="${font}">
<div style="max-width: 40em">
${body}
</div>
</body>
</html>
`;
};
