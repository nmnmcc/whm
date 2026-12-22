/**
 * What OpenSSL made from the keys of the fake, to check the signatures of the
 * plugin against a program that is not its own. They secure nothing.
 */

/** A request as Antom's guide to signatures shows it, signed with the merchant's private key of the fake. */
export const example = {
  path: "/ams/api/v1/payments/pay",
  client: "SANDBOX_5X00000000000000",
  time: "1685599933871",
  body: '{"paymentRequestId":"REQUEST_ID_1685599933871","productCode":"CASHIER_PAYMENT"}',
};

export const exampleSignature =
  "Wqmo2it7AzgDxlLKOyHEfSHTunOniquhaZZ/Je6o7T3SROsDzME+PNPFR+8W5SUqd5Ffv2L6GcRQ1GzlA6vsT6oCGP0nrG624FDD4WCMBRXJUjoOdN7V3B1pdoUhxwToFBSuz2DkJGDP+AHUomPhinDrMziqDoxHUFjN/FTcL7OJVLN1sOGlrRUIwS2PBLkfeVicrHe5Hhn+/oRFQfEVPYbd/pMqaFBwu3AKtz13jWk/BqxkjXr/DEAINBbgig7hDGnDygjVQ8+3XA0TdpWJk2yyIHO7CUeXokaXKzmPurhoa8MDx0Rrsxv5js3CvWKsU+PEJtSAEIFakbQHnKyT3w==";
