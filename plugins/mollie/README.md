# @nmnmcc/wsctl-mollie

Customers pay on a page of Mollie, in any way that is switched on there. With kept payment methods, the first payment of
a customer leaves a mandate at Mollie, and renewals are charged from it without the customer; a card can also be kept
without paying, which Mollie checks with a payment of nothing. Refunds go through Mollie, which pays them out some hours
later and tells wsctl when it has, or that it could not. Chargebacks cannot be answered through Mollie's API: they are
disputes that are lost at once, and won if Mollie reverses them.

## Settings

- **Keep payment methods for renewals**: begins each payment as the first of a series, so that Mollie keeps a mandate.
  Mollie then offers only the ways to pay that it can charge again.
- **API key**: in the Mollie Dashboard under Developers › API keys. A test key, which begins with `test_`, makes
  payments that are only tried.

## At Mollie

Switch on the ways to pay that customers may use, in the currencies in which you bill. Nothing else is set up for
notifications: each payment tells Mollie to report its changes to `<site>/api/gateways/mollie/notifications`, which
must be reachable from the internet. Mollie signs nothing that it sends, so wsctl asks Mollie about every payment that a
notification names, and believes only that.
