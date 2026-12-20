import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  labels: {
    skip: "跳到正文",
    manual: "文件（英文）",
    demo: "示範",
    source: "原始碼",
    languages: "語言",
    license: "自由軟體，以 AGPL 3.0 發布",
  },
  title: "wsctl：主機服務商的計費、開通與客服系統",
  description: "為主機服務商而寫的自由軟體：給客戶開帳單、開通伺服器、續費網域、處理工單。打開瀏覽器就能完整試用。",
  opening: {
    title: "主機公司的夜班，交給 wsctl",
    about: "開帳單、扣款、開通伺服器、續費網域，順便提醒忘了付款的人。早上醒來，帳目分毫不差。",
    tryIt: "在瀏覽器裡試用",
    read: "閱讀文件",
    promise: "自由軟體。沒有授權碼，不按客戶數收費，也不會向任何人回傳資料。",
  },
  night: {
    title: (day) => `${day}前的這一夜`,
    invoices: "為即將續費的服務開立帳單",
    payments: "信用卡扣款，並寄出收據",
    reminders: "溫和地提醒忘了付款的客戶",
    suspended: "逾期一週，暫停服務",
    reactivated: "補上付款，立即恢復",
    domains: "在註冊商處續費網域",
    orders: "開通新訂單，並寄出密碼",
    tickets: "把客戶來信變成工單",
    byHand: "需要人工處理",
    note: "這是一個範例。您的數字會不一樣，最後一行則是一樣的。",
  },
  demo: {
    title: "不用約業務，直接打開",
    about:
      "示範不是影片，也不是別人的伺服器，而是完整的 wsctl 連同它的 PostgreSQL 資料庫，一起在您的瀏覽器裡執行。您可以當客戶，可以當員工，也可以翻看郵件。再按一下「30 天後」，幾秒鐘看完一個月的生意。",
    open: "打開示範",
    note: "無需註冊。您在裡面做的一切都留在自己的電腦上。",
  },
  parts: {
    title: "從下單到續費，全都在這裡",
    billing: {
      name: "計費",
      about: "帳單、報價單、餘額、退款、逾期費用、按天折算，以及按國家和地區計稅，貨幣數量不限。",
    },
    store: { name: "商店", about: "產品帶可設定選項和附加服務，有優惠活動，有庫存。客戶自己就能升級、降級和取消。" },
    servers: {
      name: "伺服器",
      about: "按您的規則，在 cPanel & WHM、DirectAdmin、Plesk 和 Proxmox VE 上建立、暫停、恢復和刪除帳戶。",
    },
    domains: {
      name: "網域",
      about: "透過 Namecheap、NameSilo 和 ResellerClub 查詢、註冊、轉移和續費，每個後綴單獨定價。",
    },
    payments: { name: "付款", about: "Stripe、PayPal 和銀行轉帳。帳單到期當天，已儲存的信用卡自動付款。" },
    support: { name: "客服", about: "網頁和郵件工單、部門、預設回覆、知識庫，以及網路狀態公告。" },
    staff: { name: "員工", about: "角色權限、兩步驟驗證、報表，還有一份誰做了什麼的記錄。" },
    api: { name: "API", about: "員工在頁面上能做的，您的程式也能做：頁面用的就是同一套 API。" },
  },
  books: {
    title: "錯帳，進不來",
    about: "多數軟體在程式碼裡檢查金額，然後祈禱沒有漏掉哪條路徑。wsctl 把規則寫進資料庫本身，沒有任何路徑能繞過去。",
    refused: "以下這些，PostgreSQL 一概拒絕",
    sum: "總額與明細之和不符的帳單",
    final: "對已付帳單的修改",
    refund: "超過已付金額的退款",
    twice: "把同一筆付款記兩次",
    balance: "與流水之和不符的餘額",
    gap: "刪除已開立的帳單",
    end: "哪怕是有人凌晨三點手寫 SQL，也一樣。",
  },
  speed: {
    title: "快到讓人懷疑是不是沒重新整理",
    about: (customers, invoices) =>
      `單個處理器核心每秒完成的頁面數。資料庫裡有 ${customers} 個客戶和 ${invoices} 張帳單。`,
    first: "一張還沒有人打開過的帳單",
    again: "同一張帳單，再次打開",
    day: "繁忙的一天：各種頁面，同時帳單不斷變化",
    pages: ({ text }) => `每秒 ${text} 頁`,
    how: "如何測量，以及它說明不了什麼",
  },
  languages: {
    title: "七種語言，都是母語",
    about: "姓名、地址、日期、金額和單複數都跟隨讀者，無論在頁面、郵件還是 PDF 裡。沒有哪個地方是「預設」的。",
    due: (sum, day) => `${sum}，${day}到期付款`,
  },
  freedom: {
    title: "永遠屬於您",
    about:
      "wsctl 是自由軟體。您可以閱讀它、修改它，給十個客戶用，也可以給一百萬個客戶用。沒有能把您關停的授權伺服器，沒有加密過的檔案，也沒有每年一月就漲價的價目表。",
  },
  start: {
    title: "今晚就開始",
    about: "一個程式，一個 PostgreSQL 資料庫。不需要 Redis，也不需要 cron。",
    young: "wsctl 還很年輕：功能齊全，也經過測試，但還沒有人在正式環境中執行它。您可以成為第一個。",
    install: "安裝方法",
    source: "閱讀原始碼",
  },
  missing: { title: "這裡什麼也沒有", about: "您要找的頁面不存在，或者已經不在了。" },
};
