// Send dropped files through the same change event as the file picker.
// Delegation keeps the handler active when the React portfolio card is replaced.
(() => {
  const selector = "[data-mv-file], #reportArea.is-empty";
  const zoneFor = (event) => event.target.closest?.(selector);
  const isFile = (event) =>
    Array.from(event.dataTransfer?.types ?? []).includes("Files") ||
    event.dataTransfer?.files?.length;
  const inputFor = (zone) =>
    zone?.id === "reportArea"
      ? document.getElementById("excelFile")
      : zone?.querySelector('input[type="file"]');
  let active;
  function highlight(zone) {
    if (zone === active) return;
    active?.classList.remove("mv-over");
    active = zone;
    active?.classList.add("mv-over");
  }
  function notice(zone, message) {
    let output = zone.querySelector(".mv-drop-notice");
    if (!output && message) {
      output = document.createElement("span");
      output.setAttribute("role", "alert");
      output.className = "mv-drop-notice";
      zone.append(output);
    }
    if (output) {
      output.textContent = message;
      output.hidden = !message;
    }
  }
  function hover(event) {
    if (!isFile(event)) return;
    const zone = zoneFor(event);
    if (!zone && !document.querySelector(selector)) return;
    event.preventDefault();
    const ready = zone && inputFor(zone) && !inputFor(zone).disabled;
    highlight(ready ? zone : null);
    event.dataTransfer.dropEffect = ready ? "copy" : "none";
  }
  document.addEventListener("dragenter", hover);
  document.addEventListener("dragover", hover);
  document.addEventListener("dragleave", (event) => {
    if (active && !active.contains(event.relatedTarget)) highlight(null);
  });
  document.addEventListener("dragend", () => highlight(null));
  window.addEventListener("blur", () => highlight(null));
  document.addEventListener(
    "change",
    (event) => {
      const zone = zoneFor(event);
      if (zone && inputFor(zone) === event.target) notice(zone, "");
    },
    true,
  );
  document.addEventListener("drop", (event) => {
    highlight(null);
    if (!isFile(event)) return;
    const zone = zoneFor(event);
    if (!zone && !document.querySelector(selector)) return;
    event.preventDefault();
    const input = inputFor(zone);
    if (!input || input.disabled) return;
    const list = event.dataTransfer.files;
    if (
      list.length !== 1 ||
      event.dataTransfer.items?.[0]?.webkitGetAsEntry?.()?.isDirectory
    )
      return notice(zone, "파일 한 개씩만 놓아 주세요.");
    const file = list[0];
    const allowed = input.accept
      .toLowerCase()
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!allowed.some((ext) => file.name.toLowerCase().endsWith(ext)))
      return notice(
        zone,
        "지원 형식　" +
          allowed.map((ext) => ext.slice(1).toUpperCase()).join(" · "),
      );
    if (!file.size)
      return notice(zone, "빈 파일입니다. 원본 파일을 확인해 주세요.");
    try {
      input.files = list;
      if (input.files.length !== 1) throw Error();
    } catch {
      return notice(zone, "이 브라우저에서는 파일 선택 버튼을 사용해 주세요.");
    }
    notice(zone, "");
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
})();
