# Plan : ISO Piloti simplifiée (style Alpine) et premier démarrage `piloti-login`

Statut : **décisions prises le 2026-12-20, jalons 1 à 4 écrits** (voir « Décisions » ci-dessous). Non
testé sur machine : `install-disk` de bout en bout et le premier boot restent à valider en QEMU/VM (§8).

## Décisions de l'utilisateur (2026-12-20)

1. Calamares est **supprimé** (pas d'installeur avancé).
2. **Pas de chiffrement** pour l'instant.
3. L'assistant du premier démarrage demande **la langue** du système (en, fr, es : peu de texte à traduire).
4. Compte administrateur par défaut : oui.
5. Wi-Fi au premier démarrage : oui (**pas encore fait**, voir README).
6. amd64 seulement.
7. L'installeur s'inspire des vieux installeurs Mac (grande icône ronde, titre léger, un écran par
   question, barre de progression « il reste environ N minutes ») avec le style Adwaita de Piloti
   (`ui/components/ui/assistant.tsx`). Demande : une ISO Debian qui démarre en live, propose le choix
du disque, copie le système très vite, puis au premier démarrage de la machine installée un
`piloti-login` sans aucun utilisateur demande nom, identifiant, mot de passe, fuseau horaire et
clavier (comme gnome-initial-setup).

## 1. Ce qui existe déjà (et se réutilise)

Le dépôt a déjà presque toute la chaîne. Le plan consiste surtout à **remplacer Calamares par
quelque chose de plus petit** et à **déplacer la création de l'utilisateur au premier boot**.

| Brique | Où | Réutilisation |
|---|---|---|
| ISO live Debian (live-build, trixie/sid, GRUB BIOS+EFI hybride) | `packaging/live-iso/build-image.sh`, `config/`, `custom/` | Telle quelle. L'ISO contient déjà `live/filesystem.squashfs`. |
| CI : build à chaque release, ISO jointe à la release | `.github/workflows/build-image.yml` | Telle quelle (+ un job de test QEMU, voir §8). |
| Installeur actuel : Calamares (partition, unpackfs du squashfs, users, grub) | `config/includes.chroot/etc/calamares/` | Gardé au début comme repli, puis retiré (jalon 4). Sa config prouve la méthode : `unpackfs` du squashfs, `bootloader` grub+EFI fallback, cleanup. |
| Nettoyage du live dans le système installé | `usr/lib/piloti-image/installed-cleanup.sh` | Repris presque tel quel : désactive autologin/ssh live, écrit `/etc/greetd/config.toml`. |
| greetd + greeter Piloti (React dans Domicile) | `rootfs/usr/bin/piloti-greeter`, `piloti-login`, `src/piloti-greeter*.tsx`, `src/apps/login/LoginScreenApp.tsx`, `src/platform/native/greeter.ts` | Base de l'écran de premier démarrage. `discoverGreeterUsers` lit déjà `/etc/passwd` : zéro vrai utilisateur = mode « premier démarrage ». |
| Session, clavier, locale | `piloti-session`, `check-keyboard.py`, `KeyboardLayoutSwitcher.tsx`, `core/xdg/` | Liste des claviers et fuseaux. |
| Essai VM / .deb | `scripts/try.sh`, `vm-try.sh`, `vm-build.sh` | Pour le greeter et la session. L'ISO, elle, se teste sous QEMU (§8). |

Limites connues du code actuel : le `README` du live-iso dit que le build « n'a pas été exécuté »
et que Calamares « n'a pas été lancé » : **la première étape est de vérifier ce que produit la CI
aujourd'hui** (jalon 0). Le greeter tourne sous l'utilisateur `_greetd` ; `pkexec` y est interdit
(`ARCHITECTURE.md`), donc il faut un autre chemin pour les actions root (§5).

## 2. Objectifs et non-objectifs

Objectifs
- Installation en **moins de 2 minutes** sur SSD, **5 écrans ou moins** : disque, confirmation,
  progression, redémarrage. Pas de choix de paquets, pas de compte, pas de langue à l'installation.
- Même ISO pour BIOS et UEFI, amd64 d'abord.
- Système installé identique au live (même squashfs), sans traces du live (utilisateur `user`,
  ssh ouvert, autologin).
- Premier démarrage : un seul assistant qui crée le compte et règle machine, langue, clavier, fuseau.
- Reproductible : tout se fait en CI, installation testable sans écran.

Non-objectifs (pour l'instant)
- Double boot, partitionnement manuel, LVM/RAID/btrfs.
- Installation réseau / choix de paquets (Piloti minimal seulement ; le reste via App Market / apt).
- arm64, Secure Boot signé par nous (on utilise shim+grub signés de Debian, voir §3).
- Remplacer live-build.

## 3. Architecture : options et recommandation

### 3.1 Construire l'image

| Option | + | − |
|---|---|---|
| **live-build** (déjà en place) | Fait l'ISO hybride BIOS/EFI, hooks, listes de paquets ; tout est écrit | Lent (20-60 min), un peu vieux ; Debian seulement |
| debootstrap + script maison | Contrôle total, simple | Il faut refaire l'ISO hybride, le boot, live-boot |
| mkosi | Moderne, sortie image disque ou ISO, bon pour CI | Réécriture complète ; l'ISO live Debian y est moins mûre |

**Recommandation : garder live-build.** Rien à gagner à réécrire ; l'effort va dans l'installeur.
Réévaluer mkosi seulement si on veut aussi des images disque prêtes à l'emploi (cloud/VM).

### 3.2 Copier le système

| Option | + | − |
|---|---|---|
| **Squashfs → ext4** (`unsquashfs`, ou `rsync` depuis le live monté) | Déjà dans l'ISO ; s'adapte à toute taille de disque ; partitions créées sur mesure ; UEFI/BIOS gérés par `grub-install` ; ~1 à 2 min | Un peu plus lent qu'un `dd` ; il faut réinstaller grub et régénérer fstab/machine-id |
| `dd` d'une image disque brute (compressée zstd) | Le plus rapide et le plus simple en apparence | Disque cible plus grand que l'image : `growpart` + `resize2fs` ; UUID de partitions/système de fichiers identiques sur toutes les machines (collisions) ; BIOS et EFI dans la même image fragile ; un seul schéma de partitions figé |
| Image btrfs `send/receive` | Instantané, snapshots | Impose btrfs, complexité |

**Recommandation : squashfs → ext4**, c'est la méthode de Calamares aujourd'hui, mais pilotée par
un script de 150 lignes. Le `dd` ne vaut que pour une version « appliance » plus tard.
Astuce vitesse : `unsquashfs -f -d /mnt` avec `-processors $(nproc)` ou `rsync -aHAX --info=progress2`
depuis `/run/live/rootfs/filesystem.squashfs/` ; la progression s'affiche en pourcentage.

### 3.3 Partitionnement (un seul schéma, sans question)

GPT, toujours, même en BIOS :
1. `bios_grub` 1 MiB (pour GRUB BIOS sur GPT)
2. ESP FAT32 300 MiB (`/boot/efi`)
3. racine ext4 = tout le reste (labels `piloti-root`, UUID tirés au hasard)

Pas de `/boot` séparé (sauf chiffrement, voir ci-dessous), pas de swap : zram (déjà
`systemd-zram-generator`) et un fichier swap optionnel plus tard. Même schéma que
`partition.conf` actuel (`erase`, ext4, ESP 300M).

### 3.4 BIOS + UEFI

Détection au lancement : `[ -d /sys/firmware/efi ]`. EFI : `grub-install --target=x86_64-efi
--efi-directory=/boot/efi --removable` **et** entrée NVRAM (`efibootmgr`), comme `installEFIFallback`.
BIOS : `grub-install --target=i386-pc` sur le disque. Secure Boot : paquets `shim-signed` et
`grub-efi-amd64-signed` de Debian, sans clé à nous (à confirmer dans l'ISO live-build, voir risques).

### 3.5 Chiffrement

Recommandation : **pas dans la première version**, prévu au jalon 5. Quand on l'ajoute : LUKS2 sur la
racine, `/boot` séparé non chiffré (ext4 512 MiB), `cryptsetup` + `cryptsetup-initramfs`, case à
cocher sur l'écran « Disque » avec saisie de la phrase de passe. Le déverrouillage se fait dans
l'initramfs (écran Plymouth) ; l'utilisateur est créé plus tard au premier boot, donc **pas
d'autologin possible avec chiffrement sans TPM** : il faudra une phrase de passe au démarrage dans
tous les cas. TPM2 (`systemd-cryptenroll`) = plus tard.

## 4. L'installeur : `piloti-install`

Deux parties, séparées pour pouvoir tester sans interface.

**Moteur** `usr/lib/piloti-image/install-disk` (shell ou Python, root, pas d'interface) :
`install-disk --disk /dev/vda --yes [--json-progress]`. Étapes :

1. Vérifier le disque (pas le disque du live, pas de montage actif, taille ≥ 8 GiB).
2. `sgdisk --zap-all`, créer les 3 partitions (§3.3), `mkfs.vfat`/`mkfs.ext4 -L piloti-root`, `udevadm settle`.
3. Monter sur `/target`, copier le squashfs (§3.2), 0 à 80 % de la progression.
4. Monter `/dev /proc /sys /run` et l'ESP, `chroot` : `fstab` par UUID, `/etc/machine-id` vidé
   (régénéré au 1er boot), hostname `piloti`, clés SSH d'hôte supprimées.
5. `installed-cleanup.sh` (repris) : retirer les unités live, l'utilisateur `user`, écrire
   `/etc/greetd/config.toml` **sans `[initial_session]`**.
6. Poser le marqueur `/var/lib/piloti/first-boot` (voir §5).
7. `update-initramfs -u`, `grub-install`, `update-grub`.
8. Démonter, `sync`, émettre `done`.

Sortie : une ligne JSON par événement (`{"step":"copy","percent":42}`) : l'interface et les tests la lisent.

**Interface** : une app Piloti (`src/apps/installer/`, React comme les autres) lancée en plein
écran dans la session live à la place de l'icône Calamares. Elle appelle le moteur par
`platform/shared/system-commands.ts` (règle du dépôt : jamais de CLI direct), via `sudo` (le live
user a déjà sudo sans mot de passe, comme `launch-installer`). Écrans : 1. Bienvenue + bouton
Installer / Essayer, 2. Choix du disque (liste `lsblk -J`, taille, modèle, avertissement « tout
sera effacé »), 3. Confirmation, 4. Progression, 5. « Redémarrer » (retire le média). Les textes
passent par `_()` avec `fr.json` / `es.json`. Le live reste utilisable pendant l'installation.

Variante sans écran : `piloti-install --disk … --yes` en console (utile pour QEMU/CI et pour un
futur démarrage `piloti.install=auto` sur la ligne de commande du noyau).

## 5. Premier démarrage : `piloti-login` en mode « configuration initiale »

### Déclenchement

greetd lance déjà `piloti-greeter` comme session par défaut. Au démarrage, l'écran regarde :
`/var/lib/piloti/first-boot` existe **et** aucun compte avec UID ≥ 1000 (`discoverGreeterUsers`
renvoie `[]`). Alors il affiche l'assistant au lieu de la liste d'utilisateurs. Sinon : login normal.
Le marqueur seul ne suffit pas (on peut le perdre) ; l'absence d'utilisateur seule non plus (une
image minimale sans compte, volontaire).

### Pages (une seule fenêtre, ~4 étapes)

1. **Langue et clavier** (aperçu en direct ; applique `localectl`/Domicile tout de suite pour que la frappe suivante soit juste ; réutilise `KeyboardLayoutSwitcher`).
2. **Fuseau horaire** (liste ou carte ; devine via `timedatectl` / locale / geoclue si le réseau est là).
3. **Compte** : nom complet, identifiant (suggestion tirée du nom, validé `^[a-z_][a-z0-9_-]{0,31}$`, refus des noms réservés), mot de passe + confirmation, case « administrateur » (cochée), nom de la machine (défaut `piloti-<id>` ou `<identifiant>-pc`).
4. **Récapitulatif**, puis création et connexion automatique à la nouvelle session.

### Qui fait le travail root ?

Le greeter tourne en `_greetd` et `pkexec` y est interdit. Proposition : un **service root
activé par socket** `piloti-firstboot.socket` → `piloti-firstboot.service` (`/usr/lib/piloti-image/firstboot`) :

- Socket Unix `/run/piloti-firstboot.sock`, lisible seulement par `_greetd`, active **uniquement
  si** `ConditionPathExists=/var/lib/piloti/first-boot`.
- Un seul message JSON : `{locale, keymap, timezone, hostname, fullname, username, password, admin}`.
  Le mot de passe passe par la socket, jamais par la ligne de commande ni les logs.
- Le service valide chaque champ **lui-même** (ne fait pas confiance au greeter), puis :
  `useradd -m -s /bin/bash -G <groupes>`, `chpasswd`, `hostnamectl`, `timedatectl set-timezone`,
  `localectl set-locale / set-keymap`, `locale-gen`, copie de `/etc/skel`. Les groupes sont ceux de
  `users.conf` (sudo, video, audio, domicile…).
- Succès : supprime `/var/lib/piloti/first-boot` (et le socket), **refuse tout nouvel appel**, répond OK ;
  le greeter ouvre ensuite la session par greetd (`create_session` avec les identifiants saisis,
  comme un login normal) sans repasser par une écriture de config.
- Écriture atomique : si une étape échoue, retour arrière (`userdel -r`), erreur lisible, le
  marqueur reste.

Sécurité : le socket n'existe que tant qu'aucun compte n'est créé, ne s'écoute que localement ;
la machine étant sans compte, personne n'a de mot de passe à voler. Un test vérifie que le service
refuse après la création. (Le hostname/fuseau du live ne sont pas écrasés avant ce moment.)

### Autres points

- Mode OEM / déploiement sans écran : `/etc/piloti/firstboot.json` pré-rempli (ou `piloti.user=…`
  sur la ligne de commande) évite l'écran ; utile aussi pour les tests automatisés (§8).
- Retirer l'autologin de `initialSession` (`installed-cleanup.sh` ajoute `[initial_session]` pour
  l'utilisateur de Calamares : à supprimer ; le greeter ouvre la session lui-même après la création).
- L'écran de premier démarrage doit marcher sans GPU (VMware/QEMU : le greeter a déjà les drapeaux `vmwgfx`).
- Dans le web demo : le mode se simule (`?firstboot`) pour travailler l'interface avec Playwright.

## 6. Découpage en jalons livrables

| # | Jalon | Livrable vérifiable |
|---|---|---|
| 0 | **Base saine** | La CI construit l'ISO trixie ; elle démarre sous QEMU en BIOS et en UEFI ; Calamares l'installe aujourd'hui. Correctifs de build notés. Un script `scripts/vm-iso-test.sh` (§8) existe. |
| 1 | **Moteur `install-disk`** | En console sur le live : `install-disk --disk /dev/vda --yes` installe ; la VM redémarre sur le disque en BIOS **et** UEFI ; test auto en CI. Encore avec le greeter actuel et un compte provisoire. |
| 2 | **Premier boot sans compte** | `piloti-firstboot` (socket) + mode assistant dans le greeter ; sans utilisateur, la VM installée affiche l'assistant, crée le compte, ouvre la session. Tests unitaires du validateur de champs (`core/`) et du service. |
| 3 | **App d'installation** | Écrans disque/confirmation/progression ; remplace l'icône Calamares sur le bureau live. FR/ES. |
| 4 | **Retirer Calamares** | Ses fichiers, `shellprocess`, la branding et le paquet sortent de l'ISO (ISO plus légère) ; `gen-calamares-branding.mjs` supprimé ou repris. Docs `ARCHITECTURE.md`/README mis à jour. |
| 5 | **Options** | Chiffrement LUKS, swap fichier, installation sur disque externe, mode `piloti.install=auto`, OEM `firstboot.json`. |

Chaque jalon se pousse sur `main`, `typecheck` et `npm test` verts. Les jalons 1 et 2 sont
indépendants (on peut les faire en parallèle).

## 7. Risques

- **Le build ISO n'a jamais été confirmé dans la doc** : peut cacher des correctifs (noms de paquets,
  options live-build). Jalon 0 lève ce risque d'abord.
- **Secure Boot** : `shim-signed`/`grub-efi-amd64-signed` doivent être dans l'ISO et dans le squashfs
  copié ; l'installation `--removable` + NVRAM peut échouer sur certains firmware (garder l'entrée de repli).
- **Dépendance à `live-boot`** : le chemin du squashfs (`/run/live/medium/live/filesystem.squashfs`) change
  si l'ISO est lancée en `toram` ou depuis USB persistant ; lire `/run/live/rootfs` plutôt que le chemin du média.
- **Greeter et clavier avant compte** : une disposition de clavier que xkb ne compile pas termine la
  session (`check-keyboard.py`) ; l'assistant doit valider avant d'appliquer.
- **Prise de contrôle au premier boot** : sur un réseau hostile, quelqu'un qui a un accès local
  (pas réseau) avant l'utilisateur légitime ; mitigé par le socket local et le marqueur effacé.
- **Disque effacé par erreur** : écran de confirmation explicite, refus du disque du live et des
  disques montés, nom + taille + modèle affichés.
- **Vitesse** : `unsquashfs` sur disque lent ou USB est lié au CPU (xz) : tester `zstd` pour le
  squashfs (`--chroot-squashfs-compression-type zstd`) au jalon 1, ISO un peu plus grosse mais
  copie plus rapide.
- **Taille de l'ISO** : sans Calamares ni Qt, on gagne de la place, mais le live contient encore tout le bureau.
- **arm64** : `bios_grub` et le BIOS n'existent pas ; le moteur est écrit pour que le schéma soit un tableau par architecture.

## 8. Comment tester

Tout est sans écran réel, en QEMU :

```sh
qemu-img create -f qcow2 disk.qcow2 16G
# UEFI                                  # BIOS : retirer -bios
qemu-system-x86_64 -enable-kvm -m 4G -smp 4 -cdrom piloti-live.iso -drive file=disk.qcow2,if=virtio \
  -bios /usr/share/OVMF/OVMF_CODE.fd -device virtio-vga -netdev user,id=n,hostfwd=tcp::2222-:22 \
  -device virtio-net,netdev=n -serial mon:stdio -display none
```

- **Live → installation** : le live a ssh (`user`/`live`) : le script `scripts/vm-iso-test.sh`
  se connecte, lance `sudo install-disk --disk /dev/vda --yes --json-progress`, attend `done`.
- **Installé → premier boot** : redémarrage sur le disque (sans `-cdrom`), puis `/etc/piloti/firstboot.json`
  posé par le test pour le chemin sans écran, et `hostfwd` + captures `screendump` QMP (ou
  `domicile screenshot`) pour vérifier que l'assistant s'affiche sans utilisateur.
- **Vérifications** : `lsblk`, `/etc/fstab` par UUID, `/etc/passwd` sans `user`, `systemctl is-enabled`
  des unités live, `grub-probe`, session ouverte (`loginctl`), `piloti-firstboot` refuse un 2ᵉ appel.
- **CI** : les runners publics GitHub exposent KVM sur Linux ; un job `iso-test` boot l'ISO en
  UEFI puis BIOS (≈5 min chacun) après `build-image`. Sans KVM, TCG est 10× plus lent : ne tester
  que le moteur sur un disque fichier avec `loop` dans un conteneur.
- **Interface** : web demo + Playwright pour l'assistant et l'app d'installation (mode `?firstboot`,
  moteur simulé), comme les autres apps ; le reste sur la VM VMware avec `scripts/try.sh`.
- **Unitaire** : validation des champs (identifiant, mot de passe, hostname), parsing de `lsblk`, découpage
  du schéma de partitions (`core/`, pur TypeScript).

## 9. Questions ouvertes (à trancher par l'utilisateur)

1. **Calamares** : le garder comme installeur « avancé » (partition manuelle, double boot) ou le supprimer complètement au jalon 4 ?
2. **Chiffrement** : le voulez-vous dès la v1 (jalon 5 devient 1) ou plus tard ? Avec le chiffrement, plus d'autologin.
3. **Langue** : l'assistant de premier boot demande-t-il aussi la **langue du système** (comme gnome-initial-setup), ou on la déduit de l'ISO/clavier ? L'ISO live est en `en_US` aujourd'hui.
4. **Compte** : administrateur (sudo) par défaut ? Mot de passe root désactivé comme Calamares (`setRootPassword: false`) ? Autologin proposé dans l'assistant ?
5. **Disque** : un seul schéma imposé (GPT, ext4, swap fichier/zram) vous convient-il ? Btrfs plus tard ?
6. **Réseau** : le premier boot propose-t-il le Wi-Fi (le greeter doit alors gérer NetworkManager) ?
7. **Cibles** : amd64 seulement ? arm64 (Raspberry Pi, VM Mac) change le moteur de copie et le boot.
8. **Squashfs** : accepter l'ISO plus grosse avec `zstd` contre une copie plus rapide ?
