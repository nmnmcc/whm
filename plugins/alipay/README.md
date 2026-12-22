# Alipay for wsctl

Customers in mainland China pay invoices in yuan through Alipay (支付宝), with version 2 of the API of the Alipay Open
Platform (支付宝开放平台). On a computer they go to Alipay's page for computers (电脑网站支付), which shows Alipay's code
and its sign-in; on a telephone to its page for telephones (手机网站支付), which opens Alipay's app. Staff pay back part
or all of a payment from wsctl.

Each checkout is a trade of its own. A new checkout of the same invoice closes the trades before it, and a payment of any
of them is still booked, once. wsctl believes a payment only when Alipay's signature on the notification is right or when
Alipay itself answers that the trade is paid, and only for a trade of wsctl, with the amount that it asked.

## Settings

- **App ID**: the APPID under the name of the app in the Alipay Open Platform.
- **App private key**: made by Alipay's key tool together with the app public key, in PKCS #8 or PKCS #1, with or
  without the lines of PEM.
- **Alipay public key**: shown under 开发设置 › 接口加签方式（密钥/证书） once the app public key is set there.
- **Partner ID (PID)**: the ID of the Alipay account, 16 digits that begin with 2088. Notifications for another account
  are refused.
- **Test environment**: uses Alipay's sandbox, at `openapi-sandbox.dl.alipaydev.com`, with an app ID and keys of its own.

## At Alipay

1. Sign the products 电脑网站支付 and 手机网站支付 for the account.
2. Create a web app (网页/移动应用), add both products to it, and under 开发设置 › 接口加签方式（密钥/证书） choose keys
   (密钥), not certificates. Upload the app public key and copy Alipay's public key.
3. Nothing needs to be entered for notifications: each payment names its address, which is
   `<site>/api/gateways/alipay/notifications`.

The test button of the settings asks Alipay for a trade that does not exist. Its answer, signed, proves both keys; a
wrong key is named.

## What it cannot do

- Only yuan. Invoices in another currency are converted by wsctl, as the settings of the way of payment say.
- It keeps no Alipay accounts for renewals: customers pay each invoice on Alipay's page.
- Refunds come only from wsctl. A refund that Alipay does not confirm at once is not booked; trying it again from wsctl
  repeats it with the same request number, which Alipay pays out only once.
- Fees are not booked with payments; Alipay tells them in its bills, not with a payment.
- Certificates (公钥证书模式) are not supported; an app uses either keys or certificates.
