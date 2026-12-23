/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module, scan: string) => ({
  about: module.about,
  gateways: { unionpay: module },
  scan,
});

export const texts = Plugin.texts({
  en: words(
    {
      label: "UnionPay",
      about: "Mainland China, CNY; cards, online banking, 云闪付",
      pay: "Pay with UnionPay",
      settings: {
        merchantNumber: { label: "Merchant number", hint: "15 digits (商户号)" },
        signingKey: {
          label: "Signing key",
          hint: "openssl pkcs12 -in sign.pfx -nocerts -nodes",
        },
        signingCertificate: {
          label: "Signing certificate",
          hint: "openssl pkcs12 -in sign.pfx -clcerts -nokeys",
        },
        sandbox: {
          label: "Test environment",
          hint: "gateway.test.cup.com.cn",
        },
        qrCode: {
          label: "Codes on computers",
          hint: "Requires 二维码支付 at UnionPay",
        },
      },
    },
    "Scan the code with 云闪付, UnionPay’s app, or with the app of your bank.",
  ),
  "zh-Hans": words(
    {
      label: "银联",
      about: "中国大陆，人民币（CNY）；银行卡、网银、云闪付",
      pay: "使用银联付款",
      settings: {
        merchantNumber: { label: "商户号", hint: "15 位商户号" },
        signingKey: {
          label: "签名私钥",
        },
        signingCertificate: {
          label: "签名证书",
        },
        sandbox: {
          label: "测试环境",
        },
        qrCode: {
          label: "电脑上扫码付款",
          hint: "需要在 UnionPay 开通 二维码支付",
        },
      },
    },
    "请使用云闪付或银行 App 扫码付款。",
  ),
  "zh-Hant": words(
    {
      label: "銀聯",
      about: "中國大陸，人民幣（CNY）；銀行卡、網路銀行、雲閃付",
      pay: "使用銀聯付款",
      settings: {
        merchantNumber: { label: "商戶號", hint: "15 位數字（商户号）" },
        signingKey: {
          label: "簽署私密金鑰",
        },
        signingCertificate: {
          label: "簽署憑證",
        },
        sandbox: {
          label: "測試環境",
        },
        qrCode: {
          label: "在電腦上掃碼付款",
          hint: "需要在 UnionPay 開通 二维码支付",
        },
      },
    },
    "請使用雲閃付或銀行 App 掃碼付款。",
  ),
  ja: words(
    {
      label: "銀聯（UnionPay）",
      about: "中国本土、人民元（CNY）。カード、ネットバンキング、云闪付",
      pay: "銀聯（UnionPay）で支払う",
      settings: {
        merchantNumber: {
          label: "加盟店番号",
          hint: "15 桁（商户号）",
        },
        signingKey: {
          label: "署名用秘密鍵",
        },
        signingCertificate: {
          label: "署名用証明書",
        },
        sandbox: {
          label: "テスト環境",
        },
        qrCode: {
          label: "パソコンでのコード決済",
          hint: "UnionPay の 二维码支付 が必要",
        },
      },
    },
    "銀聯（UnionPay）のアプリ「雲閃付」または銀行のアプリで、コードを読み取ってください。",
  ),
  de: words(
    {
      label: "UnionPay",
      about: "Festlandchina, CNY; Karten, Onlinebanking, 云闪付",
      pay: "Mit UnionPay bezahlen",
      settings: {
        merchantNumber: { label: "Händlernummer", hint: "15 Ziffern (商户号)" },
        signingKey: {
          label: "Signaturschlüssel",
        },
        signingCertificate: {
          label: "Signaturzertifikat",
        },
        sandbox: {
          label: "Testumgebung",
        },
        qrCode: {
          label: "Codes am Computer",
          hint: "Setzt 二维码支付 bei UnionPay voraus",
        },
      },
    },
    "Scannen Sie den Code mit 云闪付, der App von UnionPay, oder mit der App Ihrer Bank.",
  ),
  fr: words(
    {
      label: "UnionPay",
      about: "Chine continentale, CNY ; cartes, banque en ligne, 云闪付",
      pay: "Payer avec UnionPay",
      settings: {
        merchantNumber: {
          label: "Numéro de commerçant",
          hint: "15 chiffres (商户号)",
        },
        signingKey: {
          label: "Clé de signature",
        },
        signingCertificate: {
          label: "Certificat de signature",
        },
        sandbox: {
          label: "Environnement de test",
        },
        qrCode: {
          label: "Codes sur ordinateur",
          hint: "Nécessite 二维码支付 chez UnionPay",
        },
      },
    },
    "Scannez le code avec 云闪付, l’application d’UnionPay, ou avec l’application de votre banque.",
  ),
  "pt-BR": words(
    {
      label: "UnionPay",
      about: "China continental, CNY; cartões, internet banking, 云闪付",
      pay: "Pagar com UnionPay",
      settings: {
        merchantNumber: {
          label: "Número de estabelecimento",
          hint: "15 dígitos (商户号)",
        },
        signingKey: {
          label: "Chave de assinatura",
        },
        signingCertificate: {
          label: "Certificado de assinatura",
        },
        sandbox: {
          label: "Ambiente de testes",
        },
        qrCode: {
          label: "Códigos no computador",
          hint: "Requer 二维码支付 no UnionPay",
        },
      },
    },
    "Leia o código com o 云闪付, o aplicativo da UnionPay, ou com o aplicativo do seu banco.",
  ),
});
