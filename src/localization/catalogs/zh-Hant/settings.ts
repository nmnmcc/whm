import type { Messages } from "../../Messages.ts";

export const settings: Messages["settings"] = {
  section: {
    company: "公司",
    look: "外觀",
    front: "首頁",
    frame: "選單與頁尾",
    web: "搜尋、統計與指令碼",
    documents: "單據",
    maintenance: "維護",
    invoices: "帳單",
    services: "訂單與服務",
    domains: "網域",
    taxes: "稅項",
    accounts: "帳戶",
    security: "登入與安全",
    retention: "資料保留",
    affiliates: "推廣計畫",
    support: "支援",
    content: "說明、最新消息與網路",
    mails: "郵件",
    automation: "自動化",
    projects: "專案",
    books: "帳簿",
    einvoicing: "電子帳單",
  },
  setting: {
    companyName: { label: "公司名稱", help: "顯示於帳單、電子郵件及每個頁面的頂部。" },
    companyEmail: { label: "公司電子郵件地址", help: "接收客戶的回覆，以及沒有其他人會收到的員工通知。" },
    companyAddress: {
      label: "公司地址",
      help: "依您輸入的分行顯示於帳單及每封電子郵件的結尾。位於同一國家或地區的地址不寫出其名稱。",
    },
    companyTaxId: { label: "稅務編號", help: "顯示於帳單上。如沒有，請留空。" },
    language: { label: "預設語言", help: "用於訪客的語言不受支援時、沒有翻譯的文字，以及紀錄。" },
    footerLinks: { label: "頁面底部的連結", help: "例如法律要求公布的經營者資料。" },
    timeZone: { label: "時區", help: "決定一天何時開始，以及何時到期。" },
    termsUrl: { label: "服務條款", help: "客戶下單時所同意的頁面的網址。" },
    privacyUrl: {
      label: "隱私權政策的網址",
      help: "顯示在每個頁面的底部，以及徵求訪客同意的地方。",
    },
    brandColor: {
      label: "顏色",
      help: "頁面與郵件的其他顏色都由它推導而來，因此白天和夜間都清晰易讀。",
    },
    brandPalette: {
      label: "色調",
      help: "如何由它產生其他顏色。",
    },
    brandCorners: {
      label: "邊角",
      help: "按鈕、卡片和輸入欄的邊角。",
    },
    ownStyles: {
      label: "自訂樣式表",
      help: "用於客戶頁面的 CSS，優先順序最高。員工的頁面不會使用它，因此即使出錯也不會把任何人擋在外面。",
    },
    startHeadline: {
      label: "標題",
      help: "留空時，以貴公司的名義歡迎訪客。",
    },
    startText: {
      label: "內文",
      help: "您最想先說的話。",
    },
    startParts: {
      label: "頁面內容",
      help: "由上到下排列。",
    },
    startPanels: {
      label: "您的區塊",
      help: "例如選擇您的理由，每個區塊都可以附上一個連結。",
    },
    menu: {
      label: "選單",
      help: "所有人在頁面頂部看到的內容，依此順序排列。",
    },
    socialAccounts: {
      label: "您的社群帳號",
      help: "每個帳號以圖示形式顯示在頁面底部。",
    },
    pageHeader: {
      label: "每頁上方的文字",
      help: "客戶和訪客都能看到，例如優惠通知。",
    },
    pageFooter: {
      label: "每頁下方的文字",
      help: "位於頁尾連結之上。",
    },
    indexed: {
      label: "允許搜尋引擎收錄頁面",
      help: "僅限所有人都能閱讀的頁面。wsctl 會為搜尋引擎產生網站地圖。",
    },
    statistics: {
      label: "造訪統計",
      help: "統計造訪量的服務。wsctl 會產生其指令碼，並告知每筆已付款的訂單，但不透露下單者。",
    },
    statisticsAsks: {
      label: "先徵得訪客同意",
      help: "只統計同意的訪客。除非在您的客戶所在地使用該服務無須徵得同意，否則請保持開啟。",
    },
    ownScript: {
      label: "其他廠商的指令碼",
      help: "例如線上聊天的指令碼。它只在面向客戶的頁面上執行，絕不會在員工頁面上執行。",
    },
    websites: {
      label: "您的網站",
      help: "例如 https://example.com，每行一個。這些網站的頁面可以顯示商店中的價格。",
    },
    maintenance: {
      label: "關閉客戶頁面",
      help: "已登入的員工仍可看到。API、郵件、工作和付款照常進行。",
    },
    maintenanceText: {
      label: "關閉期間顯示的內容",
      help: "留空時，wsctl 會請訪客稍後再來。",
    },
    maintenanceUrl: {
      label: "將所有人轉到其他網址",
      help: "例如您的狀態頁網址。填寫後不再顯示上面的文字。",
    },
    documentPaper: {
      label: "紙張",
      help: "PDF 帳單與報價單的紙張大小。",
    },
    documentLogoWidth: {
      label: "標誌寬度",
      help: "單位為公釐，10 到 120。高度會超過 30 的標誌會相應變窄。",
    },
    documentHeader: {
      label: "頁首文字",
      help: "位於首頁的標誌旁邊。",
    },
    documentFooter: {
      label: "頁尾文字",
      help: "每一頁都有，最多八行。例如法律要求公司信函註明的內容。",
    },
    payTo: {
      label: "收款資訊",
      help: "例如您的銀行帳戶。顯示在尚未付款的帳單上。",
    },
    documentFileName: {
      label: "檔案名稱",
      help: "必須包含 {{number}}，還可以使用 {{title}}、{{date}} 和 {{company}}。",
    },
    mailsCarryDocuments: {
      label: "郵件附上 PDF",
      help: "否則郵件只包含通往帳單或報價單頁面的連結。",
    },

    invoiceNumbers: { label: "帳單編號", help: "{NUMBER} 代表連續遞增的編號，{YEAR}、{MONTH} 和 {DAY} 代表帳單日期。" },
    proformaNumbers: {
      label: "形式帳單",
      help: "啟用後，客戶先收到帶有獨立編號的形式帳單。付款後，它會成為正式帳單，使用下一個帳單編號和付款日期。",
    },
    creditNoteNumbers: {
      label: "貸項通知單編號",
      help: "貸項通知單用於沖減帳單的全部或部分金額。已開立的帳單本身永不更改。",
    },
    debitNoteNumbers: { label: "借項通知單編號", help: "借項通知單用於向帳單增加金額，例如逾期費用。" },
    invoiceDaysBefore: { label: "為續約開立帳單", help: "讓客戶有時間付款。" },
    invoiceDaysFor: { label: "依週期提前開立帳單", help: "留空則採用上面的天數。按年付款的客戶往往希望有更多時間。" },
    onlyOneUnpaid: {
      label: "每次僅一張未付帳單",
      help: "服務仍有未付帳單時，不再為其開立新帳單。漏開的週期隨後每天補開一個。關閉後，每個週期都會按時開立帳單。",
    },
    remindDaysBefore: { label: "在到期日前提醒", help: "以電子郵件提醒尚未支付的帳單。" },
    billOnRegistrationDay: {
      label: "依註冊日計費",
      help: "每位客戶在其註冊日對應的每月日期為服務付款。此設定優先於產品的計費日，不適用於網域和附加服務。",
    },
    renewAhead: {
      label: "允許提前續費",
      help: "客戶可以在收到帳單之前支付服務下一期的費用。如果該服務還有未付帳單或已申請取消，則不能提前續費。",
    },
    renewAheadDays: {
      label: "可提前續費的時間",
      help: "依計費週期分別設定。0 表示該週期的服務不能提前續費。產品可以有自己的限制。",
    },
    overdueNoticeDays: {
      label: "逾期通知",
      help: "在這些日子（例如 1、3、7）傳送通知。不填則不傳送。",
    },
    applyCredit: { label: "使用餘額付款", help: "新帳單會先從客戶的餘額支付，直至餘額用完。" },
    creditMinimum: { label: "單次加值最低金額", help: "客戶單次加值的最低金額，以預設貨幣計。留空則不限制。" },
    creditMaximum: { label: "單次加值最高金額", help: "客戶單次加值的最高金額，以預設貨幣計。留空則不限制。" },
    creditLimit: {
      label: "加值後的餘額上限",
      help: "客戶加值後的餘額不能超過此金額。退款和多付款項計入餘額，但不會被拒絕。留空則不限制。",
    },
    creditNeedsOrder: { label: "僅允許有生效訂單的客戶加值", help: "這樣可防止陌生人用它試用盜來的銀行卡。" },
    groupLines: {
      label: "合併相同的明細",
      help: "帳單上顯示「虛擬主機 × 5」，而不是五條明細。可以對個別客戶或客戶群組關閉。",
    },
    jointPayments: {
      label: "允許客戶合併支付帳單",
      help: "客戶可選擇未付帳單並一次付清總額。每張帳單保持不變，並分得各自的款項。員工始終可以發起合併付款。",
    },
    chargeDaysBefore: { label: "向已儲存的付款方式扣款", help: "填 0 則在到期日當天扣款。" },
    chargeAgain: {
      label: "遭拒後再次扣款",
      help: "從第一次嘗試起計算。付款平台會計算遭拒的嘗試，因此不會每天扣款。",
    },
    gatewayChoice: {
      label: "允許客戶為發票選擇其他付款平台",
      help: "服務或訂單的發票透過為其選擇的付款平台付款。關閉後，客戶只能透過該平台付款，只有員工可以變更。",
    },
    payMethodsRemovable: {
      label: "允許客戶刪除已儲存的付款方式",
      help: "否則只有員工可以刪除，以便續約依約定扣款。客戶隨時可以新增其他付款方式，並選擇用哪一個扣款。",
    },
    endingNoticeDay: {
      label: "通知本月卡片到期的客戶",
      help: "在每月的這一天，為每張卡傳送一封電子郵件。",
    },
    keepExpiredMethods: {
      label: "保留已過期的卡",
      help: "否則，卡會在其最後一個月的下個月被刪除，包括此處與付款平台上的紀錄。",
    },
    lateFee: { label: "收取逾期費用", help: "對仍未支付的帳單加收一次。" },
    cancelInvoicesAfter: {
      label: "取消未付帳單",
      help: "僅限分文未付的帳單。仍然存在的服務和網域的帳單會保留。",
    },

    suspendAfter: { label: "暫停未付款的服務", help: "暫停的服務無法使用，但資料仍會保留。" },
    unsuspendWhenPaid: { label: "付款後恢復服務", help: "因逾期而暫停的服務會在付款後立即恢復。" },
    terminateAfter: { label: "刪除仍未付款的服務", help: "連同所有資料一併刪除。必須晚於暫停的日子。" },
    cancelOrdersAfter: { label: "取消仍未付款的訂單", help: "否則，它們會一直等到有人付款或取消。" },
    restAfter: {
      label: "將客戶標記為未使用（天）",
      help: "沒有執行中的服務、也沒有未結事項的客戶，在最後一次登入多少天後標記為未使用。下單後會恢復正常。留空則由員工決定。",
    },
    creditDowngrades: {
      label: "降級時退回餘額",
      help: "客戶改用較便宜的方案時，已付款的剩餘時間的差額會退回至其餘額。",
    },
    customerActions: {
      label: "客戶可對自己的機器執行的操作",
      help: "僅限機器的控制面板支援的操作。重新安裝會刪除機器上的所有內容。",
    },
    handWork: {
      label: "負責手動作業的部門",
      help: "對於沒有控制面板的產品，當服務需要開通、暫停、恢復、刪除或變更時，除非員工已親自完成，wsctl 會在此部門建立工單。選擇「無」則不通知任何人。",
    },
    accountNames: { label: "帳戶名稱的產生方式", help: "有自身長度限制的控制面板可能會截短帳戶名稱。" },
    panelPasswordLength: { label: "新密碼長度", help: "用於控制面板上的帳戶。密碼包含小寫字母、大寫字母和數字。" },
    panelPasswordSigns: { label: "新密碼中包含符號", help: "例如 ! 或 %。部分控制面板和客戶的軟體可能無法正確處理。" },
    acceptPaidOrders: {
      label: "自動接受已付款的訂單",
      help: "關閉後，每份訂單都由員工接受；設為「接受訂單時」開通的產品會等到那時。",
    },
    checkNewCustomers: {
      label: "審核新客戶的訂單",
      help: "沒有執行中服務的客戶，其訂單即使已付款也要等員工接受，在此之前不會開通或註冊任何內容。",
    },
    afterOrder: {
      label: "下單後顯示",
      help: "客戶下單後首先看到的頁面。只有選擇了付款平台時才會前往該平台，否則顯示帳單。",
    },
    mailFirstInvoice: {
      label: "透過郵件傳送首張帳單",
      help: "是否同時透過郵件傳送訂單的帳單。關閉後，客戶可在帳單頁面和訂單確認郵件中找到它。",
    },
    firstInvoiceDays: {
      label: "訂單付款期限",
      help: "下單後多少天帳單到期。",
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
    askForConsent: {
      label: "註冊時詢問是否接收最新消息與優惠",
      help: "顯示一個核取方塊。只有本人勾選才構成同意。",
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

    projects: {
      label: "專案",
      help: "員工在專案中為客戶安排工作，包括任務、工時、檔案和訊息。關閉後，任何人都看不到專案。",
    },
    projectRate: {
      label: "每小時費率",
      help: "工時計費時每小時工作的價格，除非員工另行輸入費率。對於使用其他貨幣付款的客戶，會自動換算。",
    },
    projectsShown: {
      label: "向客戶顯示其專案",
      help: "客戶可以看到其專案的進度以及您選擇的部分。員工之間的訊息永遠不會顯示給客戶。",
    },
    affiliates: { label: "推廣計畫", help: "他人透過客戶的連結下單時，客戶可獲得佣金。" },
    commission: {
      label: "佣金",
      help: "每筆付款的百分比，或以預設貨幣計算的固定金額。適用於今後加入的客戶。",
    },
    commissionMaturesAfter: { label: "等候期", help: "付款有時會被退款，因此佣金在等候期之後才能提取。" },
    minimumPayout: { label: "最低提取金額", help: "佣金達到此金額後，客戶才能提取。以預設貨幣計算。" },

    closeTicketsAfter: {
      label: "關閉無回應的工單",
      help: "狀態表示等待客戶的工單，在客戶沒有回應時關閉，並以電子郵件通知客戶。",
    },
    ticketNumbers: {
      label: "工單編號",
      help: "{{code}} 是無法猜測的代碼，{{number}} 依次遞增。還可以加入 {{year}}、{{month}}、{{day}}、大寫字母、數字與連字號，例如 HELP-{{year}}-{{number}}。現有工單的編號不變。",
    },
    keepPlaceInQueue: {
      label: "保留排隊位置",
      help: "等待處理的工單依最早一則未回覆的訊息排序，客戶再次留言不會排到末尾。否則依最後一則訊息排序。",
    },
    latestMessageFirst: {
      label: "最新訊息在前",
      help: "工單訊息依由新到舊排列，員工與客戶看到的順序相同。否則依撰寫順序排列。",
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
    attachmentMegabytes: { label: "檔案大小上限", help: "適用於附加到工單的每個檔案。" },

    networkReaders: {
      label: "誰可以查看網路狀態",
      help: "無論如何設定，客戶都會在帳戶中得知其服務所在伺服器的問題。",
    },
    shareOn: {
      label: "最新消息分享到",
      help: "每則消息下方會顯示這些網路的連結。只有讀者點選後，對方才會得知。",
    },
    downloadMegabytes: {
      label: "下載檔案的大小上限",
      help: "適用於員工提供給客戶的檔案。wsctl 前端的網頁伺服器也必須允許這麼大的請求通過。",
    },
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
    ratesDaily: {
      label: "每天採用歐洲中央銀行的匯率",
      help: "隨每日工作一併進行。該行在營業日公布約 30 種貨幣的匯率。其他貨幣保留您輸入的匯率。",
    },
    pricesFollowRates: {
      label: "讓價格跟隨匯率",
      help: "每次採用匯率時，其他貨幣的價格都會依您預設貨幣的價格重新計算，包括產品、附加項目、選項和網域。只存在於其他貨幣中的價格維持不變。",
    },
    domainNoticesBefore: {
      label: "到期前通知",
      help: "在網域到期前多少天通知客戶和註冊人，例如 30 和 7。對於通用網域，ICANN 要求在到期前約一個月和約一週各通知一次。",
    },
    domainNoticesAfter: {
      label: "到期後通知",
      help: "在網域到期後多少天通知，例如 3。對於通用網域，ICANN 要求在 5 天內通知一次。",
    },
    domainsDueBefore: {
      label: "網域續約的付款期限",
      help: "設為 0 時，付款期限就是網域過期當天。提前幾天可留出餘地，因為續費過晚可能費用更高，甚至失去網域。",
    },
    syncDomainsEvery: { label: "核對網域的間隔", help: "將每個網域與註冊商處的資料核對。" },
    syncComingEvery: {
      label: "核對辦理中網域的間隔",
      help: "適用於需要時間的註冊和轉入。網域到位後，客戶會立即收到通知。",
    },
    followRegistrars: {
      label: "採用註冊商的資料",
      help: "如果註冊商記錄的過期日期、狀態或名稱伺服器不同，此處的記錄會隨之更新。否則差異會列出，由員工逐一決定。",
    },
    internationalNames: {
      label: "銷售其他文字的名稱",
      help: "例如 bücher.example 或 例え.example。僅限網域後綴的註冊商支援註冊的情況；由於部分註冊局需要，客戶須註明名稱的語言。",
    },
    nameservers: {
      label: "預設名稱伺服器",
      help: "客戶沒有填寫時用於新的網域。如留空，則使用註冊商的名稱伺服器。",
    },
    keepModuleLogs: {
      label: "保留模組紀錄",
      help: "對控制面板、註冊商及付款平台的呼叫、失敗的工作、wsctl 的錯誤、已傳送的通知以及每日工作的紀錄。",
    },
    deleteActivitiesAfter: { label: "活動紀錄刪除期限", help: "至少 30 天。此前客戶和員工的操作將無法再查詢。" },
    deleteMailsAfter: { label: "已寄郵件刪除期限", help: "至少 30 天。員工的記錄和客戶的帳戶中都不再顯示。" },
    deleteAttachmentsAfter: { label: "附件刪除期限", help: "至少 30 天，從已關閉工單的最後一則訊息算起。訊息會保留。" },
    deleteTicketsAfter: {
      label: "已關閉工單刪除期限",
      help: "至少 30 天，從最後一則訊息算起。訊息、備註和附件會一併刪除。",
    },
    eraseAccountsAfter: {
      label: "清除未使用和已關閉的帳戶",
      help: "從最後一張已付帳單或最後一筆付款算起。從未付款的帳戶會立即清除。帳單、貸項通知單和付款依法保留。",
    },
    eraseLoneUsers: {
      label: "一併清除沒有其他帳戶的使用者",
      help: "只登入此帳戶的使用者會隨帳戶一起清除。",
    },
    domainContact: {
      label: "所有網域的聯絡人",
      help: "在註冊局負責所有網域的管理、技術和付款事宜的人。如留空，則由各網域的註冊人負責。",
    },
    lateRenewals: {
      label: "過期網域仍可續費",
      help: "在其後綴規定的期限內可續費，並收取該後綴設定的費用。否則網域在到期隔日即視為失效。",
    },
    customersRelease: {
      label: "允許客戶自行移交網域",
      help: "將英國的網域移交至其他註冊商的標籤。關閉後只有員工可以操作。",
    },
    customersRemove: {
      label: "允許客戶自行刪除網域",
      help: "在註冊商支援的情況下，由註冊局在網域到期前將其刪除。關閉後只有員工可以操作。",
    },
    premiumDomains: {
      label: "販售溢價網域",
      help: "註冊局對部分網域收取較高的費用。開啟後，商店會顯示註冊商的報價加上您的加價，客戶可逐年訂購與續約；關閉後，會請客戶與您聯絡。",
    },
    spotlight: {
      label: "優先顯示的網域後綴",
      help: "每行一個，最多八個。無論查詢什麼名稱，它們都會連同價格顯示在結果最前面。",
    },
    suggestions: {
      label: "推薦網域的數量",
      help: "客戶查詢網域時，另外顯示多少個可註冊的網域。填 0 則不推薦。",
    },
    suggestedExtensions: {
      label: "用於推薦的網域後綴",
      help: "每行一個。留空時使用販售中的後綴裡，wsctl 能查詢是否可註冊的前四個。",
    },
    keepIncomingMails: { label: "保留收到的郵件", help: "人們寫給各部門的郵件。工單中的內容會一直保留。" },
    askForReleases: {
      label: "向 GitHub 查詢新版本",
      help: "在 wsctl 啟動時及每天一次。GitHub 只會知道查詢來自何處，不會得知其他資訊。關閉後，有更新的版本發布時，概覽中不會提示。",
    },
    watchServers: {
      label: "每分鐘檢查伺服器",
      help: "依每台伺服器的設定，檢查其是否回應以及狀態位址回報的內容。關閉後，不會查詢任何伺服器。",
    },
    lookAtHostedDomains: {
      label: "每天檢查代管的網域",
      help: "檢查網域指向何處，以及網站提供的憑證。關閉後不會進行任何查詢，先前的結果保持不變。",
    },
    bookAccounts: {
      label: "帳簿科目",
      help: "日記帳和 DATEV 記錄各類款項所用的科目。與您的會計科目表一樣，所有科目位數相同。",
    },
    datev: {
      label: "DATEV",
      help: "您的稅務顧問用來識別您的編號，以及您的會計年度開始的月份。",
    },
    invoiceFormat: {
      label: "客戶收到的格式",
      help: "除非帳戶自行選擇。每種格式都附帶 PDF。",
    },
    companyRegistration: {
      label: "商業登記號碼",
      help: "若貴公司沒有增值稅號，電子帳單需要此號碼。",
    },
    invoiceContact: {
      label: "帳單聯絡人",
      help: "買方可以詢問的人員或部門。XRechnung 需要此項。",
    },
    invoicePhone: {
      label: "帳單聯絡電話",
      help: "XRechnung 需要此項，以及貴公司的電子郵件地址。號碼若沒有 + 和國家／地區代碼，則視為貴公司所在國家或地區的本地號碼。",
    },
    bankAccount: {
      label: "銀行帳戶",
      help: "客戶轉帳匯入的 IBAN 或帳號。",
    },
    bankCode: {
      label: "BIC",
      help: "貴公司往來銀行的代碼，如轉帳需要。",
    },
    untaxedCategory: {
      label: "無稅明細",
      help: "電子帳單如何稱呼稅務規則不課稅的明細。",
    },
    untaxedReason: {
      label: "不課稅的原因",
      help: "在電子帳單中列於這些明細旁，例如免稅所依據的法律。",
    },
    peppolId: {
      label: "Peppol 識別碼",
      help: "貴公司透過 Peppol 接收單據並傳送單據所用的識別碼。",
    },
  },
  lookFile: {
    logo: {
      label: "標誌",
      help: "顯示在每個頁面頂端，取代公司名稱。支援 SVG、PNG 或 JPEG。",
    },
    darkLogo: {
      label: "深色頁面的標誌",
      help: "如未提供，則同樣使用一般標誌。",
    },
    paperLogo: {
      label: "郵件與單據中的標誌",
      help: "請使用 PNG 或 JPEG，因為郵件程式不顯示 SVG。如未提供，且頁面標誌屬於這類格式，則使用頁面標誌。",
    },
    icon: {
      label: "圖示",
      help: "顯示在瀏覽器分頁中，以及將頁面安裝為應用程式時。請使用正方形的 SVG，或至少 192 像素的 PNG。如未提供，則顯示公司名稱的第一個字。",
    },
    typeface: {
      label: "字型",
      help: "用於所有頁面的 WOFF2 檔案，最好包含所有字重。其中缺少的文字使用其他字型顯示。",
    },
  },
};

export const modules: Messages["modules"] = {
  bankTransfer: "銀行轉帳",
  setting: {
    accessToken: "存取權杖",
    account: "帳戶",
    apiKey: "API 金鑰",
    apiLoginId: "API 登入 ID",
    apiUser: "API 使用者",
    bridge: "網路橋接器",
    clientId: "用戶端 ID",
    clientSecret: "用戶端密鑰",
    clientIp: "此伺服器的 IP 位址",
    clone: "要複製的虛擬機器",
    cloudInit: "使用 cloud-init",
    allocations: "額外連接埠數",
    backups: "備份數",
    cpuPercent: "CPU（%）",
    databases: "資料庫數",
    diskMegabytes: "磁碟（MB）",
    dockerImage: "Docker 映像檔",
    eggId: "Egg ID",
    environment: "變數",
    io: "區塊 I/O 權重",
    startup: "啟動命令",
    swapMegabytes: "交換空間（MB）",
    cores: "CPU 核心數",
    currency: "貨幣",
    customerId: "客戶 ID",
    dedicatedIp: "獨立 IP 位址",
    diskGigabytes: "磁碟（GB）",
    guest: "執行個體類型",
    instructions: "付款說明",
    ip: "IP 位址",
    image: "映像檔",
    ips: "IPv4 位址數",
    keepDns: "保留 DNS 區域",
    keepMethods: "儲存付款方式以供續約",
    location: "位置",
    locationId: "位置 ID",
    memoryMegabytes: "記憶體（MB）",
    node: "節點",
    nodeGroup: "節點群組 ID",
    osId: "作業系統 ID",
    osTemplate: "作業系統範本",
    package: "套裝方案",
    plan: "服務方案",
    planId: "方案 ID",
    planName: "方案名稱",
    projectId: "專案 ID",
    publishableKey: "可發布金鑰",
    serverType: "伺服器類型",
    reseller: "經銷商帳戶",
    resellerAccounts: "經銷商的帳戶數",
    resellerDiskGigabytes: "經銷商的磁碟空間（GB）",
    resellerTrafficGigabytes: "經銷商的流量（GB）",
    oversell: "超賣",
    resellerId: "經銷商 ID",
    sandbox: "測試環境",
    secret: "密鑰",
    secretKey: "私密金鑰",
    serverId: "伺服器 ID",
    start: "建立後啟動",
    storage: "儲存空間",
    template: "容器範本",
    virtualization: "虛擬化類型",
    transactionKey: "交易金鑰",
    webhookId: "Webhook ID",
    webhookSecret: "Webhook 簽署密鑰",
  },
  help: {
    "authorizenet.apiLoginId":
      "在 Merchant Interface 的 Account › Settings › API Credentials and Keys 中，與新的交易金鑰一起取得。",
    "authorizenet.currency":
      "您在 Authorize.net 帳戶的唯一貨幣。其他貨幣的帳單只有在此付款方式進行換算時才能用它支付。",
    "authorizenet.keepMethods": "儲存的信用卡和銀行帳戶存放在 Authorize.net 的客戶檔案中，續約費用隨後會自動扣款。",
    "authorizenet.sandbox": "使用 apitest.authorize.net，需要另外的帳戶。",
    "banktransfer.instructions": "銀行、戶名、帳號或 IBAN，以及轉帳所需的其他資料。",
    "cpanel.dedicatedIp": "為每個帳戶分配伺服器的一個閒置 IP 位址。",
    "cpanel.keepDns": "刪除帳戶時，其網域仍保留在伺服器的 DNS 中，例如郵件託管在別處時。",
    "cpanel.oversell": "經銷商可以為其客戶分配超出自身額度的磁碟空間和流量。僅在兩者皆設有上限時有效。",
    "cpanel.package": "WHM 中的套裝方案名稱，如有經銷商字首也請寫上，例如 reseller_basic。",
    "cpanel.reseller": "客戶可以建立並管理自己的帳戶。",
    "einvoicebe.apiKey":
      "在 e-invoice.be 中該公司的 API settings 下。使用沙箱公司的金鑰時，每份單據都透過電子郵件寄給該公司，而不經由 Peppol。",
    "directadmin.ip": "留空則使用伺服器的 IP 位址。",
    "directadmin.reseller": "客戶可以建立並管理自己的帳戶。此時套裝方案須為經銷商套裝方案，IP 位址留空。",
    "enhance.plan": "您的組織在 Enhance 中的主機方案名稱。訂閱的所有限制皆由該方案決定。",
    "gocardless.accessToken": "具有讀寫權限的 GoCardless 存取權杖。",
    "gocardless.sandbox": "使用 api-sandbox.gocardless.com，需要另外的帳戶。",
    "gocardless.webhookSecret": "在 GoCardless 使用上方的位址建立 Webhook 端點，然後複製其密鑰。",
    "hestiacp.ip": "留空則由 HestiaCP 選擇位址。",
    "hestiacp.package": "HestiaCP 中套裝方案的名稱。帳戶的所有限制皆由套裝方案決定。",
    "hetzner.image": "用於建立及重新安裝機器的映像檔，例如 ubuntu-24.04。",
    "hetzner.location": "建立機器的位置，例如 nbg1。",
    "hetzner.serverType": "例如 cpx22。機器的核心數、記憶體和磁碟由它決定。",
    "hmrc.clientId":
      "位於 HMRC Developer Hub 中您的應用程式，與密鑰在一起。該應用程式需要「Check a UK VAT number」API 第 2 版。",
    "hmrc.sandbox": "使用 test-api.service.hmrc.gov.uk，其中只有虛構的稅號。",
    "interworx.ip": "留空則使用伺服器的 IP 位址。",
    "interworx.package": "NodeWorx 中 SiteWorx 套裝方案的名稱。其限制會複製到帳戶中。",
    "mollie.apiKey": "在 Mollie 控制台的 Developers › API keys 中。以 test_ 開頭的測試金鑰只會進行試用付款。",
    "mollie.keepMethods":
      "客戶的首次付款會在 Mollie 留下一份授權，之後的續約費用將自動從中扣款。此時 Mollie 只提供可以再次扣款的付款方式，並以一筆零金額的付款驗證未付款而新增的信用卡。",
    "namecheap.account": "用於註冊網域的帳戶。如與 API 使用者的帳戶相同，請留空。",
    "namecheap.apiKey": "位於 Namecheap 帳戶的 Profile > Tools > API Access。",
    "namecheap.clientIp": "此伺服器的公開 IPv4 位址。請同時將其加入 API Access 中的白名單。",
    "namecheap.sandbox": "使用 sandbox.namecheap.com，需要另一個帳戶。",
    "namesilo.apiKey": "在 NameSilo 帳戶的 API Manager 中產生。請將金鑰限制為只供此伺服器的 IP 位址使用。",
    "namesilo.sandbox": "使用 ote.namesilo.com，需要另一組 API 金鑰。",
    "paypal.keepMethods":
      "客戶授權的 PayPal 帳戶保存在 PayPal，續約隨後會自動扣款。PayPal 須允許該應用程式儲存付款方式。",
    "paypal.clientId": "位於 PayPal Developer Dashboard 的 Apps & Credentials，與密鑰在一起。",
    "paypal.webhookId": "請在同一應用程式中用上方的位址和事件建立 Webhook，然後複製其 ID。",
    "plesk.ip": "留空則使用伺服器的 IP 位址。",
    "plesk.reseller": "客戶可以建立並管理自己的客戶。此時服務方案須為經銷商方案，IP 位址留空。",
    "proxmox.clone": "用於複製新虛擬機器的範本的 ID。",
    "proxmox.cloudInit": "只有範本具備 cloud-init 磁碟機時才可使用，用於設定使用者名稱及密碼。",
    "proxmox.template": "範本所在的磁碟區，例如 local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst。",
    "pterodactyl.cpuPercent": "每個核心為 100。0 表示不限制。",
    "pterodactyl.diskMegabytes": "0 表示不限制。",
    "pterodactyl.environment": 'Egg 的變數，以 JSON 物件表示，例如 {"SERVER_JARFILE": "server.jar"}。',
    "pterodactyl.io": "介於 10 和 1000 之間。",
    "pterodactyl.locationId": "Pterodactyl 會在該位置選擇一個節點及其上的可用連接埠。",
    "pterodactyl.swapMegabytes": "-1 表示不限制，0 表示關閉交換空間。",
    "resellerclub.apiKey": "位於 ResellerClub 控制面板的 Settings > API。請在該處同時允許此伺服器的 IP 位址。",
    "resellerclub.customerId": "ResellerClub 中的客戶，所有網域都註冊在其名下。",
    "resellerclub.resellerId": "顯示於 ResellerClub 控制面板的個人資料中。",
    "resellerclub.sandbox": "使用 test.httpapi.com，需要示範帳戶。",
    "solusvm1.node": "建立機器所用節點的名稱。如使用節點群組，請留空。",
    "solusvm1.nodeGroup": "未指定節點時，SolusVM 會從該群組中選擇一個節點。",
    "solusvm1.osTemplate": "範本的檔案名稱，不含副檔名，例如 centos-7-x86_64。機器由此建立及重新安裝。",
    "solusvm1.planName": "SolusVM 中方案的名稱。機器的資源取自該方案。",
    "solusvm2.osId": "用於建立及重新安裝機器的作業系統映像檔。",
    "solusvm2.projectId": "wsctl 所用權杖對應使用者的專案。所有機器都在該專案中建立。",
    "stripe.keepMethods": "客戶付款所用的卡片與銀行帳戶會儲存在 Stripe，之後的續約會自動扣款。",
    "stripe.publishableKey":
      "位於私密金鑰旁邊，以 pk_ 開頭。填寫後，客戶會在您頁面上的 Stripe 表單中付款，可使用 Stripe 依金額與所在國家提供的所有方式；未填寫則在 Stripe 的頁面上付款。",
    "stripe.secretKey": "位於 Stripe Dashboard 的 Developers > API keys，以 sk_ 或 rk_ 開頭。",
    "stripe.webhookSecret":
      "請在 Stripe Dashboard 中用上方的位址和事件建立 Webhook 端點，然後複製以 whsec_ 開頭的簽署密鑰。",
    "virtualizor.cores": "留空則使用方案中的值。",
    "virtualizor.memoryMegabytes": "留空則使用方案中的值。",
    "virtualizor.osId": "用於建立及重新安裝機器的作業系統範本。",
    "virtualizor.planId": "Virtualizor 中的方案。產品未設定的各項均取自該方案。",
    "virtualizor.serverId": "新機器所在的伺服器。主伺服器為 0。",
    "virtualmin.plan":
      "Virtualmin 中帳戶方案（Account Plan）的名稱。新伺服器會取得該方案的功能與限制，變更時只套用其限制。",
  },
  guest: {
    lxc: "容器（LXC）",
    qemu: "虛擬機器（QEMU）",
    openvz: "OpenVZ",
    xen: "Xen",
    "xen hvm": "Xen HVM",
    kvm: "KVM",
  },
  limit: {
    disk: "磁碟空間（GB）",
    traffic: "每月流量（GB）",
    domains: "網域",
    subdomains: "子網域",
    parkedDomains: "停放網域",
    mailboxes: "信箱",
    forwarders: "郵件轉寄",
    mailingLists: "郵件清單",
    autoresponders: "自動回覆",
    databases: "資料庫",
    ftpAccounts: "FTP 帳戶",
    anonymousFtp: "匿名 FTP（1 或 0）",
    cgi: "CGI 指令碼（1 或 0）",
    php: "PHP（1 或 0）",
    shell: "Shell 存取（1 或 0）",
    cron: "排程工作（1 或 0）",
    ssl: "SSL（1 或 0）",
    spamFilter: "垃圾郵件過濾（1 或 0）",
    dnsControl: "DNS 記錄（1 或 0）",
    systemInfo: "系統資訊（1 或 0）",
  },
  addons: "附加方案",
};
