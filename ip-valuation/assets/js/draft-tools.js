// Draft calculations are isolated from saved royalty evaluations.
const MvDraft = (() => {
  const real = Number.isFinite;
  const fmt = (v, n = 2) =>
    real(v)
      ? v.toLocaleString("ko-KR", { maximumFractionDigits: n })
      : "〔확인 필요〕";
  function dcf(rows, rate, share, use) {
    if (
      !rows.length ||
      !real(rate) ||
      rate < 0 ||
      ![share, use].every((v) => real(v) && v >= 0 && v <= 100)
    )
      throw Error("할인율과 0~100% 범위의 기여도·이용률을 확인하세요.");
    let last = 0;
    const periods = rows.map(([time, nopat, dep, capex, nwc, recovery], i) => {
      if (
        ![time, nopat, dep, capex, nwc, recovery].every(real) ||
        time <= last ||
        dep < 0 ||
        capex < 0 ||
        recovery < 0
      )
        throw Error(i + 1 + "행의 6개 숫자와 할인시점을 확인하세요.");
      last = time;
      const fcf = nopat + dep - capex - nwc + recovery,
        factor = (1 + rate / 100) ** -time;
      return { time, fcf, factor, pv: fcf * factor };
    });
    const npv = periods.reduce((sum, x) => sum + x.pv, 0);
    return { periods, npv, ip: (((npv * share) / 100) * use) / 100 };
  }
  function sections(c) {
    const h = c.snapshot,
      one = h.valuationMethod === "royaltyDeduction1",
      p = c.patents || [],
      cf = h.cashFlows || [];
    const out = [],
      pct = (v) => fmt(v) + "%",
      amount = (v) => fmt(v) + "백만 원";
    const add = (title, body) => out.push({ title, body });
    const rate = one
      ? "기준 로열티율 " +
        pct(h.baseRoyalty) +
        "에 조정계수 " +
        fmt(h.adjustmentCoefficient1, 4) +
        ", 기술의 비중 " +
        pct(h.utilization) +
        " 및 개척률 " +
        pct(h.pioneeringRate) +
        "를 적용하였다."
      : "조정 로열티율 " +
        pct(h.adjustedRoyalty) +
        "에 이용률 " +
        pct(h.utilization) +
        "를 적용하였다.";
    add(
      "Ⅰ. 평가개요",
      [
        (c.date || "〔평가기준일〕") +
          "을 기준으로 " +
          (c.company || "〔기업명〕") +
          "의 " +
          (c.product || "〔사업화제품〕") +
          " 관련 특허 " +
          p.length +
          "건을 평가대상으로 선정하였다.",
        "평가목적은 " +
          (c.purpose || "〔평가목적〕") +
          "이며, 평가방법은 " +
          h.valuationMethodLabel +
          "이다.",
        p
          .map(
            (v, i) =>
              "(" + (i + 1) + ") " + v.title + " (" + v.registrationNo + ")",
          )
          .join("\n"),
      ].join("\n"),
    );
    const sales = (c.financials || [])
      .filter((v) => v.closingDate && real(v.revenue))
      .sort((a, b) => a.closingDate.localeCompare(b.closingDate))
      .slice(-3);
    add(
      "Ⅱ. 사업화계획 추진 타당성 및 실현가능성",
      (sales.length
        ? "사업화주체의 결산연도별 전체 매출액은 " +
          sales
            .map((v) => v.closingDate.slice(0, 4) + "년 " + amount(v.revenue))
            .join(", ") +
          "이다."
        : "〔최근 결산 매출자료 및 사업화 단계 확인〕") +
        "\n〔제품별 판매실적과 수주잔고, 생산능력 및 판매처별 공급계획을 대조하여 계획 달성의 근거와 제약요인을 기재〕\n이상의 내용을 종합할 때 사업화계획의 추진 타당성 및 실현가능성은 〔평가자 판단〕 수준으로 평가하였다.",
    );
    add(
      "Ⅲ. 가치산정　1. 경제적 수명 및 추정기간",
      "기술의 경제적 수명은 " +
        (h.lifeModel === "model1" ? "모델Ⅰ" : "모델Ⅱ") +
        "을 적용하여 산출하였다. " +
        (h.lifeBasis || "") +
        "\n사업화 준비기간은 " +
        (h.preparationLabel ||
          h.preparationYears + "년 " + h.preparationMonths + "개월") +
        "이며, " +
        (h.legalLifeApplied ? "특허권의 잔존기간을 한도로 " : "") +
        "현금흐름 추정기간을 " +
        h.economicLifeLabel +
        "으로 설정하였다.",
    );
    const stages = {
      growth: "성장기",
      maturity: "성숙기",
      decline: "쇠퇴기",
      introduction: "도입기",
    };
    const groups = [];
    for (const a of h.annualSales || []) {
      const stage =
        a.rateBasis === "pre-revenue"
          ? "사업화 준비기간"
          : stages[a.stage] || "기타 기간";
      if (groups.at(-1)?.stage !== stage) groups.push({ stage, rows: [] });
      groups.at(-1).rows.push(a);
    }
    const notes = groups.map(({ stage, rows }) => {
      const times =
        rows[0].year + (rows.length > 1 ? "~" + rows.at(-1).year : "") + "년";
      const basis =
        {
          성장기: "판매처 확대 및 생산 여력",
          성숙기: "경쟁 및 보급률",
          쇠퇴기: "대체기술과 잔존수요",
          도입기: "초도 공급 및 고객 검증",
        }[stage] || "매출 발생 시점";
      return (
        "- " +
        stage +
        "(" +
        times +
        ")　" +
        rows
          .map(
            (a) =>
              a.year +
              "년 " +
              amount(a.beforeProration) +
              (real(a.rate) ? " (" + pct(a.rate) + ")" : ""),
          )
          .join(", ") +
        "으로 추정하였다. 〔" +
        basis +
        "의 근거 보완〕"
      );
    });
    add(
      "2. 회계연도별 매출액 추정",
      "사업화제품의 매출액 추정에는 " +
        h.salesMethodLabel +
        "을 적용하였다. " +
        (h.salesMethod === "growth"
          ? "동사 성장률 " +
            pct(h.companyGrowth) +
            "와 " +
            h.referenceGrowthLabel +
            " " +
            pct(h.referenceGrowth) +
            "를 각각 " +
            pct(h.companyWeight) +
            ", " +
            pct(100 - h.companyWeight) +
            "로 가중한 성장률은 " +
            pct(h.weightedGrowth) +
            "이다."
          : "") +
        "\n〔전문가 협의가 있었으면 협의 내용과 반영 근거 기재〕\n" +
        notes.join("\n") +
        "\n" +
        (cf.length
          ? "회계연도별 추정매출액을 평가기준일에 맞추어 일할 계산한 결과, 1차년도 매출액은 " +
            amount(cf[0].sales) +
            ", 최종 " +
            cf.length +
            "차년도 매출액은 " +
            amount(cf.at(-1).sales) +
            "이다."
          : "〔차년도별 매출 확인〕"),
    );
    add(
      "3. 로열티율 및 할인율",
      rate +
        " 최종 로열티율은 " +
        pct(h.finalRoyalty) +
        "이다. 세후 로열티수입의 현재가치 산정에 적용한 할인율은 " +
        pct(h.discountRate) +
        "이다.\n〔업종분류, 변수 출처 및 기준일, " +
        (one ? "기술의 비중과 개척률" : "이용률과 지식재산 유효성") +
        " 산정 근거 확인〕",
    );
    const conclusion =
      "세후 로열티수입의 현재가치 합계는 " +
      amount(h.presentValueTotal) +
      "이다. " +
      (one
        ? ""
        : "이에 지식재산 유효성 " +
          pct(h.validityRate * 100) +
          "를 적용하였다. ") +
      "평가기준일 현재 평가대상 IP의 가치는 " +
      amount(Math.round(h.finalValue)) +
      "으로 산정하였다.";
    add("4. IP 가치산정 결과", conclusion);
    add(
      "가치산출표　/　백만 원",
      [
        "차년도\t추정기간\t할인기간(년)\t매출액\t로열티수입\t세금\t세후수입\t현가계수\t현재가치",
        ...cf.map((x) =>
          [
            x.year,
            x.period,
            fmt(x.discountPeriod, 6),
            fmt(x.sales),
            fmt(x.royaltyIncome),
            fmt(x.tax),
            fmt(x.afterTaxRoyalty),
            x.presentFactor.toFixed(4),
            fmt(x.presentValue),
          ].join("\t"),
        ),
      ].join("\n"),
    );
    return out;
  }
  function data(c) {
    const h = c.snapshot,
      patents = c.patents,
      fields = {
        기업명: c.company,
        사업자번호: c.businessNo,
        사업화제품: c.product,
        평가기준일: c.date,
        업종명: c.industry?.name,
        업종코드: c.industry?.code,
        특허건수: patents.length,
        추정종료일: h.cashFlows?.at(-1)?.period?.split("~").at(-1),
      };
    Object.assign(fields, {
      대표자: c.representativeName,
      설립일: c.establishedDate,
      기업규모: c.companySize,
    });
    const latest = (c.financials || [])
      .filter((x) => /^\d{4}-/.test(x.closingDate) && real(x.revenue))
      .sort((a, b) => a.closingDate.localeCompare(b.closingDate))
      .at(-1);
    if (latest) {
      fields["결산연도"] = latest.closingDate.slice(0, 4);
      fields["최근 매출액"] = fmt(latest.revenue);
    }
    const ipc = Array.from(
      new Set(
        patents.map((p) => p.ipc?.match(/[A-H]\d\d[A-Z]/)?.[0]).filter(Boolean),
      ),
    );
    if (ipc.length === 1) fields.IPC = ipc[0];
    patents.forEach((p, i) => {
      for (const [title, key] of Object.entries({
        등록번호: "registrationNo",
        "발명의 명칭": "title",
        출원일: "applicationDate",
        등록일: "registrationDate",
        출원번호: "applicationNo",
        출원인: "applicant",
        존속기한: "expirationDate",
        공개번호: "publicationNo",
        공개일: "publicationDate",
        "특허 IPC": "ipc",
      }))
        fields[title + (i ? i + 1 : "")] = p[key];
    });
    if (
      h.valuationMethod === "royaltyDeduction2" &&
      /담보/.test(c.purpose) &&
      real(h.validityRate)
    ) {
      const first = h.cashFlows?.[0],
        last = h.cashFlows?.at(-1);
      if (first && last) {
        fields["1차년도 기간"] = first.period;
        fields["마지막 차수"] = h.cashFlows.length;
        fields["마지막 차년도 반영기간"] = last.period;
        if (real(first.sales)) fields["1차년도 매출"] = fmt(first.sales);
        if (real(last.sales)) fields["최종 차년도 매출"] = fmt(last.sales);
      }
      const labels = [
        "권리 안정성",
        "권리보호 강도",
        "권리행사 용이성",
        "기술사업화 환경",
        "시장 경쟁강도",
        "시장 성장전망",
        "시장진입 가능성",
        "지식재산 거래시장성",
      ];
      for (const g of h.ratings || [])
        for (const r of g.rows) {
          if (!r.confirmed) continue;
          const term =
            labels.find(
              (x) => x.replace(/\s/g, "") === r.label.replace(/\s/g, ""),
            ) || r.label;
          fields[term + " 등급"] = [
            "",
            "매우 미흡",
            "미흡",
            "보통",
            "우수",
            "매우 우수",
          ][r.score];
        }
      const variables = {
        경제적수명: h.economicLife,
        "사업화위험 평점": h.riskTotal,
        위험프리미엄: h.riskPremium,
        기초자기자본비용: h.baseEquityCost,
        자기자본비용: h.equityCost,
        타인자본비용: h.debtCost,
        "유효성 합계": h.validityTotal,
      };
      if (h.equitySource === "company" && real(h.equityShare)) {
        variables["자기자본비율"] = h.equityShare;
        variables["타인자본비율"] = 100 - h.equityShare;
      }
      if (h.salesMethod === "growth")
        variables["가중성장률"] = h.weightedGrowth;
      if (h.lifeModel === "model2" && h.lifeScore >= 60)
        Object.assign(variables, {
          산출수명: h.calculatedLife,
          "수명 가중평점": h.weightedScore,
          "수명 배점합계": 205,
          "수명 획득점수": h.lifeScore,
        });
      for (const [k, v] of Object.entries(variables))
        if (real(v)) fields[k] = fmt(v);
      for (const [key, v] of Object.entries({
        IP가치: Math.round(h.finalValue),
        "최종 로열티율": h.finalRoyalty,
        할인율: h.discountRate,
        IP유효성: h.validityRate * 100,
        "현재가치 합계": h.presentValueTotal,
        이용률: h.utilization,
        "합리적 로열티율": h.adjustedRoyalty,
        "반올림 전 로열티율": h.finalRoyalty,
        조정점수: h.adjustmentScore2,
      })) {
        if (real(v)) fields[key] = fmt(v, key === "반올림 전 로열티율" ? 5 : 2);
      }
    }
    return Object.fromEntries(
      Object.entries(fields).filter(
        ([, v]) =>
          v != null &&
          String(v).trim() &&
          !["-", "미확정", "확인 필요", "명칭 미확인"].includes(v),
      ),
    );
  }
  function fill(bytes, c) {
    if (
      !/담보/.test(c.purpose) ||
      c.snapshot.valuationMethod !== "royaltyDeduction2"
    )
      throw Error(
        "이 표준서식은 IP담보 로열티Ⅱ 전용입니다. 다른 모형은 본문 초안을 이용하세요.",
      );
    const dict = { ...data(c), ...c.extra },
      zip = Uh(bytes),
      parts = Object.keys(zip).filter((k) =>
        /^Contents\/section\d+\.xml$/.test(k),
      );
    if (!zip.mimetype || !parts.length)
      throw Error("표준 HWPX 원본을 선택하세요.");
    const template = parts.map((k) => Fh(zip[k])).join("");
    if (!template.includes("〔기업명〕") || !template.includes("〔IP가치〕"))
      throw Error("표준보고서 입력표시를 찾지 못했습니다.");
    const count = template.includes("〔등록번호4〕") ? 4 : 1;
    if (c.patents.length !== count)
      throw Error(
        "이 양식은 특허 " +
          count +
          "건형입니다. 대상 " +
          c.patents.length +
          "건과 다릅니다.",
      );
    let hits = 0,
      unfilled = new Set();
    if (c.snapshot.pending)
      unfilled.add(
        "평점 검토 후 산정액 재확인 · 미검토 " + c.snapshot.pending + "건",
      );
    if (c.snapshot.lifeModel !== "model2" || c.snapshot.lifeScore < 60)
      unfilled.add(
        "수명 산식 확인 · 표준서식의 모델Ⅱ 60점 이상 산식 수정 필요",
      );
    if (c.snapshot.equitySource !== "company")
      unfilled.add("자기자본비율 · 회사 재무제표 평균 외 적용 근거 확인");
    const esc = (v) =>
      String(v)
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    for (const k of parts) {
      const raw = Fh(zip[k]);
      const tables = MvTables.fill(raw, c);
      hits += tables.hits;
      for (const item of tables.warnings) unfilled.add(item);
      const xml = tables.xml.replace(
        /〔([^〔〕<>]{1,110})〕/g,
        (token, key) => {
          if (!Object.hasOwn(dict, key)) {
            unfilled.add(key);
            return token;
          }
          hits++;
          return esc(dict[key]);
        },
      );
      if (
        typeof DOMParser !== "undefined" &&
        new DOMParser()
          .parseFromString(xml, "application/xml")
          .querySelector("parsererror")
      )
        throw Error("서식의 XML 검증에 실패했습니다.");
      zip[k] = Ph(xml);
    }
    if (!hits) throw Error("채울 수 있는 항목이 없습니다.");
    if (zip["Preview/PrvText.txt"])
      zip["Preview/PrvText.txt"] = Ph(
        "검토용 초안 · 미입력 항목과 목차를 확인하세요.",
      );
    const out = { mimetype: [zip.mimetype, { level: 0 }] };
    for (const [key, body] of Object.entries(zip))
      if (key !== "mimetype")
        out[key] = key === "version.xml" ? [body, { level: 0 }] : body;
    return { bytes: Hh(out, { level: 6 }), hits, unfilled: [...unfilled] };
  }
  return { dcf, sections, fill, data };
})();
function mvSaveAs(body, name, type) {
  const link = document.createElement("a"),
    url = URL.createObjectURL(new Blob([body], { type }));
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
function mvReportDraft(c) {
  if (
    !c.snapshot ||
    !Number.isFinite(c.snapshot.finalValue) ||
    !c.patents.length
  ) {
    alert("대상 특허를 확정하고 가치산정을 마친 후 열어 주세요.");
    return;
  }
  if (
    (c.snapshot.pending ||
      c.company?.includes("예시") ||
      !c.snapshot.cashFlows?.length) &&
    !confirm(
      "미검토 평점 " +
        c.snapshot.pending +
        "건입니다. 예시값과 추정기간을 확인한 후 검토용 초안을 만드시겠습니까?",
    )
  )
    return;
  const blocks = MvDraft.sections(c);
  const d = document.createElement("dialog");
  const manualFields = (keys) =>
    keys
      .map(
        (k) =>
          "<label>" +
          k +
          '<input data-token="' +
          k +
          '" placeholder="선택 입력"></label>',
      )
      .join("");
  const evidence = [
    "직접 경쟁하는 제품군",
    "제품별 매출 구분자료",
    "매출에 포함한 품목 및 거래범위",
    "거래처별 수주 및 발주 현황",
  ];
  const priorArt = Array.from(
    { length: c.patents.length === 4 ? 7 : 3 },
    (_, i) => "문헌" + (i + 1),
  );
  d.className = "mv-import mv-draft";
  d.innerHTML = `<header><div><small>BLACKHOLE　 /　 REPORT</small><h2>정식 보고서 본문 초안</h2></div><button>닫기</button></header>
    <section><p>〔 〕 안의 근거와 수치는 평가자가 확인합니다. 수정한 본문은 텍스트 파일로 저장하세요.</p>
    <div class="mv-blocks"></div>
    <details><summary>표준 HWPX에 기본정보·특허·산정값 채우기</summary>
    <p>IP담보 로열티Ⅱ · 1건형 또는 4건형 원본의 〔 〕 표시를 채웁니다. 위에서 편집한 본문은 TXT로 따로 저장하세요.</p>
    <p class="mv-stored"></p>
    <input aria-label="표준보고서 양식" type="file" accept=".hwpx,.zip" multiple>
    <button class="mv-register">빈 양식 등록·교체</button> <button class="mv-clear">등록 해제</button>
    <p>양식 묶음 ZIP은 한 번 등록하면 이 브라우저에서 다시 사용할 수 있습니다. 개별 HWPX는 등록 없이 바로 저장할 수 있습니다.</p>
    <div class="mv-dcf">${["신청인", "기술명", "발급일", "발급번호", "착수일", "종료일", "소재지", "목표시장명", "주요 사업", "판단의 주요 근거", "사업화계획 추진 타당성 종합의견"].map((k) => "<label>" + k + '<input data-token="' + k + '" placeholder="선택 입력"></label>').join("")}</div>
    <details><summary>v2.2 · 매출 근거 및 선행기술 입력</summary>
    <p>확인한 근거만 입력하세요. 문헌번호와 관련도는 자동으로 추정하지 않습니다. 구형 양식에 없는 항목은 반영되지 않습니다.</p>
    <div class="mv-dcf">${manualFields(evidence)}</div>
    ${priorArt.map((prefix) => '<div class="mv-dcf">' + manualFields(["번호", "일자", "관련도", ...(c.patents.length === 4 ? ["대응특허"] : [])].map((key) => prefix + " " + key)) + "</div>").join("")}
    </details>
    <button class="mv-fill">HWPX 초안 저장</button> <button class="mv-check" hidden>미입력·검토 목록 저장</button><p role="status"></p></details></section>
    <footer><button class="mv-copy">전체 복사</button><button class="mv-confirm">본문 TXT 저장</button></footer>`;
  const root = d.querySelector(".mv-blocks");
  for (const block of blocks) {
    const label = document.createElement("label"),
      box = document.createElement("textarea");
    label.textContent = block.title;
    box.rows = Math.min(10, Math.max(3, block.body.split("\n").length + 1));
    box.value = block.body;
    label.append(box);
    root.append(label);
  }
  const text = () =>
    blocks
      .map(
        (b, i) => b.title + "\n" + root.querySelectorAll("textarea")[i].value,
      )
      .join("\n\n");
  d.querySelector("header button").onclick = () => d.close();
  d.querySelector(".mv-confirm").onclick = () =>
    mvSaveAs(
      "\uFEFF" + text(),
      "IP_가치평가_본문초안.txt",
      "text/plain;charset=utf-8",
    );
  d.querySelector(".mv-copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(text());
      d.querySelector(".mv-copy").textContent = "복사 완료";
    } catch {
      alert("클립보드 접근이 제한됩니다. TXT 저장을 사용하세요.");
    }
  };
  MvForms.attach(d, c);
  if (
    c.snapshot.valuationMethod !== "royaltyDeduction2" ||
    !/담보/.test(c.purpose)
  ) {
    d.querySelector(".mv-fill").disabled = true;
    d.querySelector("[role=status]").textContent =
      "현재 모형은 본문 TXT와 복사를 지원합니다. HWPX 채우기는 IP담보 로열티Ⅱ에서 이용하세요.";
  }
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
}

