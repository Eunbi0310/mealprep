// 밀프렙 완주 챌린지 서비스 기획서 PPT 빌드 (references/pptx-guide.md 준수)
const pptxgen = require("pptxgenjs");
const path = require("path");

const OUT = process.argv[2] || "서비스기획서.pptx";
const CANVAS_IMG = process.argv[3] || "린캔버스.png";

const FONT = "Pretendard";
const C = {
  title: "2C2926", lead: "000000",
  navy: "1E2A5C", blue: "2E74C6", ink: "2B3242",
  slate: "4A5364", sub: "7C8598", body: "3B4557",
  tint: "EEF3FA", altRow: "F5F8FC", tableHead: "E2EEF9",
  dark: "404155", border: "D9E0EC", line: "EDF0F6",
  titleLine: "E2E8F0", footLine: "E9ECF3", pageNum: "6B6B7B", pill: "C3CEE0",
  white: "FFFFFF",
};
const MIN_FONT = 14;
const fsMin = (s) => { if (s < MIN_FONT) throw new Error(`fontSize ${s} < ${MIN_FONT}`); return s; };
const LAYOUT = "내용_단쪽";
const X0 = 0.557, CW = 14.9, XR = X0 + CW;
const BODY_TOP = 1.9, BODY_BOTTOM = 7.95;

let pptx;

function defineContentLayout(p) {
  p.defineSlideMaster({
    title: LAYOUT,
    background: { color: "FFFFFF" },
    objects: [
      { line: { x: 0.556, y: 0.95, w: 14.888, h: 0, line: { color: C.titleLine, width: 1.5 } } },
      { text: { text: "무단전재 및 배포 금지",
          options: { x: 0.4875, y: 8.517, w: 1.675, h: 0.27, fontFace: FONT, fontSize: 12, color: "A6A6A6", margin: 0 } } },
      { placeholder: { options: { name: "title", type: "title", x: X0, y: 0.109, w: 15.025, h: 0.906,
          fontFace: FONT, fontSize: 32, bold: true, color: C.title, margin: 0, align: "left", valign: "middle" }, text: "" } },
    ],
    slideNumber: { x: 11.913, y: 8.517, w: 3.6, h: 0.25, fontFace: FONT, fontSize: 16, color: C.pageNum, align: "right" },
  });
}

function pageHeader(slide, { title, lead }) {
  slide.addText(title, { placeholder: "title" });
  if (lead) slide.addText(lead, { x: X0, y: 1.259, w: CW, h: 0.42, margin: 0, isTextBox: true,
    fontFace: "Pretendard SemiBold", fontSize: fsMin(18), color: C.lead, valign: "middle" });
}

function sourceLine(slide, items) {
  if (!Array.isArray(items) || !items.length || items.some(([t, u]) => !t || !/^https?:\/\//.test(u || "")))
    throw new Error("출처 항목마다 http(s) 링크 필요: " + JSON.stringify(items));
  const plain = "출처: " + items.map(([t]) => t).join(", ");
  if (plain.length > 170) throw new Error("출처 줄 너무 김: " + plain);
  const runs = [{ text: "출처: ", options: {} }];
  items.forEach(([t, url], i) => {
    if (i) runs.push({ text: ", ", options: {} });
    const u = encodeURI(url);
    runs.push({ text: t, options: { underline: { style: "sng" }, hyperlink: { url: u, tooltip: url } } });
  });
  slide.addShape(pptx.shapes.LINE, { x: X0, y: 8.08, w: CW, h: 0, line: { color: C.footLine, width: 1 } });
  slide.addText(runs, { x: X0, y: 8.14, w: CW, h: 0.32, margin: 0, valign: "top", isTextBox: true,
    fontFace: FONT, fontSize: plain.length > 140 ? 12 : 14, color: C.sub });
}

// 공통 도우미
function tb(slide, text, o) {
  slide.addText(text, Object.assign({ margin: 0, isTextBox: true, fontFace: FONT, color: C.body, valign: "top" },
    o, { fontSize: fsMin(o.fontSize || 18) }));
}
function headerBar(slide, { x, y, w, text, accent = false, h = 0.5 }) {
  slide.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.06,
    fill: { color: accent ? C.blue : C.navy }, line: { type: "none" } });
  slide.addText(text, { x, y, w, h, align: "center", valign: "middle", color: C.white, bold: true,
    fontSize: fsMin(22), fontFace: FONT, margin: 0, isTextBox: true });
}
function numBadge(slide, { x, y, n, color = C.blue, size = 0.44, fs = 18 }) {
  slide.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x, y, w: size, h: size, rectRadius: 0.06,
    fill: { color }, line: { type: "none" } });
  slide.addText(String(n), { x, y, w: size, h: size, align: "center", valign: "middle", color: C.white,
    bold: true, fontSize: fsMin(fs), fontFace: FONT, margin: 0, isTextBox: true });
}
function card(slide, { x, y, w, h, fill = C.tint, dash }) {
  slide.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.1, fill: { color: fill },
    line: { color: dash ? C.slate : C.border, width: dash ? 1.25 : 1, dashType: dash ? "dash" : "solid" } });
}
function darkBadge(slide, { x, y, w, text }) {
  slide.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x, y, w, h: 0.42, rectRadius: 0.05,
    fill: { color: C.dark }, line: { type: "none" } });
  slide.addText(text, { x, y, w, h: 0.42, align: "center", valign: "middle", color: C.white, bold: true,
    fontSize: fsMin(16), fontFace: FONT, margin: 0, isTextBox: true });
}
function pill(slide, { x, y, w, text, h = 0.38 }) {
  slide.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: h / 2,
    fill: { color: C.tint }, line: { color: C.pill, width: 1 } });
  slide.addText(text, { x, y, w, h, align: "center", valign: "middle", color: C.navy, bold: true,
    fontSize: fsMin(14), fontFace: FONT, margin: 0, isTextBox: true });
}
function callout(slide, { x, y, w, h, text, fs = 26 }) {
  slide.addShape(pptx.shapes.RECTANGLE, { x, y, w: 0.07, h, fill: { color: C.blue }, line: { type: "none" } });
  tb(slide, text, { x: x + 0.3, y, w: w - 0.3, h, fontSize: fs, bold: true, italic: true, color: C.navy, valign: "middle" });
}
// 머리 + 본문 블록
function block(title, body, { tColor = C.navy, tSize = 18, bSize = 16, bColor = C.body } = {}) {
  const runs = [{ text: title, options: { bold: true, color: tColor, fontSize: fsMin(tSize), breakLine: true } }];
  const lines = Array.isArray(body) ? body : [body];
  lines.forEach((l, i) => runs.push({ text: l, options: { color: bColor, fontSize: fsMin(bSize), breakLine: i < lines.length - 1 } }));
  return runs;
}
function bullets(lines, { size = 16, color = C.body, gap = 6 } = {}) {
  return lines.map((l, i) => ({ text: l, options: { bullet: { indent: 16 }, fontSize: fsMin(size), color,
    paraSpaceAfter: gap, breakLine: i < lines.length - 1 } }));
}
function table(slide, rows, o) {
  const head = rows[0].map((t) => ({ text: t, options: { fill: { color: C.tableHead }, color: C.navy, bold: true } }));
  const body = rows.slice(1).map((r, i) => r.map((c) => {
    const cell = typeof c === "string" ? { text: c, options: {} } : c;
    cell.options = Object.assign({ fill: { color: i % 2 ? C.altRow : C.white }, color: C.body }, cell.options);
    return cell;
  }));
  slide.addTable([head, ...body], Object.assign({ fontFace: FONT, valign: "middle", margin: [4, 8, 4, 8],
    border: { type: "solid", color: C.line, pt: 1 } }, o, { fontSize: fsMin(o.fontSize || 16) }));
}
function arrow(slide, x, y, w = 0.36, h = 0.36) {
  slide.addShape(pptx.shapes.RIGHT_ARROW, { x, y, w, h, fill: { color: C.border }, line: { type: "none" } });
}
const notes = (slide, text) => slide.addNotes(text);

