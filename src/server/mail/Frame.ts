/**
 * How mails look: the logo and the colours of the operator, a title that says
 * what has happened, and below it values beside their names. Many mail programs
 * ignore style sheets, so every part says how it looks itself, for a light
 * page. The style sheet only says what is different on a dark one, and on the
 * screen of a telephone.
 */
import { Array, Option, pipe, String } from "effect";

import type { Language } from "#domain/Language";
import { type Corners, isPicture, paperLogoOf, type Shown } from "#domain/Look";
import type { Settings } from "#domain/Settings";
import { badOf, type Scheme, schemeOf } from "#style/Colors";

import { shown } from "../look/Address.ts";
import { escaped } from "../Markup.ts";
import type { Row } from "./Facts.ts";
import type { Line } from "./Layout.ts";
import { previewMark } from "./Quoted.ts";

/** How the mails of an operator look. */
export interface Look {
  readonly company: string;
  readonly home: string;
  readonly logo: Shown | null;
  readonly darkLogo: Shown | null;
  readonly light: Scheme;
  readonly dark: Scheme;
  /** How far the corners are rounded, in pixels. */
  readonly radius: number;
}

/** The same as on the pages. */
const radii: Readonly<Record<Corners, number>> = { sharp: 0, soft: 5, round: 16 };

export const lookOf = (settings: Settings, url: URL): Look => {
  const { brandColor, brandCorners, brandPalette, companyName, lookFiles } = settings;
  const brand = { color: brandColor, palette: brandPalette };
  const logo = paperLogoOf(lookFiles);
  return {
    company: companyName,
    home: url.href,
    logo: logo === null ? null : shown(url, logo.kind, logo.file),
    darkLogo: logo !== null && isPicture(lookFiles.darkLogo) ? shown(url, "darkLogo", lookFiles.darkLogo) : null,
    light: schemeOf(brand, false),
    dark: schemeOf(brand, true),
    radius: radii[brandCorners],
  };
};

/** What a mail has besides its own parts. All but the first four are HTML, and any of them may be empty. */
export interface Parts {
  readonly subject: string;
  /** What a list of mails shows beside the subject, as text. */
  readonly preview: string;
  /** Of what kind the mail is. */
  readonly kind: string;
  readonly title: string;
  /** Where people write their answer. */
  readonly border: string;
  readonly header: string;
  readonly content: string;
  readonly footer: string;
}

/** In pixels. A logo is as high as the bar of the pages, and no wider than a telephone. */
const highest = 40;
const widest = 240;

const imageOf = ({ height, url, width }: Shown, company: string, name: string, display: string): string => {
  const scale = Math.min(highest / height, widest / width);
  return (
    `<img class="${name}" src="${escaped(url)}" alt="${escaped(company)}" width="${Math.round(width * scale)}" ` +
    `height="${Math.round(height * scale)}" style="display: ${display}; border: 0">`
  );
};

/** One that is there for its looks only, so that nothing reads it out as a table. */
const table = (style: string, rows: string, name = ""): string =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0"${name === "" ? "" : ` class="${name}"`} ` +
  `style="border-collapse: collapse; ${style}">\n${rows}\n</table>`;

const wide = "width: 100%";
/** What is between the parts of a mail. */
const apart = "margin: 0 0 24px";
const small = "font-size: 14px; line-height: 20px";
const smallest = "font-size: 12px; line-height: 18px";
const exact = "font-family: ui-monospace, Menlo, Consolas, monospace; user-select: all";

const lines = (text: string): string => String.replaceAll("\n", "<br>")(escaped(text));

