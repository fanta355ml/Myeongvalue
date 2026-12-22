const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");
const methods = require("../assets/js/valuation-methods.js");
const read = (n) =>
  fs.readFileSync(path.resolve(__dirname, "../..", n), "utf8");
const js = (n) => read("ip-valuation/assets/js/" + n + ".js");
const context = {
  window: {},
  Date,
  TextDecoder,
  TextEncoder,
  Uint8Array,
  ArrayBuffer,
};
const portion = (s, a, b) => s.slice(s.indexOf(a), s.indexOf(b, s.indexOf(a)));
const v = read("valuation/valuation.js");
const api = vm.runInNewContext(
  [
    read("shared/zip.js"),
    read("shared/rating-guide.js"),
    read("ip-valuation/assets/data/app-config.js"),
    "const pp=window.IP_VALUATION_CONFIG.bankRules;",
    portion(js("reporting"), "function J_(", "var Av ="),
    portion(js("valuation-engine"), "function Dm(", "function Om("),
    js("sheet-profiles"),
    js("patent-import"),
    js("portfolio-sheet"),
    js("excel-draft"),
    js("standard-tables"),
    js("draft-tools"),
    js("template-store"),
    read("valuation/model-reader.js"),
    portion(v, "const clean =", "function readPatentRows"),
    portion(
      v,
      "function parseAmountText",
      "function updateValuationConsistency",
    ),
    "({MvExcelDraft,MvSheet,MvTables,MvPatents,MvCalendar,MvDraft,MvForms,MvInvestment,QModel,Dm,J_,Hh,Uh,Ph,Fh,parseAmountText})",
  ].join("\n"),
  context,
);
const {
  MvPatents: P,
  MvCalendar: C,
  MvDraft: D,
  MvInvestment: I,
  QModel: Q,
} = api;
const ctx = {
  evaluationDate: "2026-12-23",
  bankName: "하나은행",
  companyName: "테스트",
};
const kip = [
  "등록",
  "온도, 제어장치",
  "G01K",
  "1020200000001",
  "2020-02-01",
  "테스트",
  "테스트",
  "1012345670000",
  "2022-07-01",
];
const make = (r, mode = "kip") => P.prepare({ test: [r] }, ctx, mode).rows[0];
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-7, actual + " != " + expected);
test("키프리스 · 쉼표, 따옴표와 줄바꿈 포함 CSV, 13자리 번호 정규화", () => {
  const r = P.parse(
    '등록,"장치, ""열""\n제어",G01K,1020200000001,20200201,테스트,테스트,1012345670000,20220701',
  );
  const p = make(r[0]);
  assert.equal(p.registrationNo, "10-1234567");
  assert.equal(p.applicationNo, "10-2020-0000001");
  assert.equal(p.state, "target");
  assert.match(p.title, /열/);
  assert.throws(() => P.parse('"닫히지 않은 셀'));
});
test("윕스온 · 만료일과 IPC, I열 생략 변형 및 중복 추가", () => {
  const w = [
    kip[3],
    kip[4],
    kip[1],
    kip[0],
    kip[5],
    kip[6],
    kip[7],
    kip[8],
    "2037-04-01",
    kip[2],
  ];
  const p = make(w, "wips");
  assert.equal(p.expirationDate, "2037-04-01");
  w.splice(8, 1);
  assert.equal(make(w, "wips9").ipc, "G01K");
  assert.equal(P.merge([p, make(w, "wips9")], [make(kip)]).skipped.length, 2);
});
test("등록 6개월 기준 경계, 은행 잔존기간 미달, 누락·오류 날짜", () => {
  assert.equal(make([...kip.slice(0, -1), "2026-06-23"]).state, "target");
  assert.equal(make([...kip.slice(0, -1), "2026-06-24"]).state, "excluded");
  assert.equal(make([...kip.slice(0, -1), "2026-02-30"]).state, "review");
  assert.equal(
    make([...kip.slice(0, 4), "2010-01-01", ...kip.slice(5)]).state,
    "excluded",
  );
  assert.equal(P.date("2024.02.29"), "2024-02-29");
});
test("PM 전체특허 내보내기·재입력에서 명칭·날짜·권리자 보존", () => {
  const row = { ...make(kip), reviewed: true };
  const sheets = Object.fromEntries(
    api.J_([row], "검증", () => false).map((x) => [x.name, x.rows]),
  );
  const result = P.prepare(sheets, ctx);
  assert.match(result.label, /전체특허/);
  for (const k of [
    "owner",
    "applicationDate",
    "registrationDate",
    "expirationDate",
    "title",
    "registrationNo",
  ])
    assert.equal(result.rows[0][k], row[k], k);
  assert.equal(result.rows[0].reviewed, false);
});
test("일반형 음수 보간과 구버전 및 투자연계 환산식 구분", () => {
  near(methods.lifeByRule(4, 6, 9, -10, "general"), 5);
  near(methods.lifeByRule(4, 6, 9, -10, "legacy"), 3);
  near(methods.lifeByRule(4, 6, 9, 6, "investment"), 7.8);
});
test("투자연계 29지표 중 10개 수명, 20개 조정, 10개 위험 연결", () => {
  const ratings = {};
  const scores = [
    4, 4, 3, 4, 4, 4, 4, 4, 4, 3, 4, 4, 3, 4, 2, 4, 2, 4, 3, 3, 3, 4, 4, 3, 4,
    4, 3, 4, 4,
  ];
  I.groups
    .flatMap((g) => g.rows)
    .forEach((x, i) => (ratings[x.key] = scores[i]));
  assert.equal(Object.keys(ratings).length, 29);
  const keys = (a) => a.map((x) => x.key);
  assert.equal(new Set(keys(I.risk)).size, 10);
  const life = methods.calculateEconomicLifeModel1({
    q1: 4,
    q2: 6,
    q3: 9,
    ratings,
    keys: keys(I.life),
    rule: "investment",
  });
  near(life.years, 7.8);
  assert.equal(I.lifeGrade(life.years), 4);
  near(
    methods.calculateAdjustmentCoefficient1({
      ratings,
      keys: keys(I.adjustment),
      investment: true,
    }).coefficient,
    1.3,
  );
  near(
    methods.calculateRoyaltyRate1({
      baseRoyaltyRate: 3,
      adjustmentCoefficient: 1.3,
      technologyShare: 85,
      pioneeringRate: 50,
    }),
    1.6575,
  );
});
test("기상용화 후 추가 투자기간, 비율 0.5 모형별 경계", () => {
  const input = {
    annualCommercializationCosts: [50, 50, 50],
    industryAssetIncrease: 90,
    industryResearchDevelopment: 10,
    preparationYears: 0,
    benchmarkYears: 3,
  };
  assert.equal(methods.calculatePioneeringRate(input).appliedRate, 75);
  assert.equal(
    methods.calculatePioneeringRate({ ...input, investment: true }).appliedRate,
    100,
  );
  assert.throws(() =>
    methods.calculatePioneeringRate({
      ...input,
      annualCommercializationCosts: [50],
    }),
  );
});
test("최초 매출일, 월말, 윤년 및 마지막 부분연도 할인", () => {
  const d = (x) => new Date(x + "T00:00:00Z");
  assert.equal(C.shift(d("2024-01-31"), 1).getUTCDate(), 29);
  near(C.span(d("2026-12-21"), d("2028-01-01")).fraction, 1.030054644808743);
  const p = C.periods(d("2026-12-21"), d("2035-02-28"));
  assert.equal(p.length, 9);
  near(p.at(-1), 8 + 70 / 365);
  near((1 + 0.11500672215580013) ** -p.at(-1), 0.40993330087057694);
  near(C.periods(d("2026-12-01"), d("2034-09-30")).at(-1), 7 + 304 / 365);
});
test("기업규모 · 비상장과 상장 구분", () => {
  assert.equal(api.Dm("비상장 소기업"), "small");
  assert.equal(api.Dm("상장"), "listed");
});
test("DCF 현금흐름·회수액 부호, 기여도 및 별도 이용률", () => {
  const res = D.dcf(
    [
      [1, 100, 10, 20, 10, 8],
      [1.5, 80, 0, 0, -5, 0],
    ],
    10,
    20,
    50,
  );
  near(res.periods[0].fcf, 88);
  near(res.ip, (80 + 85 / 1.1 ** 1.5) * 0.1);
  assert.throws(() => D.dcf([[0, 1, 2, 3, 4, 5]], 10, 30, 100));
  assert.throws(() => D.dcf([[1, 1, 2, 3, 4]], 10, 30, 100));
});
function cells(obj) {
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, { v }]));
}
function readModel(sheets) {
  return Q.supplement({ Sheets: sheets }, { patents: [], exclusions: [] });
}
test("통합표가 없는 DCF 및 투자연계형의 기여도 중복 적용 방지", () => {
  const s = cells({
    C24: "여유현금흐름",
    C30: "IP가치",
    D27: 100,
    D28: 0.3,
    D29: 0.5,
    C29: "기술의 비중 (참고)",
    D30: 30,
    B55: "G01K",
  });
  const general = readModel({ 평가시트: s });
  assert.equal(general.combined, true);
  assert.equal(general.sourceValue, 30);
  assert.equal(general.representativeIpc, "G01K");
  s.C29.v = "이용률";
  s.D30.v = 15;
  s.W34 = { v: "기술의 자립도" };
  const inv = readModel({ 평가시트: s });
  assert.equal(inv.combined, false);
  assert.equal(inv.profile, "투자연계형");
  assert.equal(inv.sourceValue, 15);
});
test("로열티Ⅰ 원시트 복원과 결측 평점, 오류 셀 및 진짜 0 구분", () => {
  const b = {
    Sheets: {
      평가시트: cells({
        B23: "현재가치",
        B16: "특허매출",
        C24: 0,
        W29: "우월성",
        Y29: "#REF!",
        E100: 0.75,
      }),
      업체정보: cells({ C3: "테스트" }),
    },
  };
  const r = readModel(b.Sheets);
  assert.equal(r.model, "로열티Ⅰ");
  assert.equal(r.sourceValue, 0);
  assert.equal(Q.ratings(b)[0].score, null);
  assert.equal(r.pioneer, "75.00%");
  assert.equal(r.company, "테스트");
});
test("로열티Ⅱ 신·구 시트에서 유효성과 최종 산정액, 산정 보류 처리", () => {
  for (const n of [24, 25]) {
    const s = cells({
      ["C" + n]: "현재가치",
      ["D" + (n + 2)]: 0.675,
      ["D" + (n + 3)]: 36,
    });
    const r = readModel({ 가평가시트: s });
    assert.equal(r.validity, "67.50%");
    assert.equal(r.sourceValue, 36);
    s["D" + (n + 3)].v = "산정 보류";
    const blocked = readModel({ 가평가시트: s });
    assert.equal(blocked.sourceValue, null);
    assert.equal(blocked.valuationAmount, "");
  }
  assert.throws(() => readModel({ 가져오기: {} }));
});
test("가치평가액 비교 · 백만 원, 억 원, 범위 역전과 음수 오인 방지", () => {
  near(api.parseAmountText("IP가치는 1,857백만 원임.", true).min, 18.57);
  near(api.parseAmountText("12.5~13억 원").max, 13);
  assert.equal(api.parseAmountText("14~13억 원"), null);
  assert.equal(api.parseAmountText("-3억 원"), null);
  assert.equal(api.parseAmountText("매출액은 777억 원", true), null);
});
test("표준 HWPX 검토 초안은 XML 특수문자와 미작성 토큰을 보존하고 모형·건수가 다르면 중단", () => {
  const name = "Contents/section0.xml",
    src = api.Hh({
      mimetype: api.Ph("application/hwp+zip"),
      [name]: api.Ph(
        "<p>〔기업명〕〔등록번호〕〔IP가치〕〔사업화제품〕〔IP유효성〕〔추가근거〕</p>",
      ),
    });
  const c = {
    purpose: "IP담보",
    company: "A&B",
    patents: [make(kip)],
    snapshot: {
      valuationMethod: "royaltyDeduction2",
      validityRate: 0.5,
      finalValue: 10,
    },
  };
  assert.equal(api.MvForms.identify(src), 1);
  const out = D.fill(src, c);
  assert.match(api.Fh(api.Uh(out.bytes)[name]), /A&amp;B.*〔추가근거〕/);
  assert.throws(() => D.fill(src, { ...c, patents: [] }));
  assert.throws(() =>
    D.fill(src, { ...c, snapshot: { valuationMethod: "royaltyDeduction1" } }),
  );
});
test("통합표 오류 항목만 복원하고 누락 특허는 재검토 후보로 표시", () => {
  const book = {
    Sheets: {
      통합_가평가: {},
      업체정보: cells({ C3: "예제", C4: "123", H12: 0.15 }),
      평가시트: cells({ B23: "현재가치", B16: "특허매출", C24: 33 }),
      특허리스트: cells({
        A4: "등록번호",
        B4: "발명의명칭",
        A5: "1012345670000",
        B5: "예시",
        A6: "1012345680000",
        B6: "추가",
      }),
    },
  };
  const d = Q.supplement(book, {
    company: "#REF!",
    businessNo: "원본",
    businessSalesShare: "0%",
    patents: [{ regNo: "10-1234567" }],
    exclusions: [],
  });
  assert.equal(d.patents.length, 1);
  assert.equal(d.patents[0].title, "예시");
  assert.equal(d.candidates[0].regNo, "10-1234568");
  assert.equal(d.company, "예제");
  assert.equal(d.businessNo, "원본");
  assert.equal(d.businessSalesShare, "0%");
});
const table = (rows) =>
  "<hp:tbl>" +
  rows
    .map(
      (row) =>
        "<hp:tr>" +
        row
          .map(
            (v) =>
              "<hp:tc>" +
              (v ? "<hp:t>" + v + "</hp:t>" : "<hp:t/>") +
              "</hp:tc>",
          )
          .join("") +
        "</hp:tr>",
    )
    .join("") +
  "</hp:tbl>";
