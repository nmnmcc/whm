import type { RegistryWords } from "../en/registry.ts";

export const registry: RegistryWords = {
  person: {
    givenName: "Nome",
    givenNameHint: "Quem tem um nome só o informa aqui.",
    familyName: "Sobrenome",
    organization: "Organização",
    email: "E-mail",
    phone: "Telefone",
    phoneHint: "Com + e o código do país.",
  },
  part: {
    contacts: "Alterar os contatos",
    hosts: "Servidores de nomes próprios",
  },
  back: (domain) => `Voltar a ${domain}`,
  title: {
    contacts: (domain) => `Contatos de ${domain}`,
    hosts: (domain) => `Servidores de nomes abaixo de ${domain}`,
  },
  contacts: {
    hint: "Estes são os dados que constam no registro. Se o nome, a organização ou o e-mail do titular mudar, o registro pode pedir a concordância do titular anterior e do novo e bloquear a transferência do domínio por 60 dias.",
    role: {
      registrant: "Titular",
      admin: "Contato administrativo",
      tech: "Contato técnico",
      billing: "Contato de cobrança",
    },
    other: {
      admin: "Outra pessoa cuida da administração",
      tech: "Outra pessoa cuida da parte técnica",
      billing: "Outra pessoa cuida da cobrança",
    },
    saved: "Os contatos foram alterados.",
  },
  verification: {
    waiting: (email) =>
      `O e-mail ${email} ainda não foi confirmado. O registrador enviou uma mensagem com um link para esse endereço. Se o link não for aberto em 15 dias, o domínio deixa de funcionar.`,
    changing:
      "Uma mudança de titular aguarda a concordância do titular anterior ou do novo. Os dois receberam uma mensagem sobre isso.",
    resend: "Enviar a mensagem de novo",
    sent: "A mensagem está a caminho.",
  },
  hosts: {
    hint: (example) =>
      `Servidores de nomes que levam o nome do próprio domínio, como ${example}. Os outros só os encontram se o registro souber os endereços deles.`,
    none: "Ainda não há nenhum.",
    name: "Nome",
    addresses: "Endereços",
    add: "Registrar um servidor de nomes",
    label: (domain) => `Nome antes de .${domain}`,
    labelHint: "Se já estiver registrado, ele recebe os novos endereços.",
    addressLines: "Endereços IP, um por linha",
    addressHint: "IPv4 ou IPv6, como 203.0.113.10 e 2001:db8::10.",
    saved: "O registro já conhece o servidor de nomes.",
    question: (host) => `Excluir ${host}?`,
    consequence: "Os domínios que o utilizam deixam de ser encontrados.",
    removal: "Excluir um servidor de nomes",
    noList: "O registrador não tem uma lista deles. Informe então o nome do que deve ser excluído.",
    removed: "O servidor de nomes foi excluído.",
  },
  release: {
    title: "Mudança para outro provedor",
    hint: "Os domínios do Reino Unido são entregues à tag do novo provedor. O domínio então sai daqui imediatamente, e não podemos mais alterar nada nele.",
    tag: "Tag do novo provedor",
    tagHint: "O novo provedor informa qual é. Ela também é chamada de IPS tag.",
    send: (domain) => `Entregar ${domain}`,
  },
  removal: {
    title: "Exclusão do domínio",
    hint: "Um domínio de que você não precisa mais simplesmente expira se não for renovado. Só é preciso excluí-lo se ele deve desaparecer antes disso.",
    remove: "Excluir o domínio",
    question: (domain) => `Excluir ${domain} definitivamente?`,
    consequence:
      "Sites e e-mails com este nome param de funcionar imediatamente, e outra pessoa pode registrá-lo. O que já foi pago não é devolvido.",
  },
};
