// Modify only recognized table rows and empty text runs. Leave all HWPX controls intact.
const MvTables = (() => {
  const compact = (s) => s.replace(/\s/g, "");
  const text = (xml) => compact(xml.replace(/<[^>]+>/g, ""));
  const cell = /<hp:tc\b[^>]*>[\s\S]*?<\/hp:tc>/g;
  const row = /<hp:tr\b[^>]*>[\s\S]*?<\/hp:tr>/g;
  const table = /<hp:tbl\b(?:(?!<hp:tbl\b)[\s\S])*?<\/hp:tbl>/g;
  const value = (n) => n.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
  function fill(xml, c) {
    const h = c.snapshot,
      flows = h.cashFlows || [],
      scores = new Map();
    const warnings = [];
    let hits = 0;
    for (const g of h.ratings || [])
      for (const r of g.rows)
        if (r.confirmed) scores.set(compact(r.label), r.score);
    const result = xml.replace(table, (t) => {
      const rows = t.match(row) || [],
        cells = rows.map((r) => r.match(cell) || []),
        headers = (cells[0] || []).map(text);
      const plan = new Map();
      const stage = (i, j, v) => {
        const entry = cells[i]?.[j];
        if (!entry || text(entry) || !entry.includes("<hp:t/>")) return false;
        plan.set(i + "-" + j, v);
        return true;
      };
      if (
        headers[1] === "1차년도" &&
        cells[6]?.length &&
        text(cells[6][0]) === "현가계수" &&
        text(cells[1][0]) === "매출액"
      ) {
        const shape =
          [0, 1, 3, 4, 5, 6, 7].every(
            (i) => cells[i]?.length === headers.length,
          ) &&
          headers.slice(1).every((v, i) => v === i + 1 + "차년도") &&
          text(cells[3][0]) === "로열티수입" &&
          /세/.test(text(cells[4][0])) &&
          /세후/.test(text(cells[5][0])) &&
          /현재가치/.test(text(cells[7][0]));
        if (!shape || !flows.length || flows.length > headers.length - 1) {
          warnings.push("표 Ⅲ-1 열 수·기간 확인 · 산출표 수동 반영");
          return t;
        }
        const fields = {
          1: "sales",
          3: "royaltyIncome",
          4: "tax",
          5: "afterTaxRoyalty",
          6: "presentFactor",
          7: "presentValue",
        };
        for (const [i, key] of Object.entries(fields)) {
          for (let j = 1; j < headers.length; j++) {
            const v = flows[j - 1]?.[key];
            if (
              (j <= flows.length && !Number.isFinite(v)) ||
              !stage(
                i,
                j,
                j > flows.length
                  ? "—"
                  : key === "presentFactor"
                    ? v.toFixed(4)
                    : value(v),
              )
            ) {
              warnings.push(
                "표 Ⅲ-1 기존 데이터 또는 누락값 확인 · 산출표 수동 반영",
              );
              return t;
            }
          }
        }
        if (flows.length < headers.length - 1)
          warnings.push("표 Ⅲ-1 해당 없는 차년도 열은 — 표시 · 편집 시 정리");
      } else if (
        headers.slice(-5).join("/") === "매우미흡/미흡/보통/우수/매우우수" &&
        cells[1]?.map(text).join("") === "12345"
      ) {
        const life = headers.includes("가중치");
        if (
          (life && h.lifeModel !== "model2") ||
          !["수명영향요인", "평가항목"].includes(headers[1])
        )
          return t;
        for (let i = 2; i < cells.length; i++) {
          const r = cells[i],
            base = r.length - 5;
          if (base < 1 || r.slice(base).some((x) => text(x))) continue;
          const label = text(r[base - (life ? 2 : 1)] || ""),
            grade = scores.get(label);
          if (Number.isInteger(grade) && grade >= 1 && grade <= 5)
            stage(i, base + grade - 1, "●");
        }
      } else return t;
      let i = -1;
      return t.replace(row, (r) => {
        i++;
        let j = -1;
        return r.replace(cell, (tc) => {
          const v = plan.get(i + "-" + ++j);
          if (v == null) return tc;
          hits++;
          return tc.replace("<hp:t/>", "<hp:t>" + v + "</hp:t>");
        });
      });
    });
    return { xml: result, warnings, hits };
  }
  return { fill };
})();