test("표준 산출표 9개년 일괄 처리와 현가계수 네 자리, 기간 초과·결측 시 원본 유지", () => {
  const fields = [
    "구분",
    "매출액",
    "요율",
    "로열티 수입",
    "법인세",
    "세후",
    "현가계수",
    "현재가치",
  ];
  const xml = table(
    fields.map((f, i) => [
      f,
      ...Array.from({ length: 9 }, (_, j) => (i ? "" : j + 1 + "차년도")),
    ]),
  );
  const flow = {
    sales: 30,
    royaltyIncome: 2,
    tax: 0,
    afterTaxRoyalty: 2,
    presentFactor: 0.78912,
    presentValue: 1.58,
  };
  const fill = (cashFlows) =>
    api.MvTables.fill(xml, { snapshot: { cashFlows } });
  const a = fill(Array(9).fill(flow));
  assert.equal(a.hits, 54);
  assert.equal(a.xml.match(/0\.7891</g).length, 9);
  for (const invalid of [Array(10).fill(flow), [flow, {}], []]) {
    const r = fill(invalid);
    assert.equal(r.xml, xml);
    assert.ok(r.warnings.length);
  }
});
test("평점표에서 미확정 평점은 건너뛰고 확인한 항목만 표기", () => {
  const xml = table([
    ["분류", "평가항목", "매우미흡", "미흡", "보통", "우수", "매우우수"],
    [1, 2, 3, 4, 5],
    ["기술", "경쟁력", "", "", "", "", ""],
    ["시장", "성장성", "", "", "", "", ""],
  ]);
  const r = api.MvTables.fill(xml, {
    snapshot: {
      ratings: [
        {
          rows: [
            { label: "경쟁력", score: 4, confirmed: true },
            { label: "성장성", score: 3, confirmed: false },
          ],
        },
      ],
    },
  });
  assert.equal(r.hits, 1);
  assert.equal(r.xml.match(/●/g).length, 1);
});
test("v2.2 4건형의 대표 IPC와 개별 분류, 공개일, 미상값을 구분", () => {
  const d = D.data({
    snapshot: {},
    patents: [
      { ipc: "G01K 1/00", publicationDate: "2024-01-02" },
      { ipc: "H01L 1/00" },
      { ipc: "-" },
      { ipc: "G01K" },
    ],
  });
  assert.equal(d["특허 IPC"], "G01K 1/00");
  assert.equal(d["특허 IPC2"], "H01L 1/00");
  assert.equal(d["특허 IPC3"], undefined);
  assert.equal(d["공개일"], "2024-01-02");
  assert.equal(d.IPC, undefined);
});