// ── 2판: 도식 중심 슬라이드 (head.js 도우미 사용)
function aLine(s, x1, y1, x2, y2, o = {}) {
  s.addShape(pptx.shapes.LINE, { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.max(Math.abs(x2 - x1), 0.001), h: Math.abs(y2 - y1),
    flipH: x2 < x1, flipV: y2 < y1,
    line: { color: o.color || C.slate, width: o.width || 2, dashType: o.dash ? "dash" : "solid",
      endArrowType: o.noArrow ? undefined : "triangle", beginArrowType: o.both ? "triangle" : undefined } });
}
function circle(s, { x, y, d, fill, line, text, fs = 18, color = C.white, bold = true }) {
  s.addShape(pptx.shapes.OVAL, { x, y, w: d, h: d, fill: { color: fill }, line: line ? { color: line, width: 1.25 } : { type: "none" } });
  if (text) tb(s, text, { x, y, w: d, h: d, align: "center", valign: "middle", fontSize: fs, bold, color });
}
function box(s, { x, y, w, h, fill = C.tint, text, fs = 18, color = C.navy, bold = true, dash, align = "center" }) {
  card(s, { x, y, w, h, fill, dash });
  if (text) tb(s, text, { x: x + 0.15, y, w: w - 0.3, h, align, valign: "middle", fontSize: fs, bold, color });
}
function caption(s, text, y = 7.55) { tb(s, text, { x: X0, y, w: CW, h: 0.35, fontSize: 14, color: C.sub }); }

// 1
async function createSlide01() {
  const s = pptx.addSlide({ masterName: LAYOUT });
  pageHeader(s, { title: "만든 통 앞에서 망설임", lead: "만든 밀프렙에는 소비기한 표시가 없음" });
  // 냉장고 칸
  const fx = X0 + 1.2, fw = CW - 2.4, fy = 3.55, fh = 2.2;
  card(s, { x: fx, y: fy, w: fw, h: fh, fill: C.altRow });
  const bw = 1.75, gap = 0.45, bx0 = fx + (fw - (bw * 5 + gap * 4)) / 2;
  for (let i = 0; i < 5; i++) {
    const eaten = i < 3, x = bx0 + i * (bw + gap);
    s.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x, y: fy + 0.45, w: bw, h: 1.3, rectRadius: 0.15,
      fill: { color: eaten ? C.white : C.navy }, line: { color: eaten ? C.border : C.navy, width: 1.5 } });
    tb(s, eaten ? "먹음" : "?", { x, y: fy + 0.45, w: bw, h: 1.3, align: "center", valign: "middle", fontSize: eaten ? 20 : 44, bold: true, color: eaten ? C.sub : C.white });
  }
  // 말풍선 3개 (남은 통 위쪽)
  const bubbles = ["언제까지 먹지?", "또 이 맛?", "다음엔 뭐 만들지?"];
  const qw = 3.6, qg = 0.5, qx0 = X0 + (CW - (qw * 3 + qg * 2)) / 2;
  bubbles.forEach((t, i) => {
    const x = qx0 + i * (qw + qg);
    s.addShape(pptx.shapes.ROUNDED_RECTANGULAR_CALLOUT, { x, y: 2.0, w: qw, h: 1.05, fill: { color: i === 0 ? C.blue : C.white },
      line: { color: i === 0 ? C.blue : C.border, width: 1.25 } });
    tb(s, t, { x, y: 2.0, w: qw, h: 0.85, align: "center", valign: "middle", fontSize: 22, bold: true, color: i === 0 ? C.white : C.navy });
  });
  // 문제 3개
  const probs = [["1", "보관 모름", "가장 먼저 풀 문제 (킹핀)"], ["2", "같은 맛에 질림", ""], ["3", "다음 메뉴 고민", ""]];
  probs.forEach(([n, t, d], i) => {
    const x = qx0 + i * (qw + qg), y = 6.15;
    numBadge(s, { x, y: y + 0.08, n, color: i === 0 ? C.blue : C.navy, size: 0.5 });
    tb(s, t, { x: x + 0.65, y, w: qw - 0.65, h: 0.65, fontSize: 24, bold: true, color: C.navy, valign: "middle" });
    if (d) tb(s, d, { x: x + 0.65, y: y + 0.7, w: qw - 0.65, h: 0.4, fontSize: 16, color: C.blue, bold: true });
  });
  notes(s, `사 온 재료에는 소비기한이 적혀 있지만 내가 만든 밀프렙에는 없음. 그래서 냄새를 맡거나 남에게 물어 어림하게 됨. 인터뷰에서 묻지 않았는데도 먼저 나온 이야기가 바로 이 보관 문제였음. 보관을 먼저 풀면 통을 버리는 일과 아예 안 만드는 일이 함께 줄어들어 킹핀으로 고름. 여기에 같은 맛에 질리는 문제, 다음에 뭘 만들지 고민하는 문제가 더해짐.`);
}

// 2
async function createSlide02() {
  const s = pptx.addSlide({ masterName: LAYOUT });
  pageHeader(s, { title: "지금은 버티는 중", lead: "다들 나름의 방법이 있지만, 기준이 없음" });
  const cards = [["냄새로 어림", "인공지능에 물어봄"], ["한 끼씩만 만듦", ""], ["질리면 배달, 외식", ""]];
  const cx = X0 + 0.6, cw = 5.6, ch = 1.45, cg = 0.45, cy0 = 2.15;
  cards.forEach(([a, b], i) => {
    const y = cy0 + i * (ch + cg);
    card(s, { x: cx, y, w: cw, h: ch, fill: C.altRow });
    numBadge(s, { x: cx + 0.35, y: y + (ch - 0.5) / 2, n: i + 1, color: C.navy, size: 0.5 });
    tb(s, b ? a + "\n" + b : a, { x: cx + 1.1, y, w: cw - 1.3, h: ch, fontSize: 22, bold: true, color: C.navy, valign: "middle" });
  });
  const rx = X0 + 9.3, rw = 5.0, ry = 2.95, rh = 2.75;
  s.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x: rx, y: ry, w: rw, h: rh, rectRadius: 0.15, fill: { color: C.dark }, line: { type: "none" } });
  tb(s, "버리거나,\n안 만들거나", { x: rx, y: ry + 0.3, w: rw, h: 1.6, align: "center", valign: "middle", fontSize: 32, bold: true, color: C.white });
  tb(s, "돈이 두 번 나감", { x: rx, y: ry + 1.95, w: rw, h: 0.5, align: "center", valign: "middle", fontSize: 18, color: C.border });
  cards.forEach((_, i) => {
    const y = cy0 + i * (ch + cg) + ch / 2;
    aLine(s, cx + cw + 0.1, y, rx - 0.1, ry + rh / 2 + (i - 1) * 0.7, { color: C.sub, width: 2.25 });
  });
  notes(s, `사람들은 문제를 그냥 두지 않고 각자 방법을 쓰고 있음. 인공지능 대화 서비스에 물어봤더니 조심스러운 답이 와서 오히려 더 버리게 됐다는 이야기도 있었음. 한 끼씩만 만들면 밀프렙 자체가 시작되지 않고, 질려서 배달을 시키면 만든 통이 남고 돈이 두 번 나감. 결국 모든 길이 "버리거나, 안 만들거나"로 모임.`);
}

