// 미리 받기 전체 크기 검사 (HL 6.1.3 6번: 상한 1.5MB, 가정 값). `npm run build` 뒤 postbuild로 저절로 돎
// - dist/sw.js에 들어간 미리 받기 목록(self.__WB_MANIFEST 자리)을 읽어 dist 안 파일 크기를 더함
// - 넘으면 종료 코드 1 (CI에서 빌드 실패로 보임)
import fs from 'node:fs'
import path from 'node:path'

const LIMIT_BYTES = 1_500_000
const dist = path.resolve(import.meta.dirname, '../dist')
const sw = fs.readFileSync(path.join(dist, 'sw.js'), 'utf8')
const urls = [...new Set([...sw.matchAll(/"url":"([^"]+)"/g)].map((m) => m[1]))]
let total = 0
const rows = []
for (const u of urls) {
  const size = fs.statSync(path.join(dist, u)).size
  total += size
  rows.push([size, u])
}
rows.sort((a, b) => b[0] - a[0])
for (const [size, u] of rows.slice(0, 8)) console.log(`${String(size).padStart(9)}  ${u}`)
console.log(`precache: ${urls.length} files, ${total.toLocaleString('en-US')} bytes (limit ${LIMIT_BYTES.toLocaleString('en-US')})`)
if (urls.length === 0) {
  console.error('precache list not found in dist/sw.js')
  process.exit(1)
}
if (total > LIMIT_BYTES) {
  console.error('precache size over limit')
  process.exit(1)
}
