// Cached Excel values only. Never run VBA, external links, or formulas.
const QWorkbook = (() => {
  const xml = (text) => {
    const doc = new DOMParser().parseFromString(text, "application/xml");
    if (doc.querySelector("parsererror"))
      throw Error("엑셀 내부 XML을 읽을 수 없습니다.");
    return doc;
  };
  const tags = (root, tag) => Array.from(root.getElementsByTagNameNS("*", tag));
  const col = (s) =>
    [...s].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;
  const rows = (sheet) => {
    const out = [];
    for (const [addr, c] of Object.entries(sheet || {})) {
      const m = addr.match(/^([A-Z]+)(\d+)$/);
      if (!m || +m[2] > 2000 || col(m[1]) > 180) continue;
      (out[m[2] - 1] ??= [])[col(m[1])] = c.t === "e" ? "" : (c.w ?? c.v ?? "");
    }
    return Array.from(out, (r) => r || []);
  };
  function decode(bytes) {
    let expanded = 0;
    const files = Uh(bytes, {
      filter: (f) => {
        if (
          !/^xl\/(?:workbook\.xml|_rels\/workbook.xml.rels|styles.xml|sharedStrings.xml|worksheets\/sheet\d+.xml)$/.test(
            f.name,
          )
        )
          return false;
        expanded += f.originalSize;
        if (expanded > 130000000)
          throw Error("시트 용량이 큽니다. 평가용 파일만 선택해 주세요.");
        return true;
      },
    });
    const read = (path) => (files[path] ? xml(Fh(files[path])) : null);
    const book = read("xl/workbook.xml"),
      refs = read("xl/_rels/workbook.xml.rels");
    if (!book || !refs) throw Error("XLSX 내부 시트 목록이 없습니다.");
    const strings = tags(read("xl/sharedStrings.xml") || book, "si").map(
      (si) => si.textContent,
    );
    const styles = read("xl/styles.xml"),
      formats = new Map(
        tags(styles || book, "numFmt").map((x) => [
          +x.getAttribute("numFmtId"),
          x.getAttribute("formatCode"),
        ]),
      );
    const xf = tags(tags(styles || book, "cellXfs")[0] || book, "xf").map(
      (x) => +x.getAttribute("numFmtId"),
    );
    const map = new Map(
      tags(refs, "Relationship").map((r) => [
        r.getAttribute("Id"),
        r.getAttribute("Target"),
      ]),
    );
    const Sheets = Object.create(null);
    const epoch = /^(?:true|1)$/.test(
      tags(book, "workbookPr")[0]?.getAttribute("date1904"),
    )
      ? Date.UTC(1904, 0, 1)
      : Date.UTC(1899, 11, 30);
    for (const sh of tags(book, "sheet")) {
      const path = map.get(
        sh.getAttribute("r:id") ||
          sh.getAttributeNS(
            "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
            "id",
          ),
      );
      if (!path) continue;
      const original = sh.getAttribute("name");
      const normalized = original.replace(/[ _]/g, "");
      const name =
        normalized === "통합가평가"
          ? "통합_가평가"
          : [
                "평가시트",
                "가평가시트",
                "업체정보",
                "특허리스트",
                "업종평균",
                "데이터처리",
              ].includes(normalized)
            ? normalized
            : original;
      if (Sheets[name])
        throw Error(
          "같은 이름의 평가시트가 여러 개입니다. 사용할 시트를 확인하세요.",
        );
      if (
        !/평가|업체|특허|데이터처리|현금흐름|업종평균|평점|등급|재무통계|평정/.test(
          name,
        )
      )
        continue;
      const tree = read(
        path.startsWith("/")
          ? path.slice(1)
          : "xl/" + path.replace(/^\.\//, ""),
      );
      if (!tree) continue;
      const sheet = (Sheets[name] = Object.create(null));
      for (const el of tags(tree, "c")) {
        const addr = el.getAttribute("r"),
          t = el.getAttribute("t") || "n";
        if (!addr || t === "e") continue;
        const raw = el.getElementsByTagNameNS("*", "v")[0]?.textContent;
        let v =
          t === "s"
            ? strings[Number(raw)]
            : t === "inlineStr"
              ? el.textContent
              : raw;
        if (v == null || v === "") continue;
        if (t === "n" && Number.isFinite(+v)) v = Number(v);
        const id = xf[+el.getAttribute("s")],
          fmt = formats.get(id) || "";
        let w = String(v);
        if (typeof v === "number") {
          if ([9, 10].includes(id) || fmt.includes("%"))
            w = (v * 100).toFixed(2) + "%";
          else if ((id >= 14 && id <= 17) || /yy.*[md]/i.test(fmt))
            w = new Date(epoch + Math.round(v) * 86400000)
              .toISOString()
              .slice(0, 10);
          else if (!Number.isInteger(v)) w = String(+v.toFixed(6));
        }
        sheet[addr] = {
          v,
          w,
          t,
          f: el.getElementsByTagNameNS("*", "f")[0]?.textContent,
        };
      }
    }
    return { Sheets, SheetNames: Object.keys(Sheets) };
  }
  async function load(file) {
    if (file.size > 50000000)
      throw Error("50MB 이내의 평가용 시트를 선택하세요.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes[0] === 80 && bytes[1] === 75) return decode(bytes);
    if (!/\.xls$/i.test(file.name))
      throw Error("암호화 여부를 확인하고 XLSX로 다시 저장해 주세요.");
    if (!window.XLSX)
      await new Promise((resolve, reject) => {
        const tag = document.createElement("script");
        tag.src =
          "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
        tag.onload = resolve;
        tag.onerror = () =>
          reject(
            Error("구형 XLS 리더에 연결할 수 없습니다. XLSX로 저장해 주세요."),
          );
        document.head.append(tag);
      });
    return window.XLSX.read(bytes, {
      type: "array",
      cellDates: false,
      cellNF: true,
    });
  }
  return { load, rows, decode };
})();