test("표준보고서 1·4·13건형 구별과 중간 등록번호 누락 차단", () => {
  const makeKeys = (n) =>
    Array.from(
      { length: n },
      (_, i) => "〔등록번호" + (i ? i + 1 : "") + "〕",
    ).join("");
  for (const n of [1, 4, 13]) {
    const keys = makeKeys(n);
    assert.equal(api.MvForms.countPatents(keys + keys), n);
  }
  assert.throws(() =>
    api.MvForms.countPatents(makeKeys(13).replace("〔등록번호8〕", "")),
  );
  assert.throws(() =>
    api.MvForms.countPatents(
      makeKeys(4).replace("〔등록번호3〕", "〔등록번호5〕"),
    ),
  );
  assert.throws(() => api.MvForms.countPatents(makeKeys(2)));
});
test("13건형 마지막 특허와 첫 번째 특허의 IPC·명칭·등록번호 연결", () => {
  const patents = Array.from({ length: 13 }, (_, i) => ({
    registrationNo: "10-" + String(1234567 + i),
    title: "특허" + (i + 1),
    ipc: i ? "F24F" : "G01K",
  }));
  const dict = D.data({ patents, snapshot: {} });
  assert.equal(dict["등록번호13"], "10-1234579");
  assert.equal(dict["발명의 명칭13"], "특허13");
  assert.equal(dict["특허 IPC13"], "F24F");
  assert.equal(dict["특허 IPC"], "G01K");
});
test("파일 드롭은 유효한 한 건만 파일 선택과 동일한 change 경로로 전달", () => {
  const events = {},
    sent = [],
    input = { accept: ".xlsx,.xlsm", dispatchEvent: (e) => sent.push(e.type) };
  const label = {};
  const zone = {
    classList: { add() {}, remove() {} },
    querySelector: (s) => (s.includes("input") ? input : label),
  };
  const doc = { addEventListener: (t, fn) => (events[t] = fn) };
  vm.runInNewContext(read("shared/file-drop.js"), {
    document: doc,
    window: { addEventListener() {} },
    Event: class {
      constructor(t) {
        this.type = t;
      }
    },
  });
  const drop = (...files) =>
    events.drop({
      target: { closest: () => zone },
      preventDefault() {},
      dataTransfer: { files, types: ["Files"] },
    });
  const good = { name: "예시.XLSX", size: 127 };
  drop(good, good);
  drop({ ...good, name: "bad.exe" });
  drop({ ...good, size: 0 });
  assert.equal(sent.length, 0);
  drop(good);
  assert.equal(input.files[0], good);
  assert.deepEqual(sent, ["change"]);
  input.disabled = true;
  drop(good);
  assert.equal(sent.length, 1);
});
test("시트 보기 · 키프리스·윕스온 열 순서와 확정·제외·복원", () => {
  const s = api.MvSheet,
    row = make(kip);
  assert.equal(s.columns.kip[7], "registrationNo");
  assert.equal(s.columns.wips[6], "registrationNo");
  assert.equal(s.columns.kip[9], "product");
  assert.equal(s.columns.wips[12], "product");
  let rows = s.decide([row], [row.id], "confirmed", ctx);
  assert.equal(s.state(rows[0]), "confirmed");
  rows = s.decide(rows, [row.id], "excluded", ctx, "상이 제품");
  assert.equal(rows[0].exclusionDetail, "상이 제품");
  assert.throws(() => s.decide(rows, [row.id], "confirmed", ctx));
  rows = s.decide(rows, [row.id], "waiting", ctx);
  assert.equal(s.state(rows[0]), "waiting");
  const blocked = { ...row, registrationDate: "2026-12-01" };
  assert.throws(() => s.decide([blocked], [blocked.id], "confirmed", ctx));
  assert.equal(
    s.state(s.decide([blocked], [blocked.id], "waiting", ctx)[0]),
    "excluded",
  );
});
test("평가 엑셀 단독 연동 · 대상과 제외 구역 분리, 유효성 불일치 시 가액 보류", () => {
  const s = cells({
    C25: "현재가치",
    C27: "지식재산유효성",
    C28: "기술의 가치",
    D26: 100,
    D27: 0.6,
    D28: 60,
  });
  const t = cells({
    A4: "상태",
    B4: "발명의명칭",
    H4: "등록번호",
    A5: "등록",
    B5: "장치",
    H5: "1012345670000",
    A36: "등록",
    B36: "다른장치",
    H36: "1012345680000",
  });
  const book = {
    Sheets: {
      업체정보: cells({ C3: "시트회사" }),
      가평가시트: s,
      특허리스트: t,
    },
  };
  const a = api.MvExcelDraft.read(book);
  assert.equal(a.fields.기업명, "시트회사");
  assert.equal(a.fields.등록번호, "10-1234567");
  assert.equal(a.c.patents.length, 1);
  assert.equal(a.fields.IP가치, "60");
  s.D28.v = 61;
  assert.equal(api.MvExcelDraft.read(book).fields.IP가치, undefined);
});
test("정보가 없는 평가 건에서도 업체정보만으로 1건 양식 부분 작성", () => {
  const { MvExcelDraft: ex } = api;
  const src = api.Hh({
    mimetype: api.Ph("application/hwp+zip"),
    "Contents/section0.xml": api.Ph(
      "<p>〔기업명〕〔등록번호〕〔IP가치〕〔사업화제품〕〔IP유효성〕</p>",
    ),
  });
  const out = ex.generate(
    src,
    ex.read({ Sheets: { 업체정보: cells({ C3: "샘플" }) } }),
  );
  assert.match(
    api.Fh(api.Uh(out.bytes)["Contents/section0.xml"]),
    /샘플〔등록번호〕〔IP가치〕/,
  );
});
