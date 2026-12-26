/** Prints sheets into one file. What is drawn belongs to its structure, which tells a screen reader what it is. */
import { Array, DateTime, String } from "effect";
import Pdf from "pdfkit";

import type { Canvas, Element } from "./Canvas.ts";
import type { Library } from "./Fonts.ts";
import { drawSheet } from "./Layout.ts";
import type { Printable } from "./Sheet.ts";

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

/** The pages of a file. */
const canvasOf = (doc: PDFKit.PDFDocument): Canvas => {
  const decorate: Canvas["decorate"] = (type, drawing) => {
    doc.markContent("Artifact", { type });
    drawing();
    doc.endMarkedContent();
  };
  return {
    begin: (lang) => {
      /** An element of the structure, under the name that PDF has for its kind. */
      const element = (kind: string, node: ReturnType<PDFKit.PDFDocument["struct"]>): Element => ({
        add: (part, scope) => {
          const added = doc.struct(part, { lang, ...(scope === undefined ? {} : { scope }) });
          node.add(added);
          return element(part, added);
        },
        draw: (drawing) => {
          const content = doc.markStructureContent(kind);
          drawing();
          doc.endMarkedContent();
          node.add(content);
        },
      });
      const root = doc.struct("Document");
      doc.addStructure(root);
      return element("Document", root);
    },
    addPage: ({ height, width }) => {
      doc.addPage({ size: [width, height], margin: 0 });
    },
    decorate,
    widthOf: (text, font, size) => doc.font(font.name, size).widthOfString(text),
    write: (text, { color, font, outline, size }, x, base) => {
      doc.fillColor(color);
      if (outline !== null) doc.lineWidth(outline).lineJoin("round").strokeColor(color);
      doc
        .font(font.name, size)
        .text(text, x, base, { lineBreak: false, baseline: "alphabetic", fill: true, stroke: outline !== null });
    },
    rule: ({ color, width }, x, until, y) => {
      doc.lineWidth(width).strokeColor(color).moveTo(x, y).lineTo(until, y).stroke();
    },
    picture: (picture, x, y, width, height) => {
      doc.image(picture, x, y, { fit: [width, height] });
    },
  };
};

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
  const canvas = canvasOf(doc);
  Array.forEach(sheets, (sheet) => {
    drawSheet(canvas, sheet, stationery, library);
  });
  doc.end();
  return doc;
};
