/**
 * Draws sheets. First every text is broken into lines and every line gets its
 * place, and then the pages are drawn one after the other, because the first
 * one already says how many there are.
 *
 * What is drawn belongs to an element of the document's structure, which tells
 * a screen reader what it is and in which order to read it.
 */
import { Array, DateTime, Number, Option, String } from "effect";
import Pdf from "pdfkit";

import { catalogs } from "#localization/Catalogs";

import type { Library } from "./Fonts.ts";
import { type Block, type Group, joined, paginate, totalOf } from "./Pages.ts";
import type { Fact, Printable, Sheet, Stationery, Table } from "./Sheet.ts";
import { type Line, typeset, wrap } from "./Typesetting.ts";

/** Folded there, a sheet shows its address in the window of an envelope. */
const papers = {
  A4: { width: 595.28, height: 841.89, folds: [297.64, 595.28] },
  LETTER: { width: 612, height: 792, folds: [264, 528] },
} as const;
const margin = 57;
const top = 40;
const bottom = 34;
/** Where the window of an envelope shows the address, and where it ends. */
const windowTop = 128;
const windowBottom = 258;
/** The room between columns. */
const gutter = 10;

const ink = "#0b0b0b";
const faint = "#6b6b6b";
const hairline = "#cfcfcf";

interface Style {
  readonly size: number;
  readonly color: string;
  readonly isBold?: boolean;
}
const titling: Style = { size: 28, color: ink, isBold: true };
const sumOf: Style = { size: 22, color: ink, isBold: true };
const company: Style = { size: 18, color: ink, isBold: true };
const heading: Style = { size: 12, color: ink, isBold: true };
const marked: Style = { size: 10, color: ink, isBold: true };
const written: Style = { size: 10, color: ink };
const body: Style = { size: 9, color: ink };
const strong: Style = { ...body, isBold: true };
const quiet: Style = { size: 9, color: faint };
const small: Style = { size: 8, color: faint };
const tiny: Style = { size: 7, color: faint };

const heightOf = ({ size }: Style): number => size * 1.45;
/** How far the letters stand below the top of their line. */
const ascentOf = ({ size }: Style): number => size * 1.08;
/** How much the outline of a letter adds to it in bold. No font has to be there twice for that, and every script has it. */
const strokeOf = ({ size }: Style): number => size * 0.028;

/** An element of the structure, under the name that PDF has for its kind. */
interface Element {
  readonly kind: string;
  readonly node: ReturnType<PDFKit.PDFDocument["struct"]>;
}

interface Entry {
  readonly line: Line;
  readonly style: Style;
  /** What it belongs to. What has been said already belongs to nothing. */
  readonly element: Element | undefined;
}

/** Lines under each other. */
interface Column {
  readonly x: number;
  readonly width: number;
  /** Whether the lines end at the same place instead of beginning there. */
  readonly isFlushRight?: boolean;
  readonly entries: ReadonlyArray<Entry>;
}

const space = (height: number): Block => ({ height, draw: () => undefined });

/** Blocks that stand beside each other, each from its own top to its own bottom. */
const abreast = (columns: ReadonlyArray<ReadonlyArray<Block>>): Block => {
  const blocks = Array.map(columns, joined);
  return {
    height: Array.reduce(blocks, 0, (most, { height }) => Number.max(most, height)),
    draw: (start) => {
      Array.forEach(blocks, (block) => {
        block.draw(start);
      });
    },
  };
};

/** Blocks between which a page may end. */
const each = (blocks: ReadonlyArray<Block>): ReadonlyArray<Group> =>
  Array.map(blocks, (block) => ({ blocks: [block] }));

/** How many lines each text at the foot of a page can have, as wide as it is there. */
const mostInFoot = 16;

