/**
 * What the plugin says, in every language of wsctl. The merchant platform of
 * mainland China speaks Chinese alone, so its menus are named as it names
 * them; that of WeChat Pay outside mainland China is named in English.
 */
import { Plugin } from "@nmnmcc/wsctl/plugin";

export const texts = Plugin.texts({
  en: {
    about:
      "WeChat Pay, for merchants in mainland China and outside it. Customers scan a code with WeChat, or go on to WeChat from the browser of their telephone.",
    gateways: {
      "wechat-pay": {
        label: "WeChat Pay",
        about:
          "For merchants in mainland China, in CNY. Customers scan a code with WeChat, or go on to WeChat from their telephone.",
        pay: "Pay with WeChat Pay",
        settings: {
          appId: {
            label: "AppID",
            hint: "An AppID that is bound to the merchant ID, under 产品中心 › AppID账号管理 on the merchant platform.",
          },
          merchantId: { label: "Merchant ID" },
          certificateSerial: {
            label: "Serial number of the API certificate",
            hint: "Under 账户中心 › API安全 › 商户API证书 › 管理证书.",
          },
          privateKey: {
            label: "Private key of the API certificate",
            hint: "The content of the file apiclient_key.pem that was made with the certificate.",
          },
          apiV3Key: {
            label: "APIv3 key",
            hint: "The 32 characters that are set under 账户中心 › API安全 › APIv3密钥.",
          },
          publicKeyId: {
            label: "ID of the WeChat Pay public key",
            hint: "Under 账户中心 › API安全 › 微信支付公钥, beginning with PUB_KEY_ID_. Without a public key, the platform certificates of the merchant ID are used.",
          },
          publicKey: {
            label: "WeChat Pay public key",
            hint: "The content of the file pub_key.pem that is downloaded there.",
          },
          h5: {
            label: "H5 payment approved",
            hint: "Under 产品中心 › H5支付, with the domain of this site added under 产品中心 › 开发配置 › H5支付. Otherwise customers on a telephone scan the code with another device.",
          },
        },
      },
      "wechat-pay-global": {
        label: "WeChat Pay outside mainland China",
        about:
          "For merchants outside mainland China, directly or through an institution, in the pricing currency of the merchant ID. Customers scan a code with WeChat, or go on to WeChat from their telephone.",
        pay: "Pay with WeChat Pay",
        settings: {
          appId: {
            label: "AppID",
            hint: "That of the Official Account that is bound to the merchant ID, or that of the institution.",
          },
          merchantId: { label: "Merchant ID", hint: "That of the institution, for a sub-merchant of one." },
          subMerchantId: {
            label: "Sub-merchant ID",
            hint: "Only through an institution. Its merchant ID, AppID, API certificate and keys are then the ones entered here.",
          },
          certificateSerial: {
            label: "Serial number of the API certificate",
            hint: "Under Account Settings › API Security › API Certificate on the merchant platform.",
          },
          privateKey: {
            label: "Private key of the API certificate",
            hint: "The content of the file apiclient_key.pem that was made with the certificate.",
          },
          apiV3Key: {
            label: "APIv3 key",
            hint: "The 32 characters that are set under Account Settings › API Security › Set APIv3 Secret.",
          },
          currency: {
            label: "Pricing currency",
            hint: "A currency in which the merchant ID prices, such as HKD. What is owed in another currency is converted to it.",
          },
          merchantCategoryCode: {
            label: "Merchant category code",
            hint: "The four digits from the list of WeChat Pay that fit what you sell.",
          },
          h5: {
            label: "H5 payment approved",
            hint: "Under Account Setting › Products Application › H5 Payment, with the domain of this site as authorized domain. Otherwise customers on a telephone scan the code with another device.",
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
    about: "微信支付，适用于中国内地及境外商户。客户用微信扫码付款，或从手机浏览器跳转到微信付款。",
    gateways: {
      "wechat-pay": {
        label: "微信支付",
        about: "适用于中国内地商户，以人民币（CNY）收款。客户用微信扫码付款，或在手机上跳转到微信付款。",
        pay: "使用微信支付付款",
        settings: {
          appId: { label: "AppID", hint: "在商户平台的“产品中心 › AppID账号管理”中与商户号关联的 AppID。" },
          merchantId: { label: "商户号" },
          certificateSerial: {
            label: "商户 API 证书序列号",
            hint: "在“账户中心 › API安全 › 商户API证书 › 管理证书”中。",
          },
          privateKey: { label: "商户 API 证书私钥", hint: "随证书生成的 apiclient_key.pem 文件的内容。" },
          apiV3Key: { label: "APIv3 密钥", hint: "在“账户中心 › API安全 › APIv3密钥”中设置的 32 位字符。" },
          publicKeyId: {
            label: "微信支付公钥 ID",
            hint: "在“账户中心 › API安全 › 微信支付公钥”中，以 PUB_KEY_ID_ 开头。不填写公钥时，使用商户号的平台证书。",
          },
          publicKey: { label: "微信支付公钥", hint: "在同一处下载的 pub_key.pem 文件的内容。" },
          h5: {
            label: "已开通 H5 支付",
            hint: "在“产品中心 › H5支付”中开通，并在“产品中心 › 开发配置 › H5支付”中添加本网站的域名。未开通时，使用手机的客户需用另一台设备扫码。",
          },
        },
      },
      "wechat-pay-global": {
        label: "微信支付（中国内地以外）",
        about:
          "适用于中国内地以外的商户，可直连或通过机构接入，以商户号的标价货币收款。客户用微信扫码付款，或在手机上跳转到微信付款。",
        pay: "使用微信支付付款",
        settings: {
          appId: { label: "AppID", hint: "与商户号绑定的公众号的 AppID，或机构的 AppID。" },
          merchantId: { label: "商户号", hint: "通过机构接入时，填写机构的商户号。" },
          subMerchantId: {
            label: "子商户号",
            hint: "仅在通过机构接入时填写。此时商户号、AppID、API 证书和密钥均填写机构的。",
          },
          certificateSerial: {
            label: "商户 API 证书序列号",
            hint: "在商户平台的 Account Settings › API Security › API Certificate 中。",
          },
          privateKey: { label: "商户 API 证书私钥", hint: "随证书生成的 apiclient_key.pem 文件的内容。" },
          apiV3Key: {
            label: "APIv3 密钥",
            hint: "在 Account Settings › API Security › Set APIv3 Secret 中设置的 32 位字符。",
          },
          currency: {
            label: "标价货币",
            hint: "为商户号配置的标价货币，例如 HKD。以其他货币计价的金额会换算为该货币。",
          },
          merchantCategoryCode: { label: "商户类别码（MCC）", hint: "微信支付列表中与您所售商品相符的四位数字。" },
          h5: {
            label: "已开通 H5 支付",
            hint: "在 Account Setting › Products Application › H5 Payment 中开通，并将本网站的域名设为授权域名。未开通时，使用手机的客户需用另一台设备扫码。",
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
    about: "微信支付，適用於中國內地及境外商戶。客戶用微信掃碼付款，或從手機瀏覽器跳轉到微信付款。",
    gateways: {
      "wechat-pay": {
        label: "微信支付",
        about: "適用於中國內地商戶，以人民幣（CNY）收款。客戶用微信掃碼付款，或在手機上跳轉到微信付款。",
        pay: "使用微信支付付款",
        settings: {
          appId: { label: "AppID", hint: "在商戶平台「产品中心 › AppID账号管理」中與商戶號關聯的 AppID。" },
          merchantId: { label: "商戶號" },
          certificateSerial: {
            label: "商戶 API 證書序號",
            hint: "在「账户中心 › API安全 › 商户API证书 › 管理证书」中。",
          },
          privateKey: { label: "商戶 API 證書私鑰", hint: "隨證書產生的 apiclient_key.pem 檔案內容。" },
          apiV3Key: { label: "APIv3 金鑰", hint: "在「账户中心 › API安全 › APIv3密钥」中設定的 32 個字元。" },
          publicKeyId: {
            label: "微信支付公鑰 ID",
            hint: "在「账户中心 › API安全 › 微信支付公钥」中，以 PUB_KEY_ID_ 開頭。未填寫公鑰時，使用商戶號的平台證書。",
          },
          publicKey: { label: "微信支付公鑰", hint: "在同一處下載的 pub_key.pem 檔案內容。" },
          h5: {
            label: "已開通 H5 支付",
            hint: "在「产品中心 › H5支付」中開通，並在「产品中心 › 开发配置 › H5支付」中加入本網站的網域。未開通時，使用手機的客戶需用另一部裝置掃碼。",
          },
        },
      },
      "wechat-pay-global": {
        label: "微信支付（中國內地以外）",
        about:
          "適用於中國內地以外的商戶，可直接或透過機構接入，以商戶號的標價貨幣收款。客戶用微信掃碼付款，或在手機上跳轉到微信付款。",
        pay: "使用微信支付付款",
        settings: {
          appId: { label: "AppID", hint: "與商戶號綁定的公眾號 AppID，或機構的 AppID。" },
          merchantId: { label: "商戶號", hint: "透過機構接入時，填寫機構的商戶號。" },
          subMerchantId: {
            label: "子商戶號",
            hint: "僅在透過機構接入時填寫。此時商戶號、AppID、API 證書和金鑰均填寫機構的。",
          },
          certificateSerial: {
            label: "商戶 API 證書序號",
            hint: "在商戶平台「Account Settings › API Security › API Certificate」中。",
          },
          privateKey: { label: "商戶 API 證書私鑰", hint: "隨證書產生的 apiclient_key.pem 檔案內容。" },
          apiV3Key: {
            label: "APIv3 金鑰",
            hint: "在「Account Settings › API Security › Set APIv3 Secret」中設定的 32 個字元。",
          },
          currency: {
            label: "標價貨幣",
            hint: "為商戶號設定的標價貨幣，例如 HKD。以其他貨幣計價的金額會換算為此貨幣。",
          },
          merchantCategoryCode: { label: "商戶類別碼（MCC）", hint: "微信支付清單中與您所售商品相符的四位數字。" },
          h5: {
            label: "已開通 H5 支付",
            hint: "在「Account Setting › Products Application › H5 Payment」中開通，並將本網站的網域設為授權網域。未開通時，使用手機的客戶需用另一部裝置掃碼。",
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
    about:
      "中国本土と本土以外の加盟店向けの WeChat Pay（ウィーチャットペイ）です。顧客は WeChat でコードを読み取るか、スマートフォンのブラウザから WeChat に移って支払います。",
    gateways: {
      "wechat-pay": {
        label: "WeChat Pay（ウィーチャットペイ）",
        about:
          "中国本土の加盟店向けで、人民元（CNY）で受け取ります。顧客は WeChat でコードを読み取るか、スマートフォンから WeChat に移って支払います。",
        pay: "WeChat Pay（ウィーチャットペイ）で支払う",
        settings: {
          appId: {
            label: "AppID",
            hint: "加盟店プラットフォームの「产品中心 › AppID账号管理」で加盟店 ID に関連付けられた AppID です。",
          },
          merchantId: { label: "加盟店 ID" },
          certificateSerial: {
            label: "API 証明書のシリアル番号",
            hint: "「账户中心 › API安全 › 商户API证书 › 管理证书」にあります。",
          },
          privateKey: {
            label: "API 証明書の秘密鍵",
            hint: "証明書と一緒に作成したファイル apiclient_key.pem の内容です。",
          },
          apiV3Key: { label: "APIv3 キー", hint: "「账户中心 › API安全 › APIv3密钥」で設定した 32 文字です。" },
          publicKeyId: {
            label: "WeChat Pay 公開鍵の ID",
            hint: "「账户中心 › API安全 › 微信支付公钥」にあり、PUB_KEY_ID_ で始まります。公開鍵がない場合は、加盟店 ID のプラットフォーム証明書を使います。",
          },
          publicKey: {
            label: "WeChat Pay 公開鍵",
            hint: "同じ場所でダウンロードするファイル pub_key.pem の内容です。",
          },
          h5: {
            label: "H5 決済が承認済み",
            hint: "「产品中心 › H5支付」で承認され、このサイトのドメインを「产品中心 › 开发配置 › H5支付」に追加してある場合にオンにします。オフの場合、スマートフォンの顧客は別の端末でコードを読み取ります。",
          },
        },
      },
      "wechat-pay-global": {
        label: "WeChat Pay（ウィーチャットペイ）中国本土以外",
        about:
          "中国本土以外の加盟店向けで、直接または機関を通じて、加盟店 ID の価格設定通貨で受け取ります。顧客は WeChat でコードを読み取るか、スマートフォンから WeChat に移って支払います。",
        pay: "WeChat Pay（ウィーチャットペイ）で支払う",
        settings: {
          appId: {
            label: "AppID",
            hint: "加盟店 ID に関連付けられた公式アカウント（Official Account）のもの、または機関のものです。",
          },
          merchantId: { label: "加盟店 ID", hint: "機関を通じる場合は、機関のものです。" },
          subMerchantId: {
            label: "サブ加盟店 ID",
            hint: "機関を通じる場合だけ入力します。その場合、加盟店 ID、AppID、API 証明書とキーは機関のものを入力します。",
          },
          certificateSerial: {
            label: "API 証明書のシリアル番号",
            hint: "加盟店プラットフォームの「Account Settings › API Security › API Certificate」にあります。",
          },
          privateKey: {
            label: "API 証明書の秘密鍵",
            hint: "証明書と一緒に作成したファイル apiclient_key.pem の内容です。",
          },
          apiV3Key: {
            label: "APIv3 キー",
            hint: "「Account Settings › API Security › Set APIv3 Secret」で設定した 32 文字です。",
          },
          currency: {
            label: "価格設定通貨",
            hint: "加盟店 ID に設定された価格設定通貨（HKD など）です。ほかの通貨での請求額は、この通貨に換算されます。",
          },
          merchantCategoryCode: {
            label: "加盟店業種コード（MCC）",
            hint: "WeChat Pay の一覧から、販売するものに合う 4 桁の数字です。",
          },
          h5: {
            label: "H5 決済が承認済み",
            hint: "「Account Setting › Products Application › H5 Payment」で承認され、このサイトのドメインが承認済みドメインになっている場合にオンにします。オフの場合、スマートフォンの顧客は別の端末でコードを読み取ります。",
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
    about:
      "WeChat Pay für Unternehmen in Festlandchina und außerhalb davon. Ihre Kundschaft scannt einen Code mit WeChat oder wechselt im Browser ihres Telefons zu WeChat.",
    gateways: {
      "wechat-pay": {
        label: "WeChat Pay",
        about:
          "Für Unternehmen in Festlandchina, in CNY. Ihre Kundschaft scannt einen Code mit WeChat oder wechselt auf dem Telefon zu WeChat.",
        pay: "Mit WeChat Pay bezahlen",
        settings: {
          appId: {
            label: "AppID",
            hint: "Eine AppID, die mit der Merchant ID verknüpft ist, auf der Merchant Platform unter 产品中心 › AppID账号管理.",
          },
          merchantId: { label: "Merchant ID" },
          certificateSerial: {
            label: "Seriennummer des API-Zertifikats",
            hint: "Unter 账户中心 › API安全 › 商户API证书 › 管理证书.",
          },
          privateKey: {
            label: "Privater Schlüssel des API-Zertifikats",
            hint: "Der Inhalt der Datei apiclient_key.pem, die mit dem Zertifikat erstellt wurde.",
          },
          apiV3Key: {
            label: "APIv3-Schlüssel",
            hint: "Die 32 Zeichen, die unter 账户中心 › API安全 › APIv3密钥 festgelegt sind.",
          },
          publicKeyId: {
            label: "ID des öffentlichen Schlüssels von WeChat Pay",
            hint: "Unter 账户中心 › API安全 › 微信支付公钥, beginnt mit PUB_KEY_ID_. Ohne öffentlichen Schlüssel werden die Plattformzertifikate der Merchant ID verwendet.",
          },
          publicKey: {
            label: "Öffentlicher Schlüssel von WeChat Pay",
            hint: "Der Inhalt der Datei pub_key.pem, die dort heruntergeladen wird.",
          },
          h5: {
            label: "H5-Zahlung freigeschaltet",
            hint: "Unter 产品中心 › H5支付, mit der Domain dieser Website unter 产品中心 › 开发配置 › H5支付. Sonst scannt Ihre Kundschaft auf dem Telefon den Code mit einem anderen Gerät.",
          },
        },
      },
      "wechat-pay-global": {
        label: "WeChat Pay außerhalb Festlandchinas",
        about:
          "Für Unternehmen außerhalb Festlandchinas, direkt oder über eine Institution, in der Preiswährung der Merchant ID. Ihre Kundschaft scannt einen Code mit WeChat oder wechselt auf dem Telefon zu WeChat.",
        pay: "Mit WeChat Pay bezahlen",
        settings: {
          appId: {
            label: "AppID",
            hint: "Die des Official Account, das mit der Merchant ID verknüpft ist, oder die der Institution.",
          },
          merchantId: { label: "Merchant ID", hint: "Bei einem Sub-Merchant die der Institution." },
          subMerchantId: {
            label: "Sub-Merchant-ID",
            hint: "Nur über eine Institution. Deren Merchant ID, AppID, API-Zertifikat und Schlüssel sind dann die hier eingetragenen.",
          },
          certificateSerial: {
            label: "Seriennummer des API-Zertifikats",
            hint: "Auf der Merchant Platform unter Account Settings › API Security › API Certificate.",
          },
          privateKey: {
            label: "Privater Schlüssel des API-Zertifikats",
            hint: "Der Inhalt der Datei apiclient_key.pem, die mit dem Zertifikat erstellt wurde.",
          },
          apiV3Key: {
            label: "APIv3-Schlüssel",
            hint: "Die 32 Zeichen, die unter Account Settings › API Security › Set APIv3 Secret festgelegt sind.",
          },
          currency: {
            label: "Preiswährung",
            hint: "Eine Währung, in der die Merchant ID Preise angibt, etwa HKD. Beträge in anderen Währungen werden in sie umgerechnet.",
          },
          merchantCategoryCode: {
            label: "Branchencode (MCC)",
            hint: "Die vier Ziffern aus der Liste von WeChat Pay, die zu Ihrem Angebot passen.",
          },
          h5: {
            label: "H5-Zahlung freigeschaltet",
            hint: "Unter Account Setting › Products Application › H5 Payment, mit der Domain dieser Website als autorisierter Domain. Sonst scannt Ihre Kundschaft auf dem Telefon den Code mit einem anderen Gerät.",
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
    about:
      "WeChat Pay, pour les marchands en Chine continentale et ailleurs. Vos clients scannent un code avec WeChat, ou passent à WeChat depuis le navigateur de leur téléphone.",
    gateways: {
      "wechat-pay": {
        label: "WeChat Pay",
        about:
          "Pour les marchands en Chine continentale, en CNY. Vos clients scannent un code avec WeChat, ou passent à WeChat depuis leur téléphone.",
        pay: "Payer avec WeChat Pay",
        settings: {
          appId: {
            label: "AppID",
            hint: "Un AppID lié au Merchant ID, sous 产品中心 › AppID账号管理 sur la Merchant Platform.",
          },
          merchantId: { label: "Merchant ID" },
          certificateSerial: {
            label: "Numéro de série du certificat API",
            hint: "Sous 账户中心 › API安全 › 商户API证书 › 管理证书.",
          },
          privateKey: {
            label: "Clé privée du certificat API",
            hint: "Le contenu du fichier apiclient_key.pem créé avec le certificat.",
          },
          apiV3Key: { label: "Clé APIv3", hint: "Les 32 caractères définis sous 账户中心 › API安全 › APIv3密钥." },
          publicKeyId: {
            label: "ID de la clé publique WeChat Pay",
            hint: "Sous 账户中心 › API安全 › 微信支付公钥, commençant par PUB_KEY_ID_. Sans clé publique, les certificats de plateforme du Merchant ID sont utilisés.",
          },
          publicKey: {
            label: "Clé publique WeChat Pay",
            hint: "Le contenu du fichier pub_key.pem téléchargé au même endroit.",
          },
          h5: {
            label: "Paiement H5 approuvé",
            hint: "Sous 产品中心 › H5支付, avec le domaine de ce site ajouté sous 产品中心 › 开发配置 › H5支付. Sinon, les clients sur téléphone scannent le code avec un autre appareil.",
          },
        },
      },
      "wechat-pay-global": {
        label: "WeChat Pay hors de Chine continentale",
        about:
          "Pour les marchands hors de Chine continentale, directement ou par une institution, dans la devise de tarification du Merchant ID. Vos clients scannent un code avec WeChat, ou passent à WeChat depuis leur téléphone.",
        pay: "Payer avec WeChat Pay",
        settings: {
          appId: {
            label: "AppID",
            hint: "Celui de l’Official Account lié au Merchant ID, ou celui de l’institution.",
          },
          merchantId: { label: "Merchant ID", hint: "Celui de l’institution, pour un sous-marchand de celle-ci." },
          subMerchantId: {
            label: "ID de sous-marchand",
            hint: "Seulement par une institution. Son Merchant ID, son AppID, son certificat API et ses clés sont alors ceux saisis ici.",
          },
          certificateSerial: {
            label: "Numéro de série du certificat API",
            hint: "Sous Account Settings › API Security › API Certificate sur la Merchant Platform.",
          },
          privateKey: {
            label: "Clé privée du certificat API",
            hint: "Le contenu du fichier apiclient_key.pem créé avec le certificat.",
          },
          apiV3Key: {
            label: "Clé APIv3",
            hint: "Les 32 caractères définis sous Account Settings › API Security › Set APIv3 Secret.",
          },
          currency: {
            label: "Devise de tarification",
            hint: "Une devise dans laquelle le Merchant ID fixe ses prix, comme HKD. Ce qui est dû dans une autre devise y est converti.",
          },
          merchantCategoryCode: {
            label: "Code de catégorie de commerçant (MCC)",
            hint: "Les quatre chiffres de la liste de WeChat Pay qui correspondent à ce que vous vendez.",
          },
          h5: {
            label: "Paiement H5 approuvé",
            hint: "Sous Account Setting › Products Application › H5 Payment, avec le domaine de ce site comme domaine autorisé. Sinon, les clients sur téléphone scannent le code avec un autre appareil.",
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
    about:
      "WeChat Pay para comerciantes na China continental e fora dela. Seus clientes leem um código com o WeChat ou passam para o WeChat no navegador do celular.",
    gateways: {
      "wechat-pay": {
        label: "WeChat Pay",
        about:
          "Para comerciantes na China continental, em CNY. Seus clientes leem um código com o WeChat ou passam para o WeChat no celular.",
        pay: "Pagar com WeChat Pay",
        settings: {
          appId: {
            label: "AppID",
            hint: "Um AppID vinculado ao Merchant ID, em 产品中心 › AppID账号管理 na Merchant Platform.",
          },
          merchantId: { label: "Merchant ID" },
          certificateSerial: {
            label: "Número de série do certificado de API",
            hint: "Em 账户中心 › API安全 › 商户API证书 › 管理证书.",
          },
          privateKey: {
            label: "Chave privada do certificado de API",
            hint: "O conteúdo do arquivo apiclient_key.pem criado com o certificado.",
          },
          apiV3Key: { label: "Chave APIv3", hint: "Os 32 caracteres definidos em 账户中心 › API安全 › APIv3密钥." },
          publicKeyId: {
            label: "ID da chave pública do WeChat Pay",
            hint: "Em 账户中心 › API安全 › 微信支付公钥, começando com PUB_KEY_ID_. Sem chave pública, são usados os certificados de plataforma do Merchant ID.",
          },
          publicKey: {
            label: "Chave pública do WeChat Pay",
            hint: "O conteúdo do arquivo pub_key.pem baixado no mesmo lugar.",
          },
          h5: {
            label: "Pagamento H5 aprovado",
            hint: "Em 产品中心 › H5支付, com o domínio deste site adicionado em 产品中心 › 开发配置 › H5支付. Caso contrário, clientes no celular leem o código com outro aparelho.",
          },
        },
      },
      "wechat-pay-global": {
        label: "WeChat Pay fora da China continental",
        about:
          "Para comerciantes fora da China continental, diretamente ou por meio de uma instituição, na moeda de precificação do Merchant ID. Seus clientes leem um código com o WeChat ou passam para o WeChat no celular.",
        pay: "Pagar com WeChat Pay",
        settings: {
          appId: {
            label: "AppID",
            hint: "O da Official Account vinculada ao Merchant ID, ou o da instituição.",
          },
          merchantId: { label: "Merchant ID", hint: "O da instituição, para um subcomerciante dela." },
          subMerchantId: {
            label: "ID de subcomerciante",
            hint: "Só por meio de uma instituição. O Merchant ID, o AppID, o certificado de API e as chaves dela são então os informados aqui.",
          },
          certificateSerial: {
            label: "Número de série do certificado de API",
            hint: "Em Account Settings › API Security › API Certificate na Merchant Platform.",
          },
          privateKey: {
            label: "Chave privada do certificado de API",
            hint: "O conteúdo do arquivo apiclient_key.pem criado com o certificado.",
          },
          apiV3Key: {
            label: "Chave APIv3",
            hint: "Os 32 caracteres definidos em Account Settings › API Security › Set APIv3 Secret.",
          },
          currency: {
            label: "Moeda de precificação",
            hint: "Uma moeda em que o Merchant ID define preços, como HKD. O que é devido em outra moeda é convertido para ela.",
          },
          merchantCategoryCode: {
            label: "Código de categoria do comerciante (MCC)",
            hint: "Os quatro dígitos da lista do WeChat Pay que correspondem ao que você vende.",
          },
          h5: {
            label: "Pagamento H5 aprovado",
            hint: "Em Account Setting › Products Application › H5 Payment, com o domínio deste site como domínio autorizado. Caso contrário, clientes no celular leem o código com outro aparelho.",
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
