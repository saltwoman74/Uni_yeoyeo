import React, { useEffect, useMemo, useState } from 'react';

// 창원유니시티 거래 계산기 4종.
// 근거: 지방세법 제11조(주택 유상취득 세율), 공인중개사법 시행규칙 별표(주택 중개보수 상한요율),
//       주택임대차보호법 시행령 제9조(월차임 전환 시 산정률). 1주택 일반세율 기준이며 감면·중과는 넣지 않았다.

const EOK = 10000; // 1억 = 10,000만원

// 만원 단위 금액을 「9억 7,000만원」 꼴로
export function fmtMan(man: number): string {
  if (!isFinite(man)) return '–';
  const v = Math.round(man);
  const eok = Math.floor(v / EOK);
  const rest = v % EOK;
  if (eok && rest) return `${eok}억 ${rest.toLocaleString()}만원`;
  if (eok) return `${eok}억원`;
  return `${rest.toLocaleString()}만원`;
}
const fmtWon = (won: number) => `${Math.round(won).toLocaleString()}원`;
const num = (s: string) => {
  const n = parseFloat(String(s).replace(/,/g, ''));
  return isFinite(n) && n > 0 ? n : 0;
};

// 주택 유상취득 취득세율 (1주택 일반세율)
export function acquisitionRate(priceMan: number): number {
  if (priceMan <= 6 * EOK) return 0.01;
  if (priceMan > 9 * EOK) return 0.03;
  // (취득가액 × 2/3억원 − 3) × 1/100, 소수점 다섯째 자리에서 반올림
  return Math.round(((priceMan / EOK) * (2 / 3) - 3) / 100 * 10000) / 10000;
}

// 주택 매매 중개보수 상한 (만원). 부가세 별도
export function saleFee(priceMan: number): { rate: number; fee: number; cap?: number } {
  if (priceMan < 5000) return { rate: 0.006, fee: Math.min(priceMan * 0.006, 25), cap: 25 };
  if (priceMan < 2 * EOK) return { rate: 0.005, fee: Math.min(priceMan * 0.005, 80), cap: 80 };
  if (priceMan < 9 * EOK) return { rate: 0.004, fee: priceMan * 0.004 };
  if (priceMan < 12 * EOK) return { rate: 0.005, fee: priceMan * 0.005 };
  if (priceMan < 15 * EOK) return { rate: 0.006, fee: priceMan * 0.006 };
  return { rate: 0.007, fee: priceMan * 0.007 };
}

// 주택 임대차 중개보수 상한 (만원). 월세는 보증금 + 월세×100 (5천만원 미만이면 ×70)
export function leaseFee(depositMan: number, monthlyMan: number): { base: number; rate: number; fee: number; cap?: number } {
  let base = depositMan + monthlyMan * 100;
  if (monthlyMan > 0 && base < 5000) base = depositMan + monthlyMan * 70;
  if (base < 5000) return { base, rate: 0.005, fee: Math.min(base * 0.005, 20), cap: 20 };
  if (base < EOK) return { base, rate: 0.004, fee: Math.min(base * 0.004, 30), cap: 30 };
  if (base < 6 * EOK) return { base, rate: 0.003, fee: base * 0.003 };
  if (base < 12 * EOK) return { base, rate: 0.004, fee: base * 0.004 };
  if (base < 15 * EOK) return { base, rate: 0.005, fee: base * 0.005 };
  return { base, rate: 0.006, fee: base * 0.006 };
}

const pct = (r: number, d = 2) => `${(r * 100).toFixed(d).replace(/\.?0+$/, '')}%`;

const TABS = [
  { id: 'buy', label: '매수 비용' },
  { id: 'loan', label: '대출 상환' },
  { id: 'convert', label: '전월세 전환' },
  { id: 'lease', label: '임대 중개보수' },
] as const;
type TabId = typeof TABS[number]['id'];

// 유니시티 평형: 전용 85㎡ 초과 여부 (25·30·35평은 85㎡ 이하, 41평부터 초과)
const SIZES = [
  { label: '25평', over85: false }, { label: '30평', over85: false }, { label: '35평', over85: false },
  { label: '41평', over85: true }, { label: '48평', over85: true }, { label: '56평', over85: true },
];

const Field = ({ label, unit, value, onChange, hint }: { label: string; unit: string; value: string; onChange: (v: string) => void; hint?: string }) => (
  <label className="block">
    <span className="text-sm font-semibold text-zinc-700">{label}</span>
    <div className="mt-1 flex items-center rounded-lg border border-zinc-300 bg-white focus-within:border-[#0F172A] focus-within:ring-2 focus-within:ring-[#0F172A]/20">
      <input
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.,]/g, ''))}
        className="w-full bg-transparent px-3 py-2.5 text-base font-semibold text-zinc-900 outline-none"
      />
      <span className="shrink-0 pr-3 text-sm text-zinc-500">{unit}</span>
    </div>
    {hint && <span className="mt-1 block text-xs text-zinc-500">{hint}</span>}
  </label>
);

