/**
 * Draws sheets. First every text is broken into lines and every line gets its
 * place, and then the pages are drawn one after the other, because the first
 * one already says how many there are.
 *
 * What is drawn belongs to an element of the document's structure, which tells
 * a screen reader what it is and in which order to read it.
 */
import { Array, DateTime, Number, Option, String, Struct } from "effect";
import Pdf from "pdfkit";

import { catalogs } from "#localization/Catalogs";

import type { Library } from "./Fonts.ts";
import { type Block, type Group, joined, paginate, totalOf } from "./Pages.ts";
import type { Fact, Party, Printable, Sheet, Stationery, Table } from "./Sheet.ts";
import { type Line, typeset, wrap } from "./Typesetting.ts";

const papers = { A4: { width: 595.28, height: 841.89 }, LETTER: { width: 612, height: 792 } } as const;
const margin = 51;
const footer = 34;
/** The room between columns. */
const gutter = 12;

const ink = "#1c1e21";
const faint = "#5c6470";
const hairline = "#d5d9de";
const tones = { calm: faint, good: "#17693a", urgent: "#a13d00" } as const;

interface Style {
  readonly size: number;
  readonly color: string;
}
const heading: Style = { size: 12, color: ink };
const body: Style = { size: 9, color: ink };
const quiet: Style = { size: 9, color: faint };
const small: Style = { size: 8, color: faint };

const heightOf = ({ size }: Style): number => size * 1.5;
/** How far the letters stand below the top of their line. */
const ascentOf = ({ size }: Style): number => size * 1.1;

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

/** How many lines the operator can have at the foot of every page. */
const mostInFooter = 8;

