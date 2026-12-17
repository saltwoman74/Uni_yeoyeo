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
  { id: 'buy', label: '매수 총비용' },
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

// 옵션 입력: 밑줄형 입력칸 (쇼핑몰 옵션 입력 느낌)
const Option = ({ label, unit, value, onChange, hint }: { label: string; unit: string; value: string; onChange: (v: string) => void; hint?: string }) => (
  <label className="block">
    <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-500">{label}</span>
    <div className="mt-1.5 flex items-end gap-2 border-b-2 border-zinc-900 pb-1.5 transition-colors focus-within:border-[#D4AF37]">
      <input
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.,]/g, ''))}
        className="w-full bg-transparent text-2xl font-extrabold tracking-tight text-zinc-900 outline-none"
      />
      <span className="shrink-0 pb-0.5 text-sm font-semibold text-zinc-500">{unit}</span>
    </div>
    {hint && <span className="mt-1.5 block text-xs text-zinc-500">{hint}</span>}
  </label>
);

// 장바구니 한 줄 (d: 항목 설명)
const Line = ({ k, v, d }: { k: string; v: string; d?: string }) => (
  <div className="py-2.5 text-sm">
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-zinc-600">{k}</span>
      <span className="text-right font-semibold text-zinc-900">{v}</span>
    </div>
    {d && <p className="mt-0.5 text-xs leading-relaxed text-zinc-500">{d}</p>}
  </div>
);

// 장바구니 합계
const Total = ({ label, value }: { label: string; value: string }) => (
  <div className="mt-2 flex items-end justify-between gap-3 border-t-2 border-zinc-900 pt-4">
    <span className="text-sm font-bold text-zinc-900">{label}</span>
    <span className="text-right text-3xl font-extrabold tracking-tight text-[#0F172A] sm:text-4xl">{value}</span>
  </div>
);

const Note = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-5 border-t border-zinc-200 pt-4 text-xs leading-relaxed text-zinc-500">{children}</p>
);

