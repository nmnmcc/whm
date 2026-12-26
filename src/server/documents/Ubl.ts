/**
 * A description in UBL 2.1, as EN 16931 binds it, with what Peppol BIS Billing 3.0 and XRechnung add: an invoice or a
 * debit note is an `Invoice`, a credit note a `CreditNote`.
 *
 * @see https://docs.peppol.eu/poacc/billing/3.0/syntax/ubl-invoice/tree/
 */
import { Array } from "effect";

import * as Amount from "#domain/Amount";
import * as Electronic from "#domain/Electronic";
import * as Rate from "#domain/Rate";

import { type Child, element, write } from "./Xml.ts";

const namespaces = {
  cac: "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2",
  cbc: "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
};

const roots = {
  Invoice: "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2",
  CreditNote: "urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2",
};

const cbc = (name: string, text: string, attributes: Readonly<Record<string, string>> = {}) =>
  element(`cbc:${name}`, attributes, text);
const cac = (name: string, ...children: ReadonlyArray<Child>) => element(`cac:${name}`, {}, ...children);

const vat = cac("TaxScheme", cbc("ID", "VAT"));

const addressOf = (address: Electronic.PostalAddress | null) =>
  address === null
    ? null
    : cac(
        "PostalAddress",
        cbc("StreetName", address.lines[0] ?? ""),
        cbc("AdditionalStreetName", address.lines[1] ?? ""),
        cbc("CityName", address.city),
        cbc("PostalZone", address.postcode),
        cbc("CountrySubentity", address.subdivision),
        cac("AddressLine", cbc("Line", address.lines[2] ?? "")),
        cac("Country", cbc("IdentificationCode", address.country)),
      );

const endpointOf = (endpoint: Electronic.Endpoint | null) =>
  endpoint === null ? null : cbc("EndpointID", endpoint.value, { schemeID: endpoint.scheme });

/** BT-31 and BT-48 are numbers for the value added tax; BT-32 is a number for other taxes, by the code of XRechnung. */
const taxSchemeOf = (number: string, scheme: string) =>
  cac("PartyTaxScheme", cbc("CompanyID", number), cac("TaxScheme", cbc("ID", scheme)));

/** BR-O-05: what is not subject to the tax has no rate. */
const categoryOf = ({ category, rate }: Electronic.Line) =>
  cac("ClassifiedTaxCategory", cbc("ID", category), category === "O" ? null : cbc("Percent", Rate.format(rate)), vat);

/** An invoice, a credit note or a debit note in UBL. */
export const ubl = (description: Electronic.Description): string => {
  const { buyer, currency, decimals, lines, payment, seller, subtotals } = description;
  const isCredit = description.type === "381";
  const root = isCredit ? "CreditNote" : "Invoice";
  const money = (name: string, amount: Amount.Amount) =>
    cbc(name, Amount.format(amount, decimals), { currencyID: currency });
  const { customization, process } = Electronic.identifiers[description.format];
  const net = Electronic.netOf(description);
  const gross = Electronic.grossOf(description);
  return write(
    element(
      root,
      { xmlns: roots[root], "xmlns:cac": namespaces.cac, "xmlns:cbc": namespaces.cbc },
      cbc("CustomizationID", customization),
      cbc("ProfileID", process),
      cbc("ID", description.number),
      cbc("IssueDate", description.issuedOn),
      isCredit ? null : cbc("DueDate", description.dueOn ?? ""),
      cbc(isCredit ? "CreditNoteTypeCode" : "InvoiceTypeCode", description.type),
      cbc("Note", description.note),
      cbc("DocumentCurrencyCode", currency),
      cbc("BuyerReference", description.buyerReference),
      cac("OrderReference", cbc("ID", description.purchaseOrder)),
      description.preceding === null
        ? null
        : cac(
            "BillingReference",
            cac(
              "InvoiceDocumentReference",
              cbc("ID", description.preceding.number),
              cbc("IssueDate", description.preceding.issuedOn),
            ),
          ),
      cac(
        "AccountingSupplierParty",
        cac(
          "Party",
          endpointOf(seller.endpoint),
          addressOf(seller.address),
          seller.vatId === "" ? null : taxSchemeOf(seller.vatId, "VAT"),
          seller.taxNumber === "" ? null : taxSchemeOf(seller.taxNumber, "FC"),
          cac("PartyLegalEntity", cbc("RegistrationName", seller.name), cbc("CompanyID", seller.registration)),
          cac(
            "Contact",
            cbc("Name", seller.contact.name),
            cbc("Telephone", seller.contact.phone),
            cbc("ElectronicMail", seller.contact.email),
          ),
        ),
      ),
      cac(
        "AccountingCustomerParty",
        cac(
          "Party",
          endpointOf(buyer.endpoint),
          addressOf(buyer.address),
          buyer.vatId === "" ? null : taxSchemeOf(buyer.vatId, "VAT"),
          cac("PartyLegalEntity", cbc("RegistrationName", buyer.name)),
        ),
      ),
      payment === null
        ? null
        : cac(
            "PaymentMeans",
            cbc("PaymentMeansCode", payment.means),
            isCredit ? cbc("PaymentDueDate", description.dueOn ?? "") : null,
            cbc("PaymentID", payment.reference),
            payment.account === null
              ? null
              : cac(
                  "PayeeFinancialAccount",
                  cbc("ID", payment.account.id),
                  cbc("Name", payment.account.name),
                  cac("FinancialInstitutionBranch", cbc("ID", payment.account.bic)),
                ),
          ),
      cac(
        "TaxTotal",
        money("TaxAmount", Electronic.taxOf(description)),
        ...Array.map(subtotals, (subtotal) =>
          cac(
            "TaxSubtotal",
            money("TaxableAmount", subtotal.taxable),
            money("TaxAmount", subtotal.tax),
            cac(
              "TaxCategory",
              cbc("ID", subtotal.category),
              cbc("Percent", Rate.format(subtotal.rate)),
              cbc("TaxExemptionReasonCode", subtotal.reasonCode),
              cbc("TaxExemptionReason", subtotal.reason),
              vat,
            ),
          ),
        ),
      ),
      cac(
        "LegalMonetaryTotal",
        money("LineExtensionAmount", net),
        money("TaxExclusiveAmount", net),
        money("TaxInclusiveAmount", gross),
        description.paid === 0 ? null : money("PrepaidAmount", description.paid),
        money("PayableAmount", Electronic.dueOf(description)),
      ),
      ...Array.map(lines, (line, index) =>
        cac(
          isCredit ? "CreditNoteLine" : "InvoiceLine",
          cbc("ID", `${index + 1}`),
          cbc(isCredit ? "CreditedQuantity" : "InvoicedQuantity", `${line.quantity}`, { unitCode: "C62" }),
          money("LineExtensionAmount", line.net),
          line.period === null
            ? null
            : cac("InvoicePeriod", cbc("StartDate", line.period.start), cbc("EndDate", line.period.end)),
          cac(
            "Item",
            cbc("Name", line.name),
            categoryOf(line),
            ...Array.map(line.attributes, ({ name, value }) =>
              cac("AdditionalItemProperty", cbc("Name", name), cbc("Value", value)),
            ),
          ),
          cac("Price", money("PriceAmount", Amount.Amount.make(Math.abs(line.net)))),
        ),
      ),
    ),
  );
};
