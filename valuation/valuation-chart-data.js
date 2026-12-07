/* Quick Valuation chart data reader
   가평가시트
   - 최신 양식: 차년도 12행, 일할 매출 18행, 현재가치 25행, IP유효성 D27, 기술가치 D28.
   - 이전 양식: 차년도 11행, 일할 매출 17행, 현재가치 24행, IP유효성 D26, 기술가치 D27.
   업종평균
   - 영업이익률 기준 비교 결과표
     · L23/L24: 최근 1개년 사업화주체/동업종 영업이익률
     · M23/M24: 최근 2개년 평균 사업화주체/동업종 영업이익률
     · N23/N24: 최근 3개년 평균 사업화주체/동업종 영업이익률
     최근 3개년을 우선 사용하고 오류·공란 시 2개년 → 1개년 순으로 축소
*/
(() => {
  window.quickValuationProjectedSalesSeries = [];
  window.quickValuationAnnualValueSeries = [];
  window.quickValuationAnnualValueMeta = null;
  window.quickValuationOperatingMarginSeries = [];
  window.quickValuationOperatingMarginMeta = null;

  const numericCell = (sheet, address) => {
    const target = sheet?.[address];
    if (!target || target.t === 'e') return null;
    const raw = target.v ?? target.w;
    if (typeof raw !== 'number' && (typeof raw !== 'string' || !raw.trim())) return null;
    const number = typeof raw === 'number' ? raw : Number(raw.trim().replace(/,/g, ''));
    return Number.isFinite(number) ? number : null;
  };

  const textCell = (sheet, address) => {
    const target = sheet?.[address];
    if (!target) return '';
    return String(target.w ?? target.v ?? '').trim();
  };

  const percentValue = (sheet, address) => {
    const target = sheet?.[address];
    if (!target) return null;

    const display = String(target.w ?? '').trim();
    if (!display || /#(?:DIV\/0!|N\/A|VALUE!|REF!|NAME\?|NUM!|NULL!)/i.test(display)) return null;

    const displayMatch = display.match(/-?\d+(?:\.\d+)?\s*%/);
    if (displayMatch) {
      const value = Number(displayMatch[0].replace('%', '').trim());
      return Number.isFinite(value) ? value : null;
    }

    const raw = numericCell(sheet, address);
    if (!Number.isFinite(raw)) return null;
    return Math.abs(raw) <= 1 ? raw * 100 : raw;
  };

  function readForecast(workbook) {
    const projectedSales = [];
    const annualValue = [];
    const sheet = workbook?.Sheets?.['가평가시트'];
    const empty = { projectedSales, annualValue, annualMeta: null };
    if (!sheet) return empty;

    // Both templates use the same relative row order. Locate the present-value
    // label before reading numbers so a growth rate cannot be mistaken for sales.
    const labeledRow = [25, 24].find(row =>
      textCell(sheet, `C${row}`).replace(/\s/g, '') === '현재가치'
    );
    const presentValueRow = labeledRow ?? (numericCell(sheet, 'D11') === 1 ? 24 : null);
    if (!presentValueRow) return empty;
    const salesRow = presentValueRow - 7;
    const periodRow = presentValueRow - 13;
    const finalValueCell = `D${presentValueRow + 3}`;
    if (/산정\s*(불가|보류)|미산정/.test(textCell(sheet, finalValueCell))) return empty;

    const validity = numericCell(sheet, `D${presentValueRow + 2}`);
    const finalValue = numericCell(sheet, finalValueCell);
    const columns = 'DEFGHIJKLMNOPQR';
    const count = presentValueRow === 25 ? numericCell(workbook.Sheets['데이터처리'], 'N15') : null;
    let periods = columns.length;
    if (Number.isInteger(count) && count >= 0) {
      periods = Math.min(count, periods);
    } else {
      // Older files may only indicate the horizon through nonzero forecast cells.
      while (periods > 0) {
        const col = columns[periods - 1];
        if (numericCell(sheet, col + salesRow) || numericCell(sheet, col + presentValueRow)) break;
        periods--;
      }
    }

    for (let i = 0; i < periods; i++) {
      const col = columns[i];
      const n = numericCell(sheet, col + periodRow) ?? i + 1;
      const period = `${n}차년도`;
      const salesMillion = numericCell(sheet, col + salesRow);
      if (salesMillion !== null) {
        projectedSales.push({ period, n, salesMillion, salesEok: salesMillion / 100 });
      }
      const presentValue = numericCell(sheet, col + presentValueRow);
      if (presentValue !== null) {
        const valueMillion = validity === null ? presentValue : presentValue * validity;
        annualValue.push({ period, n, valueMillion, valueEok: valueMillion / 100 });
      }
    }

    const totalMillion = annualValue.reduce((sum, item) => sum + item.valueMillion, 0);
    return {
      projectedSales,
      annualValue,
      annualMeta: {
        validity,
        validityApplied: validity !== null,
        totalMillion,
        totalEok: totalMillion / 100,
        finalTechnologyValueMillion: finalValue,
        finalTechnologyValueEok: finalValue === null ? null : finalValue / 100,
        basisLabel: validity === null ? '세후 로열티 현재가치' : '세후 로열티 현재가치 × IP유효성',
        sourceLabel: textCell(sheet, `C${presentValueRow}`),
      },
    };
  }

  function extractOperatingMargins(workbook) {
    const sheet = workbook?.Sheets?.['업종평균'];
    if (!sheet) {
      return { series: [], meta: { available: false, reason: '업종평균 시트 없음' } };
    }

    // 엑셀 우측의 '영업이익률 기준 비교' 결과표를 그대로 사용한다.
    // 동일기간 비교가 이미 반영된 결과이며, 3개년 → 2개년 → 1개년 순으로 확인한다.
    const candidates = [
      { periodCount: 3, companyCell: 'N23', industryCell: 'N24', label: '최근 3개년 평균' },
      { periodCount: 2, companyCell: 'M23', industryCell: 'M24', label: '최근 2개년 평균' },
      { periodCount: 1, companyCell: 'L23', industryCell: 'L24', label: '최근 1개년' },
    ];

    for (const candidate of candidates) {
      const company = percentValue(sheet, candidate.companyCell);
      const industry = percentValue(sheet, candidate.industryCell);
      if (!Number.isFinite(company) || !Number.isFinite(industry)) continue;

      return {
        series: [{
          periodCount: candidate.periodCount,
          company,
          industry,
        }],
        meta: {
          available: true,
          companyLabel: '사업화주체',
          industryLabel: '동업종',
          companyAverage: company,
          industryAverage: industry,
          periodCount: candidate.periodCount,
          periodLabel: candidate.label,
          companyCell: candidate.companyCell,
          industryCell: candidate.industryCell,
          source: 'CRETOP 기업정보 검색결과, 한국과학기술정보연구원(StarValue)',
        },
      };
    }

    return {
      series: [],
      meta: {
        available: false,
        reason: '최근 3개년·2개년·1개년 동일기간 비교값 모두 없음',
        source: 'CRETOP 기업정보 검색결과, 한국과학기술정보연구원(StarValue)',
      },
    };
  }

  function extractChartData(workbook) {
    const margins = extractOperatingMargins(workbook);

    return {
      ...readForecast(workbook),
      operatingMargins: margins.series,
      operatingMarginMeta: margins.meta,
    };
  }

  document.addEventListener('DOMContentLoaded', () => {
    const fileInput = document.getElementById('excelFile');
    if (!fileInput) return;

    fileInput.addEventListener('change', async (event) => {
      const file = event.target.files?.[0];
      if (!file || typeof XLSX === 'undefined') {
        window.quickValuationProjectedSalesSeries = [];
        window.quickValuationAnnualValueSeries = [];
        window.quickValuationAnnualValueMeta = null;
        window.quickValuationOperatingMarginSeries = [];
        window.quickValuationOperatingMarginMeta = null;
        document.dispatchEvent(new CustomEvent('quickvaluation:chartdata'));
        return;
      }

      try {
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array', cellDates: false, cellNF: true });
        const result = extractChartData(workbook);
        window.quickValuationProjectedSalesSeries = result.projectedSales;
        window.quickValuationAnnualValueSeries = result.annualValue;
        window.quickValuationAnnualValueMeta = result.annualMeta;
        window.quickValuationOperatingMarginSeries = result.operatingMargins;
        window.quickValuationOperatingMarginMeta = result.operatingMarginMeta;
      } catch (error) {
        console.warn('간이감정 그래프 데이터를 읽지 못했습니다.', error);
        window.quickValuationProjectedSalesSeries = [];
        window.quickValuationAnnualValueSeries = [];
        window.quickValuationAnnualValueMeta = null;
        window.quickValuationOperatingMarginSeries = [];
        window.quickValuationOperatingMarginMeta = { available: false, reason: '읽기 오류' };
      }

      document.dispatchEvent(new CustomEvent('quickvaluation:chartdata'));
    });

    document.getElementById('resetBtn')?.addEventListener('click', () => {
      window.quickValuationProjectedSalesSeries = [];
      window.quickValuationAnnualValueSeries = [];
      window.quickValuationAnnualValueMeta = null;
      window.quickValuationOperatingMarginSeries = [];
      window.quickValuationOperatingMarginMeta = null;
      document.dispatchEvent(new CustomEvent('quickvaluation:chartdata'));
    });
  });
})();