// 선택 버튼 (사이즈·방식): 사각 옵션 칩
const Chip = ({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button
    type="button"
    onClick={onClick}
    className={`h-12 border text-sm font-bold transition-colors ${active ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-900'}`}
  >
    {children}
  </button>
);

export default function ToolsSection({ baseRate }: { baseRate?: string }) {
  const [tab, setTab] = useState<TabId>('buy');

  // 매수 총비용
  const [price, setPrice] = useState('95000');
  const [sizeIdx, setSizeIdx] = useState(2);
  const [interior, setInterior] = useState('0');
  const [extra, setExtra] = useState('0');
  const buy = useMemo(() => {
    const p = num(price);
    const rate = acquisitionRate(p);
    const tax = p * rate;
    const edu = tax * 0.1;                          // 지방교육세: 취득세율의 10분의 1
    const rural = SIZES[sizeIdx].over85 ? p * 0.002 : 0; // 농어촌특별세: 전용 85㎡ 초과만 0.2%
    const fee = saleFee(p);
    const inter = num(interior);                    // 인테리어 비용 (사용자 입력)
    const etc = num(extra);                         // 기타 비용 (사용자 입력)
    return {
      p, rate, tax, edu, rural, taxSum: tax + edu + rural, fee, inter, etc,
      total: tax + edu + rural + fee.fee + inter + etc,
    };
  }, [price, sizeIdx, interior, extra]);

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
    <section id="tools" className="bg-white py-10 sm:py-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        {/* 쇼핑몰 상단: 브랜드 라벨과 큰 제목 */}
        <div className="flex flex-col gap-2 border-b border-zinc-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-[#B8941F]">YEOYEO · CALCULATOR</p>
            <h2 className="mt-2 text-4xl font-black tracking-tight text-zinc-900 sm:text-5xl">매수 총비용</h2>
          </div>
          <p className="text-sm text-zinc-500">창원유니시티 · 사이즈(평형)를 고르면 세금과 중개보수가 바로 계산됩니다.</p>
        </div>

        {/* 카테고리 탭: 패션몰 카테고리 메뉴 */}
        <div className="mt-6 flex gap-6 overflow-x-auto border-b border-zinc-200" role="tablist" aria-label="계산기 종류">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`-mb-px shrink-0 border-b-2 pb-3 text-sm font-bold transition-colors ${tab === t.id ? 'border-zinc-900 text-zinc-900' : 'border-transparent text-zinc-400 hover:text-zinc-700'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="mt-8 grid gap-8 md:grid-cols-[1fr_400px]">
          {/* 왼쪽: 상품 화면과 옵션 */}
          <div className="space-y-7">
            {tab === 'buy' && (
              <>
                <div className="relative flex aspect-[16/10] flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#3B2F12] p-6 text-white sm:p-8">
                  <div className="flex items-start justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-[0.25em] text-[#E9C75A]">UNICITY</span>
                    <span className="border border-white/40 px-3 py-1 text-xs font-bold">{SIZES[sizeIdx].label}</span>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/60">매매 가격</p>
                    <p className="mt-1 text-3xl font-black tracking-tight sm:text-4xl">{buy.p ? fmtMan(buy.p) : '–'}</p>
                  </div>
                </div>

                <Option label="매매 가격" unit="만원" value={price} onChange={setPrice} hint={buy.p ? fmtMan(buy.p) : '예: 9억 5,000만원은 95000'} />

                <div>
                  <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-500">사이즈 (평형)</span>
                  <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
                    {SIZES.map((s, i) => (
                      <Chip key={s.label} active={sizeIdx === i} onClick={() => setSizeIdx(i)}>{s.label}</Chip>
                    ))}
                  </div>
                  <span className="mt-2 block text-xs text-zinc-500">
                    {SIZES[sizeIdx].over85 ? '전용 85㎡ 초과: 농어촌특별세 0.2%가 붙습니다.' : '전용 85㎡ 이하: 농어촌특별세가 없습니다.'}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <Option label="인테리어 비용" unit="만원" value={interior} onChange={setInterior} hint={num(interior) ? fmtMan(num(interior)) : '없으면 0 그대로 두세요'} />
                  <Option label="기타 비용" unit="만원" value={extra} onChange={setExtra} hint={num(extra) ? fmtMan(num(extra)) : '이사·청소·가전 등'} />
                </div>
                <div className="border border-zinc-200 bg-white p-5">
                  <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-zinc-500">TIP</p>
                  <ul className="mt-3 space-y-2 text-xs leading-relaxed text-zinc-600">
                    <li>• 취득세는 취득일부터 60일 안에 신고·납부합니다.</li>
                    <li>• 생애최초·출산 등 감면 대상이면 취득세가 줄어듭니다. 이 계산기는 감면을 넣지 않았으니 상담으로 확인하세요.</li>
                    <li>• 중개보수는 상한입니다. 실제 금액은 중개사와 정합니다.</li>
                    <li>• 인테리어는 계약 전에 업체 견적을 받아 넣으면 정확합니다.</li>
                    <li>• 등기 비용(법무사 보수, 인지세, 채권)은 계산에 들어 있지 않으니 따로 준비하세요.</li>
                  </ul>
                </div>
              </>
            )}

            {tab === 'loan' && (
              <>
                <Option label="대출 금액" unit="만원" value={loan} onChange={setLoan} hint={num(loan) ? fmtMan(num(loan)) : undefined} />
                <div className="grid grid-cols-2 gap-6">
                  <Option label="연 이자율" unit="%" value={loanRate} onChange={setLoanRate} />
                  <Option label="기간" unit="년" value={years} onChange={setYears} />
                </div>
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-500">상환 방식</span>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {([['equal', '원리금균등'], ['principal', '원금균등']] as const).map(([id, label]) => (
                      <Chip key={id} active={method === id} onClick={() => setMethod(id)}>{label}</Chip>
                    ))}
                  </div>
                </div>
              </>
            )}

            {tab === 'convert' && (
              <>
                <Option label="한국은행 기준금리" unit="%" value={bok} onChange={setBok} hint="기준금리가 자동으로 들어갑니다. 바뀌었으면 고쳐 넣으세요." />
                <Option label="월세로 돌릴 보증금" unit="만원" value={convDeposit} onChange={setConvDeposit} hint={num(convDeposit) ? fmtMan(num(convDeposit)) : undefined} />
              </>
            )}

            {tab === 'lease' && (
              <>
                <Option label="보증금" unit="만원" value={dep} onChange={setDep} hint={num(dep) ? fmtMan(num(dep)) : undefined} />
                <Option label="월세 (전세면 0)" unit="만원" value={mon} onChange={setMon} />
              </>
            )}
          </div>

          {/* 오른쪽: 장바구니 요약 */}
          <aside className="h-fit border border-zinc-900 p-6 sm:p-7 md:sticky md:top-24">
            <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-zinc-500">ORDER SUMMARY</p>

            {tab === 'buy' && (
              <>
                <div className="mt-4 divide-y divide-zinc-200">
                  <Line k={`취득세 (${pct(buy.rate)})`} v={fmtMan(buy.tax)} d="매매가에 세율을 곱한 금액입니다. 1주택 일반세율 기준입니다." />
                  <Line k="지방교육세" v={fmtMan(buy.edu)} d="취득세의 10%입니다." />
                  <Line k="농어촌특별세" v={buy.rural ? fmtMan(buy.rural) : '없음'} d="전용 85㎡ 초과 평형만 매매가의 0.2%가 붙습니다." />
                  <Line k="세금 합계" v={fmtMan(buy.taxSum)} />
                  <Line k={`중개보수 상한 (${pct(buy.fee.rate, 1)})`} v={fmtMan(buy.fee.fee)} d="매매가 구간별 상한요율을 곱한 금액입니다. 부가세 별도입니다." />
                  <Line k="인테리어 비용" v={buy.inter ? fmtMan(buy.inter) : '없음'} d="입력한 금액을 그대로 더합니다." />
                  <Line k="기타 비용" v={buy.etc ? fmtMan(buy.etc) : '없음'} d="이사·청소·가전 등 직접 적은 금액입니다." />
                </div>
                <Total label="총 매수 비용" value={fmtMan(buy.total)} />
                <Note>1주택 일반세율 기준입니다. 생애최초·출산 감면과 다주택 중과는 넣지 않았습니다. 중개보수는 상한이며 부가세는 별도입니다. 등기 비용(법무사 보수, 인지세, 채권 등)은 포함하지 않았습니다.</Note>
              </>
            )}

            {tab === 'loan' && (
              <>
                <div className="mt-4">
                  {pay ? (
                    <>
                      <div className="divide-y divide-zinc-200">
                        <Line k="이자 합계" v={fmtMan(pay.interest / 10000)} />
                        <Line k="갚는 횟수" v={`${pay.n}회`} />
                        <Line k="원금 + 이자" v={fmtMan(num(loan) + pay.interest / 10000)} />
                        {method === 'principal' && <Line k="마지막 달 갚는 돈" v={fmtWon(pay.last)} />}
                      </div>
                      <Total label={method === 'equal' ? '매달 갚는 돈' : '첫 달 갚는 돈'} value={fmtWon(pay.first)} />
                    </>
                  ) : <p className="text-sm text-zinc-500">대출 금액과 기간을 넣어 주세요.</p>}
                </div>
                <Note>이자율이 끝까지 같다고 보고 계산한 값입니다. 변동금리, 거치 기간, 중도상환수수료는 넣지 않았습니다. 실제 한도와 금리는 은행에서 확인하세요.</Note>
              </>
            )}

            {tab === 'convert' && (
              <>
                <div className="mt-4">
                  {conv ? (
                    <>
                      <div className="divide-y divide-zinc-200">
                        <Line k="법정 전환율 상한" v={`연 ${pct(conv.cap)}`} />
                      </div>
                      <Total label="월세 상한" value={`월 ${fmtWon(conv.monthly * 10000)}`} />
                    </>
                  ) : <p className="text-sm text-zinc-500">기준금리를 넣어 주세요.</p>}
                </div>
                <Note>보증금을 월세로 돌릴 때의 상한입니다. 연 10%와 「기준금리 + 2%」 중 낮은 쪽을 씁니다(주택임대차보호법 시행령 제9조). 계약 중에 전환할 때 적용되며, 새 계약의 월세는 당사자 합의로 정합니다.</Note>
              </>
            )}

            {tab === 'lease' && (
              <>
                <div className="mt-4 divide-y divide-zinc-200">
                  <Line k="거래금액 (환산)" v={fmtMan(lease.base)} />
                  <Line k="상한요율" v={pct(lease.rate, 1)} />
                </div>
                <Total label="중개보수 상한" value={fmtMan(lease.fee)} />
                <Note>월세는 「보증금 + 월세 × 100」으로 환산하고, 그 금액이 5,000만원 미만이면 「월세 × 70」으로 다시 계산합니다. 상한이며 부가세는 별도입니다.</Note>
              </>
            )}
          </aside>
        </div>

        <p className="mt-8 text-center text-xs text-zinc-500">
          계산 결과는 참고용입니다. 계약 전 세무사·법무사·은행과 여여부동산(010-5016-3331)에서 다시 확인하세요.
        </p>
      </div>
    </section>
  );
}