/** Draws a sheet on pages of its own. */
const drawSheet = (doc: PDFKit.PDFDocument, sheet: Sheet, { logo }: Stationery, library: Library): void => {
  const paper = papers[sheet.paper];
  const right = paper.width - margin;
  const width = right - margin;

  const root = doc.struct("Document");
  const element = (kind: string, parent = root, scope?: "Column" | "Row"): Element => {
    const options = { lang: sheet.language, ...(scope === undefined ? {} : { scope }) };
    const node = doc.struct(kind, options);
    parent.add(node);
    return { kind, node };
  };
  const decorate = (type: "Layout" | "Pagination", draw: () => void) => {
    doc.markContent("Artifact", { type });
    draw();
    doc.endMarkedContent();
  };

  const set = typeset(library);
  const measure =
    ({ size }: Style) =>
    (line: Line): number =>
      Number.sumAll(Array.map(line, ({ font, text }) => doc.font(font.name, size).widthOfString(text)));
  /** How wide a text is that stands in one line. */
  const widthOf = (text: string, style: Style): number =>
    Number.sumAll(Array.map(wrap(set(text, sheet.language), Infinity, measure(style)), measure(style)));
  /** The lines of a text. An empty one takes its room as well. */
  const write = (text: string, style: Style, room: number, into: Element | undefined): ReadonlyArray<Entry> =>
    Array.flatMap(Array.fromIterable(String.linesIterator(text)), (paragraph) => {
      const lines = wrap(set(paragraph, sheet.language), room, measure(style));
      return Array.map(lines.length === 0 ? [[]] : lines, (line) => ({ line, style, element: into }));
    });

  const drawLine = (line: Line, style: Style, start: number, base: number) => {
    const isBold = style.isBold === true;
    doc.fillColor(style.color);
    if (isBold) doc.lineWidth(strokeOf(style)).lineJoin("round").strokeColor(style.color);
    Array.mapAccum(line, start, (x, { font, text }) => {
      doc
        .font(font.name, style.size)
        .text(text, x, base, { lineBreak: false, baseline: "alphabetic", fill: true, stroke: isBold });
      return [x + doc.widthOfString(text), undefined];
    });
  };
  const drawEntry = (
    { line, style, element: owner }: Entry,
    { x, width: room, isFlushRight }: Column,
    base: number,
  ) => {
    const draw = () => drawLine(line, style, isFlushRight === true ? x + room - measure(style)(line) : x, base);
    if (owner === undefined) {
      decorate("Pagination", draw);
    } else {
      const content = doc.markStructureContent(owner.kind);
      draw();
      doc.endMarkedContent();
      owner.node.add(content);
    }
  };
  /** Puts columns beside each other. Lines that are beside each other stand at the same height. */
  const beside = (columns: ReadonlyArray<Column>): ReadonlyArray<Block> => {
    const count = Array.reduce(columns, 0, (most, { entries }) => Number.max(most, entries.length));
    return Array.makeBy(count, (index) => {
      const row = Array.flatMap(columns, (column) =>
        Array.map(Option.toArray(Array.get(column.entries, index)), (entry) => ({ column, entry })),
      );
      const largest = (of: (style: Style) => number) =>
        Array.reduce(row, 0, (most, { entry }) => Number.max(most, of(entry.style)));
      return {
        height: largest(heightOf),
        draw: (start) =>
          Array.forEach(row, ({ column, entry }) => {
            drawEntry(entry, column, start + largest(ascentOf));
          }),
      };
    });
  };
  const rule = (color: string, x: number, until: number, above: number, below: number): Block => ({
    height: above + below,
    draw: (start) =>
      decorate("Layout", () => {
        doc.lineWidth(color === ink ? 0.75 : 0.5).strokeColor(color);
        doc.moveTo(x, start + above);
        doc.lineTo(until, start + above).stroke();
      }),
  });

  /** One line for each fact, whose value stands beside its name and may have more lines. */
  const facts = (
    list: ReadonlyArray<Fact>,
    { room, x }: { readonly x: number; readonly room: number },
    styles: { readonly label: Style; readonly value: Style },
  ): ReadonlyArray<Block> => {
    if (Array.isReadonlyArrayEmpty(list)) return [];
    const parent = element("Table");
    const widest = Array.reduce(list, 0, (most, { label }) => Number.max(most, widthOf(label, styles.label)));
    const wide = Number.min(widest + 1 + gutter, room / 2);
    return Array.map(list, ({ label, value }) => {
      const row = element("TR", parent.node);
      return joined([
        space(2.5),
        ...beside([
          { x, width: wide, entries: write(label, styles.label, wide - gutter, element("TH", row.node, "Row")) },
          {
            x: x + wide,
            width: room - wide,
            entries: write(value, styles.value, room - wide, element("TD", row.node)),
          },
        ]),
        space(2.5),
      ]);
    });
  };

  /** Labels with their values at the end of the line. */
  const amounts = (
    list: ReadonlyArray<Fact>,
    { room, x }: { readonly x: number; readonly room: number },
    parent: Element,
    styles: { readonly label: Style; readonly value: Style },
    padding: number,
  ): ReadonlyArray<Block> =>
    Array.map(list, ({ label, value }) => {
      const row = element("TR", parent.node);
      const left = room - widthOf(value, styles.value) - gutter;
      return joined([
        space(padding),
        ...beside([
          { x, width: left, entries: write(label, styles.label, left, element("TH", row.node, "Row")) },
          {
            x,
            width: room,
            isFlushRight: true,
            entries: write(value, styles.value, Infinity, element("TD", row.node)),
          },
        ]),
        space(padding),
      ]);
    });

  /** What stands in a cell. Further lines say more about the first, which stands out from them if it is a name. */
  const cell = (text: string, isName: boolean, room: number, into: Element): ReadonlyArray<Entry> => {
    const lines = Array.fromIterable(String.linesIterator(text));
    const first = isName && lines.length > 1 ? strong : body;
    return Array.flatMap(lines, (line, index) => write(line, index === 0 ? first : small, room, into));
  };

  /** A table whose head is on every page that the table is on. */
  const table = ({ columns, rows, total }: Table, above: ReadonlyArray<Block>): ReadonlyArray<Group> => {
    const all = total === null ? rows : [...rows, total];
    const natural = Array.map(columns, ({ kind, title: label }, index) =>
      kind === "text" || kind === "name"
        ? Option.none()
        : // A line is as wide as its parts only by and large.
          Option.some(
            1 +
              Array.reduce(all, widthOf(label, strong), (most, row) =>
                Number.max(most, widthOf(row[index] ?? "", strong)),
              ),
          ),
    );
    const rest = width - gutter * (columns.length - 1) - Number.sumAll(Array.getSomes(natural));
    const widths = Array.map(
      natural,
      Option.getOrElse(() => rest / Array.filter(natural, Option.isNone).length),
    );
    const [, places] = Array.mapAccum(Array.zip(columns, widths), margin, (x, [column, room]) => [
      x + room + gutter,
      { x, width: room, isFlushRight: column.kind === "number", column },
    ]);

    const node = element("Table").node;
    const head = (row: Element | undefined) =>
      joined([
        rule(ink, margin, right, 0, 7),
        ...beside(
          Array.map(places, (place) => ({
            ...place,
            entries: write(place.column.title, strong, place.width, row && element("TH", row.node, "Column")),
          })),
        ),
        rule(ink, margin, right, 7, 7),
      ]);
    const opening = joined([...above, head(element("TR", element("THead", node).node))]);
    const repeated = head(undefined);
    const bodyOf = element("TBody", node);
    const lines = Array.map(all, (row, number) => {
      const parent = element("TR", bodyOf.node);
      const isTotal = total !== null && number === all.length - 1;
      const blocks = beside(
        Array.map(places, (place, index) => {
          const into = element("TD", parent.node);
          const text = row[index] ?? "";
          return {
            ...place,
            entries: isTotal
              ? write(text, strong, place.width, into)
              : cell(text, place.column.kind === "name", place.width, into),
          };
        }),
      );
      const isLast = number === all.length - 1;
      return Array.map(blocks, (block, index) =>
        index < blocks.length - 1 ? block : joined([block, isLast ? space(7) : rule(hairline, margin, right, 7, 7)]),
      );
    });
    return Array.isReadonlyArrayEmpty(lines)
      ? [{ blocks: [opening] }]
      : Array.map(lines, (blocks, index) =>
          index === 0 ? { blocks: [opening, ...blocks], head: repeated, isHeaded: true } : { blocks, head: repeated },
        );
  };

  const titled = (label: string): ReadonlyArray<Block> => [
    space(18),
    ...beside([{ x: margin, width, entries: write(label, heading, width, element("H2")) }]),
    space(6),
  ];

  const half = width / 2;

  // Elements are read in the order in which they are made here.

  /** The logo or the name of the seller, with a line below, and beside it how to reach them. */
  const masthead = (): Block => {
    const beginning =
      logo === null
        ? beside([{ x: margin, width: half, entries: write(sheet.seller.name, company, half - gutter, element("P")) }])
        : [
            {
              height: logo.height,
              // The foot has the name of the seller, so that nobody misses the picture.
              draw: (start: number) =>
                decorate("Layout", () => {
                  doc.image(logo.picture, margin, start, { fit: [logo.width, logo.height] });
                }),
            },
          ];
    const end =
      sheet.header === ""
        ? []
        : beside([
            {
              x: margin + half,
              width: half,
              isFlushRight: true,
              entries: write(sheet.header, small, half, element("P")),
            },
          ]);
    const tallest = Number.max(totalOf(beginning), totalOf(end));
    return joined([
      abreast([
        [space(tallest - totalOf(beginning)), ...beginning],
        [space(tallest - totalOf(end)), ...end],
      ]),
      rule(ink, margin, right, 6, 0),
    ]);
  };

  /** The address where the window of an envelope is, and the facts beside it. */
  const parties = (): Block => {
    const { buyer, seller } = sheet;
    const room = 208;
    const address = 240;
    const back = Array.join([seller.name, ...seller.lines], " · ");
    const paragraph = element("P");
    return abreast([
      [
        ...beside([{ x: margin, width: address, entries: write(back, tiny, address, undefined) }]),
        space(6),
        ...beside([
          {
            x: margin,
            width: address,
            entries: Array.flatMap([buyer.name, ...buyer.lines], (line) => write(line, written, address, paragraph)),
          },
        ]),
      ],
      facts(sheet.facts, { x: right - room, room }, { label: quiet, value: body }),
    ]);
  };

  /** Takes the room to a place on the first page, unless it is taken already. */
  const until = (place: number, blocks: ReadonlyArray<Block>): Block =>
    joined([...blocks, space(Number.max(0, place - top - totalOf(blocks)))]);

  const letterhead = until(windowBottom, [until(windowTop, [masthead()]), parties()]);

  /** The title, and what matters most at the end of its last line. */
  const name = (): Block => {
    const room = width - (sheet.mark === "" ? 0 : widthOf(sheet.mark, marked) + 2 * gutter);
    const lines = write(sheet.heading, titling, room, element("H1"));
    const blank: Entry = { line: [], style: marked, element: undefined };
    const mark = sheet.mark === "" ? [] : write(sheet.mark, marked, Infinity, element("P"));
    return joined(
      beside([
        { x: margin, width, entries: lines },
        { x: margin, width, isFlushRight: true, entries: [...Array.map(Array.drop(lines, 1), () => blank), ...mark] },
      ]),
    );
  };

  /** Text of any length, whose first line stays with what is above it. */
  const told = (text: string, before: ReadonlyArray<Block>): ReadonlyArray<Block> => {
    const lines = beside([{ x: margin, width, entries: write(text, body, width, element("P")) }]);
    return [joined([...before, ...Array.take(lines, 1)]), ...Array.drop(lines, 1)];
  };

  const named = name();
  const subject =
    sheet.subject === ""
      ? []
      : [...beside([{ x: margin, width, entries: write(sheet.subject, heading, width, element("H2")) }]), space(14)];
  const above = [space(22), ...subject];
  const introduction = sheet.introduction === "" ? [] : told(sheet.introduction, above);
  const items =
    sheet.items === null
      ? [{ blocks: [joined(above)] }]
      : table(sheet.items, Array.isReadonlyArrayEmpty(introduction) ? above : [space(14)]);

  /** What the lines come to at the end of the page, and beside it what is paid when. */
  const sums = (): Block => {
    const room = 230;
    const place = { x: right - room, room };
    const left = { x: margin, room: width - room - 24 };
    const { schedule } = sheet;
    const last = Option.getOrElse(
      Array.findLastIndex(sheet.sums, ({ isTotal }) => isTotal),
      () => -1,
    );
    const parent = element("Table");
    const rows = Array.flatMap(sheet.sums, (sum, index) => {
      if (!sum.isTotal) return amounts([sum], place, parent, { label: body, value: body }, 3);
      // What is left to pay counts, and not what was before it.
      return index === last
        ? [
            rule(ink, place.x, right, 4, 4),
            ...amounts([sum], place, parent, { label: strong, value: sumOf }, 0),
            space(4),
          ]
        : [rule(ink, place.x, right, 4, 1), ...amounts([sum], place, parent, { label: strong, value: strong }, 3)];
    });
    if (schedule === null) return joined([space(14), ...rows]);
    const planned = element("Table");
    return joined([
      space(14),
      abreast([
        [
          ...beside([{ x: margin, width: left.room, entries: write(schedule.title, strong, left.room, element("P")) }]),
          space(6),
          ...Array.flatMap(schedule.rows, (row) => [
            rule(hairline, margin, margin + left.room, 0, 0),
            ...amounts([row], left, planned, { label: body, value: body }, 6),
          ]),
        ],
        rows,
      ]),
    ]);
  };
  const summed = Array.isReadonlyArrayEmpty(sheet.sums) ? [] : [{ blocks: [sums()] }];

  const further = sheet.further === null ? [] : table(sheet.further.table, titled(sheet.further.title));

  /** The page on which somebody can agree without a pen. */
  const acceptAt = (address: string): Block =>
    joined([space(18), ...beside([{ x: margin, width, entries: write(address, body, width, element("P")) }])]);

  /** A line for a pen, and below it what is written there. */
  const penned = (x: number, room: number, label: string) => [
    rule(ink, x, x + room, 0, 4),
    ...beside([{ x, width: room, entries: write(label, small, room, element("P")) }]),
  ];

  /** The lines on which they sign. */
  const signing = ({ name: signature, place }: NonNullable<Sheet["signing"]>): Block => {
    const wide = (width - 24) / 2.4;
    return joined([
      space(44),
      abreast([penned(margin, wide, place), penned(margin + wide + 24, width - wide - 24, signature)]),
    ]);
  };

  const talk = Array.flatMap(sheet.talk, ({ files, name: who, text, when }) => [
    ...told(text, [
      space(12),
      rule(hairline, margin, right, 0, 8),
      ...beside([
        { x: margin, width: half, entries: write(who, marked, half - gutter, element("H2")) },
        { x: margin + half, width: half, isFlushRight: true, entries: write(when, quiet, half, element("P")) },
      ]),
      space(3),
    ]),
    ...(files === "" ? [] : beside([{ x: margin, width, entries: write(files, quiet, width, element("P")) }])),
  ]);

  /** What stands at the foot of a page: who sends it, and which page it is. Whoever has the pages read to them hears it once. */
  const foot = (page: string, isRead: boolean): Block => {
    const place = Array.join(Array.filter([sheet.number, page], String.isNonEmpty), "\n");
    const end = Number.max(widthOf(page, tiny), widthOf(sheet.number, tiny));
    const wide = (width - end - 14 * sheet.foot.length) / sheet.foot.length;
    return joined([
      rule(ink, margin, right, 0, 8),
      ...beside([
        ...Array.map(sheet.foot, (text, index) => ({
          x: margin + index * (wide + 14),
          width: wide,
          entries: Array.take(write(text, tiny, wide, isRead ? element("P") : undefined), mostInFoot),
        })),
        { x: margin, width, isFlushRight: true, entries: write(place, tiny, width, undefined) },
      ]),
    ]);
  };
  const pageOf = (number: number, count: number) => catalogs[sheet.language].document.page(number, count);
  const below = foot(pageOf(1, 1), false).height;

  const placed = paginate(
    [
      { blocks: [letterhead, named] },
      ...each(introduction),
      ...items,
      ...summed,
      ...further,
      ...each(sheet.notes === null ? [] : told(sheet.notes.text, titled(sheet.notes.title))),
      ...each(sheet.acceptAt === "" ? [] : [acceptAt(sheet.acceptAt)]),
      ...each(sheet.signing === null ? [] : [signing(sheet.signing)]),
      ...each(talk),
    ],
    paper.height - top - bottom - below - 14,
  );

  doc.addStructure(root);
  const count = Array.reduce(placed, 1, (most, { page }) => Number.max(most, page + 1));
  const onPage = Array.groupBy(placed, ({ page }) => String.String(page + 1));
  Array.forEach(Array.range(1, count), (number) => {
    doc.addPage({ size: [paper.width, paper.height], margin: 0 });
    if (number === 1) {
      Array.forEach(paper.folds, (fold) => {
        decorate("Layout", () => {
          doc.lineWidth(0.5).strokeColor(faint).moveTo(0, fold).lineTo(12, fold).stroke();
        });
      });
    }
    Array.forEach(onPage[String.String(number)] ?? [], ({ top: start, block }) => {
      block.draw(top + start);
    });
    foot(pageOf(number, count), number === 1).draw(paper.height - bottom - below);
  });
};

