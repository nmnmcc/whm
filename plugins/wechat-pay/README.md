# WeChat Pay

Customers pay invoices with WeChat Pay, through its API v3. The plugin has two payment providers:

- **WeChat Pay** (`wechat-pay`) is for merchants in mainland China, and takes CNY.
- **WeChat Pay outside mainland China** (`wechat-pay-global`) is for merchants elsewhere, directly or as sub-merchants of an
  institution. It takes the one currency in which the merchant ID prices; WeChat Pay converts it for the payer.

## How customers pay

- On a computer, the page shows a code, which the customer scans with WeChat. It holds for two hours.
- On a telephone, the browser goes on to WeChat and comes back to the invoice, if the merchant may take H5 payments
  (MWEB outside mainland China). Otherwise the page shows the code, to be scanned with another device.
- Inside WeChat's own browser, neither works: the page tells the customer to open it in the telephone's browser.

A payment is booked when WeChat Pay notifies it, or when the customer comes back and WeChat Pay is asked. Each new checkout
of an invoice closes the trades of the earlier ones; a trade that was paid all the same is booked once.

## Settings

Both providers ask for the AppID, the merchant ID, the serial number and the private key (`apiclient_key.pem`) of the API
certificate, the APIv3 key of 32 characters, and whether H5 payment is approved.

In mainland China, also the WeChat Pay public key (`pub_key.pem`) and its ID (`PUB_KEY_ID_…`). The key may be pasted as it
is. Without them, answers and notifications are verified with the platform certificates, which are fetched with the API
and kept.

Outside mainland China, also the sub-merchant ID (only through an institution; everything else is then the institution's),
the pricing currency, such as HKD, and the merchant category code of four digits that WeChat Pay assigned. Answers and
notifications are verified with the platform certificates.

**Try** asks for a trade that does not exist, which tells whether the keys are right.

## At WeChat Pay

On the merchant platform at pay.weixin.qq.com:

1. Bind the AppID to the merchant ID: 产品中心 › AppID账号管理.
2. Apply for the API certificate and set the APIv3 key: 账户中心 › API安全, or Account Settings › API Security.
3. In mainland China, apply for the WeChat Pay public key there too, and download it.
4. For telephones, apply for H5 payment and add the domain of the site: 产品中心 › H5支付 and 产品中心 › 开发配置 › H5支付,
   or Account Setting › Products Application › H5 Payment. In mainland China, the domain needs an ICP filing.

Notifications come to `<site>/api/gateways/wechat-pay/notifications` and `<site>/api/gateways/wechat-pay-global/notifications`.
The address goes with every order, so nothing is set up for it at WeChat Pay, but the site must be reached over HTTPS.

## What it cannot do

- Pay inside WeChat (JSAPI), in a mini program, or in an app.
- Keep a way to pay for later payments.
- Refund more than a year after the payment, or more than 50 times for one payment. In mainland China, two refunds of one
  payment are a minute apart at least.
- Close a trade outside mainland China in its first five minutes. The trade stays open; if it is paid, it is booked.
- Refunds outside mainland China are reported when WeChat Pay notifies how they ended, not when they are asked for.
