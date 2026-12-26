/**
 * A description as a Cross Industry Invoice of UN/CEFACT (D16B), as EN 16931 binds it. This is what Factur-X and
 * ZUGFeRD put into a PDF, and the other syntax of XRechnung.
 *
 * @see https://www.xoev.de/xrechnung-16828
 */
import { Array, String } from "effect";

import * as Amount from "#domain/Amount";
import type { CalendarDate } from "#domain/CalendarDate";
import * as Electronic from "#domain/Electronic";
import * as Rate from "#domain/Rate";

import { type Child, element, required, write } from "./Xml.ts";

const namespaces = {
  "xmlns:rsm": "urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100",
  "xmlns:ram": "urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100",
  "xmlns:qdt": "urn:un:unece:uncefact:data:standard:QualifiedDataType:100",
  "xmlns:udt": "urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100",
};

const ram = (name: string, ...children: ReadonlyArray<Child>) => element(`ram:${name}`, {}, ...children);
const text = (name: string, value: string, attributes: Readonly<Record<string, string>> = {}) =>
  element(`ram:${name}`, attributes, value);

/** Days are written as in the format 102 of UNTDID 2379: YYYYMMDD. */
const dayOf = (prefix: "qdt" | "udt", day: CalendarDate) =>
  element(`${prefix}:DateTimeString`, { format: "102" }, String.replaceAll("-", "")(day));

const addressOf = (address: Electronic.PostalAddress | null) =>
  address === null
    ? null
    : ram(
        "PostalTradeAddress",
        text("PostcodeCode", address.postcode),
        text("LineOne", address.lines[0] ?? ""),
        text("LineTwo", address.lines[1] ?? ""),
        text("LineThree", address.lines[2] ?? ""),
        text("CityName", address.city),
        text("CountryID", address.country),
        text("CountrySubDivisionName", address.subdivision),
      );

const endpointOf = (endpoint: Electronic.Endpoint | null) =>
  endpoint === null
    ? null
    : ram("URIUniversalCommunication", text("URIID", endpoint.value, { schemeID: endpoint.scheme }));

/** BT-31 and BT-48 are numbers for the value added tax (VA), BT-32 one for other taxes (FC). */
const registrationOf = (number: string, scheme: "FC" | "VA") =>
  number === "" ? null : ram("SpecifiedTaxRegistration", text("ID", number, { schemeID: scheme }));

/** A transfer goes to an IBAN where the account has one. */
const accountOf = ({ id, name }: Electronic.BankDetails) =>
  Electronic.isIban(id)
    ? [text("IBANID", id), text("AccountName", name)]
    : [text("AccountName", name), text("ProprietaryID", id)];

const rsm = (name: string, ...children: ReadonlyArray<Child>) => element(`rsm:${name}`, {}, ...children);

