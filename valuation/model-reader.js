// Read saved workbook results. A missing value never means zero.
const QModel = (() => {
  const ok = (v) =>
    v != null &&
    !/^(?:\s*|[-–]|#(?:N\/A|REF!|NAME\?|VALUE!|NUM!|DIV\/0!|NULL!|SPILL!|CALC!)|정보\s*없음|입력 대기|undefined|null)$/i.test(
      String(v).trim(),
    );
  const value = (s, a) => (s?.[a]?.t !== "e" && ok(s?.[a]?.v) ? s[a].v : null);
  const show = (s, a) =>
    value(s, a) == null ? "" : String(s[a].w ?? s[a].v).trim();
  const num = (s, a) => {
    const v = value(s, a);
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  };
  const fmt = (v, n = 2) =>
    Number.isFinite(v)
      ? v.toLocaleString("ko-KR", { maximumFractionDigits: n })
      : "";
  const pct = (v) => (v == null ? "" : (v * 100).toFixed(2) + "%");
  function model(book) {
    const t = book.Sheets,
      v = t["평가시트"],
      q = t["가평가시트"];
    if (
      v &&
      (/여유현금흐름/.test(show(v, "C24").replace(/\s/g, "")) ||
        /기여도/.test(show(v, "C28"))) &&
      (/가치/.test(show(v, "C30")) || num(v, "D30") != null)
    )
      return "DCF";
    if (
      v &&
      [
        show(v, "B23").replace(/\s/g, "") === "현재가치",
        /매출/.test(show(v, "B16")),
        /로열티/.test(show(v, "B17")),
      ].filter(Boolean).length >= 2
    )
      return "로열티Ⅰ";
    if (
      q &&
      (["C25", "C24"].some(
        (a) => show(q, a).replace(/\s/g, "") === "현재가치",
      ) ||
        num(q, "D11") === 1)
    )
      return "로열티Ⅱ";
    if (t["통합_가평가"]) return "통합 가평가";
    throw Error(
      "지원하는 평가표를 찾지 못했습니다. 평가시트·가평가시트·통합_가평가의 이름과 항목을 확인해 주세요.",
    );
  }
  function extraForecast(book) {
    const m = model(book),
      dcf = m === "DCF",
      s = book.Sheets["평가시트"];
    if (!dcf && m !== "로열티Ⅰ") return null;
    const count = num(s, dcf ? "B65" : "E71"),
      final = num(s, dcf ? "D30" : "C24");
    const columns = dcf ? "DEFGHIJKLMNOPQR" : "CDEFGHIJKLMNOPQRS";
    const projectedSales = [],
      annualValue = [],
      salesNotes = [];
    for (let i = 0; i < columns.length; i++) {
      const c = columns[i],
        label = show(s, c + (dcf ? 11 : 14));
      if (count != null && i >= count) break;
      if (!label && count == null) continue;
      const n = i + 1,
        period = n + "차년도",
        salesMillion = num(s, c + (dcf ? 13 : 16)),
        valueMillion = num(s, c + (dcf ? 26 : 23));
      if (salesMillion != null)
        projectedSales.push({
          n,
          period,
          salesMillion,
          salesEok: salesMillion / 100,
        });
      if (valueMillion != null)
        annualValue.push({
          n,
          period,
          valueMillion,
          valueEok: valueMillion / 100,
        });
    }
    const active = projectedSales.filter((p) => p.salesMillion > 0);
    if (active.length) {
      const first = active[0],
        last = projectedSales.at(-1);
      salesNotes.push(
        "최초 매출 발생기간인 " +
          first.period +
          "의 추정매출액은 " +
          fmt(first.salesMillion) +
          "백만 원" +
          (last.n === first.n
            ? "임."
            : "이며, " +
              last.period +
              "는 " +
              fmt(last.salesMillion) +
              "백만 원임."),
      );
    }
    const totalMillion = annualValue.reduce(
      (sum, p) => sum + p.valueMillion,
      0,
    );
    return {
      projectedSales,
      annualValue,
      annualMeta: {
        salesNotes,
        totalMillion,
        totalEok: totalMillion / 100,
        finalTechnologyValueMillion: final,
        sourceLabel: dcf
          ? "평가시트 · 차년도별 매출액"
          : "평가시트 · 차년도별 IP 매출액",
      },
    };
  }
  function ratings(book) {
    const m = model(book),
      s = book.Sheets[m === "로열티Ⅱ" ? "가평가시트" : "평가시트"];
    if (!s || m === "통합 가평가") return [];
    const r1 = m === "로열티Ⅰ",
      dcf = m === "DCF",
      inv = /자립도/.test(show(s, r1 ? "W29" : "W34"));
    const sets = r1
      ? inv
        ? [
            [29, 43, "W", "Y", 9],
            [29, 42, "Z", "AC", 12],
          ]
        : [
            [29, 39, "W", "Y", 8],
            [29, 39, "Z", "AC", 6],
          ]
      : dcf
        ? inv
          ? [
              [34, 48, "W", "X", 6],
              [34, 45, "Y", "Z", 8],
            ]
          : [
              [34, 46, "W", "X", 10],
              [34, 47, "Y", "Z", 6],
            ]
        : [
            [33, 46, "W", "X", 10],
            [33, 41, "Y", "Z", 6],
          ];
    const result = [];
    sets.forEach(([start, end, label, grade, n], side) => {
      for (let i = start; i <= end; i++) {
        const name = show(s, label + i);
        if (!name || /평点|평점|평가항목|^항목$|^※|직접 입력/.test(name))
          continue;
        const score = Number(value(s, grade + i));
        let area = side
          ? i - start < n
            ? "시장성"
            : "사업성"
          : i - start < n
            ? "기술성"
            : "권리성";
        if (inv && side && r1 && i < 32) area = i === 31 ? "기술성" : "권리성";
        if (inv && side && dcf && i === 34) area = "기술성";
        result.push({
          name,
          area,
          score:
            Number.isInteger(score) && score >= 1 && score <= 5 ? score : null,
          cell: grade + i,
        });
      }
    });
    return result;
  }
  function sourcePatents(s) {
    const cols = "ABCDEFGHIJKLMNOPQR".split(""),
      h = cols.map((c) => show(s, c + 4).replace(/\s/g, ""));
    const get = (i, field) =>
      show(s, cols[h.findIndex((v) => v.startsWith(field))] + i);
    const patents = [],
      exclusions = [],
      seen = new Set(),
      ipc = new Map();
    let product = "",
      duplicates = 0;
    for (let i = 5; i <= 500; i++) {
      if (i === 35 && /이하.*제외/.test(show(s, "B35"))) continue;
      const id =
        get(i, "등록번호").replace(/^([1][0])-?(\d{7})(?:0000)?$/, "$1-$2") ||
        get(i, "출원번호").replace(/^(10)(\d{4})(\d{7})$/, "$1-$2-$3");
      const title = get(i, "발명의명칭");
      if (!id || !title) continue;
      const memo = get(i, "기타제외사유"),
        key = id.replace(/\D/g, "");
      if (seen.has(key)) {
        duplicates++;
        continue;
      }
      seen.add(key);
      if (i >= 36 || /소멸|거절|취하|포기/.test(get(i, "상태"))) {
        exclusions.push({
          detail: id + " " + title,
          reason: memo || get(i, "상태") || "확인 필요",
        });
        continue;
      }
      if (i > 34) continue;
      const code = get(i, "IPC")
        .replace(/\s/g, "")
        .match(/[A-H]\d\d[A-Z]/)?.[0];
      if (code) ipc.set(code, (ipc.get(code) || 0) + 1);
      product ||= get(i, "사업화품목");
      patents.push({
        regNo: id,
        title,
        owner: get(i, "최종권리자"),
        registration: get(i, "등록일"),
        expiry: get(i, "만료일자"),
        seniorRight: memo,
      });
    }
    const ordered = [...ipc].sort((a, b) => b[1] - a[1]);
    return {
      patents,
      exclusions,
      product,
      duplicates,
      ipc:
        ordered.length && ordered[0][1] !== ordered[1]?.[1]
          ? ordered[0][0]
          : "",
    };
  }
  function supplement(book, d) {
    const m = model(book),
      all = book.Sheets,
      co = all["업체정보"],
      s = all[m === "로열티Ⅱ" ? "가평가시트" : "평가시트"],
      t = all["통합_가평가"],
      p = sourcePatents(all["특허리스트"]);
    const dcf = m === "DCF",
      one = m === "로열티Ⅰ",
      two = m === "로열티Ⅱ",
      v2 = show(s, "C25").replace(/\s/g, "") === "현재가치";
    d.model = m;
    d.sources = {};
    d.flags = [];
    for (const k of Object.keys(d))
      if (typeof d[k] === "string" && !ok(d[k])) d[k] = "";
    const put = (k, v, source) => {
      if (!ok(d[k]) && ok(v)) {
        d[k] = String(v);
        d.sources[k] = source;
      }
    };
    d.profile =
      one || dcf
        ? /자립도/.test(show(s, one ? "W29" : "W34"))
          ? "투자연계형"
          : "일반형"
        : two
          ? "IP담보"
          : "통합표";
    if (!t) d.flags.push("통합_가평가 없음 · 원시트 복원");
    if (p.duplicates) d.flags.push("중복 특허 " + p.duplicates + "건 확인");
    if (!d.patents.length && p.patents.length) {
      d.patents = p.patents;
      d.sources.patents = "특허리스트";
    } else if (p.patents.length) {
      const index = new Map(
        p.patents.map((x) => [x.regNo.replace(/\D/g, ""), x]),
      );
      d.patents.forEach((x) => {
        const row = index.get(String(x.regNo || "").replace(/\D/g, ""));
        if (row) for (const key in row) if (!ok(x[key])) x[key] = row[key];
      });
      const existing = new Set(
        d.patents.map((x) => String(x.regNo || "").replace(/\D/g, "")),
      );
      d.candidates = p.patents.filter(
        (x) => !existing.has(x.regNo.replace(/\D/g, "")),
      );
      if (d.candidates.length || p.patents.length !== d.patents.length)
        d.flags.push("특허리스트와 대상 목록 차이 · 대상 특허에서 확인");
    }
    if (
      !d.exclusions.some((x) => x.detail !== "해당사항 없음" && x.detail) &&
      p.exclusions.length
    )
      d.exclusions = p.exclusions;
    for (const [key, a] of Object.entries({
      company: "C3",
      businessNo: "C4",
      companyScale: "E7",
      ksic: "C15",
    }))
      put(key, show(co, a), "업체정보 " + a);
    put("product", p.product, "특허리스트");
    if (one || two) {
      put("product", show(co, "H6"), "업체정보 H6");
      put("representativeIpc", show(co, "H5"), "업체정보 H5");
      put("economicLife", show(co, "H15"), "업체정보 H15");
      for (const [key, a] of Object.entries({
        companyGrowth: "H9",
        industryGrowth: "H10",
        businessSalesShare: "H12",
        patentShare: "H13",
      }))
        put(key, pct(num(co, a)), "업체정보 " + a);
      put("growthBasis", show(co, "H8"), "업체정보 H8");
      put("reviewOpinion", show(co, "H21"), "업체정보 H21");
      put("valuationAmount", show(co, "H18"), "업체정보 H18");
      put(
        "royaltyRate",
        pct(num(s, one ? "F100" : v2 ? "D19" : "D18")),
        "산출표",
      );
    }
    for (const a of dcf ? ["B55"] : one ? ["B78", "B79"] : ["B66", "B65"]) {
      const code = show(s, a).trim().toUpperCase();
      if (/^[A-H]\d\d[A-Z]$/.test(code))
        put("representativeIpc", code, "수명 산정표 " + a);
    }
    put("representativeIpc", p.ipc, "특허리스트 최빈 IPC");
    if (!d.product && show(co, "C16")) {
      put("product", show(co, "C16"), "업체정보 주요제품");
      d.flags.push("주요제품과 사업화제품 일치 여부 확인");
    }
    const first = one ? 29 : dcf ? 34 : 33;
    d.history = [];
    if (
      /결산/.test(show(s, "B" + (first - 1))) &&
      /매출/.test(show(s, "F" + (first - 1)))
    ) {
      for (let i = first; i < first + 5; i++) {
        const year = show(s, "B" + i).match(/^(?:19|20)\d{2}/)?.[0],
          v = num(s, "F" + i);
        if (year && v != null && !d.history.some((x) => x.label === year))
          d.history.push({ label: year, value: v / 100 });
      }
      d.history.sort((a, b) => a.label.localeCompare(b.label));
    }
    const recent = d.history.length ? d.history.at(-1).value * 100 : null;
    if (recent != null) put("recentSales", fmt(recent) + "백만 원", "재무제표");
    if (dcf && num(s, "E63") != null)
      put("economicLife", fmt(num(s, "E63")) + "년", "평가시트 E63");
    if (one && num(s, "F85") != null)
      put("economicLife", fmt(num(s, "F85")) + "년", "평가시트 F85");
    const finalCell = dcf ? "D30" : one ? "C24" : v2 ? "D28" : "D27",
      amount = num(s, finalCell);
    d.sourceValue = amount;
    if (/보류|불가|미산정/.test(show(s, finalCell))) {
      d.valuationAmount = "";
      d.reviewOpinion = "";
      d.flags.push("산정 보류 · 원시트의 불가 사유 확인");
    }
    if (amount != null)
      put(
        "valuationAmount",
        fmt(amount / 100, 4) + "억 원",
        "산출표 " + finalCell,
      );
    if (amount == null && m !== "통합 가평가")
      d.flags.push("최종 산출값 미확인 · 엑셀 재계산 후 저장 또는 직접 검토");
    put(
      "discountRate",
      pct(num(s, dcf ? "C93" : one ? "C114" : "C96")),
      "산출표",
    );
    if (dcf) {
      d.contribution = pct(num(s, "D28"));
      d.useRate = pct(num(s, "D29"));
      d.combined = /참고/.test(show(s, "C29"));
      d.businessValue =
        num(s, "D27") == null ? "" : fmt(num(s, "D27")) + "백만 원";
    }
    if (one) {
      d.useRate = pct(num(s, "D100"));
      d.pioneer = pct(num(s, "E100"));
      d.baseRate = pct(num(s, "B100"));
      d.adjustment = fmt(num(s, "C100"), 4);
    }
    if (two) d.validity = pct(num(s, v2 ? "D27" : "D26"));
    d.baseDate = show(s, "I2");
    for (const [k, a] of Object.entries({
      companyGrowth: "C47",
      industryGrowth: "C48",
      businessSalesShare: "F46",
      patentShare: "F47",
      royaltyRate: "C49",
    })) {
      if (num(t, a) != null && !show(t, a).includes("%")) d[k] = pct(num(t, a));
    }
    if (one) {
      put("patentShare", d.useRate, "평가시트 D100");
      if (num(t, "F46") === 0 && num(co, "H12") == null)
        d.flags.push("사업매출비중 0% · 원자료 확인");
      d.firstSale = show(s, "E66");
    }
    if (t && Object.keys(d.sources).length)
      d.flags.push(
        "원시트 보완 · " + Object.keys(d.sources).length + "개 항목",
      );
    if (!d.patents.length) d.flags.push("평가대상 특허 확인");
    return d;
  }
  function opinion(d, amount) {
    const lines = [
      "1. 기업 및 평가대상",
      [
        d.company,
        d.product,
        d.representativeIpc && "대표 IPC " + d.representativeIpc,
      ]
        .filter(Boolean)
        .join(" · "),
      d.patents.length
        ? "평가대상은 " +
          d.patents.length +
          "건이며, 특허별 권리관계는 등록원부와 대조가 필요함."
        : "대상 특허와 권리관계 확인이 필요함.",
      "2. 가치산정 근거",
      [
        d.model + " " + (d.profile || ""),
        d.firstSale && "매출 반영 시작일 " + d.firstSale,
        d.baseDate && "평가기준일 " + d.baseDate,
        d.economicLife && "경제적 수명 " + d.economicLife,
        d.discountRate && "할인율 " + d.discountRate,
      ]
        .filter(Boolean)
        .join(" · "),
    ];
    if (d.model === "DCF")
      lines.push(
        [
          "세후 영업이익에 감가상각비와 투자액 회수액을 더하고 자본적지출 및 운전자본 증가액을 차감해 여유현금흐름을 산출함.",
          d.businessValue && "사업가치 " + d.businessValue,
          d.contribution && "기여도 " + d.contribution,
          d.useRate &&
            (d.combined ? "기술의 비중(기여도에 포함) " : "이용률 ") +
              d.useRate,
        ]
          .filter(Boolean)
          .join(" "),
      );
    else
      lines.push(
        [
          d.baseRate && "기준 로열티율 " + d.baseRate,
          d.adjustment && "조정계수 " + d.adjustment,
          d.useRate && "기술의 비중 " + d.useRate,
          d.pioneer && "개척률 " + d.pioneer,
          d.royaltyRate && "최종 로열티율 " + d.royaltyRate,
          d.validity && "지식재산 유효성 " + d.validity,
        ]
          .filter(Boolean)
          .join(" · "),
      );
    if (d.history?.length)
      lines.splice(
        3,
        0,
        "최근 결산 매출은 " +
          d.history
            .map((x) => x.label + "년 " + fmt(x.value, 2) + "억 원")
            .join(", ") +
          "임.",
      );
    if (d.model !== "DCF" && (d.companyGrowth || d.industryGrowth))
      lines.push(
        [
          d.companyGrowth && "동사 성장률 " + d.companyGrowth,
          d.industryGrowth && "동업종 성장률 " + d.industryGrowth,
        ]
          .filter(Boolean)
          .join(" · "),
      );
    lines.push(
      amount
        ? "가치평가금액은 " + amount + "임."
        : "최종 산정액은 확인이 필요함.",
    );
    return lines.filter(Boolean).join("\n");
  }
  return {
    model,
    extraForecast,
    ratings,
    sourcePatents,
    supplement,
    opinion,
    ok,
  };
})();
