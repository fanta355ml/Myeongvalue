(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) module.exports = api;
    if (root) root.MyeongValuationMethods = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
    "use strict";

    const ROYALTY_METHOD_1 = "royaltyDeduction1";
    const ROYALTY_METHOD_2 = "royaltyDeduction2";

    function normalizeValuationMethod(value) {
        return value === ROYALTY_METHOD_1 ? ROYALTY_METHOD_1 : ROYALTY_METHOD_2;
    }

    function requireFinite(value, label) {
        const number = typeof value === "number" ? value : Number(value);
        if (!Number.isFinite(number)) throw new TypeError(`${label}은(는) 숫자로 입력해야 합니다.`);
        return number;
    }

    function requireRating(value, label = "평점") {
        const rating = requireFinite(value, label);
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
            throw new RangeError(`${label}은(는) 1~5의 정수여야 합니다.`);
        }
        return rating;
    }

    function toModel1Score(value, label) {
        return requireRating(value, label) - 3;
    }

    function sumModel1Scores(ratings, keys) {
        if (!ratings || typeof ratings !== "object") throw new TypeError("평점 자료가 필요합니다.");
        if (!Array.isArray(keys) || keys.length === 0) throw new TypeError("평가항목이 필요합니다.");
        return keys.reduce((sum, key) => sum + toModel1Score(ratings[key], key), 0);
    }

    function lifeByRule(q1,q2,q3,score,rule) {
        if(rule==="investment") return q2*(1+score/20);
        if(score>=0)return q2+(q3-q2)*score/20;
        return (rule==="general"?q2:q1)+(q2-q1)*score/20;
    }
    function calculateEconomicLifeModel1({ q1, q2, q3, ratings, keys,rule="legacy" }) {
        const firstQuartile = requireFinite(q1, "Q1");
        const median = requireFinite(q2, "Q2");
        const thirdQuartile = requireFinite(q3, "Q3");
        if (firstQuartile < 0 || median < firstQuartile || thirdQuartile < median) {
            throw new RangeError("TCT의 Q1, Q2, Q3 순서를 확인해 주세요.");
        }
        const score = sumModel1Scores(ratings, keys);
        const years=lifeByRule(firstQuartile,median,thirdQuartile,score,rule);
        return { score, years: Math.max(0, years) };
    }

    function calculateAdjustmentCoefficient1({ ratings, keys,investment=false }) {
        const score = sumModel1Scores(ratings, keys);
        return { score, coefficient: 1 + score / (investment?40:30) };
    }

    function calculateTechnologyShare(rows) {
        if (!Array.isArray(rows) || rows.length === 0) throw new TypeError("기술의 비중 구성자료가 필요합니다.");
        let weightTotal = 0;
        let share = 0;
        rows.forEach((row, index) => {
            const weight = requireFinite(row?.weight, `${index + 1}행 대분류 비중`);
            const appliedShare = requireFinite(row?.patentShare, `${index + 1}행 대상기술 비중`);
            if (weight < 0 || weight > 100 || appliedShare < 0 || appliedShare > 100) {
                throw new RangeError("기술의 비중 입력값은 0~100% 범위여야 합니다.");
            }
            weightTotal += weight;
            share += weight * appliedShare / 100;
        });
        if (Math.abs(weightTotal - 100) > 1e-9) throw new RangeError("대분류 비중 합계는 100%여야 합니다.");
        return { weightTotal, share };
    }

    function calculatePioneeringRate({
        annualCommercializationCost,
        annualCommercializationCosts,
        industryAssetIncrease,
        industryResearchDevelopment,
        preparationYears,
        preparationMonths,
        investment = false, benchmarkYears, overrideRate = null,
        overrideReason = ""
    }) {
        const years = requireFinite(preparationYears, "사업화 준비기간");
        if (!Number.isInteger(years) || years < 0) {
            throw new RangeError("사업화 준비기간은 0 이상의 정수여야 합니다.");
        }
        const extraMonths = preparationMonths === undefined ? 0 : requireFinite(preparationMonths, "사업화 준비기간 개월");
        if (!Number.isInteger(extraMonths) || extraMonths < 0 || extraMonths > 11) {
            throw new RangeError("사업화 준비기간 개월은 0~11 범위의 정수여야 합니다.");
        }
        const durationYears = benchmarkYears==null?years+extraMonths/12:requireFinite(benchmarkYears,'개척률 적용기간');
        if(durationYears<0||durationYears>100)throw new RangeError('개척률 적용기간을 확인하세요.');
        const investmentPeriods = Math.ceil(durationYears);
        let costTotal = 0;
        let benchmarkTotal = 0;
        let ratio = 0;
        let recommendedRate = 100;
        if (durationYears > 0) {
            const costs = Array.isArray(annualCommercializationCosts)
                ? annualCommercializationCosts
                : Array.from({ length: investmentPeriods }, () => annualCommercializationCost);
            if (costs.length < investmentPeriods) throw new RangeError("사업화 준비기간의 구간별 투자금액이 부족합니다.");
            costTotal = costs.slice(0, investmentPeriods).reduce((sum, value, index) => {
                const cost = requireFinite(value, `${index + 1}차년도 사업화 투자금액`);
                if (cost < 0) throw new RangeError("사업화 투자금액은 음수가 될 수 없습니다.");
                return sum + cost;
            }, 0);
            const assetIncrease = requireFinite(industryAssetIncrease, "동업종 유·무형자산 증감액");
            const researchDevelopment = requireFinite(industryResearchDevelopment, "동업종 연구개발비");
            if (researchDevelopment < 0) throw new RangeError("동업종 연구개발비는 음수가 될 수 없습니다.");
            benchmarkTotal = (assetIncrease + researchDevelopment) * durationYears;
            if (benchmarkTotal <= 0) throw new RangeError("사업화 준비기간이 있으면 동업종 기준금액이 필요합니다.");
            ratio = costTotal / benchmarkTotal;
            recommendedRate = ratio > 1 ? 50 : (investment ? ratio > 0.5 : ratio >= 0.5) ? 75 : 100;
        }
        let appliedRate = recommendedRate;
        if (overrideRate !== null && overrideRate !== "") {
            appliedRate = requireFinite(overrideRate, "개척률 확정값");
            if (appliedRate < 50 || appliedRate > 100) throw new RangeError("개척률 확정값은 50~100% 범위여야 합니다.");
            if (Math.abs(appliedRate - recommendedRate) > 1e-9 && !String(overrideReason).trim()) {
                throw new RangeError("개척률 자동추천값을 변경하려면 근거를 입력해야 합니다.");
            }
        }
        return { costTotal, benchmarkTotal, ratio, recommendedRate, appliedRate, durationYears, investmentPeriods };
    }

    function calculateEstimatedIndustryResearch(revenueThousandWon, ratePercent) {
        const revenue = requireFinite(revenueThousandWon, "StarValue 매출액");
        const rate = requireFinite(ratePercent, "ECOS 연구개발비 대 매출액");
        if (revenue < 0 || rate < 0) {
            throw new RangeError("StarValue 매출액과 ECOS 연구개발비율은 음수가 될 수 없습니다.");
        }
        // StarValue 매출액은 천원 단위, 개척률 기준금액은 백만원 단위로 관리한다.
        return revenue * rate / 100 / 1000;
    }

    function calculateCretopResearchAverage(rows) {
        if (!Array.isArray(rows) || rows.length !== 3) {
            throw new TypeError("크레탑 최근 3개년 연구개발비 자료가 필요합니다.");
        }
        const details = rows.map((row, index) => {
            const year = requireFinite(row?.year, `${index + 1}행 연도`);
            if (!Number.isInteger(year)) throw new RangeError("크레탑 기준연도는 정수여야 합니다.");

            const perCompany = (amountValue, sampleValue, label) => {
                const amountMissing = amountValue === "" || amountValue === null || amountValue === undefined;
                const sampleMissing = sampleValue === "" || sampleValue === null || sampleValue === undefined;
                if (amountMissing !== sampleMissing) {
                    throw new RangeError(`${label} 합계와 대상기업 수를 함께 입력해 주세요.`);
                }
                if (amountMissing) return { amount: 0, sampleCount: 0, perCompany: 0, provided: false };
                const amount = requireFinite(amountValue, `${label} 합계`);
                const sampleCount = requireFinite(sampleValue, `${label} 대상기업 수`);
                if (amount < 0 || !Number.isInteger(sampleCount) || sampleCount < 1) {
                    throw new RangeError(`${label} 합계는 0 이상, 대상기업 수는 1 이상의 정수여야 합니다.`);
                }
                return { amount, sampleCount, perCompany: amount / sampleCount, provided: true };
            };

            const incomeStatement = perCompany(row?.incomeExpense, row?.incomeSampleCount, `${year}년 손익계산서 경상개발비`);
            const manufacturingCost = perCompany(row?.manufacturingExpense, row?.manufacturingSampleCount, `${year}년 제조원가명세서 경상개발비`);
            if (!incomeStatement.provided && !manufacturingCost.provided) {
                throw new RangeError(`${year}년 경상개발비 자료를 한 항목 이상 입력해 주세요.`);
            }
            return {
                year,
                incomeStatement,
                manufacturingCost,
                researchDevelopment: incomeStatement.perCompany + manufacturingCost.perCompany
            };
        });
        return {
            details,
            average: details.reduce((sum, row) => sum + row.researchDevelopment, 0) / details.length
        };
    }

    function calculateForecastCagr(sales) {
        if (!Array.isArray(sales)) throw new TypeError("일할 후 매출액 자료가 필요합니다.");
        const values = sales.map((value, index) => requireFinite(value, `${index + 1}차년도 매출액`));
        const firstIndex = values.findIndex(value => value > 0);
        if (firstIndex < 0) return null;
        const lastIndex = values.length - 1;
        if (lastIndex <= firstIndex || values[firstIndex] <= 0 || values[lastIndex] <= 0) return null;
        return ((values[lastIndex] / values[firstIndex]) ** (1 / (lastIndex - firstIndex)) - 1) * 100;
    }

    function recommendSalesGrowthScore({ forecastCagr, industryCagr }) {
        const forecast = requireFinite(forecastCagr, "추정매출 CAGR");
        const industry = requireFinite(industryCagr, "동업종 CAGR");
        const difference = forecast - industry;
        // 실무가이드는 동업종 CAGR과의 비교를 요구하지만 1~5점 수치구간은 제시하지 않는다.
        // 따라서 자동추천은 보수적으로 2~4점만 사용하고 극단값(1·5점)은 평가자 판단에 맡긴다.
        const score = difference >= 3 ? 4 : difference > -3 ? 3 : 2;
        return { score, difference };
    }

    function calculateRoyaltyRate1({ baseRoyaltyRate, adjustmentCoefficient, technologyShare, pioneeringRate }) {
        const base = requireFinite(baseRoyaltyRate, "기준 로열티율");
        const adjustment = requireFinite(adjustmentCoefficient, "조정계수1");
        const share = requireFinite(technologyShare, "기술의 비중");
        const pioneer = requireFinite(pioneeringRate, "개척률");
        if (base < 0 || adjustment < 0 || share < 0 || share > 100 || pioneer < 0 || pioneer > 100) {
            throw new RangeError("로열티율 산정 입력값의 범위를 확인해 주세요.");
        }
        return base * adjustment * (share / 100) * (pioneer / 100);
    }

    function calculateTax(income, companyForm = "corporation") {
        const taxableIncome = Math.max(0, requireFinite(income, "과세대상 로열티 수입"));
        const corporation = [
            { cap: 200, rate: 0.10, deduction: 0, label: "2억원 이하" },
            { cap: 20000, rate: 0.20, deduction: 20, label: "2억원 초과~200억원 이하" },
            { cap: 300000, rate: 0.22, deduction: 420, label: "200억원 초과~3,000억원 이하" },
            { cap: Infinity, rate: 0.25, deduction: 9420, label: "3,000억원 초과" }
        ];
        const individual = [
            { cap: 14, rate: 0.06, deduction: 0, label: "1,400만원 이하" },
            { cap: 50, rate: 0.15, deduction: 1.26, label: "1,400만원 초과~5,000만원 이하" },
            { cap: 88, rate: 0.24, deduction: 5.76, label: "5,000만원 초과~8,800만원 이하" },
            { cap: 150, rate: 0.35, deduction: 15.44, label: "8,800만원 초과~1억5,000만원 이하" },
            { cap: 300, rate: 0.38, deduction: 19.94, label: "1억5,000만원 초과~3억원 이하" },
            { cap: 500, rate: 0.40, deduction: 25.94, label: "3억원 초과~5억원 이하" },
            { cap: 1000, rate: 0.42, deduction: 35.94, label: "5억원 초과~10억원 이하" },
            { cap: Infinity, rate: 0.45, deduction: 65.94, label: "10억원 초과" }
        ];
        const bracket = (companyForm === "corporation" ? corporation : individual).find(item => taxableIncome <= item.cap);
        const national = Math.max(0, taxableIncome * bracket.rate - bracket.deduction);
        const local = national * 0.1;
        return {
            national,
            local,
            total: national + local,
            effectiveRate: taxableIncome ? (national + local) / taxableIncome * 100 : 0,
            bracket: bracket.label,
            nationalRate: bracket.rate * 100,
            combinedRate: bracket.rate * 110,
            deduction: bracket.deduction
        };
    }

    function parseIsoDate(value) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return null;
        const date = new Date(`${value}T00:00:00Z`);
        return Number.isFinite(date.getTime()) ? date : null;
    }

    function prorateAnnualSales(startDate, endDate, annualSales) {
        const start = parseIsoDate(startDate);
        const end = parseIsoDate(endDate);
        if (!start || !end) throw new TypeError("일할계산 시작일과 종료일은 YYYY-MM-DD 형식이어야 합니다.");
        if (start.getTime() > end.getTime()) throw new RangeError("일할계산 종료일은 시작일보다 빠를 수 없습니다.");
        if (!Array.isArray(annualSales) || annualSales.length === 0) throw new TypeError("연도별 추정매출액 자료가 필요합니다.");
        const salesByYear = new Map(annualSales.map((row, index) => {
            const year = requireFinite(row?.year, `${index + 1}행 연도`);
            const amount = requireFinite(row?.amount, `${index + 1}행 추정매출액`);
            if (!Number.isInteger(year) || amount < 0) throw new RangeError("연도는 정수이고 추정매출액은 0 이상이어야 합니다.");
            return [year, amount];
        }));
        const millisecondsPerDay = 86400000;
        let cursor = new Date(start);
        let total = 0;
        const details = [];
        while (cursor.getTime() <= end.getTime()) {
            const year = cursor.getUTCFullYear();
            const yearEnd = new Date(Date.UTC(year, 11, 31));
            const segmentEnd = yearEnd.getTime() < end.getTime() ? yearEnd : end;
            const days = Math.round((segmentEnd.getTime() - cursor.getTime()) / millisecondsPerDay) + 1;
            const daysInYear = (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / millisecondsPerDay;
            const annualAmount = salesByYear.get(year) ?? 0;
            const amount = annualAmount * days / daysInYear;
            details.push({ year, days, daysInYear, annualAmount, amount });
            total += amount;
            cursor = new Date(segmentEnd.getTime() + millisecondsPerDay);
        }
        return { total, details };
    }

    function calculatePeriodFractions(years, maximumPeriods) {
        const duration = requireFinite(years, "현금흐름 추정기간");
        const limit = requireFinite(maximumPeriods, "최대 차년도 수");
        if (duration < 0 || !Number.isInteger(limit) || limit < 1) throw new RangeError("현금흐름 추정기간 또는 최대 차년도 수를 확인해 주세요.");
        const normalized = Math.max(0, Math.round(duration * 1e8) / 1e8);
        const fullYears = Math.floor(normalized);
        const partial = Math.round((normalized - fullYears) * 1e8) / 1e8;
        const periodCount = fullYears + Number(partial > 0);
        return Array.from({ length: Math.min(periodCount, limit) }, (_, index) => (
            index === periodCount - 1 && partial > 0 ? partial : 1
        ));
    }

    function calculateCalendarPeriodCount(startDate, endDate) {
        const start = parseIsoDate(startDate);
        const end = parseIsoDate(endDate);
        if (!start || !end) throw new TypeError("현금흐름 시작일과 종료일은 YYYY-MM-DD 형식이어야 합니다.");
        if (end.getTime() < start.getTime()) return 0;

        const completedYearBoundaries = end.getUTCFullYear() - start.getUTCFullYear();
        const nextBoundary = new Date(start);
        nextBoundary.setUTCFullYear(start.getUTCFullYear() + completedYearBoundaries);
        return completedYearBoundaries + Number(end.getTime() >= nextBoundary.getTime());
    }

    function parseStarValueFinancialText(text, yearCount = 5) {
        const count = requireFinite(yearCount, "StarValue 연도 수");
        if (!Number.isInteger(count) || count < 1) throw new RangeError("StarValue 연도 수는 1 이상의 정수여야 합니다.");
        const incomeLabels = [
            "매출액", "매출원가", "매출총이익", "판매비와관리비", "영업이익",
            "영업외수익", "영업외비용", "법인세차감전순이익", "법인세", "당기순이익", "감가상각비"
        ];
        const balanceLabels = [
            "고정자산", "유형자산", "무형자산", "유동자산", "유동부채",
            "자산총계", "부채총계", "매출채권", "재고자산", "매입채무"
        ];
        const numericRows = String(text || "").split(/\r?\n/).map(line => {
            const tokens = line.match(/[-+]?\d[\d,]*(?:\.\d+)?%?/g) ?? [];
            if (tokens.length < count) return null;
            const selected = tokens.slice(-count);
            const values = selected.map(token => Number(token.replaceAll(",", "").replaceAll("%", "")));
            if (values.some(value => !Number.isFinite(value))) return null;
            if (values.every(value => Number.isInteger(value) && value >= 1900 && value <= 2100)) return null;
            return values;
        }).filter(Boolean);
        const toRows = (labels, offset) => labels.map((label, index) => ({
            label,
            values: numericRows[offset + index]
        })).filter(row => Array.isArray(row.values));
        return {
            incomeRows: toRows(incomeLabels, 0),
            balanceRows: toRows(balanceLabels, incomeLabels.length)
        };
    }

    function calculateDiscountedCashFlows({ sales, royaltyRate, discountRate, discountPeriods, companyForm = "corporation" }) {
        if (!Array.isArray(sales) || sales.length === 0) throw new TypeError("일할 후 매출액 자료가 필요합니다.");
        if (discountPeriods !== undefined && (!Array.isArray(discountPeriods) || discountPeriods.length !== sales.length)) {
            throw new RangeError("할인기간은 추정매출액과 같은 개수여야 합니다.");
        }
        const rate = requireFinite(royaltyRate, "최종 로열티율");
        const discount = requireFinite(discountRate, "할인율");
        if (rate < 0 || discount <= -100) throw new RangeError("로열티율 또는 할인율 범위를 확인해 주세요.");
        const cashFlows = sales.map((value, index) => {
            const revenue = requireFinite(value, `${index + 1}차년도 매출액`);
            if (revenue < 0) throw new RangeError("추정매출액은 음수가 될 수 없습니다.");
            const royaltyIncome = revenue * rate / 100;
            const tax = calculateTax(royaltyIncome, companyForm);
            const afterTaxRoyalty = royaltyIncome - tax.total;
            const discountPeriod = discountPeriods === undefined
                ? index + 1
                : requireFinite(discountPeriods[index], `${index + 1}차년도 할인기간`);
            if (discountPeriod < 0) throw new RangeError("할인기간은 음수가 될 수 없습니다.");
            const presentFactor = 1 / (1 + discount / 100) ** discountPeriod;
            const presentValue = afterTaxRoyalty * presentFactor;
            return { revenue, royaltyIncome, tax, afterTaxRoyalty, discountPeriod, presentFactor, presentValue };
        });
        return {
            cashFlows,
            presentValueTotal: cashFlows.reduce((sum, row) => sum + row.presentValue, 0)
        };
    }

    function parsePioneeringTableText(text) {
        const source = String(text || "").replace(/,/g, "").replace(/\s+/g, " ");
        const numberAfter = patterns => {
            for (const pattern of patterns) {
                const match = source.match(pattern);
                if (match) {
                    const value = Number(match[1]);
                    if (Number.isFinite(value)) return value;
                }
            }
            return null;
        };
        return {
            annualCommercializationCost: numberAfter([
                /연간\s*사업화\s*소요(?:금액|자본)[^0-9-]*(-?\d+(?:\.\d+)?)/i,
                /사업화\s*투자금액[^0-9-]*(-?\d+(?:\.\d+)?)/i
            ]),
            industryAssetIncrease: numberAfter([
                /(?:최근\s*3개년\s*)?동업종\s*유[·\s]?무형\s*자산(?:증가액|증감)[^0-9-]*(-?\d+(?:\.\d+)?)/i,
                /평균\s*유[·\s]?무형\s*자산증감[^0-9-]*(-?\d+(?:\.\d+)?)/i
            ]),
            industryResearchDevelopment: numberAfter([
                /동업종\s*연구개발비[^0-9-]*(-?\d+(?:\.\d+)?)/i,
                /평균\s*연구개발비[^0-9-]*(-?\d+(?:\.\d+)?)/i
            ]),
            preparationYears: numberAfter([
                /사업화(?:준비)?기간\s*\(?년\)?[^0-9-]*(-?\d+(?:\.\d+)?)/i,
                /사업화\s*준비기간[^0-9-]*(-?\d+(?:\.\d+)?)/i
            ])
        };
    }

    function parseEcosResearchRatioText(text) {
        const source = String(text || "").trim();
        if (!source) throw new TypeError("ECOS 연구개발비율 파일이 비어 있습니다.");
        if (source.startsWith("{") || source.startsWith("[")) {
            const parsed = JSON.parse(source);
            const rows = Array.isArray(parsed) ? parsed : parsed?.rows;
            if (!Array.isArray(rows) || !rows.length) throw new TypeError("ECOS 업종별 자료를 찾지 못했습니다.");
            return { rows, source: parsed?.source || "사용자 업로드 ECOS 자료" };
        }

        const lines = source.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
        if (lines.length < 2) throw new TypeError("ECOS 파일의 머리글과 자료행이 필요합니다.");
        const delimiter = lines[0].includes("\t") ? "\t" : ",";
        const cells = line => line.split(delimiter).map(value => value.trim().replace(/^"|"$/g, ""));
        const headers = cells(lines[0]);
        const normalized = headers.map(value => value.replace(/\s+/g, "").toLowerCase());
        const findIndex = candidates => normalized.findIndex(value => candidates.some(candidate => value.includes(candidate)));
        const codeIndex = findIndex(["산업분류코드", "업종코드", "분류코드", "code"]);
        const nameIndex = findIndex(["산업명", "업종명", "분류명", "name"]);
        const yearIndex = findIndex(["연도", "year"]);
        const rateIndex = findIndex(["연구개발비대매출액", "연구개발비율", "비율", "rate"]);
        if (codeIndex < 0) throw new TypeError("ECOS 파일에서 산업분류코드 열을 찾지 못했습니다.");

        const byCode = new Map();
        const ensureRow = values => {
            const code = String(values[codeIndex] || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
            if (!code) return null;
            if (!byCode.has(code)) byCode.set(code, { code, name: values[nameIndex] || code, rates: {} });
            return byCode.get(code);
        };
        if (yearIndex >= 0 && rateIndex >= 0) {
            lines.slice(1).forEach(line => {
                const values = cells(line);
                const row = ensureRow(values);
                const year = Number(values[yearIndex]);
                const rate = Number(String(values[rateIndex] || "").replace(/%/g, ""));
                if (row && Number.isInteger(year) && Number.isFinite(rate)) row.rates[year] = rate;
            });
        } else {
            const yearColumns = headers.map((header, index) => ({ year: Number(String(header).match(/(?:19|20)\d{2}/)?.[0]), index })).filter(item => Number.isInteger(item.year));
            if (!yearColumns.length) throw new TypeError("ECOS 파일에서 연도별 비율 열을 찾지 못했습니다.");
            lines.slice(1).forEach(line => {
                const values = cells(line);
                const row = ensureRow(values);
                if (!row) return;
                yearColumns.forEach(({ year, index }) => {
                    const rate = Number(String(values[index] || "").replace(/%/g, ""));
                    if (Number.isFinite(rate)) row.rates[year] = rate;
                });
            });
        }
        const rows = [ ...byCode.values() ].filter(row => Object.keys(row.rates).length);
        if (!rows.length) throw new TypeError("ECOS 파일에서 유효한 연구개발비율을 찾지 못했습니다.");
        return { rows, source: "사용자 업로드 ECOS 자료" };
    }

    function migrateValuationState(saved) {
        const source = saved && typeof saved === "object" ? saved : {};
        return { ...source, valuationMethod: normalizeValuationMethod(source.valuationMethod) };
    }

    return {
        ROYALTY_METHOD_1,
        ROYALTY_METHOD_2,
        normalizeValuationMethod,
        toModel1Score,
        sumModel1Scores,
        lifeByRule, calculateEconomicLifeModel1,
        calculateAdjustmentCoefficient1,
        calculateTechnologyShare,
        calculatePioneeringRate,
        calculateEstimatedIndustryResearch,
        calculateCretopResearchAverage,
        calculateForecastCagr,
        recommendSalesGrowthScore,
        calculateRoyaltyRate1,
        calculateTax,
        prorateAnnualSales,
        calculatePeriodFractions,
        calculateCalendarPeriodCount,
        parseStarValueFinancialText,
        calculateDiscountedCashFlows,
        parsePioneeringTableText,
        parseEcosResearchRatioText,
        migrateValuationState
    };
});
