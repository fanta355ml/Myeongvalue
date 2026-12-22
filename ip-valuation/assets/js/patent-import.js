// The import adapter is separate from portfolio decisions. Review before committing rows.
const MvPatents = (() => {
  const kip = [
    "상태",
    "발명의명칭",
    "IPC분류",
    "출원번호",
    "출원일자",
    "출원인",
    "최종권리자",
    "등록번호",
    "등록일자",
    "사업화품목",
    "기타제외사유등특이사항",
  ];
  const wips = [
    "출원번호",
    "출원일자",
    "발명의명칭",
    "상태",
    "출원인",
    "최종권리자",
    "등록번호",
    "등록일자",
    "만료일자",
    "IPC분류",
    "",
    "",
    "사업화품목",
    "기타제외사유등특이사항",
  ];
  const aliases = {
    "발명의명칭(국문)": "발명의명칭",
    "발명의명칭(한글)": "발명의명칭",
    명칭: "발명의명칭",
    권리상태: "상태",
    법적상태: "상태",
    행정상태: "상태",
    출원일: "출원일자",
    등록일: "등록일자",
    IPC: "IPC분류",
    대표IPC: "IPC분류",
    메인IPC: "IPC분류",
    MainIPC: "IPC분류",
    현재권리자: "최종권리자",
    권리자: "최종권리자",
    특허권자: "최종권리자",
    특허번호: "등록번호",
    "출원인/특허권자": "출원인",
    사업화제품: "사업화품목",
    제외사유: "기타제외사유등특이사항",
  };
  function header(row) {
    return row.map((x) => {
      const s = Z_(x).replace(/^[▲▼*]/, "");
      return Object.hasOwn(aliases, s) ? aliases[s] : s;
    });
  }
  function findHeader(rows) {
    return rows.slice(0, 40).findIndex((row) => {
      const cols = header(row);
      return (
        cols.includes("발명의명칭") &&
        (cols.includes("출원번호") || cols.includes("등록번호"))
      );
    });
  }
  function parse(text) {
    const sep = text.includes("\t") ? "\t" : ",";
    const rows = [];
    let row = [],
      quoted = false,
      s = "";
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"' && quoted && text[i + 1] === '"') {
        s += '"';
        i++;
      } else if (ch === '"' && (quoted || !s)) quoted = !quoted;
      else if (!quoted && ch === sep) {
        row.push(s);
        s = "";
      } else if (!quoted && /[\r\n]/.test(ch)) {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(s);
        rows.push(row);
        row = [];
        s = "";
      } else s += ch;
    }
    if (quoted)
      throw Error("따옴표가 닫히지 않았습니다. 복사한 범위를 확인해 주세요.");
    if (row.length || s) rows.push([...row, s]);
    return rows;
  }
  function date(value) {
    const str = Q_(value);
    if (!str || str === "-") return "";
    const iso = nv(
      /^\d{5}$/.test(str) ? Number(str) : /^\d{8}$/.test(str) ? str : value,
    );
    if (!/^\d{4}-\d\d-\d\d$/.test(iso)) return "";
    const d = new Date(iso + "T00:00:00Z");
    return Number.isFinite(+d) && d.toISOString().slice(0, 10) === iso
      ? iso
      : "";
  }
  function keys(row) {
    const keys = [];
    for (const [field, prefix] of [
      ["registrationNo", "R"],
      ["applicationNo", "A"],
    ]) {
      const n = rv(
        row[field],
        field === "registrationNo" ? "registration" : "application",
      ).replace(/\D/g, "");
      if ((prefix === "R" ? /^10\d{7}$/ : /^10\d{11}$/).test(n))
        keys.push(prefix + n);
    }
    return keys;
  }
  function merge(rows, existing) {
    const seen = new Set(existing.flatMap(keys)),
      accepted = [],
      skipped = [];
    for (const p of rows) {
      const ids = keys(p);
      if (ids.some((k) => seen.has(k))) skipped.push(p);
      else {
        ids.forEach((k) => seen.add(k));
        accepted.push(p);
      }
    }
    return { accepted, skipped };
  }
  function mandatory(
    p,
    ctx,
    bank = pp.find((x) => x.name === ctx.bankName) ?? pp.at(-1),
  ) {
    const remaining = ov(ctx.evaluationDate, p.expirationDate);
    const age = ov(p.registrationDate, ctx.evaluationDate);
    return remaining !== null && remaining < bank.minimumRemainingYears * 12
      ? bank.name +
          " 기준 법적 잔존기간 " +
          bank.minimumRemainingYears +
          "년 미만으로 필수 제외"
      : age !== null && age >= 0 && age < (bank.minimumRegistrationMonths ?? 6)
        ? "등록 후 " +
          (bank.minimumRegistrationMonths ?? 6) +
          "개월 미경과로 필수 제외"
        : "";
  }
  function classify(p, ctx) {
    const auto = yv(p, ctx);
    const reasons = [];
    if (!p.owner || p.owner === "-" || !p.portfolioOwner)
      reasons.push("권리자 확인");
    if (
      !p.rawStatus ||
      p.rawStatus === "-" ||
      /확인|미상|미등록/.test(p.rawStatus)
    )
      reasons.push("권리상태 확인");
    if (!date(p.applicationDate)) reasons.push("출원일 확인");
    if (!date(p.registrationDate)) reasons.push("등록일 확인");
    if (!/[A-HY]\d{2}[A-Z]/.test(p.ipc?.toUpperCase().replace(/\s/g, "")))
      reasons.push("IPC 확인");
    if (
      date(p.registrationDate) > ctx.evaluationDate ||
      (date(p.registrationDate) &&
        date(p.applicationDate) > date(p.registrationDate))
    )
      reasons.push("날짜 순서 확인");
    if (!/^10-\d{7}$/.test(p.registrationNo)) reasons.push("등록번호 확인");
    if (p.title === "명칭 미확인") reasons.push("명칭 확인");
    if (p.importExclusion)
      return {
        ...auto,
        state: "excluded",
        reviewed: false,
        exclusionCategory: "원본 제외",
        exclusionDetail: p.importExclusion,
        note: p.importExclusion,
        portfolioIncluded: false,
      };
    const bank = pp.find((x) => x.name === ctx.bankName) ?? pp.at(-1);
    const rule = mandatory(p, ctx, bank);
    if (rule)
      return {
        ...auto,
        state: "excluded",
        reviewed: false,
        exclusionCategory: "필수 제외",
        exclusionDetail: rule,
        note: rule,
        portfolioIncluded: false,
      };
    if (reasons.length && !/소멸|거절|포기|취하|무효/.test(p.rawStatus)) {
      return {
        ...auto,
        state: "review",
        note: reasons.join(" · "),
        exclusionCategory: "",
        exclusionDetail: "",
        portfolioIncluded: false,
      };
    }
    if (p.importMemo && auto.state !== "excluded")
      return {
        ...auto,
        state: "review",
        note: "원본 특이사항 확인 · " + p.importMemo,
        portfolioIncluded: false,
      };
    return auto;
  }
  function prepare(sheets, ctx, mode = "auto") {
    const entries = Object.entries(sheets).sort(
      ([a], [b]) => rank(a) - rank(b),
    );
    function rank(n) {
      return n === "특허리스트" ? 0 : n === "전체특허" ? 1 : 2;
    }
    let [name, rows] =
      entries.find(([, r]) => findHeader(r) >= 0) || entries[0] || [];
    if (!rows) throw Error("특허 목록이 비어 있습니다.");
    let start = findHeader(rows),
      h = start < 0 ? null : header(rows[start]);
    if (h?.includes("판정") && h.includes("관련사업화제품")) {
      const pm = Tv(rows);
      pm.rows.forEach((p) => {
        p.registrationNo = rv(p.registrationNo, "registration");
        p.applicationNo = rv(p.applicationNo, "application");
        if (!p.expirationDate && date(p.applicationDate))
          p.expirationDate = av(p.applicationDate, 20);
        p.remaining = sv(ctx.evaluationDate, p.expirationDate);
        const rule = classify(p, ctx);
        if (
          p.state !== "excluded" &&
          rule.state === "excluded" &&
          /법적 잔존기간|6개월 미경과/.test(rule.note)
        )
          Object.assign(p, {
            state: "excluded",
            exclusionCategory: "필수 제외",
            note: rule.note,
            exclusionDetail: rule.note,
            portfolioIncluded: false,
          });
        if (
          p.state === "target" &&
          (!date(p.registrationDate) || !date(p.expirationDate))
        )
          Object.assign(p, {
            state: "review",
            note: "등록일·존속기한 확인 / " + p.note,
            portfolioIncluded: false,
          });
      });
      return { ...pm, label: "PM 분류 · " + name, invalid: [] };
    }
    if (!h) {
      if (mode === "auto")
        throw Error(
          "제목 행을 찾지 못했습니다. 붙여넣기에서 키프리스 또는 윕스온 순서를 선택해 주세요.",
        );
      h = mode === "kip" ? kip : [...wips];
      if (mode === "wips9") h.splice(8, 1);
    }
    const isWips =
      h.indexOf("출원번호") >= 0 &&
      h.indexOf("출원번호") < h.indexOf("발명의명칭");
    const template =
      name === "특허리스트" ||
      rows
        .slice(0, start < 0 ? 0 : start)
        .some((row) => row.some((v) => /IP 포트폴리오/.test(String(v))));
    let excluded = false;
    const valid = [],
      meta = [],
      invalid = [];
    const col = (x) => h.indexOf(x);
    const standard = Array.from(new Set([...h, ...kip]));
    for (let j = start + 1; j < rows.length; j++) {
      const row = rows[j],
        get = (k) => Q_(row[col(k)]);
      if (row.some((x) => /^이하\s*제외\s*특허/.test(Q_(x)))) {
        excluded = true;
        continue;
      }
      if (!row.some((v) => Q_(v))) continue;
      if (!get("발명의명칭") && !get("출원번호") && !get("등록번호")) continue;
      if (!/[0-9]/.test(get("출원번호") + get("등록번호"))) {
        invalid.push(j + 1 + "행 · 번호 없음");
        continue;
      }
      const mapped = standard.map((k) => row[col(k)] ?? "");
      for (const k of ["등록일자", "출원일자"])
        mapped[standard.indexOf(k)] = date(row[col(k)]);
      if (!get("발명의명칭"))
        mapped[standard.indexOf("발명의명칭")] = "명칭 미확인";
      meta.push({
        importLine: j + 1,
        importExpiry: date(get("만료일자") || get("존속기한")),
        importProduct: get("사업화품목"),
        importMemo: get("기타제외사유등특이사항"),
        importExclusion:
          excluded || (template && start === 3 && j >= 35)
            ? get("기타제외사유등특이사항") || "원본 제외특허 목록"
            : "",
        importKind: isWips ? "윕스온" : "키프리스",
      });
      valid.push(mapped);
    }
    if (!valid.length)
      throw Error(
        "불러올 특허가 없습니다. 등록번호·출원번호와 열 순서를 확인해 주세요.",
      );
    const result = Sv([standard, ...valid], ctx, (p) => p);
    result.rows = result.rows.map((p, i) => {
      Object.assign(p, meta[i]);
      if (p.importExpiry) p.expirationDate = p.importExpiry;
      if (ctx.companyName && !ctx.companyName.includes("예시"))
        p.portfolioOwner = ctx.companyName;
      const q = classify(p, ctx);
      return {
        ...q,
        product: p.importProduct || q.product,
        source: p.importKind + " · 원자료",
      };
    });
    return {
      ...result,
      invalid,
      label: (isWips ? "윕스온" : "키프리스") + " · " + name,
    };
  }
  async function fromFile(file, ctx) {
    const ext = file.name.split(".").pop().toLowerCase();
    if (["xlsx", "xlsm"].includes(ext))
      return prepare(await Xh(file, true), ctx);
    if (!["csv", "tsv", "txt"].includes(ext))
      throw Error("XLSX, XLSM 또는 CSV·TSV 파일을 선택해 주세요.");
    const bytes = await file.arrayBuffer();
    let text;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("euc-kr").decode(bytes);
    }
    return prepare({ 파일: parse(text) }, ctx);
  }
  return { prepare, fromFile, merge, parse, keys, classify, date, mandatory };
})();