// 3
async function createSlide03() {
  const s = pptx.addSlide({ masterName: LAYOUT });
  pageHeader(s, { title: "쓰는 사람, 후원하는 회사", lead: "사용자는 늘 무료, 돈은 회사가 냄" });
  const lw = 4.3, ly = 2.2, lh = 5.4;
  // 왼쪽 사용자
  headerBar(s, { x: X0, y: ly, w: lw, text: "사용자 (무료)" });
  card(s, { x: X0, y: ly + 0.6, w: lw, h: lh - 0.6 });
  box(s, { x: X0 + 0.4, y: ly + 1.0, w: lw - 0.8, h: 1.25, fill: C.white, text: "부트캠프 수강생\n(첫 고객)", fs: 19 });
  s.addShape(pptx.shapes.DOWN_ARROW, { x: X0 + lw / 2 - 0.25, y: ly + 2.4, w: 0.5, h: 0.55, fill: { color: C.border }, line: { type: "none" } });
  tb(s, "수료 후", { x: X0 + lw / 2 + 0.35, y: ly + 2.45, w: 1.5, h: 0.45, fontSize: 15, color: C.slate, valign: "middle" });
  box(s, { x: X0 + 0.4, y: ly + 3.1, w: lw - 0.8, h: 1.25, fill: C.white, text: "1인 가구 직장인\n(다음 고객)", fs: 19 });
  // 가운데
  const cd = 2.8, ccx = X0 + CW / 2 - cd / 2, ccy = ly + (lh - cd) / 2 + 0.3;
  circle(s, { x: ccx, y: ccy, d: cd, fill: C.navy, text: "밀프렙\n트레이너", fs: 24 });
  // 오른쪽 회사
  const rx = XR - lw;
  headerBar(s, { x: rx, y: ly, w: lw, text: "후원 회사", accent: true });
  card(s, { x: rx, y: ly + 0.6, w: lw, h: lh - 0.6 });
  box(s, { x: rx + 0.4, y: ly + 1.0, w: lw - 0.8, h: 1.25, fill: C.white, text: "소스, 식품 회사\n(주 후원)", fs: 19 });
  box(s, { x: rx + 0.4, y: ly + 3.1, w: lw - 0.8, h: 1.25, fill: C.white, text: "도시락 용품 회사\n(프로모션)", fs: 19 });
  // 화살표와 이름
  const midY = ccy + cd / 2, lx2 = X0 + lw + 0.1, cxl = ccx - 0.1, cxr = ccx + cd + 0.1, rx1 = rx - 0.1;
  aLine(s, lx2, midY - 0.55, cxl, midY - 0.55, { color: C.navy, width: 2.5 });
  tb(s, "끼니 체크", { x: lx2, y: midY - 1.1, w: cxl - lx2, h: 0.45, align: "center", fontSize: 16, bold: true, color: C.navy });
  aLine(s, cxl, midY + 0.55, lx2, midY + 0.55, { color: C.blue, width: 2.5 });
  tb(s, "레시피, 보관 방법,\n판 결과, 보상", { x: lx2, y: midY + 0.7, w: cxl - lx2, h: 0.8, align: "center", fontSize: 15, color: C.blue, bold: true });
  aLine(s, rx1, midY - 0.55, cxr, midY - 0.55, { color: C.navy, width: 2.5 });
  tb(s, "후원, 상품", { x: cxr, y: midY - 1.1, w: rx1 - cxr, h: 0.45, align: "center", fontSize: 16, bold: true, color: C.navy });
  aLine(s, cxr, midY + 0.55, rx1, midY + 0.55, { color: C.blue, width: 2.5, dash: true });
  tb(s, "이름 없는\n합친 숫자", { x: cxr, y: midY + 0.7, w: rx1 - cxr, h: 0.8, align: "center", fontSize: 15, color: C.blue, bold: true });
  notes(s, `첫 고객은 KDT(K-Digital Training, 정부가 비용을 대는 디지털 집중 교육) 부트캠프 수강생임. 같은 교육장에서 매일 도시락을 먹어 만든 끼니와 먹은 끼니를 며칠 만에 셀 수 있음. 수강생은 수료하면 직장인이 되므로, 다음 고객인 1인 가구 직장인으로 자연스럽게 이어짐. 돈은 사용자가 아니라 도시락 싸는 20 ~ 30대를 만나고 싶은 회사가 냄. 회사에는 개인정보를 넘기지 않고, 이름 없이 합친 숫자만 줌.`);
}

// 4
async function createSlide04() {
  const s = pptx.addSlide({ masterName: LAYOUT });
  pageHeader(s, { title: "혼자 하던 밀프렙을 함께 완주", lead: "밀프렙 한 판을 위한 개인 트레이너" });
  callout(s, { x: X0, y: 2.05, w: CW, h: 1.5, text: "\"레시피 고르기부터 마지막 통 비우기까지,\n혼자 하던 밀프렙을 함께 완주함\"", fs: 32 });
  const steps = [["레시피 고르기", "보관 방법 함께 보기"], ["맛 바꿔 먹기", "소스 변주,\n같은 재료 다른 한 끼"], ["마지막 통 비우기", "끼니 체크, 판 결과"]];
  const sg = 0.15, sw = (CW - sg * 2) / 3, sy = 4.15;
  steps.forEach(([t, d], i) => {
    const x = X0 + i * (sw + sg);
    s.addShape(pptx.shapes.CHEVRON, { x, y: sy, w: sw, h: 1.3, fill: { color: i === 2 ? C.blue : C.navy }, line: { type: "none" } });
    tb(s, t, { x: x + 0.6, y: sy, w: sw - 1.2, h: 1.3, align: "center", valign: "middle", fontSize: 24, bold: true, color: C.white });
    tb(s, d, { x: x + 0.5, y: sy + 1.5, w: sw - 1.0, h: 0.9, align: "center", fontSize: 18, color: C.slate });
  });
  caption(s, "보관 방법은 공식 자료 확인분만 출처와 함께 안내", 7.3);
  notes(s, `운동할 때 개인 트레이너가 할 일을 정해 주고 끝까지 옆에서 챙기듯, 레시피 고르기부터 마지막 통까지 함께 함. 서비스 가칭 "밀프렙 트레이너"도 여기서 나옴. "완주"라는 말은 서비스 이름, 핵심 지표, 후원 회사 보상까지 같은 말로 이어짐. 보관 방법은 저희가 기간을 정하지 않고, 식품의약품안전처 같은 공식 자료로 확인된 것만 출처와 함께 보여 줌.`);
}

