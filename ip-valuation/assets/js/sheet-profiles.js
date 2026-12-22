// 2026-12-17 투자연계형 평가시트. Y29:Y43, AC29:AC42 are separate from general ratings.
const MvInvestment = (() => {
  const fields = [
    [
      "기술성",
      "기술의 자립도|기술의 모방난이도|대체기술|기술의 차별성|타제품에 미치는 영향|기술 선도성|전망성|진부화 가능성|기술사업화 환경",
    ],
    [
      "권리성",
      "IP 원천성|IP 포트폴리오 진행정도|권리범위 적절성|회피설계곤란성|권리의 충실성|출원경과|자유실시 가능성(FTO)|IP무효가능성",
    ],
    ["기술성 · 자동", "경제적 수명"],
    [
      "시장성",
      "시장 규모 및 성장성|시장집중도|투자시장 활성도|시장진입성|신제품 출현빈도|경쟁자의 영향|고객에 미치는 영향|고객의 지불의지|시장 경쟁구조",
    ],
    ["사업성", "사업모델의 완성도|판매처 확보 수준 및 점유수준"],
  ];
  let index = 0;
  const groups = fields.map(([group, s]) => ({
    title: group,
    rows: s.split("|").map((label) => {
      const i = index++,
        cell = i < 15 ? "Y" + (29 + i) : "AC" + (14 + i);
      return { label, key: "invest" + cell, group, cell };
    }),
  }));
  const rows = groups.flatMap((g) => g.rows),
    map = Object.fromEntries(rows.map((r) => [r.cell, r]));
  const pick = (s) => s.split(" ").map((c) => map[c]);
  const life = pick("Y30 Y32 Y38 Y40 Y41 AC29 AC33 AC36 AC40 AC42");
  const adjustment = pick(
    "Y35 Y36 Y29 Y30 Y31 Y32 Y33 Y34 Y42 Y39 Y41 Y43 AC29 AC30 AC31 AC37 AC38 AC39 AC40 AC42",
  );
  const risk = pick("Y37 Y29 Y30 Y41 AC29 AC32 AC34 AC40 AC35 AC41");
  const defaults = Object.fromEntries(rows.map((r) => [r.key, 3]));
  const lifeGrade = (y) =>
    y >= 10 ? 5 : y >= 5 ? 4 : y >= 3 ? 3 : y > 2 ? 2 : 1;
  function definition(key) {
    const cell = key.slice(6);
    return (
      ((typeof mvRatingGuide === "function" &&
        mvRatingGuide(map[cell].label)) ||
        "평가 근거 확인") +
      " · " +
      cell +
      " / " +
      (cell === "AC31"
        ? "잔존기간을 반영한 수명으로 자동 평정"
        : [life, adjustment, risk]
            .map((g, i) =>
              g.includes(map[cell]) ? ["수명", "조정계수", "할인율"][i] : "",
            )
            .filter(Boolean)
            .join(" · ") || "평가요약")
    );
  }
  return { groups, life, adjustment, risk, defaults, lifeGrade, definition };
})();
function mvScoreInput(event, apply) {
  const key = event.key;
  if (/^[1-5]$/.test(key)) {
    event.preventDefault();
    apply(Number(key));
    return;
  }
  if (key !== "Enter") return;
  event.preventDefault();
  apply(Number(event.target.value));
  const rows = [
    ...event.target
      .closest("article,section")
      .querySelectorAll(
        'input[aria-label$="평점 입력"]:not(:disabled):not([readonly])',
      ),
  ].filter((x) => x.getClientRects().length);
  rows[rows.indexOf(event.target) + 1]?.focus();
}

// Excel EDATE clamps month ends. Cash-flow ends are inclusive, anniversary boundaries exclusive.
const MvCalendar = (() => {
  const day = 86400000;
  function shift(start, months) {
    const n = new Date(start),
      d = n.getUTCDate();
    n.setUTCDate(1);
    n.setUTCMonth(n.getUTCMonth() + months);
    const last = new Date(
      Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 0),
    ).getUTCDate();
    n.setUTCDate(Math.min(last, d));
    return n;
  }
  function span(start, end) {
    if (!(end > start))
      return { years: 0, months: 0, days: 0, fraction: 0, label: "0개월" };
    let count =
      12 * (end.getUTCFullYear() - start.getUTCFullYear()) +
      end.getUTCMonth() -
      start.getUTCMonth();
    if (shift(start, count) > end) count--;
    const years = Math.floor(count / 12),
      months = count % 12,
      days = Math.round((end - shift(start, count)) / day);
    const anchor = shift(start, years * 12),
      next = shift(start, 12 * (years + 1));
    const fraction = years + (end - anchor) / (next - anchor);
    return {
      years,
      months,
      days,
      fraction,
      label: [
        years && years + "년",
        months && months + "개월",
        days && days + "일",
      ]
        .filter(Boolean)
        .join(" "),
    };
  }
  function periods(start, last) {
    const end = new Date(+last + day);
    if (end <= start) return [];
    const result = [];
    for (let i = 0; i < 100; i++) {
      const a = shift(start, i * 12),
        b = shift(start, (i + 1) * 12);
      if (end <= a) break;
      result.push(i + (Math.min(+b, +end) - a) / (b - a));
    }
    return result;
  }
  return { shift, span, periods };
})();
