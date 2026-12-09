// API Service for fetching market data via serverless proxy
// 모든 외부 API 호출은 /api/market 서버리스 함수를 통해 수행 (CORS 우회 + API 키 보안)

// 받아 오지 못하면 숫자를 지어 보여 주지 않고 빈 값(–)으로 둔다
const EMPTY = { value: '–', change: '', type: 'up' };
const FALLBACK_DATA = { interestRate: EMPTY, exchangeRate: EMPTY, usFedRate: EMPTY, kospi: EMPTY, kosdaq: EMPTY, sp500: EMPTY };

// 모든 시장 데이터 한번에 가져오기
export async function fetchAllMarketData() {
    try {
        const response = await fetch('/api/market');
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.json();

        // 서버에서 받은 데이터를 검증하여 빈 값이 있으면 폴백 사용
        return {
            interestRate: data.interestRate || FALLBACK_DATA.interestRate,
            exchangeRate: data.exchangeRate || FALLBACK_DATA.exchangeRate,
            usFedRate: data.usFedRate || FALLBACK_DATA.usFedRate,
            kospi: data.kospi || FALLBACK_DATA.kospi,
            kosdaq: data.kosdaq || FALLBACK_DATA.kosdaq,
            sp500: data.sp500 || FALLBACK_DATA.sp500,
        };
    } catch (error) {
        console.error('Market data fetch error:', error);
        return FALLBACK_DATA;
    }
}