// 5
async function createSlide05() {
  const s = pptx.addSlide({ masterName: LAYOUT });
  pageHeader(s, { title: "문제마다 솔루션 하나씩", lead: "모두 \"같은 재료\"가 바탕이라 메뉴 고민을 늘리지 않음" });
  const pw = 4.3, sw = 5.6, h = 1.1, g = 0.45, y0 = 1.95;
  const px = X0 + 0.3, sx = XR - sw - 0.3;
  const probs = ["보관 모름", "같은 맛에 질림", "메뉴 고민"];
  const sols = ["보관 방법과 함께 고르는 레시피", "같은 재료, 다른 한 끼", "소스 변주로 맛 바꾸기"];
  probs.forEach((t, i) => {
    const y = y0 + i * (h + g);
    card(s, { x: px, y, w: pw, h, fill: C.altRow });
    numBadge(s, { x: px + 0.3, y: y + (h - 0.48) / 2, n: i + 1, color: C.navy, size: 0.48 });
    tb(s, t, { x: px + 1.0, y, w: pw - 1.2, h, fontSize: 22, bold: true, color: C.navy, valign: "middle" });
  });
  sols.forEach((t, i) => {
    const y = y0 + i * (h + g);
    s.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x: sx, y, w: sw, h, rectRadius: 0.1, fill: { color: C.blue }, line: { type: "none" } });
    tb(s, t, { x: sx + 0.3, y, w: sw - 0.6, h, fontSize: 22, bold: true, color: C.white, valign: "middle" });
  });
  const links = [[0, 0], [0, 1], [1, 1], [1, 2], [2, 0]];
  links.forEach(([p, q]) => {
    aLine(s, px + pw + 0.08, y0 + p * (h + g) + h / 2, sx - 0.08, y0 + q * (h + g) + h / 2, { color: C.sub, width: 2 });
  });
  const by = y0 + 3 * (h + g) + 0.1;
  box(s, { x: X0, y: by, w: CW, h: 0.85, fill: C.tint, text: "바탕: 매일 \"먹음 / 안 먹음\" 끼니 체크와 판 결과", fs: 20 });
  notes(s, `레시피를 고를 때 나눠 담기, 녹이기, 데우기 방법과 출처를 함께 보여 줌. 같은 맛이 물리면 덮밥이나 볶음밥처럼 같은 재료로 다른 한 끼를 만들어 먹는 법을 알려 줌. 소스만 바꿔도 다른 메뉴처럼 먹을 수 있고, 후원 챌린지가 가장 먼저 붙는 자리도 여기임. 세 솔루션 아래에는 매일 "먹음 / 안 먹음"을 누르는 끼니 체크가 깔려 있음.`);
}

// 6
async function createSlide06() {
  const s = pptx.addSlide({ masterName: LAYOUT });
  pageHeader(s, { title: "한 판의 여정", lead: "하루에 하는 일은 체크 한 번, 10초" });
  const steps = [["만드는 날", "레시피", "보관 방법"], ["먹는 날", "먹음", "안 먹음"], ["마지막 통", "같은 재료,", "다른 한 끼"], ["판 결과", "5통 중 4통 먹음", "다음 판 7일 뒤"]];
  const g = 0.55, w = (CW - g * 3) / 4, pw = 2.5, py = 2.55, ph = 4.25;
  steps.forEach(([t, a, b], i) => {
    const x = X0 + i * (w + g), px = x + (w - pw) / 2;
    numBadge(s, { x: x + (w - 2.6) / 2, y: 1.95, n: i + 1, color: i === 3 ? C.blue : C.navy, size: 0.46 });
    tb(s, t, { x: x + (w - 2.6) / 2 + 0.6, y: 1.95, w: 2.0, h: 0.46, fontSize: 20, bold: true, color: C.navy, valign: "middle" });
    // 휴대폰
    s.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x: px, y: py, w: pw, h: ph, rectRadius: 0.25, fill: { color: C.white }, line: { color: C.navy, width: 2 } });
    s.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x: px + pw / 2 - 0.35, y: py + 0.15, w: 0.7, h: 0.1, rectRadius: 0.05, fill: { color: C.border }, line: { type: "none" } });
    if (i === 1) {
      box(s, { x: px + 0.25, y: py + 0.65, w: pw - 0.5, h: 1.0, fill: C.blue, text: a, fs: 22, color: C.white });
      box(s, { x: px + 0.25, y: py + 1.85, w: pw - 0.5, h: 1.0, fill: C.white, text: b, fs: 20, color: C.slate });
      tb(s, "소스로 맛 바꾸기", { x: px + 0.1, y: py + 3.05, w: pw - 0.2, h: 0.5, align: "center", fontSize: 14, color: C.blue, bold: true });
    } else {
      box(s, { x: px + 0.25, y: py + 0.65, w: pw - 0.5, h: 1.45, fill: C.tint, text: a, fs: i === 3 ? 18 : 19 });
      box(s, { x: px + 0.25, y: py + 2.3, w: pw - 0.5, h: 1.15, fill: i === 3 ? C.white : C.altRow, text: b, fs: i === 3 ? 16 : 18, color: i === 3 ? C.blue : C.navy });
    }
    if (i < 3) s.addShape(pptx.shapes.RIGHT_ARROW, { x: x + w + 0.08, y: py + ph / 2 - 0.2, w: 0.4, h: 0.4, fill: { color: C.border }, line: { type: "none" } });
  });
  // 다음 판으로 돌아가는 고리
  const ly = py + ph + 0.4, x1 = X0 + w / 2, x4 = X0 + 3 * (w + g) + w / 2;
  aLine(s, x4, py + ph + 0.05, x4, ly, { color: C.blue, width: 2.25, noArrow: true });
  aLine(s, x4, ly, x1, ly, { color: C.blue, width: 2.25, noArrow: true });
  aLine(s, x1, ly, x1, py + ph + 0.05, { color: C.blue, width: 2.25 });
  tb(s, "다음 판", { x: X0 + CW / 2 - 1, y: ly + 0.08, w: 2, h: 0.4, align: "center", fontSize: 16, bold: true, color: C.blue });
  notes(s, `사용자가 매일 하는 일은 "먹음 / 안 먹음" 체크 한 번뿐이도록 단순하게 둠. 끼니 체크 화면에는 후원 소개를 넣지 않고, 레시피 고르기와 판 결과 화면에만 둠. 판이 끝나면 결과 숫자를 보여 주고, 다음 판을 며칠 뒤 시작할지 사용자가 직접 정함(기본 7일). 상해서 버린 끼니를 정직하게 체크해도 완주 실패로 세지 않음.`);
}

