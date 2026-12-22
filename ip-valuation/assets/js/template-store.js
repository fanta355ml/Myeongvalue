// Only reusable blank forms are stored, and only on an explicit "register" action.
const MvForms = (() => {
  const identify = (bytes) => {
    if (!bytes || bytes.length > 25 * 1024 * 1024)
      throw Error("25MB 이내의 표준양식을 선택하세요.");
    let size = 0;
    const zip = Uh(bytes, {
      filter: (x) => {
        if (!/^Contents\/section\d+\.xml$/.test(x.name)) return false;
        size += x.originalSize;
        if (size > 75000000) throw Error("본문 크기를 확인하세요.");
        return true;
      },
    });
    const text = Object.values(zip)
      .map((x) => Fh(x))
      .join("");
    if (
      ![
        "〔기업명〕",
        "〔IP가치〕",
        "〔등록번호〕",
        "〔사업화제품〕",
        "〔IP유효성〕",
      ].every((p) => text.includes(p))
    )
      throw Error("IP담보 표준보고서의 미작성 원본인지 확인하세요.");
    const count = Math.max(
      1,
      ...Array.from(text.matchAll(/〔등록번호(\d+)〕/g), (m) => Number(m[1])),
    );
    if (![1, 4].includes(count))
      throw Error("현재 1건형과 4건형만 지원합니다.");
    return count;
  };
  function access(action) {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open("mv-report-forms-v1", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("forms");
      req.onerror = () => reject(Error("브라우저 저장소를 열 수 없습니다."));
      req.onsuccess = () => {
        const db = req.result,
          tx = db.transaction("forms", "readwrite");
        try {
          const result = action(tx.objectStore("forms"));
          tx.oncomplete = () => {
            db.close();
            resolve(result?.result);
          };
          tx.onabort = () => {
            db.close();
            reject(Error("브라우저 저장 공간을 확인하세요."));
          };
        } catch (err) {
          tx.abort();
          db.close();
          reject(err);
        }
      };
    });
  }
  async function register(files) {
    if (!files.length) throw Error("빈 양식 파일을 선택하세요.");
    const entries = [];
    async function put(name, bytes) {
      const count = identify(bytes);
      if (entries.some((e) => e.count === count))
        throw Error(count + "건형은 한 버전만 선택하세요.");
      entries.push({ name, bytes, count });
    }
    for (const file of files) {
      if (file.size > 25000000) throw Error("서식 용량을 확인하세요.");
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (/\.zip$/i.test(file.name)) {
        let size = 0;
        const data = Uh(bytes, {
          filter: (f) => {
            if (!/\.hwpx$/i.test(f.name)) return false;
            if ((size += f.originalSize) > 40000000)
              throw Error("양식 전용 ZIP을 사용하세요.");
            return true;
          },
        });
        for (const [n, v] of Object.entries(data))
          await put(n.split("/").at(-1), v);
      } else await put(file.name, bytes);
    }
    if (!entries.length) throw Error("ZIP 안에서 HWPX를 찾지 못했습니다.");
    await access((store) => {
      for (const e of entries) store.put(e, e.count);
    });
  }
  function attach(d, c) {
    const label = d.querySelector(".mv-stored"),
      file = d.querySelector("input[type=file]"),
      status = d.querySelector("[role=status]");
    const refresh = async () => {
      const rows = await access((store) => store.getAll());
      label.textContent =
        "이 브라우저의 양식　" +
        (rows.map((x) => x.count + "건형 · " + x.name).join(" / ") ||
          "등록 전");
    };
    refresh().catch(
      () =>
        (label.textContent =
          "브라우저 저장 불가 · 개별 HWPX를 직접 선택하세요."),
    );
    d.querySelector(".mv-register").onclick = async () => {
      try {
        if (!file.files.length)
          throw Error("먼저 양식 ZIP 또는 HWPX를 선택하세요.");
        if (
          !confirm(
            "공용 PC에서는 등록을 피하세요. 빈 양식만 이 브라우저에 보관하고, 같은 건수의 기존 양식은 교체합니다.",
          )
        )
          return;
        await register(file.files);
        file.value = "";
        await refresh();
        status.textContent = "등록 완료 · 대상 특허 수에 맞게 자동 선택합니다.";
      } catch (e) {
        status.textContent = e.message;
      }
    };
    d.querySelector(".mv-clear").onclick = async () => {
      if (!confirm("이 브라우저에 등록한 표준양식을 모두 지울까요?")) return;
      try {
        await access((store) => store.clear());
        await refresh();
        status.textContent = "등록 양식을 지웠습니다.";
      } catch (e) {
        status.textContent = e.message;
      }
    };
    d.querySelector(".mv-fill").onclick = async () => {
      try {
        if (file.files.length > 1 || /\.zip$/i.test(file.files[0]?.name))
          throw Error("묶음 파일은 먼저 등록하세요.");
        const source = file.files.length
          ? new Uint8Array(await file.files[0].arrayBuffer())
          : (await access((store) => store.get(c.patents.length)))?.bytes;
        if (!source)
          throw Error(
            "대상 특허 " +
              c.patents.length +
              "건에 맞는 양식을 선택하거나 등록하세요.",
          );
        if (identify(source) !== c.patents.length)
          throw Error("대상 특허 수와 양식이 다릅니다.");
        const extra = Object.create(null);
        for (const x of d.querySelectorAll("[data-token]"))
          if (x.value.trim()) extra[x.dataset.token] = x.value.trim();
        const result = MvDraft.fill(source, { ...c, extra });
        mvSaveAs(
          result.bytes,
          "IP담보_검토용_초안.hwpx",
          "application/hwp+zip",
        );
        status.textContent =
          result.hits +
          "곳 입력 · 미입력·검토 " +
          result.unfilled.length +
          "종. 한글에서 〔 기호로 찾아 마무리하세요.";
        const check = d.querySelector(".mv-check");
        check.hidden = false;
        check.onclick = () =>
          mvSaveAs(
            "\uFEFF" + result.unfilled.map((k) => "□ 〔" + k + "〕").join("\n"),
            "IP담보_미입력목록.txt",
            "text/plain;charset=utf-8",
          );
      } catch (e) {
        status.textContent = e.message;
      }
    };
  }
  return { identify, access, register, attach };
})();
