import type { RegistryWords } from "../en/registry.ts";

export const registry: RegistryWords = {
  person: {
    givenName: "名",
    givenNameHint: "姓と名に分かれていない場合は、こちらにご入力ください。",
    familyName: "姓",
    organization: "組織名",
    email: "メールアドレス",
    phone: "電話番号",
    phoneHint: "「+」と国番号から始めてご入力ください。",
  },
  part: {
    contacts: "連絡先を変更",
    hosts: "独自のネームサーバー",
  },
  back: (domain) => `${domain} に戻る`,
  title: {
    contacts: (domain) => `${domain} の連絡先`,
    hosts: (domain) => `${domain} のネームサーバー名`,
  },
  contacts: {
    hint: "レジストリに登録されている情報です。登録者の氏名、組織名、メールアドレスを変更すると、変更前と変更後の双方の承認が必要になることや、ドメインの移管が 60 日間できなくなることがあります。",
    role: {
      registrant: "登録者",
      admin: "管理担当者",
      tech: "技術担当者",
      billing: "経理担当者",
    },
    other: {
      admin: "管理担当者は登録者と異なる",
      tech: "技術担当者は登録者と異なる",
      billing: "経理担当者は登録者と異なる",
    },
    saved: "連絡先を変更しました。",
  },
  verification: {
    waiting: (email) =>
      `メールアドレス ${email} の確認が済んでいません。レジストラからリンクを記載したメールが送信されています。15 日以内にリンクを開かないと、ドメインが使えなくなります。`,
    changing: "登録者の変更が、変更前または変更後の登録者の承認待ちです。双方に確認のメールが送信されています。",
    resend: "メールを再送する",
    sent: "メールを送信しました。",
  },
  hosts: {
    hint: (example) =>
      `${example} のように、ドメイン自身の名前を使うネームサーバーです。アドレスをレジストリに登録しておかないと、外部から見つけられません。`,
    none: "まだありません。",
    name: "名前",
    addresses: "アドレス",
    add: "ネームサーバーを登録",
    label: (domain) => `.${domain} の前の名前`,
    labelHint: "すでに登録されている場合は、アドレスが置き換わります。",
    addressLines: "IP アドレス（1 行に 1 つ）",
    addressHint: "203.0.113.10 や 2001:db8::10 のような IPv4 または IPv6 のアドレスです。",
    saved: "ネームサーバーをレジストリに登録しました。",
    question: (host) => `${host} を削除しますか？`,
    consequence: "このネームサーバーを使っているドメインに接続できなくなります。",
    removal: "ネームサーバーを削除",
    noList: "レジストラが一覧を提供していないため、削除するネームサーバーの名前をご入力ください。",
    removed: "ネームサーバーを削除しました。",
  },
  release: {
    title: "ほかの事業者への移管",
    hint: "英国のドメインは、移管先の事業者のタグを指定して引き渡します。引き渡すとすぐに当社の管理を離れ、当社では何も変更できなくなります。",
    tag: "移管先の事業者のタグ",
    tagHint: "移管先の事業者にご確認ください。IPS タグとも呼ばれます。",
    send: (domain) => `${domain} を引き渡す`,
  },
  removal: {
    title: "ドメインの削除",
    hint: "不要になったドメインは、更新しなければ期限が来て失効します。期限前に手放す場合にだけ削除してください。",
    remove: "ドメインを削除",
    question: (domain) => `${domain} を完全に削除しますか？`,
    consequence:
      "この名前のウェブサイトとメールはすぐに使えなくなり、ほかの人が登録できるようになります。お支払い済みの料金は返金されません。",
  },
};
