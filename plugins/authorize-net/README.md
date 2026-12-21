# @nmnmcc/wsctl-authorize-net

Customers pay by card, or from a bank account if eCheck is on for the account, on the payment page of Authorize.net
(Accept Hosted). With kept payment methods, each customer has a profile there: the payment page offers to save what they
pay with, they can add cards and bank accounts on a page of their profile without paying, and renewals are charged from
it. A card payment is paid back from wsctl, as a whole until Authorize.net has settled it within a day, and in parts
afterwards. A payment from a bank account is paid back in the Merchant Interface. Authorize.net tells nothing of
chargebacks, so they do not reach wsctl by themselves.

## Settings

- **API login ID** and **Transaction key**: in the Merchant Interface under Account › Settings › API Credentials and
  Keys, where a new transaction key is created. A sandbox account has credentials of its own.
- **Currency**: the one currency of the account. Invoices in another one are paid this way only if the way to pay
  converts them.
- **Test environment**: uses the sandbox, apitest.authorize.net and test.authorize.net.
- **Keep payment methods for renewals**: keeps what customers save in customer profiles at Authorize.net, and charges
  renewals from them.

## At Authorize.net

On the page of the API credentials, create a **Signature Key**: Authorize.net sends no notifications without one, though
wsctl does not use it. Then, in the Webhooks section of the Merchant Interface, add a webhook with the address
`<site>/api/gateways/authorizenet/notifications` and these events:

```text
net.authorize.payment.authcapture.created
net.authorize.payment.refund.created
net.authorize.payment.void.created
net.authorize.payment.fraud.held
net.authorize.payment.fraud.approved
net.authorize.payment.fraud.declined
net.authorize.customer.deleted
net.authorize.customer.paymentProfile.created
net.authorize.customer.paymentProfile.updated
net.authorize.customer.paymentProfile.deleted
```

A notification only names what has changed, and wsctl asks Authorize.net how it stands, so one that someone else sends
tells nothing.
