// The data fields follow columns A–N in the two patent-list worksheets.
const MvSheet = (() => {
  const fields = {
    rawStatus: ["상태", 90],
    title: ["발명의 명칭", 244],
    ipc: ["IPC분류", 105],
    applicationNo: ["출원번호", 170],
    applicationDate: ["출원일자", 125],
    applicant: ["출원인", 153],
    owner: ["최종권리자", 161],
    registrationNo: ["등록번호", 138],
    registrationDate: ["등록일자", 125],
    product: ["사업화품목", 210],
    memo: ["기타 제외사유 등 특이사항", 268],
    expirationDate: ["만료일자", 126],
    remain: ["법적잔존기간", 148],
    expiryText: ["만료일자(잔존기간)", 218],
  };
  const columns = {
    kip: Object.keys(fields),
    wips: "applicationNo applicationDate title rawStatus applicant owner registrationNo registrationDate expirationDate ipc remain expiryText product memo".split(
      " ",
    ),
  };
  const state = (p) =>
    p.state === "excluded"
      ? "excluded"
      : p.state === "target" && p.reviewed
        ? "confirmed"
        : "waiting";
  const title = {
    all: "전체",
    waiting: "검토",
    confirmed: "확정",
    excluded: "제외",
  };
  const value = (p, k, ctx) => {
    if (k === "memo") return p.exclusionDetail || p.importMemo || p.note || "";
    if (k === "remain") return sv(ctx.evaluationDate, p.expirationDate);
    if (k === "expiryText")
      return p.expirationDate
        ? p.expirationDate +
            " (" +
            sv(ctx.evaluationDate, p.expirationDate) +
            ")"
        : "";
    if (k === "rawStatus") return p.rawStatus || p.patentStatus;
    return p[k] || "";
  };
  function decide(rows, ids, action, ctx, reason = "") {
    const picked = new Set(ids);
    const list = rows.filter((p) => picked.has(p.id));
    if (!list.length) throw Error("먼저 특허 행을 선택하세요.");
    if (action === "confirmed") {
      const blocked = list.find(
        (p) => p.state === "excluded" || MvPatents.mandatory(p, ctx),
      );
      if (blocked)
        throw Error(
          (blocked.registrationNo || blocked.title) +
            " · " +
            (MvPatents.mandatory(blocked, ctx) ||
              "제외 사유 확인 후 검토로 복원 필요"),
        );
      if (
        rows.filter((p) => picked.has(p.id) || state(p) === "confirmed")
          .length > 20
      )
        throw Error(
          "현재 산정 화면의 제품별 확정 한도 20건 초과 · 선택 건수 확인 필요",
        );
    }
    return rows.map((p) => {
      if (!picked.has(p.id)) return p;
      const rule = MvPatents.mandatory(p, ctx);
      if (rule)
        return {
          ...p,
          state: "excluded",
          note: rule,
          exclusionDetail: rule,
          exclusionCategory: "필수 제외",
          portfolioIncluded: false,
          reviewed: false,
        };
      const exclude = action === "excluded",
        confirm = action === "confirmed";
      const note = exclude
        ? reason.trim() || value(p, "memo", ctx) || "평가자 제외"
        : p.importMemo || p.note || "";
      return {
        ...p,
        state: exclude ? "excluded" : confirm ? "target" : "review",
        reviewed: exclude || confirm,
        source: "평가자 확정",
        portfolioIncluded: confirm,
        exclusionCategory: exclude ? "PM 직접 제외" : "",
        exclusionDetail: exclude ? note : "",
        note,
      };
    });
  }
  function view({
    rows,
    setRows,
    ctx,
    open,
    upload,
    busy,
    filename,
    notice,
    product,
    applyProduct,
    resetSelection,
    layout,
    setLayout,
    go,
  }) {
    const h = C.createElement;
    const [picked, choose] = C.useState([]),
      [filter, show] = C.useState("all"),
      [query, search] = C.useState(""),
      [reason, setReason] = C.useState(""),
      [status, say] = C.useState(""),
      [page, setPage] = C.useState(0);
    const file = C.useRef(),
      header = C.useRef(),
      scope = C.useRef();
    C.useEffect(() => {
      if (busy) {
        say("");
        choose([]);
        show("all");
        search("");
        setPage(0);
        setReason("");
      }
    }, [busy]);
    const names = columns[layout];
    const counts = { all: rows.length, confirmed: 0, excluded: 0, waiting: 0 };
    rows.forEach((p) => counts[state(p)]++);
    const q = query.toLowerCase().replace(/[\s-]/g, "");
    const filtered = rows.filter(
      (p) =>
        (filter === "all" || filter === state(p)) &&
        (!q ||
          [
            p.registrationNo,
            p.applicationNo,
            p.title,
            p.ipc,
            p.owner,
            p.product,
          ]
            .join(" ")
            .replace(/[\s-]/g, "")
            .toLowerCase()
            .includes(q)),
    );
    const limit = 80,
      last = Math.max(0, Math.ceil(filtered.length / limit) - 1),
      current = Math.min(page, last);
    const shown = filtered.slice(current * limit, (current + 1) * limit);
    const checked = shown.filter((p) => picked.includes(p.id)),
      all = shown.length > 0 && shown.length === checked.length;
    C.useEffect(() => {
      if (header.current)
        header.current.indeterminate = checked.length > 0 && !all;
    });
    const clear = () => {
      choose([]);
      say("");
      setPage(0);
    };
    const button = (name, click, disabled = false, cls = "") =>
      h(
        "button",
        { type: "button", onClick: click, disabled, className: cls },
        name,
      );
    function change(action, list = checked) {
      try {
        const next = decide(
          rows,
          list.map((p) => p.id),
          action,
          ctx,
          reason,
        );
        if (action === "confirmed") {
          const alerts = list.filter(
            (p) => p.state !== "target" || p.importMemo || Ov(p),
          );
          if (
            alerts.length &&
            !confirm(
              "선택한 특허 중 " +
                alerts.length +
                "건에 권리상태·소유자·특이사항 확인이 필요합니다. 원자료와 사업화 연관성을 확인하고 확정할까요?",
            )
          )
            return;
        }
        const blocked = list.filter((p) => MvPatents.mandatory(p, ctx)).length;
        setRows(next);
        resetSelection();
        choose([]);
        setReason("");
        say(
          list.length +
            "건 처리 · " +
            title[action] +
            (blocked ? " / 필수 제외 " + blocked + "건 유지" : ""),
        );
      } catch (e) {
        say(e.message);
      }
    }
    function edit(p, k, input) {
      const v = input.value.trim();
      if (v === value(p, k, ctx)) return;
      const changed =
        k === "memo"
          ? {
              importMemo: v,
              note: v,
              exclusionDetail: p.state === "excluded" ? v : "",
            }
          : { product: v, importProduct: v };
      setRows((prev) =>
        prev.map((row) =>
          row.id !== p.id
            ? row
            : {
                ...row,
                ...changed,
                ...(state(row) === "confirmed"
                  ? {
                      state: "review",
                      reviewed: false,
                      portfolioIncluded: false,
                    }
                  : {}),
              },
        ),
      );
      say("수정한 확정 행은 재검토 필요");
    }
    function onPaste(e) {
      if (busy || e.target.matches("input,textarea")) return;
      const text = e.clipboardData.getData("text/plain");
      if (!text.includes("\t")) return;
      e.preventDefault();
      upload({ sheetText: text, mode: layout });
    }
    function renderRow(p) {
      const result = state(p),
        rule = MvPatents.mandatory(p, ctx),
        active = picked.includes(p.id);
      return h(
        "tr",
        { key: p.id, className: active ? "selected" : "" },
        h(
          "td",
          { className: "ms-pin" },
          h(
            "label",
            null,
            h("input", {
              type: "checkbox",
              checked: active,
              "aria-label": p.title + " 선택",
              onChange: () =>
                choose(
                  active
                    ? picked.filter((id) => id !== p.id)
                    : [...picked, p.id],
                ),
            }),
            p.importLine || p.id,
          ),
        ),
        h(
          "td",
          { className: "ms-pin ms-action" },
          rule
            ? h("b", { title: rule }, "필수 제외")
            : h(
                "select",
                {
                  className: result,
                  "aria-label": p.title + " 판정",
                  value: result,
                  onChange: (e) => change(e.target.value, [p]),
                },
                ...["waiting", "confirmed", "excluded"].map((k) =>
                  h(
                    "option",
                    {
                      key: k,
                      value: k,
                      disabled: k === "confirmed" && result === "excluded",
                    },
                    title[k],
                  ),
                ),
              ),
        ),
        ...names.map((k) => {
          const v = value(p, k, ctx);
          const editable = k === "product" || (k === "memo" && !rule);
          return h(
            "td",
            {
              key: k,
              className: editable
                ? "ms-entry"
                : ["remain", "expiryText"].includes(k)
                  ? "ms-auto"
                  : "",
              title: v,
            },
            editable
              ? h("input", {
                  key: p.id + "-" + k + "-" + v,
                  "aria-label": p.title + " " + fields[k][0],
                  defaultValue: v,
                  placeholder: "직접 입력",
                  onBlur: (e) => edit(p, k, e.target),
                  onKeyDown: (e) => {
                    if (e.key === "Enter") e.target.blur();
                    if (e.key === "Escape") {
                      e.target.value = v;
                      e.target.blur();
                    }
                  },
                })
              : v || "—",
          );
        }),
      );
    }
    return h(
      "section",
      { className: "mv-sheet", onPaste },
      h(
        "div",
        { className: "ms-drop", "data-mv-file": "patents" },
        h(
          "div",
          null,
          h(
            "strong",
            null,
            busy ? "파일 검토 중" : "특허리스트 파일을 여기로 드래그",
          ),
          h(
            "small",
            null,
            "XLSX · XLSM · CSV · TSV · TXT　 /　키프리스·윕스온·PM 분류목록",
          ),
        ),
        h("input", {
          type: "file",
          hidden: true,
          ref: file,
          accept: ".xlsx,.xlsm,.csv,.tsv,.txt",
          disabled: busy,
          onChange: (e) => {
            const f = e.target.files[0];
            e.target.value = "";
            if (f) upload(f);
          },
        }),
        button("파일 선택", () => file.current.click(), busy, "ms-primary"),
        button("엑셀 붙여넣기", () => upload("paste"), busy, "mv-paste"),
        button("개별 등록", () => open("manual"), busy),
      ),
      h(
        "div",
        { className: "ms-toolbar" },
        h(
          "label",
          null,
          "열 순서　",
          h(
            "select",
            {
              value: layout,
              onChange: (e) => {
                setLayout(e.target.value);
                scope.current.scrollLeft = 0;
              },
            },
            h("option", { value: "kip" }, "키프리스"),
            h("option", { value: "wips" }, "윕스온"),
          ),
        ),
        h(
          "label",
          { className: "ms-product" },
          "사업화제품 ",
          h("input", {
            key: product,
            defaultValue: product,
            placeholder: "공통 제품명 입력",
            onKeyDown: (e) => {
              if (e.key === "Enter") e.target.blur();
            },
            onBlur: (e) => {
              const v = e.target.value.trim();
              if (v && v !== product) applyProduct(v);
              else e.target.value = product;
            },
          }),
        ),
        h("span", null, ctx.bankName + " · " + ctx.evaluationDate),
      ),
      h("p", { className: "ms-message", role: "status" }, status || notice),
      h(
        "div",
        { className: "ms-toolbar ms-filters" },
        ...Object.keys(title).map((k) =>
          button(
            title[k] + " " + counts[k],
            () => {
              show(k);
              clear();
            },
            false,
            k === filter ? "ms-on" : "",
          ),
        ),
        h("input", {
          type: "search",
          placeholder: "번호 · 명칭 · 권리자 · IPC",
          value: query,
          "aria-label": "특허 검색",
          onChange: (e) => {
            search(e.target.value);
            clear();
          },
        }),
        h(
          "label",
          null,
          h("input", {
            type: "checkbox",
            checked: all,
            disabled: !shown.length,
            onChange: () => choose(all ? [] : shown.map((p) => p.id)),
          }),
          " 현재 페이지 전체",
        ),
      ),
      h(
        "div",
        { className: "ms-toolbar ms-decisions" },
        h("strong", null, checked.length + "건 선택"),
        button(
          "평가대상 확정",
          () => change("confirmed"),
          !checked.length,
          "ms-primary",
        ),
        h("input", {
          placeholder: "공통 제외사유 (선택)",
          list: "ms-reasons",
          value: reason,
          onChange: (e) => setReason(e.target.value),
        }),
        h(
          "datalist",
          { id: "ms-reasons" },
          ...[
            "사업화제품 상이",
            "선순위 근질권",
            "공동권리",
            "권리 소멸",
            "관련성 낮음",
          ].map((k) => h("option", { key: k, value: k })),
        ),
        button("선택 제외", () => change("excluded"), !checked.length),
        button("검토로 복원", () => change("waiting"), !checked.length),
      ),
      h(
        "div",
        {
          className: "ms-wrap",
          tabIndex: 0,
          ref: scope,
          "aria-label": "특허리스트 시트",
        },
        h(
          "table",
          null,
          h(
            "thead",
            null,
            h(
              "tr",
              null,
              h(
                "th",
                { className: "ms-pin" },
                h("input", {
                  type: "checkbox",
                  ref: header,
                  disabled: !shown.length,
                  checked: all,
                  "aria-label": "표 전체 선택",
                  onChange: () => choose(all ? [] : shown.map((p) => p.id)),
                }),
                " 행",
              ),
              h("th", { className: "ms-pin ms-action" }, "판정"),
              ...names.map((k, i) =>
                h(
                  "th",
                  { key: k, style: { minWidth: fields[k][1] } },
                  h("small", null, String.fromCharCode(65 + i)),
                  fields[k][0],
                ),
              ),
            ),
          ),
          h("tbody", null, ...shown.map(renderRow)),
        ),
        !shown.length &&
          h(
            "div",
            { className: "ms-blank" },
            rows.length
              ? "해당 조건의 특허 없음"
              : "여기를 클릭한 후 엑셀 범위를 Ctrl + V 로 붙여넣기",
          ),
      ),
      h(
        "div",
        { className: "ms-toolbar ms-bottom" },
        h(
          "span",
          null,
          "노랑 직접 입력 · 연초록 자동 계산 · 판정 변경 즉시 반영",
        ),
        button("← 첫 열", () => (scope.current.scrollLeft = 0)),
        button("등록번호", () => {
          const col =
            scope.current.querySelectorAll("th")[
              names.indexOf("registrationNo") + 2
            ];
          scope.current.scrollLeft =
            col.offsetLeft - scope.current.querySelector("th").offsetLeft - 184;
        }),
        button(
          "품목·사유 →",
          () => (scope.current.scrollLeft = scope.current.scrollWidth),
        ),
        last > 0 &&
          button(
            "이전",
            () => {
              choose([]);
              setPage(current - 1);
            },
            !current,
          ),
        last > 0 && h("span", null, current + 1 + " / " + (last + 1)),
        last > 0 &&
          button(
            "다음",
            () => {
              choose([]);
              setPage(current + 1);
            },
            current === last,
          ),
        button(
          "확정 " + counts.confirmed + "건 · 가치산정 →",
          go,
          !counts.confirmed,
          "ms-primary",
        ),
      ),
    );
  }
  return { view, columns, decide, state };
})();
