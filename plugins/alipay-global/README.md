# Alipay through Antom for wsctl

Customers pay invoices with Alipay through Antom, the service of Ant Group for merchants outside mainland China. On a
computer the page of the invoice shows Alipay's code, which they scan with the app; on a telephone they go to Antom's
page, which opens Alipay. Customers whose country is Hong Kong pay with AlipayHK. Staff pay back part or all of a
payment from wsctl.

With **Keep Alipay accounts** on, a customer authorises Tokenized Payment (auto debit) once in Alipay, and wsctl then
charges renewals to that account without them. Customers can take the authorisation back in wsctl or in Alipay.

Each checkout is a payment request of its own. A new checkout of the same invoice cancels the requests before it that
still wait, and a payment of any of them is still booked, once. wsctl believes a payment only when Antom's signature
on the notification or the answer is right, and only for a request of wsctl, with the amount that it asked.

## Settings

- **Client ID**: in Antom Dashboard under Developer › Quick start. One that begins with `SANDBOX_` is of the test mode,
  which has keys of its own.
- **Private key**: yours. Antom Dashboard shows it once, when it generates the keys under Developer › Key configuration.
- **Antom public key**: under Developer › Key configuration.
- **Region**: that of the domain of the API that Antom gives with the account: Asia (`open-sea-global.alipay.com`),
  North America (`open-na-global.alipay.com`), North America for merchants in the United States
  (`open.antglobal-us.com`), or Europe (`open-de-global.alipay.com`).
- **Settlement currency**: that of the contract with Antom. It is the only currency that the module takes; the way of
  payment converts invoices in another currency to it.
- **Keep Alipay accounts**: offers customers to keep their account for renewals. Antom must have activated Tokenized
  Payment for the account.

## At Antom

1. Generate the keys under Developer › Key configuration, and copy your private key and Antom's public key.
2. Under Developer › Notification URL, set `<site>/api/gateways/alipay-global/notifications` for **notifyRefund** and,
   to keep accounts, for **notifyAuthorization**. Payments name that address themselves.

The test button of the settings asks Antom about a payment that does not exist. Its answer, signed, proves both keys; a
wrong key is named.

## What it cannot do

- Only the settlement currency, and only Alipay and AlipayHK, not the other wallets of Antom.
- A customer who does not pay is not told that the payment failed: the code expires after about 14 minutes, and the
  invoice offers a new one. A renewal that Alipay declines is reported as declined.
- Keeping an account always begins on Antom's page for computers, which shows a code to scan with the app.
- Tokens are not refreshed. An account whose authorisation ends is kept until that month, and the customer authorises
  it again.
- Fees are not booked with payments, and disputes are not reported.
