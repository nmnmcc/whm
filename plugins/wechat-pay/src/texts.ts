/**
 * What the plugin says, in every language of wsctl. The merchant platform of
 * mainland China speaks Chinese alone, so its menus are named as it names
 * them; that of WeChat Pay outside mainland China is named in English.
 */
import { Plugin } from "@nmnmcc/wsctl/plugin";

export const texts = Plugin.texts({
  en: {
    about: "Merchants in mainland China and outside it",
    gateways: {
      "wechat-pay": {
        label: "WeChat Pay",
        about: "Merchants in mainland China, CNY",
        pay: "Pay with WeChat Pay",
        settings: {
          appId: {
            label: "AppID",
            hint: "产品中心 › AppID账号管理",
          },
          merchantId: { label: "Merchant ID" },
          certificateSerial: {
            label: "Serial number of the API certificate",
            hint: "账户中心 › API安全 › 商户API证书",
          },
          privateKey: {
            label: "Private key of the API certificate",
            hint: "apiclient_key.pem",
          },
          apiV3Key: {
            label: "APIv3 key",
            hint: "账户中心 › API安全 › APIv3密钥",
          },
          publicKeyId: {
            label: "ID of the WeChat Pay public key",
            hint: "PUB_KEY_ID_…",
          },
          publicKey: {
            label: "WeChat Pay public key",
            hint: "pub_key.pem",
          },
          h5: {
            label: "H5 payment approved",
            hint: "产品中心 › H5支付",
          },
        },
      },
      "wechat-pay-global": {
        label: "WeChat Pay outside mainland China",
        about: "Merchants outside mainland China, pricing currency of the merchant ID",
        pay: "Pay with WeChat Pay",
        settings: {
          appId: {
            label: "AppID",
          },
          merchantId: { label: "Merchant ID" },
          subMerchantId: {
            label: "Sub-merchant ID",
            hint: "Only through an institution",
          },
          certificateSerial: {
            label: "Serial number of the API certificate",
            hint: "Account Settings › API Security › API Certificate",
          },
          privateKey: {
            label: "Private key of the API certificate",
            hint: "apiclient_key.pem",
          },
          apiV3Key: {
            label: "APIv3 key",
            hint: "Account Settings › API Security › Set APIv3 Secret",
          },
          currency: {
            label: "Pricing currency",
            hint: "Of the merchant ID",
          },
          merchantCategoryCode: {
            label: "Merchant category code",
            hint: "4 digits",
          },
          h5: {
            label: "H5 payment approved",
            hint: "Products Application › H5 Payment",
          },
        },
      },
    },
    customers: {
      scan: "Scan the code with WeChat.",
      elsewhere:
        "Scan the code with WeChat on another device, or open this page on a computer and scan it with your telephone.",
      inWeChat:
        "To pay with WeChat Pay, open this page in the browser of your telephone: tap ··· at the top right and choose to open it in the browser.",
    },
  },
  "zh-Hans": {
    about: "中国内地及境外商户",
    gateways: {
      "wechat-pay": {
        label: "微信支付",
        about: "中国内地商户，人民币（CNY）",
        pay: "使用微信支付付款",
        settings: {
          appId: { label: "AppID" },
          merchantId: { label: "商户号" },
          certificateSerial: {
            label: "商户 API 证书序列号",
          },
          privateKey: { label: "商户 API 证书私钥" },
          apiV3Key: { label: "APIv3 密钥" },
          publicKeyId: {
            label: "微信支付公钥 ID",
          },
          publicKey: { label: "微信支付公钥" },
          h5: {
            label: "已开通 H5 支付",
          },
        },
      },
      "wechat-pay-global": {
        label: "微信支付（中国内地以外）",
        about: "中国内地以外的商户，商户号的标价货币",
        pay: "使用微信支付付款",
        settings: {
          appId: { label: "AppID" },
          merchantId: { label: "商户号" },
          subMerchantId: {
            label: "子商户号",
            hint: "仅限通过机构接入",
          },
          certificateSerial: {
            label: "商户 API 证书序列号",
          },
          privateKey: { label: "商户 API 证书私钥" },
          apiV3Key: {
            label: "APIv3 密钥",
          },
          currency: {
            label: "标价货币",
            hint: "商户号的定价币种",
          },
          merchantCategoryCode: { label: "商户类别码（MCC）", hint: "4 位数字" },
          h5: {
            label: "已开通 H5 支付",
          },
        },
      },
    },
    customers: {
      scan: "请用微信扫码付款。",
      elsewhere: "请用另一台设备上的微信扫码，或在电脑上打开本页面，再用手机扫码。",
      inWeChat: "如需使用微信支付付款，请在手机浏览器中打开本页面：点击右上角的“···”，选择在浏览器中打开。",
    },
  },
  "zh-Hant": {
    about: "中國內地及境外商戶",
    gateways: {
      "wechat-pay": {
        label: "微信支付",
        about: "中國內地商戶，人民幣（CNY）",
        pay: "使用微信支付付款",
        settings: {
          appId: { label: "AppID" },
          merchantId: { label: "商戶號" },
          certificateSerial: {
            label: "商戶 API 證書序號",
          },
          privateKey: { label: "商戶 API 證書私鑰" },
          apiV3Key: { label: "APIv3 金鑰" },
          publicKeyId: {
            label: "微信支付公鑰 ID",
          },
          publicKey: { label: "微信支付公鑰" },
          h5: {
            label: "已開通 H5 支付",
          },
        },
      },
      "wechat-pay-global": {
        label: "微信支付（中國內地以外）",
        about: "中國內地以外的商戶，商戶號的標價貨幣",
        pay: "使用微信支付付款",
        settings: {
          appId: { label: "AppID" },
          merchantId: { label: "商戶號" },
          subMerchantId: {
            label: "子商戶號",
            hint: "僅限透過機構接入",
          },
          certificateSerial: {
            label: "商戶 API 證書序號",
          },
          privateKey: { label: "商戶 API 證書私鑰" },
          apiV3Key: {
            label: "APIv3 金鑰",
          },
          currency: {
            label: "標價貨幣",
            hint: "商戶號的定價幣別",
          },
          merchantCategoryCode: { label: "商戶類別碼（MCC）", hint: "4 位數字" },
          h5: {
            label: "已開通 H5 支付",
          },
        },
      },
    },
    customers: {
      scan: "請用微信掃碼付款。",
      elsewhere: "請用另一部裝置上的微信掃碼，或在電腦上開啟本頁面，再用手機掃碼。",
      inWeChat: "如需使用微信支付付款，請在手機瀏覽器中開啟本頁面：點按右上角的「···」，選擇在瀏覽器中開啟。",
    },
  },
  ja: {
    about: "中国本土と本土以外の加盟店",
    gateways: {
      "wechat-pay": {
        label: "WeChat Pay（ウィーチャットペイ）",
        about: "中国本土の加盟店、人民元（CNY）",
        pay: "WeChat Pay（ウィーチャットペイ）で支払う",
        settings: {
          appId: {
            label: "AppID",
          },
          merchantId: { label: "加盟店 ID" },
          certificateSerial: {
            label: "API 証明書のシリアル番号",
          },
          privateKey: {
            label: "API 証明書の秘密鍵",
          },
          apiV3Key: { label: "APIv3 キー" },
          publicKeyId: {
            label: "WeChat Pay 公開鍵の ID",
          },
          publicKey: {
            label: "WeChat Pay 公開鍵",
          },
          h5: {
            label: "H5 決済が承認済み",
          },
        },
      },
      "wechat-pay-global": {
        label: "WeChat Pay（ウィーチャットペイ）中国本土以外",
        about: "中国本土以外の加盟店、加盟店 ID の価格設定通貨",
        pay: "WeChat Pay（ウィーチャットペイ）で支払う",
        settings: {
          appId: {
            label: "AppID",
          },
          merchantId: { label: "加盟店 ID" },
          subMerchantId: {
            label: "サブ加盟店 ID",
            hint: "機関経由の場合のみ",
          },
          certificateSerial: {
            label: "API 証明書のシリアル番号",
          },
          privateKey: {
            label: "API 証明書の秘密鍵",
          },
          apiV3Key: {
            label: "APIv3 キー",
          },
          currency: {
            label: "価格設定通貨",
            hint: "加盟店 ID の通貨",
          },
          merchantCategoryCode: {
            label: "加盟店業種コード（MCC）",
            hint: "4 桁",
          },
          h5: {
            label: "H5 決済が承認済み",
          },
        },
      },
    },
    customers: {
      scan: "WeChat でコードを読み取ってください。",
      elsewhere:
        "別の端末の WeChat でコードを読み取るか、このページをパソコンで開いて、お使いのスマートフォンで読み取ってください。",
      inWeChat:
        "WeChat Pay（ウィーチャットペイ）で支払うには、このページをスマートフォンのブラウザで開いてください。右上の「···」をタップし、ブラウザで開くを選びます。",
    },
  },
  de: {
    about: "Unternehmen in Festlandchina und außerhalb",
    gateways: {
      "wechat-pay": {
        label: "WeChat Pay",
        about: "Unternehmen in Festlandchina, CNY",
        pay: "Mit WeChat Pay bezahlen",
        settings: {
          appId: {
            label: "AppID",
          },
          merchantId: { label: "Merchant ID" },
          certificateSerial: {
            label: "Seriennummer des API-Zertifikats",
          },
          privateKey: {
            label: "Privater Schlüssel des API-Zertifikats",
          },
          apiV3Key: {
            label: "APIv3-Schlüssel",
          },
          publicKeyId: {
            label: "ID des öffentlichen Schlüssels von WeChat Pay",
          },
          publicKey: {
            label: "Öffentlicher Schlüssel von WeChat Pay",
          },
          h5: {
            label: "H5-Zahlung freigeschaltet",
          },
        },
      },
      "wechat-pay-global": {
        label: "WeChat Pay außerhalb Festlandchinas",
        about: "Unternehmen außerhalb Festlandchinas, Preiswährung der Händler-ID",
        pay: "Mit WeChat Pay bezahlen",
        settings: {
          appId: {
            label: "AppID",
          },
          merchantId: { label: "Merchant ID" },
          subMerchantId: {
            label: "Sub-Merchant-ID",
            hint: "Nur über ein Institut",
          },
          certificateSerial: {
            label: "Seriennummer des API-Zertifikats",
          },
          privateKey: {
            label: "Privater Schlüssel des API-Zertifikats",
          },
          apiV3Key: {
            label: "APIv3-Schlüssel",
          },
          currency: {
            label: "Preiswährung",
            hint: "Die der Händler-ID",
          },
          merchantCategoryCode: {
            label: "Branchencode (MCC)",
            hint: "4 Ziffern",
          },
          h5: {
            label: "H5-Zahlung freigeschaltet",
          },
        },
      },
    },
    customers: {
      scan: "Scannen Sie den Code mit WeChat.",
      elsewhere:
        "Scannen Sie den Code mit WeChat auf einem anderen Gerät, oder öffnen Sie diese Seite auf einem Computer und scannen Sie ihn mit Ihrem Telefon.",
      inWeChat:
        "Um mit WeChat Pay zu bezahlen, öffnen Sie diese Seite im Browser Ihres Telefons: Tippen Sie oben rechts auf ··· und wählen Sie, sie im Browser zu öffnen.",
    },
  },
  fr: {
    about: "Commerçants de Chine continentale et d’ailleurs",
    gateways: {
      "wechat-pay": {
        label: "WeChat Pay",
        about: "Commerçants de Chine continentale, CNY",
        pay: "Payer avec WeChat Pay",
        settings: {
          appId: {
            label: "AppID",
          },
          merchantId: { label: "Merchant ID" },
          certificateSerial: {
            label: "Numéro de série du certificat API",
          },
          privateKey: {
            label: "Clé privée du certificat API",
          },
          apiV3Key: { label: "Clé APIv3" },
          publicKeyId: {
            label: "ID de la clé publique WeChat Pay",
          },
          publicKey: {
            label: "Clé publique WeChat Pay",
          },
          h5: {
            label: "Paiement H5 approuvé",
          },
        },
      },
      "wechat-pay-global": {
        label: "WeChat Pay hors de Chine continentale",
        about: "Commerçants hors de Chine continentale, devise de tarification de l’identifiant marchand",
        pay: "Payer avec WeChat Pay",
        settings: {
          appId: {
            label: "AppID",
          },
          merchantId: { label: "Merchant ID" },
          subMerchantId: {
            label: "ID de sous-marchand",
            hint: "Seulement par une institution",
          },
          certificateSerial: {
            label: "Numéro de série du certificat API",
          },
          privateKey: {
            label: "Clé privée du certificat API",
          },
          apiV3Key: {
            label: "Clé APIv3",
          },
          currency: {
            label: "Devise de tarification",
            hint: "Celle de l’identifiant marchand",
          },
          merchantCategoryCode: {
            label: "Code de catégorie de commerçant (MCC)",
            hint: "4 chiffres",
          },
          h5: {
            label: "Paiement H5 approuvé",
          },
        },
      },
    },
    customers: {
      scan: "Scannez le code avec WeChat.",
      elsewhere:
        "Scannez le code avec WeChat sur un autre appareil, ou ouvrez cette page sur un ordinateur et scannez-le avec votre téléphone.",
      inWeChat:
        "Pour payer avec WeChat Pay, ouvrez cette page dans le navigateur de votre téléphone : touchez ··· en haut à droite et choisissez de l’ouvrir dans le navigateur.",
    },
  },
  "pt-BR": {
    about: "Empresas da China continental e de fora dela",
    gateways: {
      "wechat-pay": {
        label: "WeChat Pay",
        about: "Empresas da China continental, CNY",
        pay: "Pagar com WeChat Pay",
        settings: {
          appId: {
            label: "AppID",
          },
          merchantId: { label: "Merchant ID" },
          certificateSerial: {
            label: "Número de série do certificado de API",
          },
          privateKey: {
            label: "Chave privada do certificado de API",
          },
          apiV3Key: { label: "Chave APIv3" },
          publicKeyId: {
            label: "ID da chave pública do WeChat Pay",
          },
          publicKey: {
            label: "Chave pública do WeChat Pay",
          },
          h5: {
            label: "Pagamento H5 aprovado",
          },
        },
      },
      "wechat-pay-global": {
        label: "WeChat Pay fora da China continental",
        about: "Empresas fora da China continental, moeda de preços do ID do comerciante",
        pay: "Pagar com WeChat Pay",
        settings: {
          appId: {
            label: "AppID",
          },
          merchantId: { label: "Merchant ID" },
          subMerchantId: {
            label: "ID de subcomerciante",
            hint: "Só por uma instituição",
          },
          certificateSerial: {
            label: "Número de série do certificado de API",
          },
          privateKey: {
            label: "Chave privada do certificado de API",
          },
          apiV3Key: {
            label: "Chave APIv3",
          },
          currency: {
            label: "Moeda de precificação",
            hint: "A do ID do comerciante",
          },
          merchantCategoryCode: {
            label: "Código de categoria do comerciante (MCC)",
            hint: "4 dígitos",
          },
          h5: {
            label: "Pagamento H5 aprovado",
          },
        },
      },
    },
    customers: {
      scan: "Leia o código com o WeChat.",
      elsewhere:
        "Leia o código com o WeChat em outro aparelho, ou abra esta página em um computador e leia o código com seu celular.",
      inWeChat:
        "Para pagar com WeChat Pay, abra esta página no navegador do seu celular: toque em ··· no canto superior direito e escolha abri-la no navegador.",
    },
  },
});
