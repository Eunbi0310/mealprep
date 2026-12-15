/**
 * 초대 주소(/challenge/join) 전용 링크 미리 보기 그림 만들기 (1200 x 630 PNG, 평면 단색)
 * - 쓰임: `node scripts/make-og-invite.mjs` → public/og/invite.png (그림을 바꿀 때만 다시 돌림)
 * - 오른쪽 도시락 통 그림은 앱의 src/assets/images/g5-class.svg (평면 단색)
 * - 글자·그림은 가장자리에서 60px 이상 안쪽(대화방이 가로·세로로 조금 잘라 보여도 안 잘리게)
 * - 글꼴은 src/assets/fonts의 Pretendard 파일을 그대로 씀. 로고는 docs 브랜드 폴더의 가로 조합 (읽기만)
 */
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const font = (name) => pathToFileURL(path.join(root, 'src/assets/fonts', name)).href
const lockup = readFileSync(path.resolve(root, '../docs/plan/design/brand/mealroutine/mealroutine-lockup.svg'), 'utf8')
const lockupUri = `data:image/svg+xml;base64,${Buffer.from(lockup).toString('base64')}`

const art = readFileSync(path.join(root, 'src/assets/images/g5-class.svg'), 'utf8')
const artUri = `data:image/svg+xml;base64,${Buffer.from(art).toString('base64')}`

const FOREST = '#1F4D3A'
const LIME = '#B4E33F'
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:P;font-weight:500;src:url(${font('pretendard-500-core.woff2')}),url(${font('pretendard-500-ext.woff2')})}
@font-face{font-family:P;font-weight:900;src:url(${font('pretendard-900-core.woff2')}),url(${font('pretendard-900-ext.woff2')})}
@font-face{font-family:P;font-weight:700;src:url(${font('pretendard-700-core.woff2')}),url(${font('pretendard-700-ext.woff2')})}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;background:#EBF2ED;font-family:P,sans-serif;color:${FOREST};position:relative;overflow:hidden}
.logo{position:absolute;left:80px;top:64px;height:44px}
h1{position:absolute;left:80px;top:150px;font-weight:900;font-size:92px;line-height:1.14;letter-spacing:-2px}
p{position:absolute;left:84px;top:376px;font-weight:700;font-size:36px;line-height:1.5;color:#3E6A54}
.tag{position:absolute;left:84px;top:488px;background:${LIME};color:${FOREST};font-weight:900;font-size:30px;padding:12px 28px;border-radius:999px}
.art{position:absolute;left:660px;top:190px;width:460px;border-radius:24px}
</style></head><body>
<img class="logo" src="${lockupUri}" alt="">
<h1>우리 반 도시락<br>완주 챌린지</h1>
<p>초대 링크로 들어와<br>끝까지 같이 먹어요</p>
<span class="tag">먹은 끼니만 체크</span>
<img class="art" src="${artUri}" alt="">
</body></html>`

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
await page.setContent(html)
await page.evaluate(() => document.fonts.ready)
const buf = await page.screenshot({ type: 'png' })
await browser.close()
writeFileSync(path.join(root, 'public/og/invite.png'), buf)
console.log('public/og/invite.png', buf.length, 'bytes')
