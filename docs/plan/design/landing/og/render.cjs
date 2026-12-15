// 링크 공유 미리보기 그림(1200 × 630) 2장을 og.html로 찍음.
//   landing/og-image.png    랜딩 (mealroutine.…)
//   prototype/og-image.png  프로토타입 (prototype.…)
// 쓰는 법 (저장소 맨 위에서): node docs/plan/design/landing/og/render.cjs
//   한 장만: 끝에 landing 또는 prototype을 붙임
// Playwright는 e2e/node_modules 것을 빌려 씀
const path = require("path");
const { pathToFileURL } = require("url");
const ROOT = path.resolve(__dirname, "../../../../..");
const { chromium } = require(path.join(ROOT, "e2e/node_modules/playwright"));

const OUT = {
  landing: path.resolve(__dirname, "../og-image.png"),
  prototype: path.resolve(__dirname, "../../uiux/prototype/og-image.png"),
};

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  for (const [v, out] of Object.entries(OUT)) {
    if (process.argv[2] && process.argv[2] !== v) continue;
    await page.goto(pathToFileURL(path.join(__dirname, "og.html")).href + "?v=" + v);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
    await page.screenshot({ path: out, type: "png" });
    console.log("만듦:", out);
  }
  await browser.close();
})();
