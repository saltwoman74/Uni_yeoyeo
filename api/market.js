// Vercel Serverless Function - Market Data Proxy
// Debugging version v6

let cachedData = null;
let cacheValidUntil = 0;

// 다음 KST 09:00 타임스탬프(ms) 반환
function nextKst9amMs() {
    const KST_OFFSET = 9 * 60 * 60 * 1000;
    const nowKst = new Date(Date.now() + KST_OFFSET);
    const target = new Date(nowKst);
    target.setUTCHours(9, 0, 0, 0);
    if (nowKst.getUTCHours() >= 9) {
        target.setUTCDate(target.getUTCDate() + 1);
    }
    return target.getTime() - KST_OFFSET;
}

export default async function handler(req, res) {
    try {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('X-Debug-Point', 'start');

        if (req.method === 'OPTIONS') return res.status(200).end();

        const now = Date.now();
        if (cachedData && now < cacheValidUntil) {
            res.setHeader('X-Data-Source', 'memory-cache-daily');
            res.setHeader('X-Cache-Valid-Until', new Date(cacheValidUntil).toISOString());
            return res.status(200).json(cachedData);
        }

        console.log("Fetching fresh data...");
        res.setHeader('X-Debug-Point', 'fetching');

        const [exchangeResult, koreanRateResult, usFedRateResult, stockResult, homeResult] = await Promise.allSettled([
            fetchExchangeRate(),
            fetchKoreanInterestRate(),
            fetchUSFedRate(),
            fetchStockData(),
            fetchHomeIndicators(),
        ]);

        res.setHeader('X-Debug-Point', 'results-collected');

        // 받아 오지 못한 값은 숫자를 지어 넣지 않는다. 공식 공개 자료(키 불필요) → 홈페이지(dudu10) 지표 → 빈 값(–) 순서.
        const EMPTY = { value: '–', change: '', type: 'up' };
        const home = homeResult.status === 'fulfilled' ? homeResult.value : {};
        const sources = {};
        const errors = [];
        const pick = (name, result, homeValue) => {
            if (result.status === 'fulfilled' && result.value) { const { src, ...v } = result.value; sources[name] = src || 'api'; return v; }
            if (result.status === 'rejected') errors.push(`${name}:${String(result.reason?.message || result.reason).slice(0, 60)}`);
            if (homeValue) { sources[name] = 'home'; return homeValue; }
            sources[name] = 'none'; return EMPTY;
        };

        const stockData = (stockResult.status === 'fulfilled' && stockResult.value) ? stockResult.value : null;
        const data = {
            exchangeRate: pick('fx', exchangeResult, home.fx),
            interestRate: pick('bok', koreanRateResult, home.bok),
            usFedRate: pick('fed', usFedRateResult, home.fed),
            kospi: stockData?.kospi || EMPTY,
            kosdaq: stockData?.kosdaq || EMPTY,
            sp500: stockData?.sp500 || EMPTY,
        };
        // 공식 자료를 못 받아 대신 채웠거나 빈 값이 있으면 오래 붙잡아 두지 않는다
        const missing = Object.values(data).some((v) => v.value === '–') || Object.values(sources).some((v) => v === 'home' || v === 'none');
        res.setHeader('X-Sources', Object.entries(sources).map(([k, v]) => `${k}=${v}`).join(','));
        if (errors.length) res.setHeader('X-Errors', errors.join(' | ').replace(/[^ -~]/g, '?'));

        cachedData = data;
        // 빠진 값이 있으면 10분 뒤 다시 받아 온다
        cacheValidUntil = missing ? now + 10 * 60 * 1000 : nextKst9amMs();

        res.setHeader('X-Data-Source', 'api-fresh-v6');
        return res.status(200).json(data);

    } catch (e) {
        console.error("GLOBAL CRASH:", e);
        return res.status(200).json({ error: e.message, debug: "Global Crash Catch" });
    }
}