// 7
async function createSlide07() {
  const s = pptx.addSlide({ masterName: LAYOUT });
  pageHeader(s, { title: "한 반에서 시작해 넓힘", lead: "좁고 깊게 시작해 바깥으로 번짐" });
  const cx = X0 + 3.6, cy = 4.85;
  [[2.95, C.tint, C.border], [2.0, C.tableHead, C.pill], [1.05, C.navy, C.navy]].forEach(([r, f, l]) =>
    s.addShape(pptx.shapes.OVAL, { x: cx - r, y: cy - r, w: r * 2, h: r * 2, fill: { color: f }, line: { color: l, width: 1 } }));
  tb(s, "한두 반", { x: cx - 1.0, y: cy - 0.35, w: 2.0, h: 0.7, align: "center", valign: "middle", fontSize: 22, bold: true, color: C.white });
  tb(s, "수료생, 직장인", { x: cx - 1.8, y: cy - 1.82, w: 3.6, h: 0.5, align: "center", valign: "middle", fontSize: 18, bold: true, color: C.navy });
  tb(s, "도시락 누리소통망 모임", { x: cx - 2.4, y: cy - 2.75, w: 4.8, h: 0.5, align: "center", valign: "middle", fontSize: 18, bold: true, color: C.navy });
  // 오른쪽 순환
  tb(s, "계속 쓰게 하는 고리", { x: X0 + 8.0, y: 1.95, w: 6.9, h: 0.5, fontSize: 20, bold: true, color: C.navy, align: "center" });
  const d = 2.3, tcx = X0 + 11.45, pts = [[tcx - d / 2, 2.65], [tcx + 1.55, 5.1], [tcx - 3.85, 5.1]];
  const labels = ["판 결과", "다음 판\n알림", "이달의\n챌린지"];
  pts.forEach(([x, y], i) => circle(s, { x, y, d, fill: i === 0 ? C.blue : C.navy, text: labels[i], fs: 20 }));
  const c = pts.map(([x, y]) => [x + d / 2, y + d / 2]);
  aLine(s, c[0][0] + 0.9, c[0][1] + 0.85, c[1][0] - 0.55, c[1][1] - 1.05, { color: C.sub, width: 2.5 });
  aLine(s, c[1][0] - d / 2 - 0.1, c[1][1], c[2][0] + d / 2 + 0.1, c[2][1], { color: C.sub, width: 2.5 });
  aLine(s, c[2][0] + 0.55, c[2][1] - 1.05, c[0][0] - 0.9, c[0][1] + 0.85, { color: C.sub, width: 2.5 });
  notes(s, `먼저 KDT 부트캠프 한두 반에서 직접 모집함. 반은 사람을 모으는 길이고, 챌린지는 각자 자기 한 판으로 함. 수료생에게는 "직장인 첫 달 도시락 챌린지"를 권하고, 도시락 사진을 올리는 누리소통망(SNS) 모임으로 넓힘. 후원 회사가 자기 채널에 챌린지를 알리는 것도 사람을 모으는 길이 됨. 계속 쓰게 하는 힘은 판 결과 숫자, 사용자가 정한 날의 알림, 달마다 바뀌는 챌린지 주제임.`);
}

// 8
async function createSlide08() {
  const s = pptx.addSlide({ masterName: LAYOUT });
  pageHeader(s, { title: "사용자는 무료, 회사가 후원", lead: "주 수익은 브랜드 후원 완주 챌린지, 덤은 도시락 용품 프로모션" });
  const lw = 3.7, top = 1.95;
  box(s, { x: X0, y: top, w: lw, h: 1.15, fill: C.navy, text: "소스, 식품 회사", fs: 20, color: C.white });
  box(s, { x: X0, y: top + 2.0, w: lw, h: 1.15, fill: C.tint, text: "도시락 용품 회사", fs: 20 });
  const cd = 2.5, ccx = X0 + CW / 2 - cd / 2, ccy = top + 0.3;
  circle(s, { x: ccx, y: ccy, d: cd, fill: C.navy, text: "밀프렙\n트레이너", fs: 22 });
  const ux = XR - lw;
  box(s, { x: ux, y: top + 0.95, w: lw, h: 1.25, fill: C.white, text: "완주한 사용자", fs: 20 });
  pill(s, { x: ux + lw / 2 - 0.7, y: top + 0.45, w: 1.4, text: "무료" });
  const mid = ccy + cd / 2;
  aLine(s, X0 + lw + 0.1, top + 0.57, ccx - 0.05, mid - 0.35, { color: C.navy, width: 4.5 });
  tb(s, "챌린지 후원금 (주)", { x: X0 + lw + 0.2, y: top - 0.05, w: 2.8, h: 0.45, fontSize: 16, bold: true, color: C.navy });
  aLine(s, X0 + lw + 0.1, top + 2.57, ccx - 0.05, mid + 0.45, { color: C.blue, width: 2 });
  tb(s, "프로모션 값 (덤)", { x: X0 + lw + 0.2, y: top + 2.75, w: 2.8, h: 0.45, fontSize: 16, bold: true, color: C.blue });
  aLine(s, ccx + cd + 0.05, mid, ux - 0.1, mid, { color: C.navy, width: 2.5 });
  tb(s, "할인권, 상품", { x: ccx + cd + 0.1, y: mid - 0.55, w: ux - ccx - cd - 0.2, h: 0.45, align: "center", fontSize: 16, bold: true, color: C.navy });
  // 단계 띠
  const st = [["검증", "1 ~ 3개월차"], ["상품 협찬", "4 ~ 6개월차"], ["작은 현금 후원", "7 ~ 12개월차"], ["정기 후원", "2년차"], ["넓히기", "3년차"]];
  const sg = 0.1, sw = (CW - sg * 4) / 5, sy = 5.55;
  st.forEach(([t, d], i) => {
    s.addShape(pptx.shapes.CHEVRON, { x: X0 + i * (sw + sg), y: sy, w: sw, h: 1.15, fill: { color: i >= 2 ? C.navy : C.tableHead }, line: { type: "none" } });
    tb(s, t + "\n" + d, { x: X0 + i * (sw + sg) + 0.45, y: sy, w: sw - 0.9, h: 1.15, fontSize: 16, bold: true, align: "center", valign: "middle", color: i >= 2 ? C.white : C.navy });
  });
  caption(s, "계획 수치: 1회 후원금 = 참여자 × 1인당 2,000원, 프로모션 1회 15만 → 30만 → 50만 원, 3년 수익 75만 → 660만 → 3,000만 원");
  notes(s, `회사가 돈을 내는 까닭은 도시락을 직접 싸는 20 ~ 30대가 한곳에 모여 있고, 끼니 체크로 "후원 소스를 넣은 통을 몇 끼 먹었는가"가 남기 때문임. 끝까지 체크한 사람에게는 할인권을 주고, 추첨으로 상품을 줌. 처음 6개월은 상품 협찬으로 완주 기록 보고서를 쌓고, 7개월차부터 작은 현금 후원으로 넘어감. 보관 방법 안내는 후원과 상관없이 늘 무료임.`);
}

