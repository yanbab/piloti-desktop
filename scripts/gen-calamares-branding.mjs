// Regenerates the Calamares branding images from repo assets (deterministic).
// Usage: node scripts/gen-calamares-branding.mjs   (needs playwright + ImageMagick `convert`)
import { chromium } from 'playwright'
import { readFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const out = 'packaging/live-iso/config/includes.chroot/etc/calamares/branding/piloti'
const uri = (f, t = 'image/svg+xml') => `data:${t};base64,${readFileSync(f).toString('base64')}`
const wall = uri('rootfs/usr/share/backgrounds/piloti/piloti-waves-d.svg')
const logo = uri(`${out}/logo.svg`)
const icon = n => uri(`docs/assets/icons/${n}.svg`)
const css = `*{margin:0;box-sizing:border-box}body{font-family:'Adwaita Sans',Cantarell,'DejaVu Sans',sans-serif;color:#fff;
background:#202024 url(${wall}) center/cover;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh}`

const pages = {
  // Welcome page banner (shown beside the language list).
  welcome: { w: 640, h: 360, html: `<style>${css}img.l{width:128px}h1{font-size:40px;font-weight:300;margin-top:14px}p{color:#deddda;font-size:18px;margin-top:6px}</style>
    <img class=l src="${logo}"><h1>Piloti Desktop</h1><p>A calm Wayland desktop</p>` },
  // Slideshow slide 3: the apps, as icons.
  apps: { w: 800, h: 450, html: `<style>${css}.g{display:flex;gap:36px}.g div{text-align:center;font-size:16px;color:#deddda}.g img{width:88px;display:block;margin:0 auto 10px}</style>
    <div class=g>${[['system-file-manager', 'Folders'], ['internet-web-browser', 'Browser'], ['utilities-terminal', 'Terminal'], ['accessories-text-editor', 'Text Editor'], ['preferences-desktop', 'Settings']]
      .map(([i, t]) => `<div><img src="${icon(i)}">${t}</div>`).join('')}</div>` },
}
const b = await chromium.launch()
for (const [name, p] of Object.entries(pages)) {
  const pg = await b.newPage({ viewport: { width: p.w, height: p.h } })
  await pg.setContent(p.html)
  await pg.screenshot({ path: `/tmp/${name}.png` })
}
await b.close()
const png = (src, dst) => execFileSync('convert', [src, '-strip', '-colors', '128', '-define', 'png:compression-level=9', dst])
png('/tmp/welcome.png', `${out}/welcome.png`)
png('/tmp/apps.png', `${out}/slide-apps.png`)
for (const t of ['dark', 'light'])
  execFileSync('convert', [`docs/assets/screenshot-${t}.png`, '-resize', '800x', '-strip', '-quality', '72', `${out}/slide-${t}.jpg`])
