/**
 * What is around the text of every mail, and the one place that decides how
 * mails look: the logo and the colours of the operator. Many mail programs
 * ignore style sheets, so every part says how it looks itself, for a light
 * page. The style sheet only says what is different on a dark one.
 */
import type { ColorScheme } from "@nmnmcc/material/Color";
import { scheme } from "@nmnmcc/material/Theme";
import { Array, pipe, String } from "effect";

import type { Language } from "#domain/Language";
import { isPicture, paperLogoOf, type Shown } from "#domain/Look";
import type { Settings } from "#domain/Settings";
import { sourceOf } from "#style/Colors";

import { shown } from "../look/Address.ts";
import { escaped } from "../Markup.ts";
import type { Row } from "./Facts.ts";
import type { TableKind } from "./Layout.ts";
import { previewMark } from "./Quoted.ts";

/** How the mails of an operator look. */
export interface Look {
  readonly company: string;
  readonly home: string;
  readonly logo: Shown | null;
  readonly darkLogo: Shown | null;
  readonly light: ColorScheme;
  readonly dark: ColorScheme;
}

export const lookOf = (settings: Settings, url: URL): Look => {
  const { brandColor, brandPalette, companyName, lookFiles } = settings;
  const source = sourceOf(brandColor, brandPalette);
  const logo = paperLogoOf(lookFiles);
  return {
    company: companyName,
    home: url.href,
    logo: logo === null ? null : shown(url, logo.kind, logo.file),
    darkLogo: logo !== null && isPicture(lookFiles.darkLogo) ? shown(url, "darkLogo", lookFiles.darkLogo) : null,
    light: scheme(source, false),
    dark: scheme(source, true),
  };
};

/** The parts of a mail from top to bottom. All but the subject are HTML, and any of them may be empty. */
export interface Parts {
  readonly subject: string;
  /** What a list of mails shows beside the subject, as text. */
  readonly preview: string;
  /** Where people write their answer. */
  readonly border: string;
  readonly header: string;
  readonly content: string;
  readonly footer: string;
}

const part = (name: string, style: string) => (content: string) =>
  content === "" ? "" : `<div class="${name}" style="${style}">\n${content}\n</div>`;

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

/** The logo, which leads to the pages. */
const headOf = ({ company, darkLogo, home, logo }: Look): string =>
  logo === null
    ? ""
    : `<p style="margin: 0 0 24px"><a href="${escaped(home)}">${imageOf(logo, company, darkLogo === null ? "" : "day", "block")}${
        darkLogo === null ? "" : imageOf(darkLogo, company, "night", "none")
      }</a></p>`;

/** One that is there for its looks only, so that nothing reads it out as a table. */
const table = (style: string, rows: string): string =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="${style}">\n${rows}\n</table>`;

const lines = (text: string): string => String.replaceAll("\n", "<br>")(escaped(text));

/**
 * The page to which a mail leads, as a button of a finger's height, and its
 * address for whoever rather copies it. Outlook only gives the cell around the
 * link its colour and its size.
 */
export const button = (address: string, label: string, { light }: Look): string => {
  const href = escaped(address);
  const colours = `background: ${light.primary}; border-radius: 22px`;
  return `${table(
    "margin: 1.5em 0 0.75em",
    `<tr><td class="button" bgcolor="${light.primary}" style="${colours}; mso-padding-alt: 12px 24px">` +
      `<a class="button" href="${href}" style="display: inline-block; padding: 12px 24px; ${colours}; ` +
      `color: ${light.onPrimary}; font-weight: bold; line-height: 20px; text-decoration: none">${escaped(label)}</a></td></tr>`,
  )}
