document.getElementById("year").textContent = new Date().getFullYear();

const menuToggle = document.querySelector(".menu-toggle");
const nav = document.querySelector(".site-nav");
if (menuToggle && nav) {
  function toggleMenu(open) {
    nav.classList.toggle("is-open", open);
    menuToggle.setAttribute("aria-expanded", String(open));
    menuToggle.setAttribute("aria-label", open ? "메뉴 닫기" : "메뉴 열기");
  }
  menuToggle.addEventListener("click", () =>
    toggleMenu(!nav.classList.contains("is-open")),
  );
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && nav.classList.contains("is-open")) {
      toggleMenu(false);
      menuToggle.focus();
    }
  });
  nav
    .querySelectorAll("a")
    .forEach((link) => link.addEventListener("click", () => toggleMenu(false)));
}

const serviceCards = Array.from(document.querySelectorAll(".service-card"));
serviceCards
  .filter((card) => card.dataset.serviceLink)
  .forEach((card) => {
    card.setAttribute("role", "link");
    card.setAttribute("tabindex", "0");
    card.style.cursor = "pointer";
    const openService = () => {
      if (card.dataset.guide) selectGuide(card.dataset.guide, true);
      window.location.href = card.dataset.serviceLink;
    };
    card.addEventListener("click", openService);
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openService();
      }
    });
  });

const revealTargets = document.querySelectorAll(
  ".section, .service-card, .metric",
);
revealTargets.forEach((el) => el.classList.add("reveal"));

const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) entry.target.classList.add("is-visible");
    });
  },
  { threshold: 0.12 },
);

revealTargets.forEach((el) => observer.observe(el));

const heroSlides = Array.from(document.querySelectorAll(".hero-slide"));
if (heroSlides.length > 1) {
  let heroIndex = 0;
  const prefersReducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  const showHeroSlide = (nextIndex) => {
    heroSlides[heroIndex].classList.remove("is-active");
    heroIndex = nextIndex;
    heroSlides[heroIndex].classList.add("is-active");
  };
  if (!prefersReducedMotion) {
    setInterval(() => {
      const nextIndex = (heroIndex + 1) % heroSlides.length;
      showHeroSlide(nextIndex);
    }, 5500);
  }
}

const topics = Array.from(document.querySelectorAll("[data-topic]"));
function selectGuide(topic, moveFocus = false) {
  const current = topics.find((button) => button.dataset.topic === topic);
  if (!current) return;
  for (const button of topics) {
    button.setAttribute("aria-pressed", String(current === button));
    document.getElementById(button.getAttribute("aria-controls")).hidden =
      button !== current;
  }
  const mail = document.getElementById("guide-mail");
  const title = current.textContent + " 상담";
  mail.textContent = title + " 메일 작성　↗";
  const address = document
    .querySelector('#contact a[href^="mailto:"]')
    .getAttribute("href");
  const body = [
    "안녕하세요. " + title + "을 요청드립니다.",
    "",
    "회사명 및 담당자",
    "연락처",
    "검토 목적과 희망 일정",
    "대상 기술 또는 제품",
  ].join("\r\n");
  mail.href =
    address +
    "?subject=" +
    encodeURIComponent("[" + title + "] 문의") +
    "&body=" +
    encodeURIComponent(body);
  if (moveFocus)
    document.getElementById("guide-title").focus({ preventScroll: true });
}
topics.forEach((button) =>
  button.addEventListener("click", () => selectGuide(button.dataset.topic)),
);
document
  .querySelectorAll("a[data-guide]")
  .forEach((link) =>
    link.addEventListener("click", () => selectGuide(link.dataset.guide, true)),
  );
selectGuide("finance");
