// This path never reads the current case. Only cached cells of the supplied workbook
// and the user-selected blank template are used.
const MvExcelDraft = (() => {
  const at = (s, a) =>
    s?.[a]?.t !== "e" && QModel.ok(s?.[a]?.v) ? s[a] : null;
  const txt = (s, a) => {
    const x = at(s, a);
    return x ? String(x.w ?? x.v).trim() : "";
  };
  const num = (s, a) => {
    const x = at(s, a)?.v;
    return Number.isFinite(x) ? x : undefined;
  };
  const percent = (s, a) =>
    num(s, a) === undefined ? undefined : num(s, a) * 100;
  const simple = (v) => v.replace(/\s+/g, "");
  const day = (s, a) =>
    MvPatents.date(at(s, a)?.v) || MvPatents.date(txt(s, a));
  function patentRows(s, notes) {
    const header = "ABCDEFGHIJKLMNOPQR"
      .split("")
      .map((c) => [c, simple(txt(s, c + 4))]);
    const key = (re, i) =>
      (header.find(([, name]) => re.test(name))?.[0] || "?") + i;
    const patents = [],
      seen = new Set();
    if (!s) return patents;
    for (let i = 5; i <= 34; i++) {
      const cell = (re) => txt(s, key(re, i));
      const title = cell(/^발명의명칭/),
        reg = cell(/^등록번호/),
        app = cell(/^출원번호/);
      if (!title && !reg && !app) continue;
      if (/^이하.*(배제|제외)/.test(title)) break;
      const id = reg || app,
        number = id.replace(/\D/g, "");
      if (
        !reg ||
        !/등록/.test(cell(/^상태/)) ||
        /출원중|소멸|무효|거절|미등록|포기|취하/.test(cell(/^상태/))
      )
        notes.push(i + "행 권리상태 확인");
      if (!id || /[Oo○]/.test(id)) notes.push(i + "행 번호 미확인");
      if (id && seen.has(number)) notes.push(i + "행 중복 번호 확인");
      if (id) seen.add(number);
      const memo = cell(/제외사유|배제사유|특이사항/);
      if (memo) notes.push(i + "행 특이사항 · " + memo);
      patents.push({
        title,
        registrationNo: reg ? rv(reg, "registration") : "",
        applicationNo: app ? rv(app, "application") : "",
        applicationDate: day(s, key(/^출원일/, i)),
        registrationDate: day(s, key(/^등록일/, i)),
        expirationDate: day(s, key(/^만료일자$|^존속기한/, i)),
        applicant: cell(/^출원인/),
        owner: cell(/^최종권리자/),
        ipc: cell(/^IPC/i).split("|")[0].trim(),
      });
    }
    return patents;
  }
  function financials(s, notes) {
    const head = [28, 29, 30, 31, 32, 33, 34].find(
      (i) =>
        /결산/.test(txt(s, "B" + i)) &&
        /총자산/.test(txt(s, "C" + i)) &&
        /매출/.test(txt(s, "F" + i)),
    );
    const out = [];
    if (!head || !simple(txt(s, "H" + (head - 1))).includes("백만원"))
      return out;
    const keys = ["assets", "paid", "equity", "revenue", "operating", "net"];
    const titles = [
      /총자산/,
      /납입자본금/,
      /자본총계/,
      /매출액/,
      /영업이익/,
      /순이익/,
    ];
    for (let i = head + 1; i <= head + 5; i++) {
      const closingDate = day(s, "B" + i);
      if (!closingDate) continue;
      if (out.some((r) => r.closingDate === closingDate)) {
        notes.push("중복 결산일 확인");
        continue;
      }
      const row = { closingDate };
      keys.forEach((key, j) => {
        const c = "CDEFGH"[j];
        if (titles[j].test(simple(txt(s, c + head)))) row[key] = num(s, c + i);
      });
      out.push(row);
    }
    return out.sort((a, b) => b.closingDate.localeCompare(a.closingDate));
  }
  function read(book) {
    const sheets = book.Sheets,
      co = sheets["업체정보"],
      s = sheets["가평가시트"];
    let model = "기본정보";
    try {
      model = QModel.model(book);
    } catch {
      if (!co && !sheets["특허리스트"])
        throw Error(
          "업체정보·특허리스트 또는 평가시트가 있는 엑셀을 선택하세요.",
        );
    }
    const notes = [],
      patents = patentRows(sheets["특허리스트"], notes);
    const two = model === "로열티Ⅱ",
      detail = two ? s : sheets["평가시트"];
    const fin = financials(detail, notes);
    const industry = txt(co, "C15").match(/^\(?([A-Z]\d{2,5})\)?\s*(.+)$/);
    const snap = { valuationMethod: "basic", cashFlows: [] };
    const c = {
      purpose: two ? "IP담보용" : "기본정보",
      company: txt(co, "C3"),
      businessNo: txt(co, "C4"),
      representativeName: txt(co, "C5"),
      establishedDate: day(co, "E6"),
      companySize: txt(co, "E7"),
      product: txt(co, "H6"),
      date: /평가기준일/.test(simple(txt(detail, "H2")))
        ? day(detail, "I2")
        : "",
      industry: {
        code: (two && txt(s, "C7")) || industry?.[1],
        name: (two && txt(s, "D7")) || industry?.[2],
      },
      financials: fin,
      patents,
      snapshot: snap,
    };
    const pv = two
      ? [25, 24].find((k) => simple(txt(s, "C" + k)) === "현재가치")
      : undefined;
    if (
      pv &&
      /유효성/.test(txt(s, "C" + (pv + 2))) &&
      /가치/.test(txt(s, "C" + (pv + 3)))
    ) {
      const validity = num(s, "D" + (pv + 2)),
        total = num(s, "D" + (pv + 1)),
        final = num(s, "D" + (pv + 3));
      const shape = [
        [-7, /일할|차년도|매출/],
        [-6, /로열티율/],
        [-5, /로열티수입/],
        [-3, /세금|법인세/],
        [-2, /세후/],
        [-1, /현가계수/],
      ].every(([offset, label]) =>
        label.test(simple(txt(s, "C" + (pv + offset)))),
      );
      if (shape) {
        const cols = [..."DEFGHIJKLMNOPQR"];
        const last = cols.findLastIndex((col) => num(s, col + (pv - 1)) > 0);
        const flows = cols
          .slice(0, last + 1)
          .map((col) =>
            Object.fromEntries(
              Object.entries({
                sales: -7,
                royaltyIncome: -5,
                tax: -3,
                afterTaxRoyalty: -2,
                presentFactor: -1,
                presentValue: 0,
              }).map(([key, off]) => [key, num(s, col + (pv + off))]),
            ),
          );
        if (
          flows.length &&
          flows.every((x) => Object.values(x).every(Number.isFinite)) &&
          Math.abs(flows.reduce((sum, x) => sum + x.presentValue, 0) - total) <
            0.01
        )
          snap.cashFlows = flows;
        else notes.push("현금흐름 일부 누락 또는 합계 불일치 · 연차표 미반영");
      } else notes.push("표 구조 확인 필요 · 연차표 미반영");
      if (
        Number.isFinite(validity) &&
        validity >= 0 &&
        validity <= 1 &&
        Number.isFinite(final) &&
        Math.abs(final - total * validity) < 0.01
      ) {
        Object.assign(snap, {
          valuationMethod: "royaltyDeduction2",
          validityRate: validity,
          finalValue: final,
          presentValueTotal: total,
          finalRoyalty: shape ? percent(s, "D" + (pv - 6)) : undefined,
          economicLife: /경제적수명/.test(simple(txt(s, "B71")))
            ? num(s, "E71")
            : undefined,
          utilization: /이용률/.test(txt(s, "C77"))
            ? percent(s, "C78")
            : undefined,
          adjustedRoyalty: /합리적/.test(txt(s, "B79"))
            ? num(s, "D79")
            : undefined,
          discountRate: /WACC|할인율/i.test(txt(s, "B96"))
            ? percent(s, "C96")
            : undefined,
        });
      } else
        notes.push("현재가치 합계·유효성·최종가액 확인 필요 · 산출가액 미반영");
    } else notes.push("IP담보 로열티Ⅱ 서식 · 공통 정보만 작성, 산정값 미반영");
    const fields = MvDraft.data(c);
    if (!patents.length) delete fields.특허건수;
    if (fin.length) {
      fields["재무연수"] = fin.length;
      fields["재무 시작연도"] = fin.at(-1).closingDate.slice(0, 4);
      fields["결산연도"] = fin[0].closingDate.slice(0, 4);
      fin.forEach((r, i) => (fields["결산일" + (i + 1)] = r.closingDate));
    }
    for (const [k, a] of Object.entries({
      소재지: "C11",
      홈페이지: "C9",
      "주요 제품": "C16",
    }))
      if (txt(co, a)) fields[k] = txt(co, a);
    if (/^[A-H]\d{2}[A-Z]$/.test(txt(co, "H5"))) fields.IPC = txt(co, "H5");
    if (!Object.keys(fields).length)
      throw Error(
        "확인된 입력값이 없습니다. 엑셀에서 재계산하고 저장해 주세요.",
      );
    return { model, notes, fields, c };
  }
  function bind(d) {
    const get = (q) => d.querySelector(q),
      file = get("#mv-source-xlsx"),
      out = get(".mv-excel-info"),
      save = get(".mv-excel-save"),
      check = get(".mv-excel-check"),
      choice = get(".mv-excel-count");
    let data,
      id = 0;
    function reset() {
      data = null;
      save.disabled = true;
      check.hidden = true;
      choice.disabled = false;
      out.textContent = "";
      id++;
    }
    file.onchange = async () => {
      reset();
      const current = id,
        x = file.files[0];
      if (!x) return;
      out.textContent = "저장된 엑셀 값 확인 중…";
      try {
        const book = await QWorkbook.load(x);
        if (current !== id) return;
        data = read(book);
        const { c, fields, model, notes } = data,
          n = c.patents.length;
        const compatible = [1, 4, 13].includes(n);
        choice.value = compatible ? String(n) : "1";
        choice.disabled = compatible;
        const lines = [
          model +
            " · " +
            (c.company || "기업명 미입력") +
            " · 특허 " +
            n +
            "건 · 재무 " +
            c.financials.length +
            "개년",
          (c.product || "사업화제품 미입력") +
            " · " +
            (fields.IP가치 != null && compatible
              ? "IP가치 " + fields.IP가치 + "백만 원"
              : "산정값 미반영"),
          compatible
            ? "특허리스트 5~34행 중 대상 " + n + "건 사용 · 제외 목록 미반영"
            : "건수에 맞는 양식 없음 · 공통 기업·재무정보만 작성",
          ...notes.slice(0, 5),
          "원시트의 대상 특허와 권리관계 확인 후 저장 · 기존 평가 건 변경 없음",
        ];
        out.textContent = lines.join("\n");
        save.disabled = false;
      } catch (e) {
        out.textContent = e.message;
      }
    };
    choice.onchange = () => {
      check.hidden = true;
    };
    save.onclick = async () => {
      if (!data) return;
      const current = id,
        n = Number(choice.value);
      if (
        data.c.patents.length !== n &&
        !confirm(
          "대상 특허 수와 양식이 달라 기업 및 재무 정보만 채웁니다. 특허와 산정값이 빈 초안을 저장할까요?",
        )
      )
        return;
      save.disabled = true;
      check.hidden = true;
      try {
        let entry;
        const once = d.querySelector("[data-mv-file=form] input").files[0];
        if (once && /\.hwpx$/i.test(once.name)) {
          const bytes = new Uint8Array(await once.arrayBuffer());
          if (MvForms.identify(bytes) !== n)
            throw Error("선택한 HWPX의 특허 수가 다릅니다.");
          entry = { bytes };
        } else {
          if (once)
            throw Error("선택한 ZIP의 빈 양식 등록·교체를 먼저 누르세요.");
          entry = await MvForms.access((store) => store.get(n));
        }
        if (id !== current) return;
        if (!entry)
          throw Error(
            n + "건형 양식 미등록 · 위에서 빈 양식 ZIP을 먼저 등록하세요.",
          );
        const result = generate(entry.bytes, data);
        mvSaveAs(
          result.bytes,
          "IP담보_엑셀연동_검토초안.hwpx",
          "application/hwp+zip",
        );
        out.textContent +=
          "\n" +
          result.hits +
          "곳 입력 · 미입력 및 검토 " +
          result.unfilled.length +
          "종";
        check.hidden = false;
        check.onclick = () =>
          mvSaveAs(
            "\uFEFF" + result.unfilled.map((k) => "□ " + k).join("\n"),
            "IP담보_엑셀연동_검토목록.txt",
            "text/plain;charset=utf-8",
          );
      } catch (e) {
        out.textContent += "\n" + e.message;
      } finally {
        if (id === current) save.disabled = false;
      }
    };
  }
  function generate(bytes, data) {
    const { c, fields, notes } = data,
      n = MvForms.identify(bytes);
    const match = c.patents.length === n;
    if (!match && [1, 4, 13].includes(c.patents.length))
      throw Error("대상 특허 수와 양식이 다릅니다.");
    const usable = match
      ? fields
      : Object.fromEntries(
          Object.entries(fields).filter(([k]) =>
            /^(기업명|대표자|사업자번호|소재지|설립일|기업규모|홈페이지|주요 제품|업종코드|업종명|결산연도|최근 매출액|재무연수|재무 시작연도|결산일[1-5])$/.test(
              k,
            ),
          ),
        );
    if (!Object.keys(usable).length)
      throw Error("해당 양식에 채울 공통 항목이 없습니다.");
    return MvDraft.writeTemplate(
      bytes,
      {
        ...c,
        snapshot: match ? c.snapshot : {},
        excelNotes: [
          ...notes,
          "엑셀 저장값으로 채운 초안 · 표준서식 산식과 기간 검토",
          ...(!match ? ["특허 건수 불일치 · 기업과 재무정보만 반영"] : []),
        ],
      },
      usable,
      match ? c.patents.length : n,
    );
  }
  return { read, bind, generate };
})();