/** Who writes, by the logo that leads to the pages or else by the name, and what kind of mail it is. */
const headOf = (kind: string, { company, darkLogo, home, light, logo }: Look): string => {
  const pictures =
    logo === null
      ? escaped(company)
      : `${imageOf(logo, company, darkLogo === null ? "" : "day", "block")}${
          darkLogo === null ? "" : imageOf(darkLogo, company, "night", "none")
        }`;
  const line = `padding: 0 0 14px; border-bottom: 1px solid ${light.edge}`;
  return table(
    `${wide}; margin: 0 0 40px`,
    `<tr><td class="rule" valign="middle" style="${line}; font-weight: bold">` +
      `<a class="ink" href="${escaped(home)}" style="color: ${light.ink}; text-decoration: none">${pictures}</a></td>` +
      `<td class="rule faint" align="right" valign="middle" style="${line}; text-align: end; color: ${light.dim}; ${small}">${escaped(kind)}</td></tr>`,
    "head",
  );
};

const titleOf = (title: string): string =>
  title === ""
    ? ""
    : `<h1 class="title" style="${apart}; font-size: 32px; line-height: 40px; font-weight: bold">${escaped(title)}</h1>`;

/**
 * The page to which a mail leads, as a button of a finger's height. Outlook only gives the cell around the link its
 * colour and its size. Whoever would rather copy the address finds it in the link and in the plain text.
 */
export const button = (address: string, label: string, { light, radius }: Look): string => {
  const colours = `background: ${light.main}; border-radius: ${radius}px`;
  return table(
    "margin: 32px 0 24px",
    `<tr><td class="button" align="center" bgcolor="${light.main}" style="${colours}; mso-padding-alt: 14px 16px">` +
      `<a class="button" href="${escaped(address)}" style="display: block; padding: 14px 16px; ${colours}; ` +
      `color: ${light.onMain}; font-weight: bold; line-height: 20px; text-align: center; text-decoration: none">${escaped(label)}</a></td></tr>`,
    "action",
  );
};

/** What opens a door is as large as a title, and one press marks all of it. */
export const codeOf = (code: string, { light, radius }: Look): string =>
  `<p class="box" style="${apart}; padding: 20px; background: ${light.field}; border-radius: ${radius}px; ` +
  `font-size: 32px; line-height: 40px; font-weight: bold; user-select: all">${lines(code)}</p>`;

/** What a person has written, which is HTML, below who it was. */
export const saidOf = (by: string, message: string, { light, radius }: Look): string =>
  `<div class="box" style="${apart}; padding: 20px 20px 4px; background: ${light.field}; border-radius: ${radius}px">
<p style="margin: 0 0 10px; font-weight: bold">${lines(by)}</p>
${message}
</div>`;

/** The names stand below each other, and the values beside them. Only the last row has no line below it. */
export const valuesOf = (rows: ReadonlyArray<Line>, open: string, { light }: Look): string =>
  table(
    `${wide}; ${apart}`,
    Array.join(
      Array.map(rows, ({ label, look, value }, index) => {
        const line = index === rows.length - 1 ? "" : `; border-bottom: 1px solid ${light.line}`;
        const shownAs =
          look === "page"
            ? `<a href="${escaped(value)}">${escaped(open)}</a>`
            : look === "bad"
              ? `<b class="bad" style="color: ${badOf(false)}">${lines(value)}</b>`
              : lines(value);
        return (
          `<tr><td class="line faint name" width="150" valign="top" style="width: 150px; padding: 12px 16px 12px 0; color: ${light.dim}; ${small}; line-height: 24px${line}">${lines(label)}</td>` +
          `<td class="line" valign="top" style="padding: 12px 0; line-height: 24px${look === "exact" ? `; ${exact}` : ""}${line}">${shownAs}</td></tr>`
        );
      }),
      "\n",
    ),
  );

