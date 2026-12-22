# @nmnmcc/wsctl-stripe

Customers pay through Stripe by card, bank account or any other way that you switch on there: in a form of Stripe on
the pages of wsctl if you give a publishable key, otherwise on a page of Stripe. If you choose to keep payment methods,
the cards and bank accounts that customers pay with stay at Stripe, and renewals are charged to them. Refunds go back
through Stripe, and wsctl hears when one fails later. Disputes are answered or given up from wsctl, with evidence.

## Settings

- **Keep payment methods for renewals**: cards, SEPA and US bank accounts that customers pay with are kept at Stripe,
  and their renewals are then charged automatically.
- **Publishable key**: beside the secret key in the Stripe Dashboard, beginning with `pk_`. With it, customers pay in
  a form of Stripe on your pages; without it, on a page of Stripe.
- **Secret key**: in the Stripe Dashboard under Developers > API keys, beginning with `sk_` or `rk_`.
- **Webhook signing secret**: of the webhook endpoint below, beginning with `whsec_`.

## At Stripe

Create a webhook endpoint in the Stripe Dashboard (Developers > Webhooks) with the address
`<site>/api/gateways/stripe/notifications` and these events:

`checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`,
`payment_intent.processing`, `payment_intent.succeeded`, `payment_intent.payment_failed`, `charge.refunded`,
`refund.created`, `refund.updated`, `refund.failed`, `setup_intent.succeeded`, `payment_method.automatically_updated`,
`mandate.updated`, `charge.dispute.created`, `charge.dispute.updated`, `charge.dispute.closed`,
`charge.dispute.funds_withdrawn`, `charge.dispute.funds_reinstated`.

Then copy its signing secret into the settings. The version of the API that the endpoint is set to does not matter, as
wsctl asks Stripe about everything that it is told of. Switch on in Stripe the ways to pay that you want to offer.
