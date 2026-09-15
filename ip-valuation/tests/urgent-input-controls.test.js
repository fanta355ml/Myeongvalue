const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const reportingSource = fs.readFileSync(
  path.join(__dirname, "../assets/js/reporting.js"),
  "utf8",
);
const workbenchSource = fs.readFileSync(
  path.join(__dirname, "../assets/js/workbench.js"),
  "utf8",
);
const overrideCss = fs.readFileSync(
  path.join(__dirname, "../assets/css/overrides.css"),
  "utf8",
);
const cretopPdfSource = fs.readFileSync(
  path.join(__dirname, "../assets/js/cretop-pdf-import.js"),
  "utf8",
);

function sourceFunction(source, name) {
  const match = source.match(
    new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`),
  );
  assert.ok(match, `${name} 함수를 찾을 수 있어야 합니다.`);
  return match[0];
}

test("사업화주체 재무자료는 원문과 연결 배열을 함께 초기화한다", () => {
  assert.match(reportingSource, /children: `재무정보 초기화`/);
  assert.match(reportingSource, /clearCompanyFinancials =/);
  assert.match(reportingSource, /O\(``\), n\(\[\]\)/);
  assert.match(reportingSource, /value\.trim\(\) \|\| \(!D\.trim\(\) && !t\.length \? void 0 : clearCompanyFinancials\(!1\)\)/);
  assert.match(reportingSource, /className: `reset-data-button company-finance-reset-button`/);
  assert.match(reportingSource, /children: `사업화주체 재무자료 없음`/);
  assert.match(reportingSource, /new CustomEvent\(`cretop-financials-reset`\)/);
  assert.match(cretopPdfSource, /addEventListener\("cretop-financials-reset"/);
  assert.match(cretopPdfSource, /Object\.assign\(\{\}, state, \{ financials: \[\] \}\)/);
  assert.match(overrideCss, /\.company-finance-title-actions/);
});

test("의뢰기관 편집은 평가 기본정보에 두고 비담보 평가는 신규평가로 고정한다", () => {
  assert.match(
    workbenchSource,
    /className:`compact-field read-only-institution`/,
  );
  assert.match(
    workbenchSource,
    /onBankChange:e=>\{x\(e\),Ot\(j,e,S\)\}/,
  );
  assert.match(
    workbenchSource,
    /onValuationPurposeChange:e=>\{setValuationPurpose\(e\),e!==`IP담보용`&&E\(`신규평가`\)\}/,
  );
  assert.match(
    workbenchSource,
    /disabled:valuationPurpose!==`IP담보용`/,
  );
  assert.match(workbenchSource, /당행 재평가는 IP담보용에서만 선택/);
});

test("특허목록은 선택 삭제와 제외사유 포함 전체 초기화를 제공한다", () => {
  assert.match(workbenchSource, /deleteSelectedPatents=/);
  assert.match(workbenchSource, /resetPatentPortfolio=/);
  assert.match(workbenchSource, /children:`선택 삭제`/);
  assert.match(workbenchSource, /children:`특허목록 전체 초기화`/);
  assert.match(workbenchSource, /평가대상·제외특허와 제외사유가 모두 삭제/);
  assert.match(overrideCss, /\.head-actions \.portfolio-reset-button/);
});

test("첨부된 KIPRIS형 포트폴리오 머리글을 별칭 기반으로 인식한다", () => {
  const aliases = reportingSource.match(/var X_ = (\{[\s\S]*?\n\});/);
  assert.ok(aliases);
  const context = {};
  vm.runInNewContext(
    `var X_ = ${aliases[1]};\n${sourceFunction(reportingSource, "Z_")}\n${sourceFunction(reportingSource, "xv")}\nresult = xv(["출원번호", "출원일자", "발명의명칭", "상태", "출원인", "최종권리자", "등록번호(출원번호)", "등록일자", "만료일자", "IPC분류"]);`,
    context,
  );

  assert.equal(context.result.applicationNo, 0);
  assert.equal(context.result.title, 2);
  assert.equal(context.result.status, 3);
  assert.equal(context.result.registrationNo, 6);
  assert.equal(context.result.ipc, 9);
  assert.match(reportingSource, /t\.status >= 0 && t\.title >= 0 && t\.applicationNo >= 0/);
});
