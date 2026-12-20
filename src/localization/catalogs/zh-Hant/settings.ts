import type { Messages } from "../../Messages.ts";

export const settings: Messages["settings"] = {
  section: {
    company: "公司",
    invoices: "帳單",
    services: "訂單與服務",
    taxes: "稅項",
    accounts: "帳戶",
    security: "登入與安全",
    affiliates: "推廣計畫",
    support: "支援",
    mails: "郵件",
    automation: "自動化",
  },
  setting: {
    companyName: { label: "公司名稱", help: "顯示於帳單、電子郵件及每個頁面的頂部。" },
    companyEmail: { label: "公司電子郵件地址", help: "接收客戶的回覆，以及沒有其他人會收到的員工通知。" },
    companyAddress: { label: "公司地址", help: "依您輸入的分行顯示於帳單及每封電子郵件的結尾。" },
    companyTaxId: { label: "稅務編號", help: "顯示於帳單上。如沒有，請留空。" },
    companyCountry: { label: "國家或地區", help: "位於該處的地址不寫出國家或地區名稱。" },
    language: { label: "預設語言", help: "用於訪客的語言不受支援時、沒有翻譯的文字，以及紀錄。" },
    footerLinks: { label: "頁面底部的連結", help: "例如法律要求公布的經營者資料。" },
    timeZone: { label: "時區", help: "決定一天何時開始，以及何時到期。" },
    termsUrl: { label: "服務條款", help: "客戶下單時所同意的頁面的網址。" },

    invoicePrefix: { label: "帳單編號字首", help: "其後是連續的編號。" },
    invoiceDaysBefore: { label: "提前開立帳單（天）", help: "在到期日前多少天為續約開立帳單。" },
    remindDaysBefore: { label: "付款提醒（天）", help: "在到期日前多少天提醒客戶支付未付帳單。留空則不提醒。" },
    overdueNoticeDays: {
      label: "逾期通知（天）",
      help: "在到期日後的第幾天發出通知，例如 1、3、7。系統會在這些日子再次從已儲存的付款方式扣款。",
    },
    applyCredit: { label: "使用餘額付款", help: "新帳單會先從客戶的餘額支付，直至餘額用完。" },
    chargeDaysBefore: {
      label: "提前扣款（天）",
      help: "在到期日前多少天從已儲存的付款方式扣款。填 0 則在到期日當天扣款。",
    },
    lateFee: { label: "逾期費用", help: "對逾期帳單只收取一次：按總額的百分比，或以預設貨幣計算的固定金額。" },

    suspendAfter: { label: "暫停服務（天）", help: "在到期日後多少天暫停未付款的服務。留空則不自動暫停。" },
    unsuspendWhenPaid: { label: "付款後恢復服務", help: "因逾期而暫停的服務會在付款後立即恢復。" },
    terminateAfter: {
      label: "刪除服務（天）",
      help: "在到期日後多少天刪除已暫停的服務及其所有資料。天數必須大於暫停服務的天數。留空則不自動刪除。",
    },
    cancelOrdersAfter: {
      label: "取消未付款訂單（天）",
      help: "在帳單到期日後多少天取消未付款的訂單。留空則保留未付款的訂單。",
    },
    restAfter: {
      label: "將客戶標記為未使用（天）",
      help: "沒有執行中的服務、也沒有未結事項的客戶，在最後一次登入多少天後標記為未使用。下單後會恢復正常。留空則由員工決定。",
    },
    creditDowngrades: {
      label: "降級時退回餘額",
      help: "客戶改用較便宜的方案時，已付款的剩餘時間的差額會退回至其餘額。",
    },
    acceptPaidOrders: {
      label: "自動接受已付款的訂單",
      help: "關閉後，每份訂單都由員工接受；設為「接受訂單時」開通的產品會等到那時。",
    },
    cancellation: {
      label: "客戶可以取消服務",
      help: "客戶可以自行申請終止服務，並選擇立即終止，或在已付款的週期結束時終止。",
    },
    panelLinks: {
      label: "服務控制面板中的連結",
      help: "cPanel 會依此順序在每個帳戶中顯示它們，並連結到此處的這些頁面。如果允許讓客戶登入的連結，它們會以帳戶擁有者的身分登入。",
    },

    taxes: { label: "收取稅項", help: "依稅務規則計算。" },
    taxInclusive: { label: "價格含稅", help: "不繳稅的客戶按扣除貴國稅項後的價格付款。關閉後，稅項會另外加到價格上。" },
    taxCompound: { label: "第二種稅按含第一種稅的金額計算", help: "計算第二種稅時，金額中包含第一種稅。" },
    taxPerLine: { label: "按明細逐行捨入稅額", help: "每種稅先按明細逐行捨入，再相加。關閉後，每張帳單只捨入一次。" },
    taxDomains: { label: "對網域徵稅", help: "對網域的註冊、轉入及續約徵稅。" },
    taxLateFees: { label: "對逾期費用徵稅", help: "是否需要徵稅，視乎適用於您的法律。" },
    taxWrittenLines: {
      label: "對手動填寫的明細徵稅",
      help: "您在帳單或報價單上填寫的明細是否預設計稅。每條明細都可以單獨更改。",
    },

    registration: {
      label: "誰可以建立帳戶",
      help: "員工隨時可以為客戶建立帳戶。",
    },
    verifyEmail: { label: "要求驗證電子郵件地址", help: "客戶開啟寄至其電子郵件地址的連結後，才能下單。" },
    requiredFields: {
      label: "客戶必須填寫的項目",
      help: "姓名和電子郵件地址一律必填。稅金依地址計算。",
    },
    lockedFields: {
      label: "客戶不能自行變更的項目",
      help: "尚未填寫的項目仍可由客戶填寫，之後只有員工可以變更。",
    },
    consentBox: {
      label: "註冊時是否詢問接收最新消息與優惠",
      help: "在歐盟等地區，預先勾選不構成同意。",
    },
    consentText: {
      label: "核取方塊旁的文字",
      help: "請說明寄送的內容與頻率。留空則使用 wsctl 的文字。客戶記錄中會保留當時顯示的文字。",
    },
    chooseMails: {
      label: "客戶自行選擇接收哪些郵件",
      help: "帳戶擁有者決定是否接收有關帳單、服務等的郵件。有關網域的郵件必須有人接收。有關密碼和登入的郵件一律寄送。",
    },
    staffSecondStep: {
      label: "要求員工使用兩步驟驗證",
      help: "尚未設定的人（包括您自己）在設定之前無法進行其他操作。API 金鑰不受影響。",
    },
    customerSecondStep: {
      label: "要求客戶使用兩步驟驗證",
      help: "所有在客戶頁面登入的使用者都必須先完成設定，才能進入帳戶。",
    },
    passwordLength: {
      label: "密碼的最少字元數",
      help: "12 至 64 個字元。適用於今後設定的密碼。",
    },
    passwordHistory: {
      label: "不得重複使用的舊密碼數量",
      help: "一律包括目前的密碼，以及在它之前的這麼多個。wsctl 只保存其雜湊值。",
    },
    askForLeaks: {
      label: "向 Have I Been Pwned 查詢外洩的密碼",
      help: "它收錄的數量遠多於 wsctl 內建的清單。它只會收到雜湊值的前五個字元（許多密碼都相同），絕不會收到密碼。如果沒有回應，wsctl 將只使用內建的清單。",
    },
    entryLinks: {
      label: "讓客戶直接登入的連結",
      help: "您自己的程式（例如入口網站）可以透過 API 取得讓客戶免密碼登入的連結。客戶可以拒絕。",
    },
    phonePin: {
      label: "電話 PIN 碼",
      help: "客戶在帳戶中看到 PIN 碼，來電時報出。員工在該人員的頁面輸入後，只會得知是否正確。",
    },
    staffReset: {
      label: "員工可以申請重設密碼的連結",
      help: "關閉後，僅能讀取信箱的人無法藉此登入。同事仍可傳送連結，也可以透過命令列產生。",
    },
    blockStaffAfter: {
      label: "員工登入失敗多少次後暫停",
      help: "同一網路在一次暫停的時長內失敗達到該次數，即暫停登入。留空則不暫停。",
    },
    blockStaffFor: { label: "暫停時長（分鐘）", help: "在此期間，任何人都無法從該網路登入員工後台。" },
    trustedNetworks: {
      label: "永不封鎖的網路",
      help: "每行一個，例如您辦公室的網路。無論封鎖清單如何設定，它們始終可以存取。",
    },

    affiliates: { label: "推廣計畫", help: "他人透過客戶的連結下單時，客戶可獲得佣金。" },
    commission: {
      label: "佣金",
      help: "每筆付款的百分比，或以預設貨幣計算的固定金額。適用於今後加入的客戶。",
    },
    commissionMaturesAfter: { label: "等候期（天）", help: "佣金在多少天後可以提取。在此期間，付款仍可能被退款。" },
    minimumPayout: { label: "最低提取金額", help: "佣金達到此金額後，客戶才能提取。以預設貨幣計算。" },

    closeTicketsAfter: {
      label: "關閉已回覆的工單（小時）",
      help: "您回覆後，客戶多少小時沒有回應便關閉工單。留空則不自動關閉。",
    },
    reopenByMail: {
      label: "收到郵件時重新開啟已關閉的工單",
      help: "停用此項後，郵件會被拒收，並提示寄件人另寫一封新郵件。",
    },
    copiesByMail: {
      label: "向郵件副本欄中的人寄送副本",
      help: "此後他們會收到該工單的所有回覆，並可在其中發言。僅當您的郵件伺服器會核實寄件人時才應啟用。",
    },
    attachmentTypes: { label: "允許的檔案類型", help: "可以附加到工單的檔案副檔名，例如 .pdf。" },
    attachmentMegabytes: { label: "檔案大小上限（MB）", help: "適用於附加到工單的每個檔案。" },

    sendMails: { label: "寄送郵件", help: "關閉後，wsctl 只把郵件寫入記錄而不寄送，例如在您遷移客戶期間。" },
    copyOfAll: {
      label: "所有郵件的副本",
      help: "每封郵件也會寄到此地址，收件人看不到。密碼以及可進入帳戶的連結不會包含在內。",
    },
    staffSender: {
      label: "寄給員工的郵件的寄件人名稱",
      help: "留空則使用貴公司的名稱。",
    },
    mailHeader: {
      label: "每封郵件的開頭",
      help: "顯示在寄給客戶的每封郵件內文上方。網址會變成連結。",
    },
    mailSignature: {
      label: "簽名",
      help: "在所有郵件中取代 {{signature}}。留空則使用帶有貴公司名稱的簡短結束語。",
    },
    mailFooter: {
      label: "每封郵件的結尾",
      help: "顯示在寄給客戶的每封郵件末尾，位於貴公司名稱和地址之後，例如法律要求在商業信函中註明的資訊。",
    },
    dailyHour: {
      label: "每日工作的時間（時）",
      help: "續約、提醒、暫停等工作每天執行一次，從您所在時區的這個鐘點開始。",
    },
    syncDomainsEvery: { label: "核對網域（小時）", help: "每隔多少小時與註冊商核對一次網域資料。" },
    nameservers: {
      label: "預設名稱伺服器",
      help: "客戶沒有填寫時用於新的網域。如留空，則使用註冊商的名稱伺服器。",
    },
    keepModuleLogs: { label: "保留模組紀錄（天）", help: "對控制面板、註冊商及付款平台的呼叫紀錄保留多久。" },
    keepIncomingMails: {
      label: "保留收到的郵件（天）",
      help: "寄給各部門的郵件在紀錄中保留多久。工單中的內容不受影響。",
    },
  },
};