/** Draws a sheet on pages of its own. */
const drawSheet = (doc: PDFKit.PDFDocument, sheet: Sheet, { accent, logo }: Stationery, library: Library): void => {
  const title: Style = { size: 20, color: accent };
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
    doc.fillColor(style.color);
    Array.mapAccum(line, start, (x, { font, text }) => {
      doc.font(font.name, style.size).text(text, x, base, { lineBreak: false, baseline: "alphabetic" });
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
        draw: (top) =>
          Array.forEach(row, ({ column, entry }) => {
            drawEntry(entry, column, top + largest(ascentOf));
          }),
      };
    });
  };
  const rule = (color: string, x: number, above: number, below: number): Block => ({
    height: above + below,
    draw: (top) =>
      decorate("Layout", () => {
        doc.lineWidth(0.6).strokeColor(color);
        doc.moveTo(x, top + above);
        doc.lineTo(right, top + above).stroke();
      }),
  });

  const party = ({ name, lines }: Party, style: Style, room: number) => {
    const paragraph = element("P");
    return [
      ...write(name, style, room, paragraph),
      ...Array.flatMap(lines, (line) => write(line, quiet, room, paragraph)),
    ];
  };

  /** Labels with their values at the right margin. Each label stands beside its value and has one line. */
  const facts = (
    list: ReadonlyArray<Fact>,
    x: number,
    parent: Element,
    styles: { readonly label: Style; readonly value: Style },
  ): ReadonlyArray<Column> => {
    const room = right - x;
    const cells = Array.map(list, ({ label, value }) => {
      const row = element("TR", parent.node);
      return {
        label: write(label, styles.label, Infinity, element("TH", row.node, "Row")),
        value: write(value, styles.value, Infinity, element("TD", row.node)),
      };
    });
    return [
      { x, width: room, entries: Array.flatMap(cells, Struct.get("label")) },
      { x, width: room, isFlushRight: true, entries: Array.flatMap(cells, Struct.get("value")) },
    ];
  };

  /** What stands in a cell. Further lines say more about the first. */
  const cell = (text: string, room: number, into: Element): ReadonlyArray<Entry> =>
    Array.flatMap(Array.fromIterable(String.linesIterator(text)), (line, index) =>
      write(line, index === 0 ? body : quiet, room, into),
    );

  /** A table whose head is on every page that the table is on. */
  const table = ({ columns, rows }: Table, above: ReadonlyArray<Block>): ReadonlyArray<Group> => {
    const natural = Array.map(columns, ({ kind, title: label }, index) =>
      kind === "text"
        ? Option.none()
        : Option.some(
            Array.reduce(rows, widthOf(label, small), (most, row) => Number.max(most, widthOf(row[index] ?? "", body))),
          ),
    );
    const rest = width - gutter * (columns.length - 1) - Number.sumAll(Array.getSomes(natural));
    const widths = Array.map(
      natural,
      Option.getOrElse(() => rest / Array.filter(natural, Option.isNone).length),
    );
    const [, places] = Array.mapAccum(Array.zip(columns, widths), margin, (x, [column, room]) => [
      x + room + gutter,
      { x, width: room, isFlushRight: column.kind === "number", title: column.title },
    ]);

    const node = element("Table").node;
    const head = (row: Element | undefined) =>
      joined([
        ...beside(
          Array.map(places, (place) => ({
            ...place,
            entries: write(place.title, small, place.width, row && element("TH", row.node, "Column")),
          })),
        ),
        rule(ink, margin, 3, 4),
      ]);
    const opening = joined([...above, head(element("TR", element("THead", node).node))]);
    const repeated = head(undefined);
    const bodyOf = element("TBody", node);
    const lines = Array.map(rows, (row) => {
      const parent = element("TR", bodyOf.node);
      const blocks = beside(
        Array.map(places, (place, index) => ({
          ...place,
          entries: cell(row[index] ?? "", place.width, element("TD", parent.node)),
        })),
      );
      return Array.map(blocks, (block, index) =>
        index === blocks.length - 1 ? joined([block, rule(hairline, margin, 4, 4)]) : block,
      );
    });
    return Array.map(lines, (blocks, index) =>
      index === 0 ? { blocks: [opening, ...blocks], head: repeated, isHeaded: true } : { blocks, head: repeated },
    );
  };

  const titled = (label: string): ReadonlyArray<Block> => [
    space(22),
    ...beside([{ x: margin, width, entries: write(label, heading, width, element("H2")) }]),
    space(4),
  ];

  const half = width / 2;
  const middle = margin + half;
  const sumsStart = margin + width * 0.45;

  /**
   * The logo, and beside it what the operator has at the top. The name of the seller follows, so nobody misses the
   * picture.
   */
  const opening = (): ReadonlyArray<Block> => {
    if (logo === null && sheet.header === "") return [];
    const lines = beside([
      {
        x: middle,
        width: half,
        isFlushRight: true,
        entries: sheet.header === "" ? [] : write(sheet.header, small, half, element("P")),
      },
    ]);
    return [
      {
        height: Number.max(logo?.height ?? 0, totalOf(lines)) + 20,
        draw: (top) => {
          if (logo !== null) {
            decorate("Layout", () => {
              doc.image(logo.picture, margin, top, { fit: [logo.width, logo.height] });
            });
          }
          joined(lines).draw(top);
        },
      },
    ];
  };

  // Elements are read in the order in which they are made here.
  const masthead = opening();
  const name = element("H1");
  const letterhead = beside([
    {
      x: middle,
      width: half,
      isFlushRight: true,
      entries: [
        ...write(sheet.title, title, half, name),
        ...write(sheet.number, heading, half, name),
        ...(sheet.status === null
          ? []
          : write(sheet.status.text, { ...body, color: tones[sheet.status.tone] }, half, element("P"))),
      ],
    },
    { x: margin, width: half - gutter, entries: party(sheet.seller, heading, half - gutter) },
  ]);

  const addressee = write(sheet.addressee, small, half - gutter, element("P"));
  const buyer = party(sheet.buyer, body, half - gutter);
  const dates = element("Table");
  const parties = beside([
    { x: margin, width: half - gutter, entries: [...addressee, ...buyer] },
    ...facts(sheet.facts, middle, dates, { label: quiet, value: body }),
  ]);

  /** Text of any length, whose first line stays with what is above it. */
  const told = (text: string, before: ReadonlyArray<Block>): ReadonlyArray<Block> => {
    const lines = beside([{ x: margin, width, entries: write(text, body, width, element("P")) }]);
    return [joined([...before, ...Array.take(lines, 1)]), ...Array.drop(lines, 1)];
  };

  const subject =
    sheet.subject === ""
      ? []
      : beside([{ x: margin, width, entries: write(sheet.subject, heading, width, element("H2")) }]);
  const above = [space(22), ...subject];
  const introduction = sheet.introduction === "" ? [] : told(sheet.introduction, [...above, space(4)]);
  const items =
    sheet.items === null
      ? [{ blocks: [joined(above)] }]
      : table(sheet.items, Array.isReadonlyArrayEmpty(introduction) ? above : [space(14)]);

  const sumsTable = element("Table");
  const sums = Array.flatMap(sheet.sums, (sum) =>
    sum.isTotal
      ? [
          rule(ink, sumsStart, 3, 5),
          ...beside(facts([sum], sumsStart, sumsTable, { label: heading, value: heading })),
          space(3),
        ]
      : beside(facts([sum], sumsStart, sumsTable, { label: quiet, value: body })),
  );

  const further = sheet.further === null ? [] : table(sheet.further.table, titled(sheet.further.title));

  const talk = Array.flatMap(sheet.talk, ({ files, name: who, text, when }) => [
    ...told(text, [
      space(12),
      rule(hairline, margin, 0, 8),
      ...beside([
        { x: margin, width: half, entries: write(who, heading, half - gutter, element("H2")) },
        { x: middle, width: half, isFlushRight: true, entries: write(when, quiet, half, element("P")) },
      ]),
      space(3),
    ]),
    ...(files === "" ? [] : beside([{ x: margin, width, entries: write(files, quiet, width, element("P")) }])),
  ]);

  const closing = (into: Element | undefined): ReadonlyArray<Block> =>
    sheet.footer === ""
      ? []
      : Array.take(beside([{ x: margin, width, entries: write(sheet.footer, small, width, into) }]), mostInFooter);
  const below = totalOf(closing(undefined));

  const placed = paginate(
    [
      ...Array.map([...masthead, ...letterhead, space(26), ...parties, ...introduction], (block) => ({
        blocks: [block],
      })),
      ...items,
      { blocks: [space(4), ...sums] },
      ...Array.map(sheet.payTo === null ? [] : told(sheet.payTo.text, titled(sheet.payTo.title)), (block) => ({
        blocks: [block],
      })),
      ...further,
      ...(sheet.notes === null
        ? []
        : Array.map(told(sheet.notes.text, titled(sheet.notes.title)), (block) => ({ blocks: [block] }))),
      ...Array.map(talk, (block) => ({ blocks: [block] })),
    ],
    paper.height - 2 * margin - footer - below,
  );

  doc.addStructure(root);
  const count = Array.reduce(placed, 1, (most, { page }) => Number.max(most, page + 1));
  const onPage = Array.groupBy(placed, ({ page }) => String.String(page + 1));
  Array.forEach(Array.range(1, count), (number) => {
    doc.addPage({ size: [paper.width, paper.height], margin: 0 });
    Array.forEach(onPage[String.String(number)] ?? [], ({ top, block }) => {
      block.draw(margin + top);
    });
    const foot = (text: string, isFlushRight: boolean) => ({
      x: margin,
      width,
      isFlushRight,
      entries: write(text, small, width, undefined),
    });
    // Whoever has the pages read to them hears it once.
    joined(closing(number === 1 ? element("P") : undefined)).draw(paper.height - margin - footer / 2 - below);
    joined(beside([foot(sheet.number, false), foot(catalogs[sheet.language].document.page(number, count), true)])).draw(
      paper.height - margin - heightOf(small),
    );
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
