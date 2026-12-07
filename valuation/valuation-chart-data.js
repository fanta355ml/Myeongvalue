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

  function salesEstimateNotes(sheet, currentLayout, series, periods) {
    if (!series.length) return [];
    const notes = [];
    const amount = value => (value / 100).toLocaleString('ko-KR', {
      minimumFractionDigits: 2, maximumFractionDigits: 2,
    }) + '억 원';
    const pct = value => (value * 100).toFixed(2) + '%';
    const value = cell => numericCell(sheet, cell);
    const matches = (a, b) => Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(b));
    if (currentLayout) {
      const base = value('F33');
      const forecast = value('D14');
      const year = value('D11');
      const growth = value('D17');
      if (base !== null && forecast !== null && Number.isInteger(year)) {
        const basis = sheet.D14?.f && growth !== null && matches(forecast, base * (1 + growth))
          ? `최근 결산 매출액 ${amount(base)}에 첫 회계연도 성장률 ${pct(growth)}를 적용함.`
          : `최근 결산 매출액은 ${amount(base)}임.`;
        notes.push(`${basis} ${year}년 기업매출액 추정치는 ${amount(forecast)}임.`);
      }

      const rate = value('C55');
      const inputs = [53, 54].map(row => ({
        label: textCell(sheet, 'B' + row), rate: value('C' + row), weight: value('D' + row),
      }));
      if (rate !== null && inputs.every(x => x.weight !== null) &&
          matches(inputs[0].weight + inputs[1].weight, 1)) {
        const active = inputs.filter(x => x.weight > 0);
        if (active.length && active.every(x => x.label && x.label !== '직접 연결' && x.rate !== null) &&
            matches(active.reduce((sum, x) => sum + x.rate * x.weight, 0), rate)) {
          const terms = active.map(x => {
            const label = x.label.replace('동사 CAGR', '기업 매출 CAGR');
            return `${label} ${pct(x.rate)}(가중치 ${pct(x.weight)})`;
          }).join(', ');
          const period = textCell(sheet, 'E51');
          const selected = /^\d+개년$/.test(period) ? `선택기간 ${period}, ` : '';
          notes.push(`성장률 산정 기준은 ${selected}${terms}이며, 가중성장률은 ${pct(rate)}임.`);
        }
      }

      const business = value('B15'), patent = value('B19');
      const product = value('D15'), ip = value('D16');
      if (sheet.D15?.f && sheet.D16?.f && [forecast, business, patent, product, ip].every(Number.isFinite) &&
          matches(product, forecast * business) && matches(ip, product * patent)) {
        notes.push(`기업매출액에 사업매출비중 ${pct(business)}를 적용하고, 이 중 특허매출비중 ${pct(patent)}를 반영함. 첫 회계연도 특허매출액은 일할계산 전 ${amount(ip)}임.`);
      } else if (ip !== null) {
        notes.push(`산출표에 기재된 첫 회계연도 특허매출액은 일할계산 전 ${amount(ip)}임.`);
      }
    }
    const first = series.find(point => point.n === 1);
    const last = series.find(point => point.n === periods);
    // Use Excel's fiscal-year split only when its components reconcile to the
    // actual first-period amount (a shortened life or manual override can differ).
    if (currentLayout && first) {
      const parts = [[value('D11'), value('I3'), value('K3')], [value('E11'), value('I4'), value('K4')]];
      if (parts.every(([year, days, sales]) => Number.isInteger(year) && Number.isInteger(days) &&
          days >= 0 && Number.isFinite(sales)) && matches(parts[0][2] + parts[1][2], first.salesMillion)) {
        const detail = parts.filter(([, days]) => days > 0)
          .map(([year, days, sales]) => `${year}년 ${days}일분 ${amount(sales)}`).join(', ');
        if (detail) {
          const end = last && last !== first ? ` 최종 ${last.n}차년도는 ${amount(last.salesMillion)}임.` : '';
          notes.push(`1차년도 특허매출액은 ${detail}을 반영한 ${amount(first.salesMillion)}임.${end}`);
          return notes;
        }
      }
    }
    const amounts = [first, ...(last && last !== first ? [last] : [])].filter(Boolean)
      .map(point => `${point.n}차년도 ${amount(point.salesMillion)}`);
    if (amounts.length) notes.push(`차년도별로 일할계산한 특허매출액은 ${amounts.join(', ')}임.`);
    return notes;
  }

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
        salesNotes: salesEstimateNotes(sheet, presentValueRow === 25, projectedSales, periods),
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

  function lifecycleNotes(workbook) {
    const sheet = workbook.Sheets['가평가시트'];
    const stageRow = [10, 9].find(row => /수명주기/.test(textCell(sheet, 'C' + row)));
    if (!stageRow || !/성장률/.test(textCell(sheet, 'C' + (stageRow + 7)))) return [];
    const fiscalPeriods = numericCell(workbook.Sheets['데이터처리'], 'N14');
    const columns = 'DEFGHIJKLMNOPQR';
    const horizon = stageRow === 10 && Number.isInteger(fiscalPeriods)
      ? Math.max(0, Math.min(fiscalPeriods, columns.length)) : columns.length;
    const stages = new Map();
    for (const col of columns.slice(0, horizon)) {
      const stage = textCell(sheet, col + stageRow);
      const year = numericCell(sheet, col + (stageRow + 1));
      if (!/(?:도입|성장|성숙|쇠퇴)기/.test(stage) || !Number.isInteger(year)) continue;
      if (!stages.has(stage)) stages.set(stage, []);
      stages.get(stage).push({ year, rate: numericCell(sheet, col + (stageRow + 7)) });
    }
    return Array.from(stages, ([stage, years]) => {
      const spans = [];
      for (const { year, rate } of years) {
        const pct = rate === null ? null : (rate * 100).toFixed(2);
        const prev = spans[spans.length - 1];
        if (prev && prev.end + 1 === year && prev.pct === pct) prev.end = year;
        else spans.push({ start: year, end: year, pct });
      }
      const periods = spans.map(({ start, end, pct }) => {
        const range = start === end ? `${start}년` : `${start}~${end}년`;
        return `${range} ${pct === null ? '성장률 미기재' : pct + '%'}`;
      }).join(', ');
      const rates = years.map(item => item.rate);
      let opinion = '';
      if (rates.every(Number.isFinite)) {
        const falling = rates.every((v, i) => i === 0 || v <= rates[i - 1]) && rates[rates.length - 1] < rates[0];
        if (rates.every(v => v === 0)) opinion = '전년 매출 수준을 유지하는 것으로 추정함.';
        else if (falling && rates[rates.length - 1] === 0) opinion = '매출 증가세가 둔화되어 마지막 해에는 전년 수준을 유지하는 것으로 추정함.';
        else if (rates.every(v => v < 0)) opinion = falling ? '매출 감소폭이 확대되는 것으로 추정함.' : '전년 대비 매출 감소를 가정함.';
        else if (rates.every(v => v > 0)) opinion = falling ? '매출은 증가하되 증가율은 낮아지는 것으로 추정함.' : '전년 대비 매출 증가를 가정함.';
      }
      return `${stage} — 회계연도별 성장률 ${periods}.${opinion ? ' ' + opinion : ''}`;
    });
  }

  // Build the initial editable opinion from the same workbook as the report.
  // Subsequent preview and print operations use the evaluator's edited text.
  window.buildQuickValuationReview = function (workbook, opinion) {
    const original = String(opinion ?? '').trim();
    if (!original || /^(?:가치산정 불가|산정 보류|미산정)/.test(original)) return original;
    const notes = [...(readForecast(workbook).annualMeta?.salesNotes || [])];
    if (notes.length) {
      const proration = notes.findIndex(note => /^(?:1차년도|차년도별로 일할계산)/.test(note));
      notes.splice(proration < 0 ? notes.length : proration, 0, ...lifecycleNotes(workbook));
    }
    const additions = notes.filter(note => !original.includes(note)).map(note => '- ' + note);
    if (!additions.length) return original;

    const lines = original.split(/\r?\n/);
    const conclusion = /(?:가평가\s*가치\s*범위|가치평가금액|가치금액|기술가치|평가금액|가치평가액|가치산정액)\s*(?:은|는|으로|:)/;
    // Scan backwards to preserve the preceding company and patent discussion.
    let insertAt = lines.length;
    for (let i = lines.length - 1; i >= 0; i--) {
      if (conclusion.test(lines[i])) { insertAt = i; break; }
    }
    lines.splice(insertAt, 0, ...additions);
    return lines.join('\n');
  };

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