// 9
async function createSlide09() {
  const s = pptx.addSlide({ masterName: LAYOUT });
  pageHeader(s, { title: "작은 팀, 나가는 돈만", lead: "팀이 직접 만들고, 실제로 나가는 돈만 셈" });
  const yrs = [["1년차", "741만 원", "초기 준비 400만 원\n(법률 검토 포함)"], ["2년차", "749만 원", "사람 모으기\n300만 원"], ["3년차", "2,166만 원", "사람 모으기 600만 원\n운영 도움 600만 원"]];
  const g = 0.45, w = (CW - g * 2) / 3, y = 2.1, h = 4.2;
  yrs.forEach(([t, n, d], i) => {
    const x = X0 + i * (w + g);
    card(s, { x, y, w, h, fill: i === 2 ? C.tint : C.altRow });
    tb(s, t, { x, y: y + 0.35, w, h: 0.5, align: "center", fontSize: 20, bold: true, color: C.slate });
    tb(s, n, { x, y: y + 1.0, w, h: 1.2, align: "center", valign: "middle", fontSize: 54, bold: true, color: i === 2 ? C.blue : C.navy });
    s.addShape(pptx.shapes.LINE, { x: x + 0.8, y: y + 2.5, w: w - 1.6, h: 0, line: { color: C.border, width: 1 } });
    tb(s, d, { x: x + 0.3, y: y + 2.75, w: w - 0.6, h: 1.1, align: "center", fontSize: 18, color: C.body });
  });
  pill(s, { x: X0 + CW / 2 - 4.1, y: 6.6, w: 3.9, text: "서버와 도구 월 15만 원" });
  pill(s, { x: X0 + CW / 2 + 0.2, y: 6.6, w: 3.9, text: "앱 장터 수수료 없음" });
  caption(s, "계획 수치: 작은 팀 실비 운영 기준");
  notes(s, `사용자 팀이 직접 만들고, 실제로 나가는 돈만 세는 실비 운영으로 시작함. 1년차에 가장 큰 돈은 보관 안내 문구, 개인정보, 협찬 표시, 후원 계약서를 미리 살피는 법률 검토임. 사람 모으기는 반 모집과 입소문 중심이라 크게 들지 않음. 사용자에게 돈을 받지 않아 앱 장터 수수료가 없고, 보상 상품은 회사가 현물로 냄.`);
}

// 10
async function createSlide10() {
  const s = pptx.addSlide({ masterName: LAYOUT });
  pageHeader(s, { title: "먹은 끼니로 가치를 잼", lead: "가운데 지표는 소비 완료율" });
  const st = [["데려오기", "반 참여"], ["첫 사용", "첫 판 끝까지 체크 70%"], ["다시 쓰기", "다음 판 이어 하기 40%"], ["수익", "후원 챌린지"], ["추천", "친구 데려오기"]];
  const fx = X0 + 0.2, maxW = 8.6, minW = 4.6, h = 1.0, g = 0.12, y0 = 2.0;
  st.forEach(([t, d], i) => {
    const w = maxW - (maxW - minW) * i / 4, x = fx + (maxW - w) / 2, y = y0 + i * (h + g);
    const hl = i === 2;
    s.addShape(pptx.shapes.RECTANGLE, { x, y, w, h, fill: { color: hl ? C.blue : (i % 2 ? C.tableHead : C.tint) }, line: { type: "none" } });
    tb(s, t, { x: x + 0.25, y, w: 2.0, h, fontSize: 19, bold: true, color: hl ? C.white : C.navy, valign: "middle" });
    tb(s, d, { x: x + 2.1, y, w: w - 2.3, h, fontSize: 16, color: hl ? C.white : C.body, valign: "middle", align: "right", bold: hl });
  });
  const kx = X0 + 9.4, kw = XR - kx, ky = 2.35, kh = 4.2;
  s.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x: kx, y: ky, w: kw, h: kh, rectRadius: 0.15, fill: { color: C.navy }, line: { type: "none" } });
  tb(s, "소비 완료율", { x: kx, y: ky + 0.45, w: kw, h: 0.7, align: "center", fontSize: 30, bold: true, color: C.white });
  tb(s, "먹은 끼니 ÷ 만든 끼니", { x: kx, y: ky + 1.3, w: kw, h: 0.55, align: "center", fontSize: 20, color: C.border });
  tb(s, "+10%포인트", { x: kx, y: ky + 2.1, w: kw, h: 1.0, align: "center", valign: "middle", fontSize: 48, bold: true, color: C.white });
  tb(s, "모든 단계의 기준", { x: kx, y: ky + 3.25, w: kw, h: 0.5, align: "center", fontSize: 16, color: C.border });
  aLine(s, kx - 0.1, ky + kh / 2, fx + maxW - 0.4, y0 + 2 * (h + g) + h / 2, { color: C.sub, width: 1.75, dash: true });
  notes(s, `저희 가치는 앱을 몇 번 열었는지가 아니라 실제로 먹은 끼니로 잼. 목표는 손 기록 실험 때 잰 값보다 소비 완료율을 10%포인트 올리는 것임. 예를 들어 5통 중 1통을 버리던 사람이 한 판에 반 통쯤 더 먹는 정도임. 다음 판 이어 하기는 사용자가 정한 일수(기본 7일) 안에 다음 판을 시작한 비율임. 수익 지표가 올라도 소비 완료율이 떨어지면 좋은 성장으로 보지 않음.`);
}