<p class="faint" style="margin: 0 0 1.5em; color: ${light.onSurfaceVariant}; font-size: 0.8em"><a href="${href}">${href}</a></p>`;
};

/**
 * Sums and days stand below each other at the end of their lines. What gets
 * somebody in is below its name, so that also a long one stays in one line on
 * a telephone, in signs that cannot be mixed up, and one press marks all of it.
 */
export const tableOf = (kind: TableKind, rows: ReadonlyArray<Row>, { light }: Look): string => {
  const line = `border-bottom: 1px solid ${light.outlineVariant}`;
  const weight = kind === "figures" ? "; font-weight: bold" : "";
  const row = ({ label, value }: Row) =>
    kind === "access"
      ? `<tr><td class="faint" style="padding: 4px 0 0; color: ${light.onSurfaceVariant}; font-size: 0.85em">${lines(label)}</td></tr>` +
        `<tr><td style="padding: 0 0 4px; font-family: ui-monospace, Menlo, Consolas, monospace; user-select: all">${lines(value)}</td></tr>`
      : `<tr><td class="line" valign="top" style="padding: 8px 16px 8px 0; ${line}">${lines(label)}</td>` +
        `<td class="line" align="right" valign="top" style="padding: 8px 0; ${line}; text-align: end; white-space: nowrap${weight}">${lines(value)}</td></tr>`;
  const all = Array.join(Array.map(rows, row), "\n");
  return kind === "access"
    ? `<div class="box" style="margin: 1em 0; padding: 12px 16px; background: ${light.surfaceContainer}; border-radius: 12px">\n${table("", all)}\n</div>`
    : table("width: 100%; margin: 1em 0; border-collapse: collapse", all);
};

/** So much that nothing of the mail itself gets into the list behind the preview. */
const filling = String.repeat(100)("\u034f\u200c\u00a0");

const previewed = (preview: string): string =>
  preview === ""
    ? ""
    : `<div style="display: none; max-height: 0; overflow: hidden; mso-hide: all">${previewMark}${escaped(preview)}${filling}</div>\n`;

/** On a dark page. What a part says of itself comes first unless this is more important. */
const atNight = (dark: ColorScheme): string =>
  `:root { color-scheme: light dark; supported-color-schemes: light dark }
@media (prefers-color-scheme: dark) {
  .page { background: ${dark.surfaceContainerLowest} !important; color: ${dark.onSurface} !important }
  .sheet { background: ${dark.surfaceContainerLow} !important; border-color: ${dark.primary} !important }
  .faint { color: ${dark.onSurfaceVariant} !important; border-color: ${dark.outlineVariant} !important }
  .line { border-color: ${dark.outlineVariant} !important }
  .box { background: ${dark.surfaceContainerHigh} !important }
  a { color: ${dark.primary} !important }
  .button { background: ${dark.primary} !important; color: ${dark.onPrimary} !important }
  .day { display: none !important }
  .night { display: block !important }
}`;

export const framed = (
  { border, content, footer, header, preview, subject }: Parts,
  language: Language,
  look: Look,
): string => {
  const { dark, light } = look;
  const faint = `color: ${light.onSurfaceVariant}; font-size: 0.85em`;
  const line = `1px solid ${light.outlineVariant}`;
  const body = pipe(
    [
      part("faint", faint)(border),
      headOf(look),
      part("faint", `border-bottom: ${line}; margin-bottom: 1.5em`)(header),
      content,
      part("faint", `${faint}; border-top: ${line}; margin-top: 2em`)(footer),
    ],
    Array.filter(String.isNonEmpty),
    Array.join("\n"),
    // Every text in here is escaped, so that this can only be a link.
    String.replaceAll(/<a href="[^"]*"/g, `$& style="color: ${light.primary}"`),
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
${atNight(dark)}
</style>
</head>
<body class="page" style="margin: 0; padding: 24px 12px; background: ${light.surfaceContainerLow}; color: ${light.onSurface}; font-family: sans-serif; font-size: 16px; line-height: 1.5">
${previewed(preview)}<div class="sheet" style="max-width: 600px; margin: 0 auto; padding: 24px; background: #ffffff; border-top: 4px solid ${light.primary}; overflow-wrap: anywhere">
${body}
</div>
</body>
</html>
`;
};