// Yahoo Finance 공개 차트 API (키 불필요)
async function fetchYahooQuote(symbol) {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d`;
    const response = await fetchT(url, {
        headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; yeoyeo-market/1.0)',
            'Accept': 'application/json',
        },
    });
    if (!response.ok) throw new Error(`Yahoo HTTP ${response.status}`);
    const data = await response.json();
    const meta = data?.chart?.result?.[0]?.meta;
    if (!meta) throw new Error('Yahoo no meta');
    const price = Number(meta.regularMarketPrice);
    const prev = Number(meta.chartPreviousClose ?? meta.previousClose);
    if (!isFinite(price)) throw new Error('Yahoo invalid price');
    const diff = isFinite(prev) ? price - prev : 0;
    return { price, prev, diff };
}

async function fetchExchangeRate() {
    // Yahoo Finance USD/KRW (키 불필요, 24시간 최신값)
    const { price, diff } = await fetchYahooQuote('KRW=X');
    const rate = price.toLocaleString('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const change = `${diff >= 0 ? '+' : ''}${diff.toFixed(1)}원`;
    return { value: `${rate}원`, change, type: diff >= 0 ? 'up' : 'down' };
}

// 정해 둔 시간 안에 응답이 없으면 끊는다
const fetchT = (url, opt = {}, ms = 7000) => fetch(url, { ...opt, signal: AbortSignal.timeout(ms) });
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36' };

// 한국은행 누리집 「한국은행 기준금리 추이」 표 (키 불필요). 첫 줄이 현재 기준금리, 둘째 줄이 직전 값
async function fetchKoreanInterestRate() {
    const response = await fetchT('https://www.bok.or.kr/portal/singl/baseRate/list.do?dataSeCd=01&menuNo=200643', { headers: UA });
    if (!response.ok) throw new Error(`BOK HTTP ${response.status}`);
    const html = await response.text();
    const tbody = html.match(/<tbody[\s\S]*?<\/tbody>/);
    if (!tbody) throw new Error('BOK no table');
    const rows = [...tbody[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].slice(0, 2).map((r) =>
        [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()));
    const cur = rows[0] ? Number(rows[0][2]) : NaN;
    if (!(cur > 0 && cur < 20)) throw new Error('BOK invalid rate');
    const prev = rows[1] ? Number(rows[1][2]) : NaN;
    const md = String(rows[0][1] || '').match(/(\d+)\D+(\d+)/);   // 「11월 26일」 → 「11.26」
    const day = md ? `${Number(md[1])}.${Number(md[2])}` : '';
    let change = '', type = 'up';
    if (isFinite(prev) && prev !== cur) {
        const diff = cur - prev;
        change = `${diff > 0 ? '+' : ''}${diff.toFixed(2)}%p${day ? ` · ${day}` : ''}`;
        type = diff > 0 ? 'up' : 'down';
    }
    return { value: `${cur.toFixed(2)}%`, change, type, src: 'bok-site' };
}

// 뉴욕 연방준비은행 공개 자료의 연방기금금리 목표 범위 (키 불필요)
async function fetchUSFedRate() {
    const response = await fetchT('https://markets.newyorkfed.org/api/rates/unsecured/effr/last/1.json', { headers: UA });
    if (!response.ok) throw new Error(`NYFED HTTP ${response.status}`);
    const data = await response.json();
    const r = data?.refRates?.[0];
    const lo = Number(r?.targetRateFrom), hi = Number(r?.targetRateTo);
    if (!(hi > 0 && hi < 20 && lo >= 0 && lo <= hi)) throw new Error('NYFED invalid');
    return { value: `${lo.toFixed(2)}~${hi.toFixed(2)}%`, change: '', type: 'up', src: 'nyfed' };
}

async function fetchStockData() {
    // Yahoo Finance 공개 API - KOSPI/KOSDAQ/S&P500 (키 불필요)
    const symbols = { kospi: '^KS11', kosdaq: '^KQ11', sp500: '^GSPC' };
    const results = {};
    await Promise.allSettled(
        Object.entries(symbols).map(async ([name, symbol]) => {
            try {
                const { price, diff } = await fetchYahooQuote(symbol);
                const value = price.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                const change = `${diff >= 0 ? '+' : ''}${diff.toFixed(2)}`;
                results[name] = { value, change, type: diff >= 0 ? 'up' : 'down' };
            } catch (e) { console.warn(`Yahoo ${name} fail:`, e.message); }
        })
    );
    return Object.keys(results).length > 0 ? results : null;
}

// 여여부동산 홈페이지가 받아 둔 지표(한국은행 기준금리·미국 기준금리·환율). 공식 공개 자료를 못 받을 때 쓴다.
async function fetchHomeIndicators() {
    const response = await fetchT('https://dudu10.mycafe24.com/indicators.php');
    if (!response.ok) throw new Error(`HOME HTTP ${response.status}`);
    const d = await response.json();
    const out = {};
    const n = (x) => (x && isFinite(Number(x.value)) ? Number(x.value) : null);
    if (n(d.bok) !== null) out.bok = { value: `${n(d.bok).toFixed(2)}%`, change: '', type: 'up' };
    if (n(d.fed) !== null) out.fed = { value: `${n(d.fed).toFixed(2)}%`, change: '', type: 'up' };
    if (n(d.fx) !== null) out.fx = { value: `${n(d.fx).toLocaleString('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}원`, change: '', type: 'up' };
    return out;
}

function getRecentDates(days) {
    const dates = [];
    for (let i = 0; i < days; i++) {
        const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
        dates.push(d.toISOString().slice(0, 10).replace(/-/g, ''));
    }
    return dates;
}