// 11
async function createSlide11() {
  const s = pptx.addSlide({ masterName: LAYOUT });
  pageHeader(s, { title: "만들기 앞 말고, 먹기 끝", lead: "경쟁 앱은 재료와 식단, 저희는 만든 뒤 다 먹기" });
  const mx = X0 + 1.6, mw = CW - 3.2, my = 2.2, mh = 5.3;
  s.addShape(pptx.shapes.RECTANGLE, { x: mx + mw / 2, y: my + mh / 2, w: mw / 2, h: mh / 2, fill: { color: C.tint }, line: { type: "none" } });
  s.addShape(pptx.shapes.RECTANGLE, { x: mx, y: my, w: mw, h: mh, fill: { type: "none" }, line: { color: C.border, width: 1 } });
  aLine(s, mx, my + mh / 2, mx + mw, my + mh / 2, { color: C.slate, width: 1.5, both: true });
  aLine(s, mx + mw / 2, my, mx + mw / 2, my + mh, { color: C.slate, width: 1.5, both: true });
  tb(s, "사용자가 냄", { x: mx + mw / 2 + 0.15, y: my + 0.05, w: 2.2, h: 0.4, fontSize: 15, bold: true, color: C.slate });
  tb(s, "회사가 냄", { x: mx + mw / 2 + 0.15, y: my + mh - 0.45, w: 2.2, h: 0.4, fontSize: 15, bold: true, color: C.slate });
  tb(s, "만들기 전\n(재료, 식단, 장보기)", { x: X0, y: my + mh / 2 + 0.1, w: 2.6, h: 0.8, fontSize: 15, bold: true, color: C.slate });
  tb(s, "만든 뒤\n먹기", { x: XR - 1.5, y: my + mh / 2 + 0.1, w: 1.5, h: 0.8, fontSize: 15, bold: true, color: C.slate, align: "right" });
  const comps = [["냉장고파먹기", "무료, 월 3,300원", 0.12, 0.12], ["Stokpot", "월 5.99달러", 0.12, 0.3], ["PrepWeek", "월 3.99달러", 0.3, 0.2], ["Easy Pantry", "월 5.99달러", 0.38, 0.36]];
  comps.forEach(([n, p, fx, fy]) => {
    const x = mx + mw * fx, y = my + mh * fy;
    circle(s, { x, y: y + 0.05, d: 0.32, fill: C.sub });
    tb(s, n + "  " + p, { x: x + 0.42, y, w: 3.6, h: 0.42, fontSize: 15, bold: true, color: C.slate, valign: "middle" });
  });
  const ox = mx + mw * 0.7, oy = my + mh * 0.56;
  circle(s, { x: ox, y: oy, d: 1.4, fill: C.blue });
  tb(s, "밀프렙 트레이너", { x: ox - 0.6, y: oy + 1.45, w: 2.6, h: 0.42, align: "center", fontSize: 18, bold: true, color: C.navy });
  tb(s, "사용자 무료", { x: ox, y: oy, w: 1.4, h: 1.4, align: "center", valign: "middle", fontSize: 15, bold: true, color: C.white });
  sourceLine(s, [["냉장고파먹기", "https://apps.apple.com/kr/app/id1623066651"], ["Stokpot", "https://apps.apple.com/app/id6757203728"],
    ["Easy Pantry", "https://apps.apple.com/app/id6811694256"], ["PrepWeek", "https://apps.apple.com/app/id6770977472"]]);
  notes(s, `경쟁 앱은 냉장고 재료 관리, 주간 식단, 장보기처럼 만들기 앞쪽에 몰려 있고 사용자 구독이 중심임. 저희는 이미 만든 한 판을 끝까지 먹는 뒤쪽 구간을 맡고, 사용자에게 돈을 받지 않음. 가장 가까운 곳은 먹은 끼니 체크가 있는 Easy Pantry지만 판 결과는 없고 영어 중심임. 저희는 한국 도시락 메뉴와 공식 보관 자료 출처로 다르게 감.`);
}

// 12
async function createSlide12() {
  const s = pptx.addSlide({ masterName: LAYOUT });
  pageHeader(s, { title: "쌓아 갈 강점 4가지", lead: "시간이 갈수록 단단해지는 것에 힘을 모음" });
  const bricks = [["완주 기록", "판마다 먹은 끼니와 못 먹은 이유"], ["먹은 끼니 숫자", "후원 회사에 주는 보고서"], ["도시락 보관 방법 묶음", "공식 자료 출처"], ["반 모집 길", "부트캠프 교육장"]];
  const bw = 5.3, bh = 2.25, g = 0.25, bx0 = X0 + 1.4, by0 = 2.1;
  bricks.forEach(([t, d], i) => {
    const r = Math.floor(i / 2), c = i % 2, top = r === 0;
    const x = bx0 + c * (bw + g) + (top ? 0.6 : 0), y = by0 + r * (bh + g);
    s.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x, y, w: bw, h: bh, rectRadius: 0.08, fill: { color: top ? C.blue : C.navy }, line: { type: "none" } });
    tb(s, t, { x: x + 0.3, y: y + 0.4, w: bw - 0.6, h: 0.75, align: "center", valign: "middle", fontSize: 26, bold: true, color: C.white });
    tb(s, d, { x: x + 0.3, y: y + 1.25, w: bw - 0.6, h: 0.6, align: "center", valign: "middle", fontSize: 17, color: C.tint });
  });
  const ax = XR - 1.2;
  s.addShape(pptx.shapes.UP_ARROW, { x: ax, y: 2.1, w: 0.8, h: 4.75, fill: { color: C.border }, line: { type: "none" } });
  tb(s, "시간", { x: ax - 0.3, y: 6.95, w: 1.4, h: 0.45, align: "center", fontSize: 18, bold: true, color: C.slate });
  notes(s, `기능 하나하나보다 시간이 쌓아 주는 것에 힘을 모음. 공식 자료로 확인한 한국 도시락 메뉴별 보관 방법 묶음은 확인하는 데 시간이 들어 쉽게 따라 하기 어려움. 판마다 쌓이는 완주 기록과 못 먹은 이유는 오래갈수록 값어치가 커짐. 글이나 클릭이 아니라 실제로 먹은 끼니 숫자는 후원 회사에게 다른 체험단과 다른 이유가 됨.`);
}

// 13
async function createSlide13() {
  const s = pptx.addSlide({ masterName: LAYOUT });
  pageHeader(s, { title: "시장 진입 순서", lead: "단계마다 기준을 넘으면 다음으로 감" });
  const cols = [["론칭 전", "1 ~ 4주차", "인터뷰,\n손 기록 실험", "못 먹은 끼니 있는\n사람 절반"], ["론칭", "2 ~ 3개월차", "한두 반\n4 ~ 6주 사용", "완료율\n+10%포인트"],
    ["넓히기 1", "4 ~ 6개월차", "직장인으로 넓힘,\n상품 협찬", "활동 500명"], ["넓히기 2", "7 ~ 12개월차", "작은\n현금 후원", "다시 후원할\n회사 1곳"],
    ["정기 후원", "2년차", "현금 후원\n연 8회", "손익분기점"], ["넓히기 3", "3년차", "후원과 프로모션\n월 1회", "활동 15,000명"]];
  const g = 0.2, w = (CW - g * 5) / 6, y = 2.0;
  s.addShape(pptx.shapes.LINE, { x: X0 + w / 2, y: y + 0.3, w: CW - w, h: 0, line: { color: C.border, width: 3 } });
  cols.forEach(([t, p, d, k], i) => {
    const x = X0 + i * (w + g);
    numBadge(s, { x: x + (w - 0.6) / 2, y, n: i + 1, color: i < 2 ? C.navy : C.blue, size: 0.6, fs: 20 });
    tb(s, t, { x, y: y + 0.8, w, h: 0.45, align: "center", fontSize: 20, bold: true, color: C.navy });
    tb(s, p, { x, y: y + 1.25, w, h: 0.4, align: "center", fontSize: 15, color: C.sub });
    box(s, { x, y: y + 1.8, w, h: 1.5, fill: C.altRow, text: d, fs: 17, color: C.body, bold: false });
    s.addShape(pptx.shapes.DOWN_ARROW, { x: x + w / 2 - 0.2, y: y + 3.4, w: 0.4, h: 0.4, fill: { color: C.border }, line: { type: "none" } });
    card(s, { x, y: y + 3.9, w, h: 1.65, fill: C.tint });
    tb(s, "기준", { x, y: y + 4.0, w, h: 0.35, align: "center", fontSize: 14, bold: true, color: C.blue });
    tb(s, k, { x: x + 0.1, y: y + 4.35, w: w - 0.2, h: 1.1, align: "center", valign: "middle", fontSize: 17, bold: true, color: C.navy });
  });
  notes(s, `가장 먼저 하는 일은 만들기가 아니라 확인임. 수강생 10 ~ 15명 인터뷰와 2주 손 기록 실험으로 지금 소비 완료율을 재고, 공식 보관 자료가 도시락 메뉴 20개쯤을 얼마나 덮는지 셈. 첫 후원 회사는 온라인으로 파는 작은 소스 회사부터 찾음. 상품 협찬으로 완주 기록 보고서를 쌓은 뒤 현금 후원을 제안하고, 다시 후원 받는 흐름을 만듦.`);
}