/**
 * What Factur-X adds to the metadata of a file: the schema of its properties, which PDF/A wants for every property
 * that it does not know, and the properties, which say that the file carries an invoice of the profile EN 16931.
 */
const facturXMetadata = `
<rdf:Description xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#" rdf:about="">
  <pdfaExtension:schemas>
    <rdf:Bag>
      <rdf:li rdf:parseType="Resource">
        <pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema>
        <pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</pdfaSchema:namespaceURI>
        <pdfaSchema:prefix>fx</pdfaSchema:prefix>
        <pdfaSchema:property>
          <rdf:Seq>
            <rdf:li rdf:parseType="Resource">
              <pdfaProperty:name>DocumentFileName</pdfaProperty:name>
              <pdfaProperty:valueType>Text</pdfaProperty:valueType>
              <pdfaProperty:category>external</pdfaProperty:category>
              <pdfaProperty:description>The name of the embedded XML document</pdfaProperty:description>
            </rdf:li>
            <rdf:li rdf:parseType="Resource">
              <pdfaProperty:name>DocumentType</pdfaProperty:name>
              <pdfaProperty:valueType>Text</pdfaProperty:valueType>
              <pdfaProperty:category>external</pdfaProperty:category>
              <pdfaProperty:description>The type of the hybrid document in capital letters, e.g. INVOICE or ORDER</pdfaProperty:description>
            </rdf:li>
            <rdf:li rdf:parseType="Resource">
              <pdfaProperty:name>Version</pdfaProperty:name>
              <pdfaProperty:valueType>Text</pdfaProperty:valueType>
              <pdfaProperty:category>external</pdfaProperty:category>
              <pdfaProperty:description>The actual version of the standard applying to the embedded XML document</pdfaProperty:description>
            </rdf:li>
            <rdf:li rdf:parseType="Resource">
              <pdfaProperty:name>ConformanceLevel</pdfaProperty:name>
              <pdfaProperty:valueType>Text</pdfaProperty:valueType>
              <pdfaProperty:category>external</pdfaProperty:category>
              <pdfaProperty:description>The conformance level of the embedded XML document</pdfaProperty:description>
            </rdf:li>
          </rdf:Seq>
        </pdfaSchema:property>
      </rdf:li>
    </rdf:Bag>
  </pdfaExtension:schemas>
</rdf:Description>
<rdf:Description xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#" rdf:about="">
  <fx:DocumentType>INVOICE</fx:DocumentType>
  <fx:DocumentFileName>factur-x.xml</fx:DocumentFileName>
  <fx:Version>1.0</fx:Version>
  <fx:ConformanceLevel>EN 16931</fx:ConformanceLevel>
</rdf:Description>`;

