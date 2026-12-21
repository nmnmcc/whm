---
title: Panels, registrars and payments
description: What each panel, registrar, payment provider and tax authority can do, what to set up on its side, and what happens when one does not answer.
order: 6
---

wsctl speaks to ten panels, three registrars, two payment providers and two tax authorities, and it takes bank
transfers. There are no others, and no plugins to add some. [Contributing](contributing.md#add-a-panel) says what a new
one takes.

All of these connections are tested against simulated systems and not against live accounts so far. Try yours in its test
environment first, with each thing that you will need: set up, suspend, reactivate, change, delete.

## When another system does not answer

wsctl first writes down what is to be done, in the same transaction as the reason for it, and does it in the background
after that. So a payment is booked whether or not the panel is there at that moment.

What happens then depends on the answer:

| The other system                                | wsctl                                                                                                   |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| does it                                         | notes it, and tells the customer by mail                                                                |
| cannot be reached, or answers with nonsense     | tries again after 10 seconds, 30 seconds, 90 seconds and so on, 8 times in all within about three hours |
| refuses, such as for a package it does not know | gives up at once, as asking again would not help                                                        |

What was given up is in **Reports → Failed work**, and the staff get a mail about it. Once the cause is gone, press **Try
again**. If you did it by hand, press **Dismiss**.

Each call and its answer is in **Reports → Module calls**, without passwords and keys, for as many days as **Keep the module log for**
says. wsctl waits a minute for an answer. If one got lost, it finds out whether the thing was done, so that no account
is made twice and no domain is ordered twice.

## Panels

A server is added in **Setup → Servers**. The product says what the panel is told, and which group of servers it can be set
up on. Disabled servers and those that are full take nothing new. Of the others, each group takes, as **Setup → Servers**
says below the list of servers:

- **The emptiest first**: the server with the smallest share of its limit if all servers of the group have a limit, and
  else the one with the fewest services. Groups fill so unless they are told otherwise, and so do products without a group.
- **One after the other**: each server in turn, in the order in which they were added, after the one that took the
  latest service.

If none has room, the work fails with a message that says so.

wsctl chooses the user name, from the domain and four random characters, and a password of 20 characters with signs such
as `!` or `%`. Both are in the welcome mail. In **Setup → Orders and services**, under **New accounts at panels**, names
can be eight random characters instead, and passwords longer, or without signs for panels and programs that handle them
badly. A suspension that staff give no reason for says that it is a decision of the staff.

Each panel sets up, suspends, reactivates and deletes accounts, changes their plan and their password. Beyond that:

| Panel         | Usual port | Signs in with                  | Shows what is used | Signs the customer in | Limits from options          | Start, shut down, restart, reinstall | Lists its accounts |
| ------------- | ---------- | ------------------------------ | ------------------ | --------------------- | ---------------------------- | ------------------------------------ | ------------------ |
| cPanel & WHM  | 2087       | user and API token             | disk               | yes                   | 11                           | no                                   | yes                |
| DirectAdmin   | 2222       | user and login key or password | disk and traffic   | no                    | 20                           | no                                   | yes                |
| HestiaCP      | 8083       | access key and secret key      | disk and traffic   | no                    | no                           | no                                   | yes                |
| InterWorx     | 2443       | e-mail and password, or a key  | disk and traffic   | no                    | 14                           | no                                   | yes                |
| Plesk         | 8443       | user and password, or a key    | no                 | no                    | add-on plans                 | no                                   | yes                |
| Proxmox VE    | 8006       | API token                      | disk of containers | no                    | cores, memory, disk          | yes                                  | no                 |
| Virtualizor   | 4085       | API key and API password       | disk and traffic   | no                    | cores, memory, disk, traffic | yes                                  | no                 |
| SolusVM 2     | 443        | API token                      | disk and traffic   | no                    | plan                         | yes                                  | no                 |
| Hetzner Cloud | 443        | API token                      | no                 | no                    | server type                  | yes                                  | no                 |
| Pterodactyl   | 443        | API key                        | disk               | no                    | all of its settings          | yes                                  | no                 |

cPanel & WHM, DirectAdmin, InterWorx and Plesk need a domain, except for a reseller at Plesk. Proxmox VE changes cores
and memory, and a larger disk for containers, and the password of virtual machines only if they have cloud-init, from
their next start. Virtualizor changes neither the plan nor the password of a machine, SolusVM 2 and Hetzner Cloud not its
password.

Once a day, wsctl asks each server what its running services use, and keeps the answer of each day. The page of a
service shows what it uses now and the most of the last 30 days. **Reports → Fullest accounts** has every service that
answered in the last week, those nearest to their limits first. A server that does not answer is written in the log of
wsctl, and asked again the next day.

If a server has a certificate that it made itself, switch off **Check its certificate** for it. Whoever sits between
wsctl and the server can then read what wsctl sends, so give it a real certificate if you can.

**A product without a panel** is set up by staff. What they do on its page changes the status and tells the customer, and the
rest is done by hand. When wsctl itself sets up, suspends, reactivates, deletes or changes such a service, after a payment,
a debt or a wish of the customer, it opens a ticket in the **Department for work by hand** of **Setup → Orders and
services**, if one is chosen. The ticket belongs to the customer and names the service. Its message is a note for staff,
so the customer hears of it only when staff answer.

### cPanel & WHM

Make an API token in WHM, for `root` or for a reseller, with the right to create, change, suspend and delete accounts and to
create user sessions. **Package** is the name of the package in WHM, with the prefix of the reseller if there is one.
With **Keep the DNS zone**, the domain of a deleted account stays in the DNS of the server, for instance if its mail is
elsewhere.

Customers go from the page of their service to cPanel, or directly to its mailboxes, files, databases, backups or
domains, or to webmail, without a password.

Staff whose role has **Sign in to the panels of servers** go from the page of the server to WHM with **Sign in to the
panel**, as the user of the token, without its password. The log says who did.

### DirectAdmin

Make a login key for an administrator or a reseller. The account gets the **IP address** of the product, or that of the
server if the product has none. One of them has to be there.

With **Reseller account**, each service is a reseller, made with the reseller package that **Package** names. Only an
administrator makes resellers, so wsctl needs the login key of one. The reseller's own domain is at the main address of
the server, and the product has no IP address.

- Options can set the disk space and the traffic of a reseller, which DirectAdmin then calls a custom package. It takes
  its other limits only together with everything else that a reseller may do, and its documentation does not say what
  that is. So they stay those of the package, and wsctl makes or changes no reseller whose options set one.
- To suspend a reseller also suspends all users that it made, and to delete a reseller also deletes all of them.
- What a reseller uses is what it and its users use together, of the limits of the reseller. DirectAdmin tells this only
  through its newer interface, under `/api`.

### HestiaCP

Make an access key as the first administrator of HestiaCP, under **Access Keys** with all permissions, or on the server
with `v-add-access-key admin '*' wsctl json`, where `admin` is the name of that administrator. Enter the access key and
its secret key. In the settings of the server, the API has to be on and to allow the address of wsctl's server.

Each service is a user of its own, with the user name from wsctl and the e-mail address and the language of the
customer. Its domain gets a website, a DNS zone and mail, as far as the package allows, at the **IP address** of the
product, or at one that HestiaCP chooses.

- **Package** is the name of a package in HestiaCP. It holds all limits of a user, so an option can only choose another
  package. HestiaCP refuses a package that is smaller than what the user uses already.
- HestiaCP keeps no reason for a suspension, and changes no password while a user is suspended.
- To delete means to delete the user with all its domains, databases and cron jobs. Its backups stay on the server.
- A name loses its quotes and angle brackets, which HestiaCP does not take. A password that begins with `/tmp/` is
  refused, as HestiaCP would read it from a file of that name.
- HestiaCP counts what a user uses from time to time, so a new user shows nothing at first.

wsctl cannot sign the customer in to HestiaCP: it has no documented way.

### InterWorx

wsctl speaks to NodeWorx, where administrators and resellers work. It signs in with the e-mail address and the password
of a NodeWorx user, or with an API key from **NodeWorx › API Key**: leave the **E-mail address** empty and paste the key
with its first and its last line. The key of a reseller lets wsctl do what that reseller may do.

Each service is a SiteWorx account with the domain of the service as its master domain and the user name from wsctl as
its Unix user. Its owner signs in to SiteWorx with the e-mail address of the customer. The account gets the **IP
address** of the product, or that of the server, and the language of the customer where InterWorx has it.

- **Package** is the name of a SiteWorx package. InterWorx copies the limits of a package into an account and keeps them
  when the package changes. So wsctl reads the package and sends all its limits when it makes or changes an account, and
  what was changed by hand in NodeWorx is then lost.
- To suspend shows the reason to the customer at the sign-in of SiteWorx. After a reactivation, InterWorx needs up to
  five minutes to let the customer in again.
- A new password is also that of the account's own FTP account.
- To delete means to delete all files and data of the account.
- A limit of `unlimited` is 999999999 at InterWorx, as in its package Unlimited.

wsctl cannot sign the customer in to SiteWorx: what InterWorx answers to that is not documented.

### Plesk

wsctl signs in with a user and a password, or with a secret key. For a key, run `plesk bin secret_key --create` on the
server and leave the **User name** empty. With `-ip-address` and the address of wsctl's server after it, Plesk refuses
the key from anywhere else.

Each service becomes a customer of its own in Plesk, with one subscription to the **Service plan**. When the service is
deleted, so is this customer, if wsctl made it. An IP address is needed as with DirectAdmin.

With **Reseller account**, each service is a reseller instead, with the reseller plan that **Service plan** names. It gets
no website, so it needs no domain, and the product has no IP address. Only the administrator of Plesk manages resellers,
so wsctl has to sign in as the administrator, or with a key of theirs.

- Options can choose another reseller plan. Plesk gives add-on plans only to subscriptions, so wsctl makes or changes no
  reseller whose options name one.
- To suspend a reseller disables it, and to delete one removes it with all its settings. Plesk's documentation does not
  say what becomes of the reseller's customers and their subscriptions when it is suspended or deleted. Try both with a
  reseller that has a customer of no value before you sell resellers.

### Proxmox VE

Make an API token, such as `root@pam!billing`, and enter this as its name. If the token has its own permissions, it needs
those to make, change, start, stop and delete guests, on the storage as well.

- A **Container (LXC)** is made from a **Container template**, with an address from DHCP. Its user is `root`.
- A **Virtual machine (QEMU)** is a full clone of a template. It keeps the disk and the network of that. With **Use
  cloud-init** it gets a user and a password.
- wsctl marks each guest with the tag `wsctl-` and the ID of the service. Leave the tag there. wsctl does nothing to a
  guest that does not have it, as Proxmox gives the ID of a deleted guest to the next one.
- To suspend means to stop the guest, hard.
- To delete means to delete its disks too, and to take it off the lists of backup jobs and replication. Backups themselves
  stay.
- If making a guest fails for good, look for one that was left behind.
- To reinstall means to stop the guest and make it anew from the template, with the same ID and the same settings. A
  virtual machine is deleted and cloned again. What was on its disks is lost.

Staff start, shut down, restart and reinstall a guest on the page of its service. Customers can do on theirs what
**What customers may do to their machines** in **Setup → Orders and services** allows. Each of these is in the log.

### Virtualizor

Make an API pair in Virtualizor under **API Credentials**, and enter its key as the **API key** and its password as the
**API password**. If you restrict the pair to some addresses, allow the one of wsctl's server. wsctl speaks to the master,
at port 4085, which has a certificate that it made itself until you give it another.

A product names the **Plan ID**, the **Operating system ID** of the template, the **Server ID** where machines are made, of
which the master is 0, and how many **IPv4 addresses** a machine gets. **CPU cores** and **Memory (MB)** count instead of
those of the plan, if they are given.

- A machine belongs to a user of Virtualizor, who signs in to its panel with the e-mail address of the customer. wsctl
  makes the user with the first machine of a customer, with the password of that service, and all later machines of the
  customer belong to the same user. Users stay when their machines are deleted.
- The host name of a machine is the domain of its service, or else the user name that wsctl chose. If the answer to the
  creation of a machine gets lost, wsctl takes the machine of the user with this host name. So give the machines of one
  customer different domains.
- wsctl keeps the ID of each machine and of its user, and does nothing to a machine that has another user now.
- To suspend and to reactivate are those of Virtualizor, which stop a machine and keep its user from starting it.
- To shut down asks the system of the machine to end. To reinstall installs the template anew, with the password of the
  service; what was on the disk is lost.
- What a machine uses is what Virtualizor counts on its active server.

wsctl cannot set the password of a machine later, as Virtualizor changes it only together with settings that it would
reset. A machine keeps the plan that it was made with: when the product or an option changes, only the cores, the memory,
the disk and the traffic change with it. Virtualizor does not answer with what it made, so wsctl looks for a new machine
in the list of all machines, and tries again later if it is not there yet.

### SolusVM 2

Make an API token of an administrator of SolusVM and enter it as the **API token**. The server is the one of SolusVM's
management, at port 443; it needs no user name.

A product names the **Project ID** of a project of that administrator, in which all machines are made, and the **Plan
ID**, the **Location ID** and the **Operating system ID** of the image.

- Customers have no user in SolusVM and do not sign in there, as with what SolusVM calls prepaid billing.
- wsctl writes `wsctl-` and the ID of the service as the description of each machine, which is how it finds a machine
  that an earlier attempt made. Leave the description as it is: wsctl does nothing to a machine that does not have it.
- The host name of a machine is the domain of its service, or else the user name that wsctl chose. The root password is
  the one of the service.
- To suspend and to reactivate are those of SolusVM, which stop a machine and keep it from being started.
- To shut down asks the system of the machine to end, and so does a restart. To reinstall installs the image of the
  product anew; what was on the disk is lost, and SolusVM takes no password for it.
- What a machine uses is its disk and the traffic in both directions. SolusVM does not document the units of its
  traffic limits, so wsctl shows none.

wsctl cannot set the password of a machine later, as SolusVM only makes a new one of its own. A change of the plan
resizes the machine; SolusVM refuses to make a disk smaller. SolusVM does its work after it has answered, so a machine
may still be being made, or deleted, for a while.

### Hetzner Cloud

In the Hetzner Console, choose the project where the machines shall be, and generate a token under **Security → API
Tokens**. A token belongs to one project, so a server in wsctl is a project: its host name is `api.hetzner.cloud`, at port
443, and it needs no user name.

A product names the **Server type**, such as `cpx22`, the **Image**, such as `ubuntu-24.04`, and the **Location**, such
as `nbg1`.

- Customers have no access to Hetzner, as all machines are in the project of the operator.
- wsctl gives each machine the label `wsctl-service` with the ID of its service, which is how it finds a machine that an
  earlier attempt made. Leave the label there: wsctl does nothing to a machine that does not have it.
- The name of a machine is the domain of its service, or else the user name that wsctl chose. Hetzner wants it to be
  unique in the project, so give the machines of all customers different domains.
- Hetzner takes no root password. wsctl gives the machine cloud-init user data that sets the password of the service for
  `root` as it starts for the first time, and again when it is reinstalled. So the image needs cloud-init, and the
  password is written in the user data, which Hetzner keeps with the machine. Customers should change it once they have
  signed in.
- To suspend means to turn the machine off, hard, and to reactivate to turn it on. Hetzner has nothing in between.
- To shut down asks the system of the machine to end, and so does a restart. To reinstall makes the machine anew from the
  image of the product; what was on its disk is lost.
- To change the server type, wsctl shuts the machine down, waits until it is off, and lets Hetzner copy it to the new
  type, which starts it again. The disk grows with the type, so a type with a smaller disk is refused later.

wsctl cannot set the password of a machine later, as Hetzner only makes a new one of its own. It does not show what a
machine uses: Hetzner tells its traffic, but not how full its disk is.

### Pterodactyl

wsctl speaks to Pterodactyl 1.x and 2.0. On 2.0, enter the Client API key of a root administrator, which opens both the
Application API and the Client API. On 1.x, enter an Application API key: it makes, suspends, changes, reinstalls and
deletes servers and changes passwords, but Pterodactyl refuses it for starting, stopping and restarting a server and for
what a server uses, as those are in the Client API alone. The server needs no user name; its port is the one of the web
server of the panel.

A product names the **Egg ID**, the **Docker image** and the **Startup command** of the egg, its **Variables** as a JSON
object such as `{"SERVER_JARFILE": "server.jar"}`, the **Location ID** where Pterodactyl chooses a node and free ports,
and the limits: memory, swap, disk, processor, block I/O weight, databases, additional ports and backups.

- A server belongs to the user of Pterodactyl with the e-mail address of the customer. wsctl makes the user with the
  first server of a customer, with the password of that service, and all later servers of the customer belong to the same
  user. Users stay when their servers are deleted. Pterodactyl 2.0 sends a new user a mail.
- Pterodactyl wants the name of a user in two parts. wsctl proposes them from the name of the customer, as for domains; a
  person with one name has it in both.
- Each server has the ID of its service as its external ID, which is how wsctl finds it, also when an earlier attempt
  made it. Leave the external ID as it is.
- To suspend and to reactivate are those of Pterodactyl. To shut down sends the signal that stops a server gracefully,
  and to restart one that stops it and starts it again.
- A new password is that of the user, so it is the same for all servers of the customer.
- What a server uses is its disk. Pterodactyl does not say for which time it counts traffic, so wsctl does not show it.

When the product or an option changes, the limits change with it; the egg, the image, the startup command and the
variables stay those that the server was made with.

### Options that change a setting

A configurable option can change what the panel is told. Its **Name at the panel** is a setting of the product, a limit
or an add-on plan, and the form offers those that the modules of its products know. The **Value at the panel** of each
choice is the value. For a quantity, the panel is told the number.

- **cPanel & WHM**: the package, and as limits disk space, traffic, domains, subdomains, parked domains, mailboxes,
  mailing lists, databases, FTP accounts, CGI and shell.
- **DirectAdmin**: the package, and as limits disk space, traffic, domains, subdomains, parked domains, mailboxes,
  forwarders, mailing lists, autoresponders, databases, FTP accounts, anonymous FTP, CGI, PHP, shell, cron jobs, SSL,
  spam filter, DNS records and system information. Of a reseller, only the package, disk space and traffic.
- **HestiaCP**: the package.
- **InterWorx**: the package, and as limits disk space, traffic, secondary domains, subdomains, pointer domains,
  mailboxes, aliases, autoresponders, databases, FTP accounts, CGI, cron jobs, SSL and DNS records.
- **Plesk**: the service plan and add-on plans. Of a reseller, only the reseller plan.
- **Proxmox VE**: the cores, the memory, the disk, the template or the machine to clone, the kind of guest, the node, the
  storage, the bridge, cloud-init and whether it starts.
- **Virtualizor**: the plan, the operating system, the server, the number of IPv4 addresses, the cores and the memory, and
  as limits disk space and traffic, in whole gigabytes.
- **SolusVM 2**: the plan, the location and the operating system. The plan alone can change later.
- **Hetzner Cloud**: the server type, the image and the location. The server type alone can change later.
- **Pterodactyl**: all of its settings but the variables. Only the limits can change later.

Disk space and traffic are in gigabytes; a value of `unlimited` lifts the limit. Counts are whole numbers. What can be
switched on or off is `1` or `0`. A limit from an option counts instead of the one of the package, both when the account
is made and when it changes. DirectAdmin then calls the package `custom`. An **Add-on plan** is named by its value as in
Plesk; each option can give one, and Plesk takes away those that no option gives any more.

If the customer changes an option later, only the package or plan, the limits, the add-on plans, the cores, the memory
and, for containers, the disk can change with it. Proxmox refuses to make a disk smaller.

### Accounts that wsctl did not make

wsctl reads all accounts of a server whose panel lists them, as the table above says, compares them with its services,
and [takes them over](first-steps.md#customers-you-already-have). It finds the account of a service by what the panel told it when the
account was made or taken over, else by the user name, and then by the domain. A service entered by hand is found by its
user name at cPanel, DirectAdmin and HestiaCP, and by its domain at InterWorx and Plesk, but by its user name if it is a
reseller at Plesk.

- Accounts that a reseller made are left out. At DirectAdmin and Plesk these are the accounts of the resellers' customers;
  at cPanel, those that a reseller owns; at InterWorx, those of every NodeWorx user but the one that wsctl signs in as.
  With the token of a reseller, cPanel and DirectAdmin show only that reseller's accounts.
- HestiaCP has no resellers. Its administrators and the servers of a DNS cluster are users too, and are left out.
- DirectAdmin calls the package of an account whose limits were changed `custom`. wsctl takes that as no plan, so these
  accounts need a product that is there already.
- Resellers of DirectAdmin and Plesk are listed without their package or plan, as a new product made from it would make
  accounts of users. They need a product that is there already. Plesk lists its resellers if wsctl signs in as its
  administrator.
- InterWorx tells the package of an account only if NodeWorx lists that package.
- Plesk names the plan of a subscription only if it is one of the administrator's. The user name is the one of its files.
- Guests of Proxmox VE that wsctl did not make cannot be compared or taken over: wsctl would not touch them. Neither can
  machines of Virtualizor, which tells neither their plan nor whether they are suspended, nor those of SolusVM 2 and
  Hetzner Cloud, nor servers of Pterodactyl.

## Registrars

A registrar is entered in **Setup → Registrars**, and chosen for each extension in **Catalog → Domain extensions**.

| What wsctl does there                                  | Namecheap               | NameSilo                 | ResellerClub   |
| ------------------------------------------------------ | ----------------------- | ------------------------ | -------------- |
| Look up, register, transfer, renew                     | yes                     | yes                      | yes            |
| Name servers, transfer lock, private registration data | yes                     | yes                      | yes            |
| Transfer code                                          | only on its own website | mailed to the registrant | shown in wsctl |
| Test environment                                       | an account of its own   | a key of its own         | a demo account |

**All three let in only addresses that they know.** Allow the public IPv4 address of your server there: in Namecheap's
whitelist under API Access, at the key in NameSilo's API Manager, and in ResellerClub's settings for the API. For Namecheap,
enter it in wsctl as well.

- You pay the registrar from your balance there. wsctl does not look at it. Switch off automatic renewal there for
  domains that wsctl renews, as wsctl orders each renewal itself when it is paid. At NameSilo, wsctl registers domains
  without it.
- Registrars ask for things that not everybody has. What is missing is filled with what comes nearest: `00000` for a missing
  postcode, the city for a missing province, the only name for a missing family name.
- **ResellerClub** wants to know more about the registrant for some extensions of countries than wsctl asks for.
  Register those domains by hand.
- Names that the registrar calls premium cannot be ordered. Customers are asked to write to you.

Once a day, or as often as **Check domains every** says, wsctl compares each domain with its registrar and takes over
the day when it expires, its name servers, and whether it left. So it notices by itself when a transfer has arrived. A
renewal that was paid and did not happen is ordered again with each daily work.

### Domains without a registrar

If an extension has no registrar, or wsctl cannot do what it takes, staff do it. wsctl cannot tell whether a name is
free, and takes the order all the same.

When such a domain is paid, **Reports → Failed work** has an entry that says that the registrar cannot do this, and the staff
get a mail. Register the domain, then choose **Edit the domain**, enter the status and the day when it expires, and dismiss
the entry. For a renewal that was paid, the entry comes back every day until the new day is entered.

## Payment providers

They are in **Setup → Payment providers**. Switching one off ends new payments only. What was paid before still arrives, and
can be paid back.

| What it can do           | Stripe                | PayPal               | Bank transfer        |
| ------------------------ | --------------------- | -------------------- | -------------------- |
| Pay an invoice           | on a page of Stripe   | on a page of PayPal  | by your instructions |
| Keep a card for renewals | yes                   | no                   | no                   |
| Pay back from wsctl      | yes                   | yes                  | no, only note it     |
| Test environment         | keys of the test mode | **Test environment** |                      |

wsctl never sees the number of a card. It books a payment only when the provider has confirmed it: by a signed
notification, or because wsctl asked. If a payment cannot be booked, for example because it is in another currency,
**Reports → Module calls** has it as `booking`, since the money has moved.

### Stripe

1. Enter the **Secret key** of the test mode, which begins with `sk_` or `rk_`.
2. In Stripe, create a webhook endpoint with the address `https://my.example.com/api/gateways/stripe/notifications`, with
   your own `WSCTL_URL` in front. The form shows the address and these events:

   ```text
   checkout.session.completed
   checkout.session.async_payment_succeeded
   checkout.session.async_payment_failed
   payment_intent.processing
   payment_intent.succeeded
   payment_intent.payment_failed
   charge.refunded
   refund.created
   refund.updated
   ```

3. Enter its **Webhook signing secret**, which begins with `whsec_`.
4. Decide whether to **Save cards for renewals**, and switch on **Offer it to customers**.

Customers can pay by whatever you have switched on in Stripe, not only by card.

The clock of your server has to be right: a notification that is more than five minutes old is turned away.

### PayPal

1. In PayPal's developer dashboard, create an app and enter its **Client ID** and **Secret**.
2. In the same app, create a webhook with the address `https://my.example.com/api/gateways/paypal/notifications` and the
   events `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.PENDING`, `PAYMENT.CAPTURE.DENIED`, `PAYMENT.CAPTURE.DECLINED`
   and `PAYMENT.CAPTURE.REFUNDED`. Enter its **Webhook ID**.

PayPal takes the money only when the customer comes back to wsctl. Who closes the window before that has not paid.

PayPal refuses an invoice number that it has seen before. Two installations on one account, or an installation that was set
up anew, need different formats for their invoice numbers. It takes Hungarian forints, Japanese yen and Taiwan dollars in whole
units only.

### Bank transfer

Write the instructions in every language that your customers read: bank, account holder, account number. The customer sees
them with the amount and the number of the invoice, which they give with the transfer. When the money is there, staff open
the invoice and choose **Enter a payment**. If one transfer is for several invoices, note it from the page of the customer with
**Note a payment**. wsctl does not read statements of accounts.

### If notifications do not arrive

A notification that wsctl turns away, mostly because a secret is wrong, is written into **Reports → Module calls** as
`notification`, at most once an hour. If nothing is there either, the provider does not reach you: look at its own list of
deliveries, and whether your web server lets the address through without a sign-in of its own.

## Tax authorities

They say whether the VAT number of a customer is valid. [Billing](billing.md#reverse-charge) says what wsctl makes of
the answer. Switch them on in **Setup → Tax authorities**.

|                      | VIES                                                               | HMRC                                  |
| -------------------- | ------------------------------------------------------------------ | ------------------------------------- |
| Knows the numbers of | the member states of the European Union, and Northern Ireland (XI) | the United Kingdom (GB)               |
| Needs                | nothing                                                            | an application, which is free         |
| Proves a question to | operators with a VAT number of the European Union or with XI       | operators with a VAT number of the UK |

VIES passes each question on to the member state. Some of them are away for hours now and then, and some do not tell the
name and the address that belong to a number.

The rates of the member states come from a third place, TEDB of the European Commission, which needs no account. wsctl
asks it only if a [tax rule follows them](billing.md#rates-of-the-european-union).

For HMRC, register at the [Developer Hub](https://developer.service.hmrc.gov.uk), add an application for production,
subscribe it to the API **Check a UK VAT number**, version 2, and enter its **Client ID** and **Client secret**. HMRC looks at
each application before it opens production to it. The **Test environment** only knows
invented numbers.