// 14
async function createSlide14() {
  const s = pptx.addSlide({ masterName: LAYOUT });
  pageHeader(s, { title: "3년 손익과 손익분기점", lead: "3년차 끝 무렵 쌓인 손실을 메움" });
  const LW = 9.7, labels = ["1년차", "2년차", "3년차"];
  s.addChart([
    { type: pptx.charts.BAR, data: [{ name: "수익", labels, values: [75, 660, 3000] }, { name: "비용", labels, values: [741, 749, 2166] }],
      options: { barDir: "col", barGrouping: "clustered", chartColors: [C.blue, C.border] } },
    { type: pptx.charts.LINE, data: [{ name: "쌓인 손익", labels, values: [-666, -755, 79] }],
      options: { chartColors: [C.navy], lineSize: 3, lineDataSymbol: "circle", lineDataSymbolSize: 10 } },
  ], { x: X0, y: 1.95, w: LW, h: 5.5, showTitle: true, title: "수익, 비용, 쌓인 손익 (단위 만 원)", titleFontFace: FONT, titleFontSize: 16, titleColor: C.ink,
    showValue: true, dataLabelFontFace: FONT, dataLabelFontSize: 14, dataLabelColor: C.ink, dataLabelFormatCode: "#,##0",
    catAxisLabelFontFace: FONT, catAxisLabelFontSize: 16, catAxisLabelColor: C.slate,
    valAxisLabelFontFace: FONT, valAxisLabelFontSize: 14, valAxisLabelColor: C.sub, valAxisLabelFormatCode: "#,##0",
    valGridLine: { color: C.line, size: 1 }, catGridLine: { style: "none" },
    showLegend: true, legendPos: "b", legendFontFace: FONT, legendFontSize: 15, legendColor: C.slate });
  const kx = X0 + LW + 0.4, kw = XR - kx;
  s.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x: kx, y: 1.95, w: kw, h: 5.5, rectRadius: 0.12, fill: { color: C.tint }, line: { color: C.border, width: 1 } });
  tb(s, "손익분기점", { x: kx, y: 2.2, w: kw, h: 0.5, align: "center", fontSize: 22, bold: true, color: C.slate });
  tb(s, "버는 돈 = 쓰는 돈", { x: kx, y: 2.7, w: kw, h: 0.4, align: "center", fontSize: 15, color: C.sub });
  [["월 약 64만 원", "한 달 수익"], ["약 3,650명", "활동 사용자"], ["20개월차", "2년차 8개월째"]].forEach(([n, d], i) => {
    const y = 3.35 + i * 1.32;
    tb(s, n, { x: kx, y, w: kw, h: 0.75, align: "center", valign: "middle", fontSize: 32, bold: true, color: C.navy });
    tb(s, d, { x: kx, y: y + 0.72, w: kw, h: 0.4, align: "center", fontSize: 15, color: C.slate });
  });
  caption(s, "계획 수치: 작은 팀 실비 운영 기준", 7.6);
  notes(s, `수익은 1년차 75만 원에서 3년차 3,000만 원으로 늘고, 비용은 741만 원에서 2,166만 원이 됨. 쌓인 손익은 2년차 말에 가장 깊었다가(−755만 원) 3년차 끝 무렵 +79만 원으로 돌아섬. 한 달 약 64만 원을 벌면 버는 돈과 쓰는 돈이 같아지고, 활동 사용자 약 3,650명일 때임. 시기로는 2년차 8개월째, 처음부터 세면 20개월차임. 가장 먼저 키울 숫자는 후원 회사를 찾는 속도임.`);
}

// 15
async function createSlide15() {
  const s = pptx.addSlide({ masterName: LAYOUT });
  pageHeader(s, { title: "한 장 정리와 다음 걸음", lead: "지금은 수요를 확인하는 단계" });
  const IW = 10.4, IH = IW * 1080 / 1920;
  s.addImage({ path: CANVAS_IMG, x: X0, y: 1.95, w: IW, h: IH, altText: "밀프렙 완주 챌린지 린 캔버스" });
  s.addShape(pptx.shapes.RECTANGLE, { x: X0, y: 1.95, w: IW, h: IH, fill: { type: "none" }, line: { color: C.border, width: 1 } });
  const rx = X0 + IW + 0.4, rw = XR - rx;
  tb(s, "다음 걸음", { x: rx, y: 1.95, w: rw, h: 0.5, fontSize: 22, bold: true, color: C.navy });
  const steps = ["수강생 10 ~ 15명 인터뷰,\n2주 손 기록 실험", "공식 보관 자료로\n도시락 메뉴 20개 확인", "첫 후원 회사\n후보 20곳"];
  steps.forEach((t, i) => {
    const y = 2.6 + i * 1.75;
    s.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x: rx, y, w: rw, h: 1.3, rectRadius: 0.1, fill: { color: i === 0 ? C.blue : C.tint }, line: { color: i === 0 ? C.blue : C.border, width: 1 } });
    numBadge(s, { x: rx + 0.2, y: y + 0.4, n: i + 1, color: i === 0 ? C.navy : C.blue, size: 0.5 });
    tb(s, t, { x: rx + 0.85, y, w: rw - 1.0, h: 1.3, fontSize: 17, bold: true, color: i === 0 ? C.white : C.navy, valign: "middle" });
    if (i < 2) s.addShape(pptx.shapes.DOWN_ARROW, { x: rx + rw / 2 - 0.18, y: y + 1.35, w: 0.36, h: 0.36, fill: { color: C.border }, line: { type: "none" } });
  });
  notes(s, `오늘 말씀드린 내용을 한 장으로 모으면 이 린 캔버스임. 문제는 보관 모름, 질림, 메뉴 고민이고, 솔루션 셋과 끼니 체크로 "혼자 하던 밀프렙을 함께 완주"하게 함. 사용자는 늘 무료이고 회사가 후원함. 다음 걸음은 수강생 인터뷰와 손 기록 실험, 보관 자료 확인, 첫 후원 회사 찾기임.`);
}
async function main() {
  pptx = new pptxgen();
  pptx.defineLayout({ name: "CUSTOM", width: 16, height: 9 });
  pptx.layout = "CUSTOM";
  pptx.title = "밀프렙 완주 챌린지 서비스 기획서";
  defineContentLayout(pptx);
  for (const fn of [createSlide01, createSlide02, createSlide03, createSlide04, createSlide05, createSlide06, createSlide07,
    createSlide08, createSlide09, createSlide10, createSlide11, createSlide12, createSlide13, createSlide14, createSlide15]) {
    await fn();
  }
  await pptx.writeFile({ fileName: OUT });
  console.log("PPT 생성 완료:", OUT);
}
main().catch((e) => { console.error("PPT 생성 실패:", e); process.exit(1); });
