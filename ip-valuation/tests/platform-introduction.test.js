const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repositoryRoot = path.resolve(__dirname, '..', '..');
const read = (relativePath) => fs.readFileSync(path.join(repositoryRoot, relativePath), 'utf8');

test('main homepage presents the valuation platform before IP QVal', () => {
  const homepage = read('index.html');

  assert.match(homepage, /href="ip-platform\/"[^>]*>BLACKHOLE/);
  assert.match(homepage, /data-service-link="ip-platform\/"[^>]*><span>01<\/span><h3>가치평가 플랫폼<\/h3>/);
  const heroActions = homepage.match(/<div class="hero-actions">([\s\S]*?)<\/div>/)?.[1] || '';
  assert.ok(heroActions.indexOf('가치평가 플랫폼 소개') < heroActions.indexOf('IP QVal'));
  assert.match(homepage, /<span>02<\/span><h3>기술가치평가 컨설팅<\/h3>/);
  assert.doesNotMatch(homepage, /<span>09<\/span>/);
  assert.match(homepage, /로열티공제법 모델Ⅰ·Ⅱ/);
  assert.match(homepage, /기술성·권리성·시장성·사업성을 종합적으로 분석/);
});

test('main homepage places a concise platform overview immediately after the hero', () => {
  const homepage = read('index.html');
  const heroEnd = homepage.indexOf('</section>', homepage.indexOf('<section class="hero hero-photo">'));
  const platformStart = homepage.indexOf('<section id="platform"', heroEnd);
  const aboutStart = homepage.indexOf('<section id="about"', heroEnd);

  assert.ok(platformStart > heroEnd);
  assert.ok(platformStart < aboutStart);
  assert.match(homepage, /특허 선별부터 가치산정까지<br>평가 결과를 보고서로/);
  assert.doesNotMatch(homepage, /하나의 평가 워크플로\.<\/h2>/);
  assert.doesNotMatch(homepage, /체계적인 기술가치평가\.<\/h2>/);
  assert.match(homepage, /기술가치 진단 및<br>사업화전략 디자인<\/h2>/);
  assert.match(homepage, /ip-platform\/assets\/valuation-workspace-public\.png/);
  assert.match(homepage, /ip-platform\/assets\/report-summary-public\.png/);
  assert.match(homepage, /href="ip-platform\/">플랫폼 자세히 보기/);
});

test('valuation platform introduction presents both models and links to the platform', () => {
  const introduction = read('ip-platform/index.html');

  assert.match(introduction, /<title>BLACKHOLE 가치평가 플랫폼 \| 명밸류 파트너스<\/title>/);
  assert.match(introduction, /<meta name="robots" content="index, follow">/);
  assert.match(introduction, /<link rel="canonical" href="https:\/\/www\.myeongvalue\.co\.kr\/ip-platform\/">/);
  assert.match(introduction, /로열티공제법Ⅰ/);
  assert.match(introduction, /로열티공제법Ⅱ/);
  assert.match(introduction, /특허 선별부터<br><em>가치산정과 보고서까지/);
  assert.match(introduction, /웹 기반 가치평가로/);
  assert.match(introduction, /평가목적에 따라<br>로열티 모형 선택/);
  assert.match(introduction, /데이터 검증·검수/);
  assert.match(introduction, /검토의견 초안/);
  assert.match(introduction, /평가자료와 산출결과의/);
  assert.match(introduction, /href="\.\.\/ip-valuation\/"/);
  assert.match(introduction, /DCF 검산 초안/);
});

test('introduction page screenshot assets exist', () => {
  [
    'ip-platform/assets/valuation-workspace-public.png',
    'ip-platform/assets/report-summary-public.png',
    'ip-platform/assets/report-review-public.png',
    'ip-platform/assets/report-closing-page.png',
  ].forEach((relativePath) => {
    assert.equal(fs.existsSync(path.join(repositoryRoot, relativePath)), true, `${relativePath} is missing`);
  });

  assert.equal(fs.existsSync(path.join(repositoryRoot, 'ip-platform/assets/valuation-workspace.png')), false);
  assert.equal(fs.existsSync(path.join(repositoryRoot, 'ip-platform/assets/report-summary.png')), false);
  assert.equal(fs.existsSync(path.join(repositoryRoot, 'ip-platform/assets/report-review.png')), false);
});

test('public sitemap includes the IP platform introduction', () => {
  const sitemap = read('sitemap.xml');

  assert.match(sitemap, /https:\/\/www\.myeongvalue\.co\.kr\/ip-platform\//);
});

test('public pages expose a visitor sitemap while the workbench stays out of search results', () => {
  const homepage = read('index.html');
  const introduction = read('ip-platform/index.html');
  const workbench = read('ip-valuation/index.html');

  assert.match(homepage, /<nav class="footer-sitemap" aria-label="사이트맵">/);
  assert.match(introduction, /<nav class="footer-sitemap" aria-label="사이트맵">/);
  assert.match(workbench, /<meta name="robots" content="noindex, nofollow"/);
});

test('홈페이지와 플랫폼 소개는 개조식 안내를 사용하고 두 앱은 동일한 드롭 기능을 로드', () => {
  for (const f of ['index.html','ip-platform/index.html']) {
    assert.doesNotMatch(read(f), /(?:입니다|합니다|습니다|해 주세요|하세요)[.?!]/);
  }
  for (const f of ['ip-valuation/index.html','valuation/index.html']) {
    assert.match(read(f), /shared\/file-drop\.js/);
  }
});
