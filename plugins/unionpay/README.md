# UnionPay for wsctl

Takes payments in yuan through UnionPay's online payment (全渠道, version 5.1.0) for merchants in mainland China.

- On a computer, the customer goes to UnionPay's gateway page (在线网关支付) and pays there with a card, online banking or
  云闪付. On a telephone, the same page for telephones, where users of 云闪付 sign in.
- With **Codes on computers**, a customer at a computer sees a code instead, which 云闪付 and the apps of banks scan
  (二维码支付, 申请二维码（主扫）). A code is valid for a day; UnionPay's page waits a quarter of an hour.
- Payments are booked from UnionPay's notifications, and from asking UnionPay when the customer comes back or while the
  code is shown. Every message of UnionPay is believed only if its certificate is UnionPay's, issued by CFCA for the
  environment, valid now, and its key signed the message.
- Staff pay back all of a payment or parts of it. UnionPay takes a refund at once and tells later whether the money went
  back; only then is it booked. A refund that fails is shown as failed, and can be made again.

## Settings

| Setting             | What to enter                                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------- |
| Merchant number     | The 15 digits of your 商户号.                                                                           |
| Signing key         | The private key of your signing certificate (签名证书), in PEM without a password.                      |
| Signing certificate | The signing certificate, in PEM.                                                                        |
| Test environment    | Uses `gateway.test.cup.com.cn` with a test merchant number and its signing certificate.                 |
| Codes on computers  | Shows a code on computers instead of UnionPay's page. UnionPay has to open 二维码支付 for the merchant. |

## At UnionPay

1. Once UnionPay has taken you on, its mail (入网通知邮件) tells how to download your signing certificate as a PFX file,
   with the serial number and the code that it needs. For the test environment, UnionPay's SDK has one in `assets`.
2. Take the key and the certificate out of the PFX file, which asks for its password, and paste each into its setting:

   ```sh
   openssl pkcs12 -in sign.pfx -nocerts -nodes | openssl pkey
   openssl pkcs12 -in sign.pfx -clcerts -nokeys | openssl x509
   ```

   An older PFX file may need `-legacy` after `pkcs12`.

3. Nothing is to be set up for notifications: each request names the address, which is
   `<site>/api/gateways/unionpay/notifications`, and wsctl answers `ok` as UnionPay asks.
4. Save the way to pay switched on. wsctl then asks UnionPay about an order that does not exist, which UnionPay answers
   only if it accepts the signature; otherwise the settings are refused with UnionPay's words.
5. Pay one yuan and pay it back before customers use it.

## What it cannot do

- Only yuan, and only for merchants in mainland China. Outside it, UnionPay reaches merchants through acquirers, and
  UnionPay cards are taken through a card provider.
- No kept payment methods and no renewals that are charged by themselves.
- No fees: UnionPay tells them in its daily files, not with a payment.
- UnionPay's middle certificates, which ship with this plugin, end in May 2031. When UnionPay publishes new ones, the
  plugin needs an update; until then its messages are refused, which the module log shows.
- UnionPay publishes no time limit for refunds; it refuses one that is too late, and wsctl shows its words.