/** An invoice, a credit note or a debit note as a Cross Industry Invoice. */
export const cii = (description: Electronic.Description): string => {
  const { buyer, currency, decimals, dueOn, lines, payment, preceding, seller, subtotals } = description;
  const money = (name: string, amount: Amount.Amount, attributes: Readonly<Record<string, string>> = {}) =>
    text(name, Amount.format(amount, decimals), attributes);
  const { customization, process } = Electronic.identifiers[description.format];
  const net = Electronic.netOf(description);
  return write(
    element(
      "rsm:CrossIndustryInvoice",
      namespaces,
      rsm(
        "ExchangedDocumentContext",
        ram("BusinessProcessSpecifiedDocumentContextParameter", text("ID", process)),
        ram("GuidelineSpecifiedDocumentContextParameter", text("ID", customization)),
      ),
      rsm(
        "ExchangedDocument",
        text("ID", description.number),
        text("TypeCode", description.type),
        ram("IssueDateTime", dayOf("udt", description.issuedOn)),
        ram("IncludedNote", text("Content", description.note)),
      ),
      rsm(
        "SupplyChainTradeTransaction",
        ...Array.map(lines, (line, index) =>
          ram(
            "IncludedSupplyChainTradeLineItem",
            ram("AssociatedDocumentLineDocument", text("LineID", `${index + 1}`)),
            ram(
              "SpecifiedTradeProduct",
              text("Name", line.name),
              ...Array.map(line.attributes, ({ name, value }) =>
                ram("ApplicableProductCharacteristic", text("Description", name), text("Value", value)),
              ),
            ),
            ram(
              "SpecifiedLineTradeAgreement",
              ram("NetPriceProductTradePrice", money("ChargeAmount", Amount.Amount.make(Math.abs(line.net)))),
            ),
            ram("SpecifiedLineTradeDelivery", text("BilledQuantity", `${line.quantity}`, { unitCode: "C62" })),
            ram(
              "SpecifiedLineTradeSettlement",
              ram(
                "ApplicableTradeTax",
                text("TypeCode", "VAT"),
                text("CategoryCode", line.category),
                // BR-O-05: what is not subject to the tax has no rate.
                line.category === "O" ? null : text("RateApplicablePercent", Rate.format(line.rate)),
              ),
              line.period === null
                ? null
                : ram(
                    "BillingSpecifiedPeriod",
                    ram("StartDateTime", dayOf("udt", line.period.start)),
                    ram("EndDateTime", dayOf("udt", line.period.end)),
                  ),
              ram("SpecifiedTradeSettlementLineMonetarySummation", money("LineTotalAmount", line.net)),
            ),
          ),
        ),
        ram(
          "ApplicableHeaderTradeAgreement",
          text("BuyerReference", description.buyerReference),
          ram(
            "SellerTradeParty",
            text("Name", seller.name),
            ram("SpecifiedLegalOrganization", text("ID", seller.registration)),
            ram(
              "DefinedTradeContact",
              text("PersonName", seller.contact.name),
              ram("TelephoneUniversalCommunication", text("CompleteNumber", seller.contact.phone)),
              ram("EmailURIUniversalCommunication", text("URIID", seller.contact.email)),
            ),
            addressOf(seller.address),
            endpointOf(seller.endpoint),
            registrationOf(seller.vatId, "VA"),
            registrationOf(seller.taxNumber, "FC"),
          ),
          ram(
            "BuyerTradeParty",
            text("Name", buyer.name),
            addressOf(buyer.address),
            endpointOf(buyer.endpoint),
            registrationOf(buyer.vatId, "VA"),
          ),
          ram("BuyerOrderReferencedDocument", text("IssuerAssignedID", description.purchaseOrder)),
        ),
        required("ram:ApplicableHeaderTradeDelivery", {}),
        ram(
          "ApplicableHeaderTradeSettlement",
          text("PaymentReference", payment?.reference ?? ""),
          text("InvoiceCurrencyCode", currency),
          payment === null
            ? null
            : ram(
                "SpecifiedTradeSettlementPaymentMeans",
                text("TypeCode", payment.means),
                payment.account === null
                  ? null
                  : ram("PayeePartyCreditorFinancialAccount", ...accountOf(payment.account)),
                payment.account === null
                  ? null
                  : ram("PayeeSpecifiedCreditorFinancialInstitution", text("BICID", payment.account.bic)),
              ),
          ...Array.map(subtotals, (subtotal) =>
            ram(
              "ApplicableTradeTax",
              money("CalculatedAmount", subtotal.tax),
              text("TypeCode", "VAT"),
              text("ExemptionReason", subtotal.reason),
              money("BasisAmount", subtotal.taxable),
              text("CategoryCode", subtotal.category),
              text("ExemptionReasonCode", subtotal.reasonCode),
              text("RateApplicablePercent", Rate.format(subtotal.rate)),
            ),
          ),
          dueOn === null ? null : ram("SpecifiedTradePaymentTerms", ram("DueDateDateTime", dayOf("udt", dueOn))),
          ram(
            "SpecifiedTradeSettlementHeaderMonetarySummation",
            money("LineTotalAmount", net),
            money("TaxBasisTotalAmount", net),
            money("TaxTotalAmount", Electronic.taxOf(description), { currencyID: currency }),
            money("GrandTotalAmount", Electronic.grossOf(description)),
            description.paid === 0 ? null : money("TotalPrepaidAmount", description.paid),
            money("DuePayableAmount", Electronic.dueOf(description)),
          ),
          preceding === null
            ? null
            : ram(
                "InvoiceReferencedDocument",
                text("IssuerAssignedID", preceding.number),
                ram("FormattedIssueDateTime", dayOf("qdt", preceding.issuedOn)),
              ),
        ),
      ),
    ),
  );
};
