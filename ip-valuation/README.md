# IP 가치평가 플랫폼 파일 구조

`index.html`에는 접속 화면과 React 앱이 연결되는 최소 HTML만 둡니다. 대형 코드를 다시 인라인으로 합치지 않습니다.

- `assets/css/app.css`: 앱 기본 스타일과 인쇄 스타일
- `assets/css/overrides.css`: 명밸류 화면·인쇄 보정 스타일
- `assets/data/app-config.js`: 은행별 잔존기간·등록 후 최소 경과월와 매출근거 표시문안
- `assets/data/institution-reference-data.js`: 기관별 TCT·로열티율·할인율 참조표
- `assets/js/vendor.js`: React·화면 컴포넌트 기반 라이브러리
- `assets/js/shared.js`: 공통 UI 도구·은행 기준·기본 데이터
- `assets/js/reference-data.js`: 로열티율·할인율 등 가치평가 참조 데이터
- `assets/js/valuation-engine.js`: 엑셀 처리·참조값 조회·가치산정 연결
- `assets/js/scoring.js`: 세부 평가요인과 평점 화면
- `assets/js/reporting.js`: 업체·시장자료 처리와 결과보고서
- `assets/js/cretop-pdf-import.js`: 크레탑 기업종합보고서 PDF 인식·미리보기·부분 병합
- `assets/js/workbench.js`: 전체 메뉴·상태·화면 연결 및 앱 실행
- `assets/js/ui-fixes.js`: 화면 표시 및 입력 형식 보정
- `assets/js/access-gate.js`: 기관코드·암호 접속 화면
- `assets/images/favicon.svg`: 플랫폼 파비콘
- `assets/images/report-seal.png`: 간이감정 보고서용 직인
- `assets/vendor/pdfjs/`: 브라우저 내 PDF 텍스트 인식용 PDF.js와 라이선스

공통 기관 접속 설정은 상위 폴더의 `../access-control.js`, 공통 기관 로그인 스타일은 `../valuation/valuation-auth.css`, 공통 CI 이미지는 `../assets/`를 사용합니다.

JavaScript 파일은 `index.html`의 순서대로 불러오며 서로의 전역 선언을 사용합니다. 파일 순서를 바꾸거나 `type="module"`로 변경하면 앱이 실행되지 않을 수 있습니다. 은행 기준이나 참조표를 수정할 때는 먼저 `assets/data/`만 확인하면 됩니다.

업체정보에서 인식한 기업명은 왼쪽의 `현재 평가 건` 명칭에 자동으로 반영됩니다. 파일 불러오기 후 데이터 적용을 위해 페이지가 새로고침되어도 현재 브라우저 탭의 기관 인증은 유지됩니다. `접속 화면으로` 버튼을 누르거나 탭을 닫으면 인증이 해제되며, 암호 자체는 저장하지 않습니다.

## 크레탑 기업종합보고서 PDF 반영 원칙

- PDF는 브라우저 안에서만 읽고 원본 파일은 저장하지 않습니다. 적용 후에는 인식된 기업개요·재무·비율·주요 판매처만 브라우저 저장소에 보관합니다.
- 적용 전에 미리보기에서 기업명, 대표자, 설립일, 3개년 재무자료와 주요 판매처를 확인합니다.
- 기존 재무자료가 기본 예시값이면 PDF 값으로 교체하고, 사용자가 붙여넣은 값이면 결산연도 기준으로 병합합니다. 같은 연도는 붙여넣기 실데이터를 우선하고 공란만 PDF 값으로 보충하며 최대 5개년을 유지합니다.
- 사업화주체 원가율·판관비율도 같은 방식으로 병합합니다. PDF와 붙여넣기의 중복연도는 교차검증하고, 붙여넣기 추가연도는 보존하여 수익구조 비교에 최대 5개년을 적용합니다.
- PDF에 없는 연도는 임의로 0 또는 추정치로 채우지 않습니다. 성장률·수익구조·자기자본비율의 기간 선택지는 병합 후 실제 유효자료 수에 맞춰 제한되며, 수익구조는 사업화주체와 동업종의 최신 유효기간을 각각 같은 개수로 비교합니다.
- 유효한 자산·자본 자료가 하나도 없으면 자기자본비율 적용방식을 기관 업종 기준으로 전환합니다.
- 주요 판매처가 인식된 경우에만 매출추정 자동의견 앞단에 거래기반 보조근거를 추가합니다. 판매처가 없거나 PDF를 업로드하지 않으면 기존 기본 문안이 유지됩니다.
- 경쟁기업 가격경쟁력 표는 최대 3개 기업의 크레탑 기업종합보고서 PDF 업로드와 직접입력을 함께 지원합니다. 사업화주체 비율은 위의 확정 비율표와 자동 연계하며, 최종 기준년도 변경 시 최근 3개년 표제가 자동 갱신됩니다.

## 시트 연동 추가 모듈

- `../shared/zip.js`와 `../shared/rating-guide.js`에서 파일 처리와 평점 안내를 공유합니다.
- `assets/js/patent-import.js`에서 헤더·번호·날짜, 중복과 선별 사유를 처리합니다.
- `assets/js/sheet-profiles.js`에서 투자연계 평점 연결과 추정기간을 처리합니다.
- `assets/js/draft-tools.js`에서 보고서 본문과 DCF 검산을 처리합니다.
- `assets/js/standard-tables.js`에서 인식 가능한 빈 표를 채우고 `assets/js/template-store.js`에서 사용자가 등록한 빈 양식을 관리합니다.
- `../valuation/workbook.js`, `model-reader.js`, `edit-review.js`는 IP QVal의 엑셀 읽기, 모형별 원시트 보완, 사용자 수정을 담당합니다.

기본 시험 절차와 운영 전 확인사항은 [루트 안내서](../README.md)를 참조합니다.