function mvDcfPreview() {
  const d = document.createElement("dialog");
  const manualFields = (keys) =>
    keys
      .map(
        (k) =>
          "<label>" +
          k +
          '<input data-token="' +
          k +
          '" placeholder="선택 입력"></label>',
      )
      .join("");
  const evidence = [
    "직접 경쟁하는 제품군",
    "제품별 매출 구분자료",
    "매출에 포함한 품목 및 거래범위",
    "거래처별 수주 및 발주 현황",
  ];
  const priorArt = Array.from(
    { length: c.patents.length === 4 ? 7 : 3 },
    (_, i) => "문헌" + (i + 1),
  );
  d.className = "mv-import mv-draft";
  d.innerHTML = `<header><div><small>BLACKHOLE　 /　 DCF</small><h2>현금흐름할인법 검산 초안</h2></div><button>닫기</button></header>
  <section>
  <p>단위는 백만 원입니다. 로열티 산정 결과와 별도로 계산하며 저장하지 않습니다.</p>
  <div class="mv-dcf"><label>적용 방식<select><option>일반형 · 기술의 비중 포함</option><option>투자연계형 · 이용률 별도</option></select></label>
  <label>할인율 (%)<input type="number" step="any" min="0"></label>
  <label>기여도 (%)<input type="number" step="any" min="0" max="100"></label>
  <label>이용률 (%)<input type="number" value="100" disabled step="any" min="0" max="100"></label></div>
  <p>각 차년도를 한 줄씩 붙여넣으세요. 열 구분은 탭 또는 공백이며, 해당 지출이나 회수가 없는 기간은 0을 입력합니다.</p>
  <label>할인시점(년)　 세후영업이익　 감가상각비　 자본적지출　 운전자본증감　 투자액회수<textarea rows="5" placeholder="1　100　20　15　5　0"></textarea></label>
  <p role="status"></p><div class="mv-scroll"><table><thead><tr><th>할인시점</th><th>여유현금흐름</th><th>현가계수</th><th>현재가치</th></tr></thead><tbody></tbody></table></div></section>
  <footer><button class="mv-confirm">검산</button></footer>`;
  const [rate, share, use] = d.querySelectorAll("input"),
    sel = d.querySelector("select"),
    body = d.querySelector("tbody"),
    msg = d.querySelector("[role=status]");
  d.oninput = () => {
    body.replaceChildren();
    msg.textContent = "";
  };
  sel.onchange = () => {
    use.disabled = !sel.selectedIndex;
    use.value = use.disabled ? "100" : "";
  };
  d.querySelector(".mv-confirm").onclick = () => {
    body.replaceChildren();
    try {
      const rows = d
        .querySelector("textarea")
        .value.trim()
        .split(/\r?\n/)
        .map((s) => {
          const cells = s.includes("\t")
            ? s.split("\t")
            : s.trim().split(/\s+/);
          if (cells.length !== 6 || cells.some((v) => !v.trim()))
            throw Error("행마다 6개 값을 모두 입력하세요.");
          return cells.map((v) => Number(v.replace(/,/g, "")));
        });
      const r = MvDraft.dcf(
        rows,
        rate.valueAsNumber,
        share.valueAsNumber,
        use.valueAsNumber,
      );
      for (const x of r.periods) {
        const tr = body.insertRow();
        [
          x.time,
          x.fcf.toFixed(2),
          x.factor.toFixed(4),
          x.pv.toFixed(2),
        ].forEach((v) => (tr.insertCell().textContent = v));
      }
      msg.textContent =
        "사업가치 " +
        r.npv.toFixed(2) +
        "백만 원　·　IP 가치 " +
        r.ip.toFixed(2) +
        "백만 원 (검산용)";
    } catch (e) {
      msg.textContent = e.message;
    }
  };
  d.querySelector("header button").onclick = () => d.close();
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
}