export const modules: Messages["modules"] = {
  bankTransfer: "銀行轉帳",
  setting: {
    account: "帳戶",
    apiKey: "API 金鑰",
    apiUser: "API 使用者",
    bridge: "網路橋接器",
    clientId: "用戶端 ID",
    clientSecret: "用戶端密鑰",
    clientIp: "此伺服器的 IP 位址",
    clone: "要複製的虛擬機器",
    cloudInit: "使用 cloud-init",
    cores: "CPU 核心數",
    customerId: "客戶 ID",
    dedicatedIp: "獨立 IP 位址",
    diskGigabytes: "磁碟（GB）",
    guest: "執行個體類型",
    instructions: "付款說明",
    ip: "IP 位址",
    memoryMegabytes: "記憶體（MB）",
    node: "節點",
    package: "套裝方案",
    plan: "服務方案",
    reseller: "經銷商帳戶",
    resellerId: "經銷商 ID",
    sandbox: "測試環境",
    saveCards: "儲存卡片以供續約",
    secret: "密鑰",
    secretKey: "私密金鑰",
    start: "建立後啟動",
    storage: "儲存空間",
    template: "容器範本",
    webhookId: "Webhook ID",
    webhookSecret: "Webhook 簽署密鑰",
  },
  help: {
    "banktransfer.instructions": "銀行、戶名、帳號或 IBAN，以及轉帳所需的其他資料。",
    "cpanel.dedicatedIp": "為每個帳戶分配伺服器的一個閒置 IP 位址。",
    "cpanel.package": "WHM 中的套裝方案名稱，如有經銷商字首也請寫上，例如 reseller_basic。",
    "cpanel.reseller": "客戶可以建立並管理自己的帳戶。",
    "directadmin.ip": "留空則使用伺服器的 IP 位址。",
    "hmrc.clientId":
      "位於 HMRC Developer Hub 中您的應用程式，與密鑰在一起。該應用程式需要「Check a UK VAT number」API 第 2 版。",
    "hmrc.sandbox": "使用 test-api.service.hmrc.gov.uk，其中只有虛構的稅號。",
    "namecheap.account": "用於註冊網域的帳戶。如與 API 使用者的帳戶相同，請留空。",
    "namecheap.apiKey": "位於 Namecheap 帳戶的 Profile > Tools > API Access。",
    "namecheap.clientIp": "此伺服器的公開 IPv4 位址。請同時將其加入 API Access 中的白名單。",
    "namecheap.sandbox": "使用 sandbox.namecheap.com，需要另一個帳戶。",
    "namesilo.apiKey": "在 NameSilo 帳戶的 API Manager 中產生。請將金鑰限制為只供此伺服器的 IP 位址使用。",
    "namesilo.sandbox": "使用 ote.namesilo.com，需要另一組 API 金鑰。",
    "paypal.clientId": "位於 PayPal Developer Dashboard 的 Apps & Credentials，與密鑰在一起。",
    "paypal.webhookId": "請在同一應用程式中用上方的位址和事件建立 Webhook，然後複製其 ID。",
    "plesk.ip": "留空則使用伺服器的 IP 位址。",
    "proxmox.clone": "用於複製新虛擬機器的範本的 ID。",
    "proxmox.cloudInit": "只有範本具備 cloud-init 磁碟機時才可使用，用於設定使用者名稱及密碼。",
    "proxmox.template": "範本所在的磁碟區，例如 local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst。",
    "resellerclub.apiKey": "位於 ResellerClub 控制面板的 Settings > API。請在該處同時允許此伺服器的 IP 位址。",
    "resellerclub.customerId": "ResellerClub 中的客戶，所有網域都註冊在其名下。",
    "resellerclub.resellerId": "顯示於 ResellerClub 控制面板的個人資料中。",
    "resellerclub.sandbox": "使用 test.httpapi.com，需要示範帳戶。",
    "stripe.saveCards": "客戶付款時可以儲存卡片，之後的續約會自動扣款。",
    "stripe.secretKey": "位於 Stripe Dashboard 的 Developers > API keys，以 sk_ 或 rk_ 開頭。",
    "stripe.webhookSecret":
      "請在 Stripe Dashboard 中用上方的位址和事件建立 Webhook 端點，然後複製以 whsec_ 開頭的簽署密鑰。",
  },
  guest: { lxc: "容器（LXC）", qemu: "虛擬機器（QEMU）" },
};
