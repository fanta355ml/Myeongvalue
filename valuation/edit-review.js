function qFields(d) {
  return {
    company: "기업명",
    businessNo: "사업자번호",
    representativeIpc: "대표 IPC",
    ksic: "표준산업분류",
    recentSales: "최근 매출액",
    product: "사업화제품",
    baseDate: "평가기준일",
    economicLife: "경제적 수명",
    companyScale: "기업규모",
    discountRate: "할인율",
    ...(d.model === "DCF"
      ? {
          businessValue: "사업가치",
          contribution: d.combined ? "기술기여도 (비중 포함)" : "IP 기여도",
          useRate: d.combined ? "기술의 비중 (참고)" : "이용률",
        }
      : {
          growthBasis: "성장률 기준",
          companyGrowth: "동사 성장률",
          industryGrowth: "동업종 성장률",
          businessSalesShare: "사업매출비중",
          ...(d.model === "로열티Ⅰ"
            ? { firstSale: "매출 반영 시작일" }
            : { patentShare: "특허매출비중" }),
          royaltyRate: "최종 로열티율",
          ...(d.model === "로열티Ⅰ"
            ? {
                baseRate: "기준 로열티율",
                adjustment: "조정계수",
                useRate: "기술의 비중",
                pioneer: "개척률",
              }
            : { validity: "지식재산 유효성" }),
        }),
  };
}
function qSummary(d) {
  return Object.entries(qFields(d))
    .filter(([k]) => !["company", "businessNo"].includes(k))
    .map(
      ([k, title]) =>
        "<div><dt>" +
        title +
        "</dt><dd>" +
        escapeHtml(displayOrDash(d[k])) +
        "</dd></div>",
    )
    .join("");
}
function qEditor(d) {
  const root = document.querySelector("#q-adjust");
  root.replaceChildren();
  if (!d) return;
  const add = (parent, tag, text) => {
    const x = document.createElement(tag);
    x.textContent = text || "";
    parent.append(x);
    return x;
  };
  const group = (label) => {
    const x = add(root, "details");
    add(x, "summary", label);
    return x;
  };
  add(root, "strong", d.model + "　" + d.profile + "　·　인식 결과 검토");
  const info = add(
    root,
    "p",
    d.flags.join(" / ") || "원본 입력값과 최종 보고서를 대조하세요.",
  );
  if (d.sourceValue != null)
    add(
      root,
      "p",
      "원시트 산정액　" +
        d.sourceValue.toLocaleString("ko-KR", { maximumFractionDigits: 4 }) +
        "백만 원",
    );
  const warn = add(root, "p");
  const basics = group("평가요약 수정");
  function field(parent, ob, k, title, source) {
    const label = add(parent, "label", title + (source ? " · " + source : ""));
    const input = add(label, "input");
    input.value = ob[k] ?? "";
    input.placeholder = "확인 필요";
    input.className = "edit-input";
    input.oninput = () => {
      ob[k] = input.value;
      warn.textContent = "직접 수정됨 · 기존 검토의견과 금액을 재확인하세요.";
      renderReport();
    };
  }
  Object.entries(qFields(d)).forEach(([k, t]) =>
    field(basics, d, k, t, d.sources[k]),
  );
  const patents = group("대상 특허 " + d.patents.length + "건 · 추가 및 수정");
  const rows = add(patents, "div");
  const draw = () => {
    patents.querySelector("summary").textContent =
      "대상 특허 " + d.patents.length + "건 · 추가 및 수정";
    rows.replaceChildren();
    d.patents.forEach((p, i) => {
      const details = add(rows, "details");
      add(details, "summary", i + 1 + ". " + (p.regNo || "번호 입력"));
      for (const [k, v] of Object.entries({
        regNo: "등록·출원번호",
        title: "발명의 명칭",
        owner: "권리자",
        registration: "등록일",
        expiry: "만료일",
        seniorRight: "선순위 권리",
      }))
        field(details, p, k, v);
      const del = add(details, "button", "이 행 삭제");
      del.type = "button";
      del.onclick = () => {
        if (confirm("보고서에서 이 특허 행을 삭제할까요?")) {
          d.patents.splice(i, 1);
          draw();
          renderReport();
        }
      };
    });
  };
  draw();
  const plus = add(patents, "button", "특허 추가");
  plus.type = "button";
  plus.onclick = () => {
    d.patents.push({});
    draw();
    rows.lastChild.open = true;
    renderReport();
  };
  for (const item of d.candidates || []) {
    const recover = add(
      patents,
      "button",
      "원시트에서 추가 · " + item.regNo + " " + item.title,
    );
    recover.type = "button";
    recover.onclick = () => {
      const norm = (v) => String(v || "").replace(/\D/g, "");
      if (d.patents.some((x) => norm(x.regNo) === norm(item.regNo))) {
        warn.textContent = "이미 대상 목록에 있는 특허입니다.";
        return;
      }
      if (
        !confirm(
          "제외사유와 권리관계를 확인한 특허만 추가하세요. 보고서 대상에 추가할까요?",
        )
      )
        return;
      d.patents.push({ ...item });
      draw();
      rows.lastChild.open = true;
      renderReport();
      warn.textContent =
        "대상 특허를 추가했습니다. 제외 목록과 산정 근거를 다시 확인하세요.";
    };
  }
  const excluded = group("제외특허 내역 및 사유");
  const excludedRows = add(excluded, "div");
  function redraw() {
    excludedRows.replaceChildren();
    d.exclusions.forEach((v, i) => {
      const box = add(excludedRows, "details");
      add(box, "summary", i + 1 + " · " + (v.detail || "내역 입력"));
      field(box, v, "detail", "등록번호·명칭");
      field(box, v, "reason", "제외사유");
      const del = add(box, "button", "이 행 삭제");
      del.type = "button";
      del.onclick = () => {
        d.exclusions.splice(i, 1);
        redraw();
        renderReport();
      };
    });
  }
  redraw();
  const more = add(excluded, "button", "제외특허 추가");
  more.type = "button";
  more.onclick = () => {
    d.exclusions = d.exclusions.filter((x) => x.detail !== "해당사항 없음");
    d.exclusions.push({});
    redraw();
    excludedRows.lastChild.open = true;
    renderReport();
  };
  const ratings = window.quickValuationDetailedRatings || [];
  const panel = group("세부 평점 수정");
  const count = () => {
    panel.firstChild.textContent =
      "세부 평점 " +
      ratings.filter((p) => p.score).length +
      " / " +
      ratings.length +
      "　·　수정";
  };
  count();
  ratings.forEach((p) => {
    const label = add(panel, "label", p.area + " · " + p.name);
    const sel = add(label, "select");
    sel.className = "edit-input";
    sel.add(new Option("미입력", ""));
    ["매우 미흡", "미흡", "보통", "우수", "매우 우수"].forEach((v, i) =>
      sel.add(new Option(i + 1 + "　" + v, i + 1)),
    );
    sel.value = p.score || "";
    sel.onchange = () => {
      p.score = Number(sel.value) || null;
      count();
      renderReport();
      warn.textContent =
        "평점 수정은 보고서에만 반영됩니다. 산출표 재계산은 엑셀에서 진행하세요.";
    };
  });
  const regen = add(root, "button", "현재 입력값으로 의견 다시 작성");
  regen.type = "button";
  regen.onclick = () => {
    if (
      !reviewInput.value ||
      confirm("기존 검토의견을 자동 초안으로 교체할까요?")
    ) {
      const notes = window.quickValuationAnnualValueMeta?.salesNotes || [];
      const lines = QModel.opinion(d, valuationAmountInput.value).split("\n");
      lines.splice(-1, 0, ...notes);
      reviewInput.value = lines.join("\n");
      renderReport();
    }
  };
}
