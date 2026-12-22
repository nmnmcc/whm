# @nmnmcc/wsctl-gocardless

Customers pay by direct debit through GoCardless. They give a mandate on a page of GoCardless, from which the invoice is
then collected; the mandate is kept as their payment method, and renewals are collected from it. A debit takes some days,
in which the invoice waits for it. Refunds are paid back through GoCardless, and wsctl hears when one is paid, or when it
did not reach the customer. A debit that the customer's bank takes back is a dispute that is lost at once, as nobody can
answer it.

It collects AUD, CAD, DKK, EUR, GBP, NZD, SEK and USD.

## Settings

- **Test environment**: talks to api-sandbox.gocardless.com, the sandbox of GoCardless, which has accounts of its own.
- **Access token**: an access token with read and write access, made under Developers in the GoCardless Dashboard.
- **Webhook signing secret**: the secret of the webhook endpoint below, which GoCardless signs its notifications with.

## At GoCardless

1. Under Developers, create an access token with read and write access.
2. Under Developers > Webhooks, create a webhook endpoint with the address
   `<site>/api/gateways/gocardless/notifications`. GoCardless sends it all of its events: there are none to choose.
3. Copy the secret of the endpoint into **Webhook signing secret**.

In the sandbox, the same is done in its own dashboard, with an access token and an endpoint of the sandbox.
