/** What the plugin says, in every language of wsctl. */
import { Plugin } from "@nmnmcc/wsctl/plugin";

/** The plugin brings one module, so what it says of itself is what it says of that. */
const words = <Module extends { readonly about: string }>(module: Module) => ({
  about: module.about,
  panels: { solusvm1: module },
});

export const texts = Plugin.texts({
  en: words({
    label: "SolusVM 1",
    about: "Virtual machines",
    access: {
      user: {
        name: {
          label: "API ID",
          hint: "In SolusVM under Configuration > API Access, added for the IP address of this server.",
        },
        secret: { label: "API key" },
      },
    },
    settings: {
      virtualization: {
        label: "Virtualization",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: {
        label: "Node",
        hint: "Empty: a node of the group",
      },
      nodeGroup: { label: "Node group ID", hint: "Where no node is named, SolusVM chooses one of this group." },
      planName: { label: "Plan name", hint: "The name of the plan in SolusVM. A machine gets its resources from it." },
      osTemplate: {
        label: "Operating system template",
        hint: "Without the extension, such as centos-7-x86_64",
      },
      ips: { label: "IPv4 addresses" },
    },
  }),
  "zh-Hans": words({
    label: "SolusVM 1",
    about: "虚拟机",
    access: {
      user: {
        name: { label: "API ID", hint: "在 SolusVM 的 Configuration > API Access 中为本服务器的 IP 地址添加。" },
        secret: { label: "API 密钥" },
      },
    },
    settings: {
      virtualization: {
        label: "虚拟化类型",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: { label: "节点", hint: "留空：节点组中的节点" },
      nodeGroup: { label: "节点组 ID", hint: "未指定节点时，SolusVM 会从该组中选择一个节点。" },
      planName: { label: "方案名称", hint: "SolusVM 中方案的名称。机器的资源取自该方案。" },
      osTemplate: {
        label: "操作系统模板",
        hint: "不含扩展名，例如 centos-7-x86_64",
      },
      ips: { label: "IPv4 地址数" },
    },
  }),
  "zh-Hant": words({
    label: "SolusVM 1",
    about: "虛擬機器",
    access: {
      user: {
        name: { label: "API ID", hint: "在 SolusVM 的 Configuration > API Access 中為本伺服器的 IP 位址新增。" },
        secret: { label: "API 金鑰" },
      },
    },
    settings: {
      virtualization: {
        label: "虛擬化類型",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: { label: "節點", hint: "留空：節點群組中的節點" },
      nodeGroup: { label: "節點群組 ID", hint: "未指定節點時，SolusVM 會從該群組中選擇一個節點。" },
      planName: { label: "方案名稱", hint: "SolusVM 中方案的名稱。機器的資源取自該方案。" },
      osTemplate: {
        label: "作業系統範本",
        hint: "不含副檔名，例如 centos-7-x86_64",
      },
      ips: { label: "IPv4 位址數" },
    },
  }),
  ja: words({
    label: "SolusVM 1",
    about: "仮想マシン",
    access: {
      user: {
        name: {
          label: "API ID",
          hint: "SolusVM の Configuration > API Access で、このサーバーの IP アドレスに対して追加します。",
        },
        secret: { label: "API キー" },
      },
    },
    settings: {
      virtualization: {
        label: "仮想化方式",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: { label: "ノード", hint: "空欄：グループのノード" },
      nodeGroup: {
        label: "ノードグループ ID",
        hint: "ノードを指定しない場合、SolusVM がこのグループからノードを選びます。",
      },
      planName: { label: "プラン名", hint: "SolusVM のプラン名です。マシンのリソースはこのプランから取られます。" },
      osTemplate: {
        label: "OS のテンプレート",
        hint: "拡張子なし（例：centos-7-x86_64）",
      },
      ips: { label: "IPv4 アドレス数" },
    },
  }),
  de: words({
    label: "SolusVM 1",
    about: "Virtuelle Maschinen",
    access: {
      user: {
        name: {
          label: "API-ID",
          hint: "In SolusVM unter Configuration > API Access, für die IP-Adresse dieses Servers angelegt.",
        },
        secret: { label: "API-Schlüssel" },
      },
    },
    settings: {
      virtualization: {
        label: "Virtualisierung",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: {
        label: "Knoten",
        hint: "Leer: ein Knoten der Gruppe",
      },
      nodeGroup: { label: "Knotengruppen-ID", hint: "Ist kein Knoten genannt, wählt SolusVM einen aus dieser Gruppe." },
      planName: {
        label: "Name des Plans",
        hint: "Der Name des Plans in SolusVM. Eine Maschine erhält daraus ihre Ressourcen.",
      },
      osTemplate: {
        label: "Betriebssystem-Vorlage",
        hint: "Ohne Dateiendung, zum Beispiel centos-7-x86_64",
      },
      ips: { label: "IPv4-Adressen" },
    },
  }),
  fr: words({
    label: "SolusVM 1",
    about: "Machines virtuelles",
    access: {
      user: {
        name: {
          label: "ID d’API",
          hint: "Dans SolusVM, sous Configuration > API Access, ajouté pour l’adresse IP de ce serveur.",
        },
        secret: { label: "Clé d’API" },
      },
    },
    settings: {
      virtualization: {
        label: "Virtualisation",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: {
        label: "Nœud",
        hint: "Vide : un nœud du groupe",
      },
      nodeGroup: {
        label: "Identifiant du groupe de nœuds",
        hint: "Si aucun nœud n’est indiqué, SolusVM en choisit un dans ce groupe.",
      },
      planName: { label: "Nom du plan", hint: "Le nom du plan dans SolusVM. Une machine en reçoit ses ressources." },
      osTemplate: {
        label: "Modèle de système d’exploitation",
        hint: "Sans l’extension, par exemple centos-7-x86_64",
      },
      ips: { label: "Adresses IPv4" },
    },
  }),
  "pt-BR": words({
    label: "SolusVM 1",
    about: "Máquinas virtuais",
    access: {
      user: {
        name: {
          label: "ID da API",
          hint: "No SolusVM, em Configuration > API Access, adicionado para o endereço IP deste servidor.",
        },
        secret: { label: "Chave de API" },
      },
    },
    settings: {
      virtualization: {
        label: "Virtualização",
        choices: { openvz: "OpenVZ", xen: "Xen", "xen hvm": "Xen HVM", kvm: "KVM" },
      },
      node: {
        label: "Nó",
        hint: "Vazio: um nó do grupo",
      },
      nodeGroup: {
        label: "ID do grupo de nós",
        hint: "Quando nenhum nó é informado, o SolusVM escolhe um deste grupo.",
      },
      planName: { label: "Nome do plano", hint: "O nome do plano no SolusVM. A máquina recebe dele seus recursos." },
      osTemplate: {
        label: "Modelo de sistema operacional",
        hint: "Sem a extensão, por exemplo centos-7-x86_64",
      },
      ips: { label: "Endereços IPv4" },
    },
  }),
});