/** Prints sheets into one file. The document has ended, and is to be read as a stream. */
export const print = ({ facturX, sheets, stationery }: Printable, library: Library): PDFKit.PDFDocument => {
  const [first] = sheets;
  const last = Array.lastNonEmpty(sheets);
  const created = DateTime.toDateUtc(DateTime.makeUnsafe(`${last.day}T00:00:00Z`));
  const doc = new Pdf({
    autoFirstPage: false,
    margin: 0,
    // Otherwise the file would name a font that it does not contain.
    font: "",
    pdfVersion: "1.7",
    // Only PDF/A-3 may carry other files.
    subset: facturX === null ? "PDF/A-2a" : "PDF/A-3a",
    tagged: true,
    lang: first.language,
    displayTitle: true,
    info: {
      Title: Array.join(
        Array.dedupe(
          Array.map([first, last], ({ number, title }) =>
            Array.join(Array.filter([title, number], String.isNonEmpty), " "),
          ),
        ),
        " – ",
      ),
      Author: first.seller.name,
      Creator: "wsctl",
      CreationDate: created,
    },
  });
  if (facturX !== null) {
    doc.file(Buffer.from(facturX, "utf8"), {
      name: "factur-x.xml",
      type: "text/xml",
      description: "Factur-X",
      // The data of the invoice are the same in both, so either is the invoice.
      relationship: "Alternative",
      creationDate: created,
      modifiedDate: created,
    });
    doc.appendXML(facturXMetadata);
  }
  Array.forEach([library.base, library.eastAsian, ...library.others], (font) => {
    doc.registerFont(font.name, font.source, font.face);
  });
  Array.forEach(sheets, (sheet) => {
    drawSheet(doc, sheet, stationery, library);
  });
  doc.end();
  return doc;
};