const Row = ({ k, v, strong }: { k: string; v: string; strong?: boolean }) => (
  <div className={`flex items-baseline justify-between gap-3 py-2 ${strong ? 'border-t-2 border-[#0F172A] mt-1 pt-3' : 'border-t border-zinc-200 first:border-t-0'}`}>
    <span className={`text-sm ${strong ? 'font-bold text-zinc-900' : 'text-zinc-600'}`}>{k}</span>
    <span className={`text-right ${strong ? 'text-xl font-extrabold text-[#0F172A]' : 'text-base font-semibold text-zinc-900'}`}>{v}</span>
  </div>
);

const Note = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-4 text-xs leading-relaxed text-zinc-500">{children}</p>
);

export default function ToolsSection({ baseRate }: { baseRate?: string }) {
  const [tab, setTab] = useState<TabId>('buy');

  // 매수 비용
  const [price, setPrice] = useState('95000');
  const [sizeIdx, setSizeIdx] = useState(2);
  const buy = useMemo(() => {
    const p = num(price);
    const rate = acquisitionRate(p);
    const tax = p * rate;
    const edu = tax * 0.1;                          // 지방교육세: 취득세율의 10분의 1
    const rural = SIZES[sizeIdx].over85 ? p * 0.002 : 0; // 농어촌특별세: 전용 85㎡ 초과만 0.2%
    const fee = saleFee(p);
    return { p, rate, tax, edu, rural, taxSum: tax + edu + rural, fee, total: tax + edu + rural + fee.fee };
  }, [price, sizeIdx]);

  // 대출 상환
  const [loan, setLoan] = useState('40000');
  const [loanRate, setLoanRate] = useState('4.5');
  const [years, setYears] = useState('30');
  const [method, setMethod] = useState<'equal' | 'principal'>('equal');
  const pay = useMemo(() => {
    const P = num(loan) * 10000, r = num(loanRate) / 100 / 12, n = Math.round(num(years) * 12);
    if (!P || !n) return null;
    if (method === 'equal') {
      const m = r ? (P * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1) : P / n;
      return { first: m, last: m, interest: m * n - P, n };
    }
    const base = P / n;
    return { first: base + P * r, last: base + base * r, interest: (P * r * (n + 1)) / 2, n };
  }, [loan, loanRate, years, method]);

  // 전월세 전환
  const [bok, setBok] = useState('');
  useEffect(() => {
    const m = baseRate && baseRate.match(/[\d.]+/);
    if (m && !bok) setBok(m[0]);
  }, [baseRate]);
  const [convDeposit, setConvDeposit] = useState('10000');
  const conv = useMemo(() => {
    const b = num(bok);
    if (!b) return null;
    const cap = Math.min(0.1, b / 100 + 0.02);    // 연 10%와 기준금리+2% 중 낮은 것
    return { cap, monthly: (num(convDeposit) * cap) / 12 };
  }, [bok, convDeposit]);

  // 임대 중개보수
  const [dep, setDep] = useState('57000');
  const [mon, setMon] = useState('0');
  const lease = useMemo(() => leaseFee(num(dep), num(mon)), [dep, mon]);

  return (
    <section id="tools" className="py-12 sm:py-16 bg-white">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <p className="text-center text-sm font-bold tracking-widest text-[#D4AF37]">UNICITY CALCULATOR</p>
        <h2 className="mt-2 text-center text-3xl font-bold tracking-tight text-black sm:text-4xl">창원유니시티 거래 계산기</h2>
        <p className="mt-3 text-center text-zinc-600">집을 사고 빌릴 때 드는 돈을 미리 계산해 보세요.</p>

        <div className="mt-8 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="계산기 종류">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`shrink-0 rounded-full px-5 py-2.5 text-sm font-bold transition-colors ${tab === t.id ? 'bg-[#0F172A] text-white' : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="mt-5 grid gap-5 rounded-2xl border border-zinc-200 bg-zinc-50 p-5 sm:p-7 md:grid-cols-2">
          {tab === 'buy' && (
            <>
              <div className="space-y-4">
                <Field label="매매 가격" unit="만원" value={price} onChange={setPrice} hint={buy.p ? fmtMan(buy.p) : '예: 9억 5,000만원은 95000'} />
                <div>
                  <span className="text-sm font-semibold text-zinc-700">평형</span>
                  <div className="mt-1 grid grid-cols-3 gap-2">
                    {SIZES.map((s, i) => (
                      <button key={s.label} onClick={() => setSizeIdx(i)}
                        className={`rounded-lg border px-2 py-2 text-sm font-semibold ${sizeIdx === i ? 'border-[#0F172A] bg-[#0F172A] text-white' : 'border-zinc-300 bg-white text-zinc-700'}`}>
                        {s.label}
                      </button>
                    ))}
                  </div>
                  <span className="mt-1 block text-xs text-zinc-500">
                    {SIZES[sizeIdx].over85 ? '전용 85㎡ 초과: 농어촌특별세 0.2%가 붙습니다.' : '전용 85㎡ 이하: 농어촌특별세가 없습니다.'}
                  </span>
                </div>
              </div>
              <div className="rounded-xl bg-white p-4 sm:p-5">
                <Row k={`취득세 (${pct(buy.rate)})`} v={fmtMan(buy.tax)} />
                <Row k="지방교육세" v={fmtMan(buy.edu)} />
                <Row k="농어촌특별세" v={buy.rural ? fmtMan(buy.rural) : '없음'} />
                <Row k="세금 합계" v={fmtMan(buy.taxSum)} />
                <Row k={`중개보수 상한 (${pct(buy.fee.rate, 1)})`} v={fmtMan(buy.fee.fee)} />
                <Row k="세금 + 중개보수" v={fmtMan(buy.total)} strong />
                <Note>1주택 일반세율 기준입니다. 생애최초·출산 감면과 다주택 중과는 넣지 않았습니다. 중개보수는 상한이며 부가세는 별도입니다. 등기 비용(법무사 보수, 인지세, 채권 등)은 포함하지 않았습니다.</Note>
              </div>
            </>
          )}

          {tab === 'loan' && (
            <>
              <div className="space-y-4">
                <Field label="대출 금액" unit="만원" value={loan} onChange={setLoan} hint={num(loan) ? fmtMan(num(loan)) : undefined} />
                <div className="grid grid-cols-2 gap-3">
                  <Field label="연 이자율" unit="%" value={loanRate} onChange={setLoanRate} />
                  <Field label="기간" unit="년" value={years} onChange={setYears} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {([['equal', '원리금균등'], ['principal', '원금균등']] as const).map(([id, label]) => (
                    <button key={id} onClick={() => setMethod(id)}
                      className={`rounded-lg border px-2 py-2 text-sm font-semibold ${method === id ? 'border-[#0F172A] bg-[#0F172A] text-white' : 'border-zinc-300 bg-white text-zinc-700'}`}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="rounded-xl bg-white p-4 sm:p-5">
                {pay ? (
                  <>
                    <Row k={method === 'equal' ? '매달 갚는 돈' : '첫 달 갚는 돈'} v={fmtWon(pay.first)} strong />
                    {method === 'principal' && <Row k="마지막 달 갚는 돈" v={fmtWon(pay.last)} />}
                    <Row k="갚는 횟수" v={`${pay.n}회`} />
                    <Row k="이자 합계" v={fmtMan(pay.interest / 10000)} />
                    <Row k="원금 + 이자" v={fmtMan(num(loan) + pay.interest / 10000)} />
                  </>
                ) : <p className="text-sm text-zinc-500">대출 금액과 기간을 넣어 주세요.</p>}
                <Note>이자율이 끝까지 같다고 보고 계산한 값입니다. 변동금리, 거치 기간, 중도상환수수료는 넣지 않았습니다. 실제 한도와 금리는 은행에서 확인하세요.</Note>
              </div>
            </>
          )}

          {tab === 'convert' && (
            <>
              <div className="space-y-4">
                <Field label="한국은행 기준금리" unit="%" value={bok} onChange={setBok} hint="시장동향의 기준금리가 자동으로 들어갑니다. 바뀌었으면 고쳐 넣으세요." />
                <Field label="월세로 돌릴 보증금" unit="만원" value={convDeposit} onChange={setConvDeposit} hint={num(convDeposit) ? fmtMan(num(convDeposit)) : undefined} />
              </div>
              <div className="rounded-xl bg-white p-4 sm:p-5">
                {conv ? (
                  <>
                    <Row k="법정 전환율 상한" v={`연 ${pct(conv.cap)}`} />
                    <Row k="월세 상한" v={`월 ${fmtWon(conv.monthly * 10000)}`} strong />
                  </>
                ) : <p className="text-sm text-zinc-500">기준금리를 넣어 주세요.</p>}
                <Note>보증금을 월세로 돌릴 때의 상한입니다. 연 10%와 「기준금리 + 2%」 중 낮은 쪽을 씁니다(주택임대차보호법 시행령 제9조). 계약 중에 전환할 때 적용되며, 새 계약의 월세는 당사자 합의로 정합니다.</Note>
              </div>
            </>
          )}

          {tab === 'lease' && (
            <>
              <div className="space-y-4">
                <Field label="보증금" unit="만원" value={dep} onChange={setDep} hint={num(dep) ? fmtMan(num(dep)) : undefined} />
                <Field label="월세 (전세면 0)" unit="만원" value={mon} onChange={setMon} />
              </div>
              <div className="rounded-xl bg-white p-4 sm:p-5">
                <Row k="거래금액 (환산)" v={fmtMan(lease.base)} />
                <Row k={`상한요율`} v={pct(lease.rate, 1)} />
                <Row k="중개보수 상한" v={fmtMan(lease.fee)} strong />
                <Note>월세는 「보증금 + 월세 × 100」으로 환산하고, 그 금액이 5,000만원 미만이면 「월세 × 70」으로 다시 계산합니다. 상한이며 부가세는 별도입니다.</Note>
              </div>
            </>
          )}
        </div>

        <p className="mt-4 text-center text-xs text-zinc-500">
          계산 결과는 참고용입니다. 계약 전 세무사·법무사·은행과 여여부동산(010-5016-3331)에서 다시 확인하세요.
        </p>
      </div>
    </section>
  );
}