/** What something costs, line by line, with the sums at the end of their lines and all of it large below them. */
export const costsOf = (rows: ReadonlyArray<Row>, total: Line | null, { light }: Look): string => {
  const first = `border-top: 1px solid ${light.edge}`;
  const number = `text-align: end; white-space: nowrap; font-variant-numeric: tabular-nums`;
  const row = ({ label, value }: Row, index: number) => {
    const line = index === 0 ? first : `border-top: 1px solid ${light.line}`;
    const name = index === 0 ? "rule" : "line";
    return (
      `<tr><td class="${name}" valign="top" style="padding: 12px 16px 12px 0; ${line}">${lines(label)}</td>` +
      `<td class="${name}" align="right" valign="top" style="padding: 12px 0; ${line}; ${number}">${lines(value)}</td></tr>`
    );
  };
  const sum = Option.match(Option.fromNullishOr(total), {
    onNone: () => [],
    onSome: ({ label, value }) => [
      `<tr><td class="rule" valign="bottom" style="padding: 12px 16px 0 0; ${first}; font-weight: bold; line-height: 36px">${lines(label)}</td>` +
        `<td class="rule total" align="right" valign="bottom" style="padding: 12px 0 0; ${first}; ${number}; font-size: 32px; line-height: 40px; font-weight: bold">${lines(value)}</td></tr>`,
    ],
  });
  return table(`${wide}; ${apart}`, Array.join([...Array.map(rows, row), ...sum], "\n"));
};

/** So much that nothing of the mail itself gets into the list behind the preview. */
const filling = String.repeat(100)("\u034f\u200c\u00a0");

const previewed = (preview: string): string =>
  preview === ""
    ? ""
    : `<div style="display: none; max-height: 0; overflow: hidden; mso-hide: all">${previewMark}${escaped(preview)}${filling}</div>\n`;

const atNight = "@media (prefers-color-scheme: dark)";

/** What a part says of itself comes first unless this is more important. */
const sheetOf = (dark: Scheme): string =>
  `:root { color-scheme: light dark; supported-color-schemes: light dark }
@media (max-width: 480px) {
  .page { padding: 0 !important }
  .sheet { padding: 20px !important }
  .head { margin-bottom: 28px !important }
  .title { font-size: 24px !important; line-height: 32px !important }
  .name { width: 118px !important; padding-right: 10px !important }
  .action { width: 100% !important }
}
${atNight} {
  .page { background: ${dark.base} !important; color: ${dark.ink} !important }
  .sheet { background: ${dark.surface} !important }
  .rule { border-color: ${dark.edge} !important }
  .line { border-color: ${dark.line} !important }
  .box { background: ${dark.field} !important }
  .bad { color: ${badOf(true)} !important }
  a { color: ${dark.main} !important }
  .faint, .faint a { color: ${dark.dim} !important }
  a.ink { color: ${dark.ink} !important }
  .button { background: ${dark.main} !important }
  a.button { color: ${dark.onMain} !important }
  .day { display: none !important }
  .night { display: block !important }
}`;

/** The same mail in a program that is always light or always dark, whatever the system of its reader is. */
export const shownAlways = (mode: "light" | "dark", html: string): string =>
  String.replace(atNight, mode === "dark" ? "@media all" : "@media not all")(html);

export const framed = (
  { border, content, footer, header, kind, preview, subject, title }: Parts,
  language: Language,
  look: Look,
): string => {
  const { dark, light } = look;
  const part =
    (style: string, name = "faint") =>
    (inner: string) =>
      inner === "" ? "" : `<div class="${name}" style="color: ${light.dim}; ${style}">\n${inner}\n</div>`;
  const body = pipe(
    [
      part(small)(border),
      headOf(kind, look),
      part(small)(header),
      titleOf(title),
      content,
      part(
        `${smallest}; margin: 48px 0 0; padding: 14px 0 0; border-top: 1px solid ${light.edge}`,
        "faint rule",
      )(footer),
    ],
    Array.filter(String.isNonEmpty),
    Array.join("\n"),
    // Every text in here is escaped, so that this can only be a link.
    String.replaceAll(/<a href="[^"]*"/g, `$& style="color: ${light.main}"`),
  );
  return `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escaped(subject)}</title>
<style>
${sheetOf(dark)}
</style>
</head>
<body class="page" style="margin: 0; padding: 24px 12px; background: ${light.base}; color: ${light.ink}; font-family: Inter, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; font-size: 16px; line-height: 24px">
${previewed(preview)}<div class="sheet" style="max-width: 544px; margin: 0 auto; padding: 48px; background: #ffffff; overflow-wrap: anywhere">
${body}
</div>
</body>
</html>
`;
};
