# @nmnmcc/wsctl-paypal

Customers pay on a page of PayPal: they approve the order there, and wsctl takes the money when they come back. If
the operator wants, customers can approve their PayPal account to be kept at PayPal, and renewals are then charged from
it without them. Refunds are paid back through PayPal, and a refund that PayPal took but could not pay after all is
reported. Disputes are reported as PayPal tells them and answered at PayPal.

## Settings

- **Client ID**: of the app in the PayPal Developer Dashboard, under Apps & Credentials.
- **Webhook ID**: of the webhook that is made in the same app (see below).
- **Test environment**: speaks to the sandbox of PayPal, with the credentials of a sandbox app.
- **Keep payment methods for renewals**: keeps the PayPal accounts that customers approve. PayPal has to allow the
  app to save payment methods.
- **Secret**: of the same app, beside its client ID.

## At PayPal

In the PayPal Developer Dashboard, make an app (or take one) and copy its client ID and secret. In the same app, add a
webhook with the address `<site>/api/gateways/paypal/notifications` and these events, and copy its ID:

- `PAYMENT.CAPTURE.COMPLETED`
- `PAYMENT.CAPTURE.PENDING`
- `PAYMENT.CAPTURE.DENIED`
- `PAYMENT.CAPTURE.DECLINED`
- `PAYMENT.CAPTURE.REFUNDED`
- `PAYMENT.REFUND.FAILED`
- `CUSTOMER.DISPUTE.CREATED`
- `CUSTOMER.DISPUTE.UPDATED`
- `CUSTOMER.DISPUTE.RESOLVED`

To keep payment methods, switch on Save payment methods for the app. The balance at PayPal is shown only if PayPal lets
the app read it.
