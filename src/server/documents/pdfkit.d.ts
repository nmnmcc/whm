/** What pdfkit does with an embedded file and its types do not say. */
// oxlint-disable-next-line typescript/no-namespace -- the types of pdfkit are in this namespace.
declare namespace PDFKit.Mixins {
  interface PDFAttachmentOptions {
    /** How the file relates to the document, which PDF/A-3 wants to know of every file that it carries. */
    readonly relationship?: "Alternative" | "Data" | "Source" | "Supplement" | "Unspecified";
  }
}