function mvReviewImport(existing, context, prepared, order = "auto") {
  return new Promise((resolve) => {
    const d = document.createElement("dialog");
    d.className = "mv-import";
    d.setAttribute("aria-labelledby", "mv-import-title");
    d.innerHTML = `<form method="dialog">
    <header><div><small>BLACKHOLE　 /　 IP PORTFOLIO</small><h2 id="mv-import-title">특허리스트 가져오기</h2></div><button value="cancel" aria-label="창 닫기">닫기</button></header>
    <section><div class="mv-source"><label>붙여넣기 순서 <select>
    <option value="auto">제목 행으로 자동 인식</option><option value="kip">키프리스 · A~I</option>
    <option value="wips">윕스온 · A~J (I열 포함)</option><option value="wips9">윕스온 · A~H + IPC</option></select></label>
    <p>제목 행은 자동 인식 · 제목이 없으면 열 순서 선택 윕스온은 I열이 만료일, J열이 IPC입니다.</p>
    <textarea aria-label="엑셀 특허 목록" rows="5" placeholder="엑셀에서 복사한 특허 행을 여기에 붙여넣으세요."></textarea></div>
    <label class="mv-add"><input type="checkbox" checked> 기존 특허를 유지하고 새 번호만 추가</label>
    <p role="status"></p><div class="mv-scroll"><table><thead><tr><th>행</th><th>처리</th><th>등록 / 출원번호</th><th>발명의 명칭</th><th>IPC</th><th>권리자</th><th>사유</th></tr></thead><tbody></tbody></table></div>
    <p class="mv-help">번호가 중복되면 먼저 읽은 행을 유지합니다. 누락과 제외 사유를 확인한 후 적용하세요.</p>
    </section><footer><button type="button" class="mv-run">미리보기</button><button class="mv-confirm" value="apply" disabled>검토목록에 반영</button></footer></form>`;
    const get = (s) => d.querySelector(s),
      status = get("[role=status]"),
      add = get("input"),
      apply = get(".mv-confirm");
    get("select").value = order;
    get(".mv-source").hidden = !!prepared;
    get(".mv-add").hidden = !existing.length;
    get(".mv-run").hidden = !!prepared;
    function reset() {
      apply.disabled = true;
      get("tbody").replaceChildren();
      status.textContent = "";
    }
    let result;
    function show() {
      reset();
      try {
        const incoming =
          prepared ||
          MvPatents.prepare(
            { 붙여넣기: MvPatents.parse(get("textarea").value) },
            context,
            get("select").value,
          );
        const old = add.checked ? existing : [],
          { accepted, skipped } = MvPatents.merge(incoming.rows, old);
        const dup = new Set(skipped);
        let id = old.reduce((max, p) => Math.max(max, Number(p.id) || 0), 0);
        const rows = accepted.map((p) => ({ ...p, id: ++id }));
        const issues = incoming.invalid || [];
        status.textContent =
          incoming.label +
          "　·　반영 " +
          rows.length +
          "건　중복 " +
          dup.size +
          "건　누락 " +
          issues.length +
          "건　제외 " +
          rows.filter((p) => p.state === "excluded").length +
          "건　확인 " +
          rows.filter((p) => p.state === "review").length +
          "건" +
          (issues.length ? "　" + issues.slice(0, 5).join(", ") : "") +
          (existing.length && !add.checked
            ? "　기존 " + existing.length + "건을 교체합니다."
            : "");
        const frag = document.createDocumentFragment();
        for (const p of incoming.rows.slice(0, 300)) {
          const tr = document.createElement("tr");
          const state = dup.has(p)
            ? "중복"
            : {
                target: "후보",
                review: "확인",
                excluded: "제외",
                conditional: "조건부",
              }[p.state];
          for (const v of [
            p.importLine || p.id,
            state,
            p.registrationNo === "-" ? p.applicationNo : p.registrationNo,
            p.title,
            p.ipc,
            p.owner,
            p.note,
          ]) {
            const td = document.createElement("td");
            td.textContent = v || "—";
            tr.append(td);
          }
          if (state !== "후보") tr.className = "mv-flag";
          frag.append(tr);
        }
        if (incoming.rows.length > 300)
          status.textContent += "　첫 300행 미리보기";
        get("tbody").append(frag);
        apply.disabled = !rows.length;
        result = {
          ...incoming,
          rows: [...old, ...rows],
          added: rows.length,
          append: !!old.length,
        };
      } catch (e) {
        status.textContent = e.message;
      }
    }
    get("textarea").oninput = reset;
    get("select").onchange = reset;
    add.onchange = show;
    get(".mv-run").onclick = show;
    d.onclose = () => {
      d.remove();
      resolve(d.returnValue === "apply" && !apply.disabled ? result : null);
    };
    document.body.append(d);
    d.showModal();
    if (prepared) show();
    else get("textarea").focus();
  });
}
