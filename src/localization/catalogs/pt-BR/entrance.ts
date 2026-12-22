import type { Entrance } from "../en/entrance.ts";

export const entrance: Entrance = {
  signIn: {
    title: "Entrar",
    email: "E-mail",
    password: "Senha",
    code: "Código",
    codeHint: "Os seis números do seu aplicativo autenticador ou um dos seus códigos de recuperação.",
    recoveryHint: "Se você não estiver com a sua chave de acesso: um dos seus códigos de recuperação.",
    secondTitle: "Falta uma etapa",
    orPasskey: "Usar uma chave de acesso",
    withPasskey: "Entrar com uma chave de acesso",
    forgotten: "Esqueceu a senha?",
    register: "Criar uma conta",
  },
  forgotten: {
    title: "Esqueceu a senha?",
    intro: "Digite seu e-mail e enviaremos um link para você escolher uma nova senha.",
    send: "Enviar o link",
    sent: "Se houver uma conta com este endereço, o link foi enviado. Ele vale por uma hora.",
  },
  choose: {
    title: "Escolher senha",
    password: "Nova senha",
    hint: (least: string) =>
      `Pelo menos ${least} caracteres. Algumas palavras que só você juntaria são fáceis de lembrar e difíceis de adivinhar.`,
    strength: {
      weak: "Força: fraca",
      fair: "Força: razoável",
      good: "Força: boa",
      strong: "Força: forte",
    },
    save: "Definir a senha",
    done: "Sua nova senha foi definida. Você já pode entrar com ela.",
  },
  confirm: {
    title: "Confirme que é você",
    intro: "O que você vai fazer exige certeza de que é você. Depois disso, não perguntamos de novo por dez minutos.",
    confirm: "Confirmar",
    nothing:
      "Você entrou de outra forma e não tem senha nem chave de acesso aqui. Entre de novo e depois repita o que queria fazer.",
    again: "Entrar de novo",
  },
  security: {
    title: "Acesso e segurança",
    how: "Como você entra",
    demanded: "Primeiro, configure uma segunda etapa. Sem ela, você não pode usar mais nada aqui.",
    ready: "Sua segunda etapa está configurada.",
    goOn: "Continuar",
    password: {
      title: "Senha",
      isSet: "Definida",
      isMissing: "Ainda não definida",
      next: "Nova senha",
      save: "Alterar senha",
      done: "Sua senha foi alterada. Todos os outros dispositivos foram desconectados.",
    },
    second: {
      isOn: "O acesso em duas etapas está ativo: além da senha, pedimos o seu aplicativo autenticador, uma chave de acesso ou um código de recuperação.",
      isOff:
        "O acesso em duas etapas está desativado. Com um aplicativo autenticador ou uma chave de acesso, ninguém consegue entrar apenas com a sua senha.",
    },
    totp: {
      title: "Aplicativo autenticador",
      isOn: (day: string) => `Ativo desde ${day}`,
      isOff: "Desativado",
      intro: "Um aplicativo no seu celular que mostra um novo código a cada 30 segundos.",
      start: "Configurar um aplicativo autenticador",
      scan: "Escaneie este código com o aplicativo autenticador do seu celular ou digite a chave abaixo dele.",
      picture: "Código para o seu aplicativo autenticador",
      key: "Chave",
      confirm: "Para confirmar, digite o código exibido.",
      turnOn: "Ativar",
      turnOff: "Remover o aplicativo autenticador",
      question: "Remover o aplicativo autenticador?",
      consequence: "Os códigos dele deixarão de valer aqui.",
    },
    passkeys: {
      title: "Chaves de acesso",
      none: "Nenhuma",
      about: (added: string, used: string | null) =>
        used === null
          ? `Adicionada em ${added}, nunca usada`
          : `Adicionada em ${added}, usada pela última vez em ${used}`,
      intro:
        "Seu celular, seu computador ou uma chave de segurança pode guardar uma chave de acesso. Com ela, você também pode entrar sem senha.",
      name: "Nome",
      nameHint: "Para você distinguir esta das outras, por exemplo “Notebook do trabalho”.",
      add: "Adicionar uma chave de acesso",
      added: "A chave de acesso foi adicionada.",
      remove: "Remover",
      question: (name) => `Remover a chave de acesso ${name}?`,
      consequence: "Ninguém mais poderá entrar com ela.",
    },
    codes: {
      title: "Códigos de recuperação",
      fresh: "Seus códigos de recuperação",
      freshHint:
        "Guarde-os em um lugar seguro, separados da sua senha. Com cada um, você pode entrar uma vez se tiver perdido todo o resto. Não vamos mostrá-los de novo.",
      kept: "Já guardei",
      renew: "Criar novos códigos",
      question: "Criar novos códigos?",
      consequence: "Os códigos atuais deixarão de funcionar.",
      left: (codes: string) => `Restantes: ${codes}`,
      intro: "Para o caso de você perder todo o resto. Cada um funciona uma vez.",
    },
  },
};
