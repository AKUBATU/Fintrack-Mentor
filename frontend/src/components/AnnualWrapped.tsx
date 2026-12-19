import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft, ArrowRight, BarChart3, CalendarDays, ChartPie, CircleDollarSign,
  CreditCard, Download, Landmark, ReceiptText, Share2, Sparkles, Target,
  TrendingDown, TrendingUp, X,
} from 'lucide-react';
import type {
  Budget, DashboardHolding, Dividend, ExpenseTransaction, InvestmentAsset, StockTransaction,
} from '../contexts/DataContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useFinancialPrivacy } from '../contexts/FinancialPrivacyContext';
import { formatCurrency } from '../utils/formatters';
import { createAnnualWrappedImage, downloadAnnualWrappedImage } from '../utils/annualWrappedShare';

interface AnnualWrappedProps {
  year: number;
  isYearToDate: boolean;
  userName?: string;
  expenses: ExpenseTransaction[];
  budgets: Budget[];
  stockTransactions: StockTransaction[];
  dividends: Dividend[];
  holdings: DashboardHolding[];
  investmentAssets: InvestmentAsset[];
  fundSourceLabels: Record<string, string>;
  onClose: () => void;
  onOpenReport: () => void;
}

interface WrappedSlide {
  key: string;
  eyebrow: string;
  title: string;
  icon: typeof Sparkles;
  content: ReactNode;
  tone: string;
}

const periodBounds = (budget: Budget) => {
  const reference = new Date(`${budget.referenceDate}T00:00:00`);
  const start = new Date(reference);
  const end = new Date(reference);
  if (budget.period === 'weekly') {
    start.setDate(reference.getDate() - ((reference.getDay() + 6) % 7));
    end.setTime(start.getTime());
    end.setDate(start.getDate() + 6);
  } else if (budget.period === 'monthly') {
    start.setDate(1);
    end.setMonth(reference.getMonth() + 1, 0);
  } else if (budget.period === 'yearly') {
    start.setMonth(0, 1);
    end.setMonth(11, 31);
  }
  const value = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return { start: value(start), end: value(end) };
};

export default function AnnualWrapped({
  year, isYearToDate, userName, expenses, budgets, stockTransactions, dividends,
  holdings, investmentAssets, fundSourceLabels, onClose, onOpenReport,
}: AnnualWrappedProps) {
  const { locale, pick } = useLanguage();
  const { hidden, amount: privateAmount, percentage: privatePercentage } = useFinancialPrivacy();
  const [active, setActive] = useState(0);
  const [shareState, setShareState] = useState<'idle' | 'working' | 'done' | 'error'>('idle');
  const touchStart = useRef<number | null>(null);
  const yearPrefix = `${year}-`;

  const data = useMemo(() => {
    const transactions = expenses.filter((item) => item.date.startsWith(yearPrefix));
    const outgoing = transactions.filter((item) => item.transactionType === 'expense');
    const incoming = transactions.filter((item) => item.transactionType === 'income');
    const income = incoming.reduce((sum, item) => sum + item.amount, 0);
    const spending = outgoing.reduce((sum, item) => sum + item.amount, 0);
    const group = (key: 'category' | 'merchant' | 'paymentMethod' | 'fundSource') => Array.from(outgoing.reduce((map, item) => {
      const raw = item[key]?.trim();
      const label = key === 'fundSource' ? fundSourceLabels[raw] || raw : raw;
      if (label) map.set(label, (map.get(label) || 0) + item.amount);
      return map;
    }, new Map<string, number>())).sort((a, b) => b[1] - a[1]);
    const months = Array.from({ length: 12 }, (_, index) => ({
      index,
      label: new Date(year, index, 1).toLocaleDateString(locale, { month: 'short' }),
      income: 0,
      spending: 0,
      count: 0,
    }));
    transactions.forEach((item) => {
      const month = Number(item.date.slice(5, 7)) - 1;
      if (month < 0 || month > 11) return;
      months[month].count += 1;
      if (item.transactionType === 'income') months[month].income += item.amount;
      else months[month].spending += item.amount;
    });
    const activeMonths = months.filter((item) => item.count > 0);
    const biggestExpenseMonth = [...activeMonths].sort((a, b) => b.spending - a.spending)[0];
    const bestCashFlowMonth = [...activeMonths].sort((a, b) => (b.income - b.spending) - (a.income - a.spending))[0];
    const relevantBudgets = budgets.filter((budget) => {
      const bounds = periodBounds(budget);
      return bounds.start <= `${year}-12-31` && bounds.end >= `${year}-01-01`;
    });
    const budgetResults = relevantBudgets.map((budget) => {
      const bounds = periodBounds(budget);
      const spent = outgoing.filter((item) => item.date >= bounds.start && item.date <= bounds.end
        && (budget.category === 'Keseluruhan' || item.category === budget.category)
        && (budget.fundSource === 'all' || item.fundSource === budget.fundSource))
        .reduce((sum, item) => sum + item.amount, 0);
      return { ...budget, spent, percentage: budget.amount > 0 ? (spent / budget.amount) * 100 : 0 };
    });
    const stockActivity = stockTransactions.filter((item) => item.date.startsWith(yearPrefix));
    const dividendActivity = dividends.filter((item) => item.paymentDate.startsWith(yearPrefix));
    const activeHoldings = holdings.filter((item) => Number(item.marketValue) > 0);
    const activeAssets = investmentAssets.filter((item) => Number(item.market_value) > 0);
    const portfolioValue = activeHoldings.reduce((sum, item) => sum + Number(item.marketValue || 0), 0)
      + activeAssets.reduce((sum, item) => sum + Number(item.market_value || 0), 0);
    const portfolioCost = activeHoldings.reduce((sum, item) => sum + Number(item.costBasis || 0), 0)
      + activeAssets.reduce((sum, item) => sum + Number(item.cost_basis || 0), 0);
    return {
      transactions, outgoing, income, spending, balance: income - spending,
      categories: group('category'), merchants: group('merchant'), methods: group('paymentMethod'), sources: group('fundSource'),
      largest: [...outgoing].sort((a, b) => b.amount - a.amount)[0], months, activeMonths,
      biggestExpenseMonth, bestCashFlowMonth, budgetResults, stockActivity, dividendActivity,
      portfolioValue, portfolioCost, portfolioPL: portfolioValue - portfolioCost,
      assetCount: activeHoldings.length + activeAssets.length,
    };
  }, [budgets, dividends, expenses, fundSourceLabels, holdings, investmentAssets, locale, stockTransactions, year, yearPrefix]);

  const slides = useMemo<WrappedSlide[]>(() => {
    const positiveCashFlow = data.balance >= 0;
    const result: WrappedSlide[] = [{
      key: 'intro', eyebrow: 'FINTRACK WRAPPED', title: pick(`Cerita finansialmu di ${year}`, `Your financial story in ${year}`), icon: Sparkles, tone: 'monthly-wrap-tone-blue',
      content: <div className="monthly-wrap-intro"><p>{pick(`Hai ${userName?.split(' ')[0] || 'Anda'}, ini rangkuman ${isYearToDate ? 'perjalananmu sejauh tahun ini' : 'perjalanan finansialmu selama setahun'}.`, `Hi ${userName?.split(' ')[0] || 'there'}, here is ${isYearToDate ? 'your journey so far this year' : 'your financial journey for the year'}.`)}</p><strong>{data.transactions.length}</strong><span>{pick(`transaksi dalam ${data.activeMonths.length} bulan aktif`, `transactions across ${data.activeMonths.length} active months`)}</span>{isYearToDate && <small className="annual-wrapped-note">{pick('Data sampai hari ini', 'Data through today')}</small>}</div>,
    }, {
      key: 'cashflow', eyebrow: pick('ARUS KAS TAHUNAN', 'ANNUAL CASH FLOW'), title: positiveCashFlow ? pick('Lebih banyak masuk daripada keluar', 'More came in than went out') : pick('Pengeluaran lebih besar dari pemasukan', 'Spending exceeded income'), icon: positiveCashFlow ? TrendingUp : TrendingDown, tone: positiveCashFlow ? 'monthly-wrap-tone-green' : 'monthly-wrap-tone-red',
      content: <div className="monthly-wrap-metrics"><div><span>{pick('Pemasukan', 'Income')}</span><strong className="text-green-600">{privateAmount(formatCurrency(data.income))}</strong></div><div><span>{pick('Pengeluaran', 'Expenses')}</span><strong className="text-red-600">{privateAmount(formatCurrency(data.spending))}</strong></div><div className="monthly-wrap-metric-wide"><span>{pick('Arus kas bersih', 'Net cash flow')}</span><strong className={positiveCashFlow ? 'text-green-600' : 'text-red-600'}>{privateAmount(`${positiveCashFlow ? '+' : ''}${formatCurrency(data.balance)}`)}</strong></div></div>,
    }];
    if (data.activeMonths.length) result.push({
      key: 'months', eyebrow: pick('12 BULAN DALAM SEKILAS', '12 MONTHS AT A GLANCE'), title: pick('Naik turunnya aktivitasmu', 'Your year, month by month'), icon: BarChart3, tone: 'monthly-wrap-tone-blue',
      content: <div className="annual-wrapped-months">{data.months.map((month) => { const max = Math.max(...data.months.map((item) => item.spending), 1); return <div key={month.index}><span style={{ height: `${Math.max(month.spending > 0 ? 8 : 2, (month.spending / max) * 100)}%` }} /><small>{month.label}</small></div>; })}</div>,
    });
    if (data.outgoing.length) result.push({
      key: 'spending', eyebrow: pick('POLA PENGELUARAN', 'SPENDING PATTERN'), title: pick('Ke mana uangmu paling banyak pergi?', 'Where did most of your money go?'), icon: ChartPie, tone: 'monthly-wrap-tone-amber',
      content: <div className="monthly-wrap-facts"><div><span>{pick('Kategori terbesar', 'Top category')}</span><strong>{data.categories[0]?.[0] || '-'}</strong><small>{privateAmount(formatCurrency(data.categories[0]?.[1] || 0))}</small></div><div><span>{pick('Merchant terbesar', 'Top merchant')}</span><strong>{data.merchants[0]?.[0] || '-'}</strong><small>{privateAmount(formatCurrency(data.merchants[0]?.[1] || 0))}</small></div><div><span>{pick('Transaksi terbesar', 'Largest transaction')}</span><strong>{data.largest?.merchant || data.largest?.category || '-'}</strong><small>{privateAmount(formatCurrency(data.largest?.amount || 0))}</small></div></div>,
    }, {
      key: 'habits', eyebrow: pick('KEBIASAAN TRANSAKSI', 'TRANSACTION HABITS'), title: pick('Cara kamu bertransaksi', 'How you moved your money'), icon: CreditCard, tone: 'monthly-wrap-tone-violet',
      content: <div className="monthly-wrap-facts"><div><span>{pick('Metode teratas', 'Top payment method')}</span><strong>{data.methods[0]?.[0] || '-'}</strong><small>{data.outgoing.filter((item) => item.paymentMethod === data.methods[0]?.[0]).length}×</small></div><div><span>{pick('Sumber saldo utama', 'Main fund source')}</span><strong>{data.sources[0]?.[0] || '-'}</strong><small>{privateAmount(formatCurrency(data.sources[0]?.[1] || 0))}</small></div><div><span>{pick('Rata-rata transaksi', 'Average transaction')}</span><strong>{pick('Pengeluaran', 'Expense')}</strong><small>{privateAmount(formatCurrency(data.outgoing.length ? data.spending / data.outgoing.length : 0))}</small></div></div>,
    });
    if (data.budgetResults.length) result.push({
      key: 'budget', eyebrow: 'BUDGET', title: pick('Seberapa konsisten budgetmu?', 'How consistent were your budgets?'), icon: Target, tone: 'monthly-wrap-tone-violet',
      content: <div className="monthly-wrap-budget"><strong>{data.budgetResults.filter((item) => item.percentage <= 100).length} / {data.budgetResults.length}</strong><p>{pick('periode budget berada di dalam batas', 'budget periods stayed within their limits')}</p><div>{data.budgetResults.slice(0, 3).map((item) => <span key={item.id}>{item.category}<b className={item.percentage > 100 ? 'text-red-600' : 'text-green-600'}>{privatePercentage(`${Math.round(item.percentage)}%`)}</b></span>)}</div></div>,
    });
    if (data.assetCount || data.stockActivity.length || data.dividendActivity.length) result.push({
      key: 'investing', eyebrow: pick('PERJALANAN INVESTASI', 'INVESTMENT JOURNEY'), title: pick('Investasimu dalam satu tampilan', 'Your investments in one view'), icon: CircleDollarSign, tone: 'monthly-wrap-tone-green',
      content: <><div className="monthly-wrap-metrics"><div><span>{pick('Aset aktif', 'Active assets')}</span><strong>{data.assetCount}</strong></div><div><span>{pick('Aktivitas beli/jual', 'Buy/sell activity')}</span><strong>{data.stockActivity.length}</strong></div><div className="monthly-wrap-metric-wide"><span>{pick('Nilai portofolio terkini', 'Current portfolio value')}</span><strong className={data.portfolioPL >= 0 ? 'text-green-600' : 'text-red-600'}>{privateAmount(formatCurrency(data.portfolioValue))}</strong></div></div><p className="annual-wrapped-footnote">{pick('Nilai portofolio adalah snapshot terkini, bukan nilai historis akhir tahun.', 'Portfolio value is the current snapshot, not a historical year-end value.')}</p></>,
    });
    if (data.dividendActivity.length) result.push({
      key: 'income', eyebrow: pick('INVESTMENT INCOME', 'INVESTMENT INCOME'), title: pick('Asetmu ikut menghasilkan', 'Your assets generated income'), icon: Landmark, tone: 'monthly-wrap-tone-green',
      content: <div className="monthly-wrap-intro"><strong>{privateAmount(formatCurrency(data.dividendActivity.reduce((sum, item) => sum + item.amount, 0)))}</strong><span>{pick(`dari ${data.dividendActivity.length} pembayaran dividen`, `from ${data.dividendActivity.length} dividend payments`)}</span></div>,
    });
    const conclusion = positiveCashFlow
      ? pick(`Arus kasmu positif${data.categories[0] ? `, dengan ${data.categories[0][0]} sebagai kategori pengeluaran terbesar` : ''}.`, `Your cash flow was positive${data.categories[0] ? `, with ${data.categories[0][0]} as your largest spending category` : ''}.`)
      : pick(`Arus kasmu negatif${data.categories[0] ? ` dan ${data.categories[0][0]} menjadi kategori pengeluaran terbesar` : ''}.`, `Your cash flow was negative${data.categories[0] ? ` and ${data.categories[0][0]} was your largest spending category` : ''}.`);
    result.push({
      key: 'conclusion', eyebrow: 'FINTRACK WRAPPED', title: pick(`Inilah cerita ${year} milikmu`, `This was your ${year}`), icon: ReceiptText, tone: positiveCashFlow ? 'monthly-wrap-tone-green' : 'monthly-wrap-tone-amber',
      content: <div className="annual-wrapped-share-preview"><div className="annual-wrapped-share-year">{year}</div><p>{conclusion}</p><div className="annual-wrapped-share-stats"><span><b>{data.transactions.length}</b>{pick('transaksi', 'transactions')}</span><span><b>{data.activeMonths.length}/12</b>{pick('bulan aktif', 'active months')}</span><span><b>{data.bestCashFlowMonth?.label || '-'}</b>{pick('bulan terbaik', 'best month')}</span></div><small>{pick('Slide ini siap dibagikan. Nominal mengikuti pengaturan privasi Anda.', 'This slide is ready to share. Amounts follow your privacy setting.')}</small></div>,
    });
    return result;
  }, [data, hidden, isYearToDate, onOpenReport, pick, privateAmount, privatePercentage, userName, year]);

  const buildShareImage = async (shouldShare: boolean) => {
    if (shareState === 'working') return;
    setShareState('working');
    const positiveCashFlow = data.balance >= 0;
    const summary = positiveCashFlow
      ? pick(`Arus kas tetap positif${data.categories[0] ? `, sementara ${data.categories[0][0]} menjadi pengeluaran terbesar` : ''}.`, `Cash flow stayed positive${data.categories[0] ? `, while ${data.categories[0][0]} was the largest spending category` : ''}.`)
      : pick(`Pengeluaran lebih besar dari pemasukan${data.categories[0] ? `, dengan ${data.categories[0][0]} sebagai kategori terbesar` : ''}.`, `Spending exceeded income${data.categories[0] ? `, with ${data.categories[0][0]} as the largest category` : ''}.`);
    try {
      const blob = await createAnnualWrappedImage({
        year,
        name: userName?.split(' ')[0] || pick('Perjalanan finansial Anda', 'Your financial journey'),
        locale,
        headline: pick(`Cerita finansial ${year}`, `Your ${year} financial story`),
        summary,
        transactionCount: data.transactions.length,
        activeMonths: data.activeMonths.length,
        netCashFlow: privateAmount(`${data.balance >= 0 ? '+' : ''}${formatCurrency(data.balance)}`),
        topCategory: data.categories[0]?.[0] || '-',
        bestMonth: data.bestCashFlowMonth?.label || '-',
        investmentHighlight: data.assetCount
          ? pick(`${data.assetCount} aset aktif tercatat di FinTrack`, `${data.assetCount} active assets tracked in FinTrack`)
          : undefined,
      });
      const file = new File([blob], `FinTrack-Wrapped-${year}.png`, { type: 'image/png' });
      const navigatorWithShare = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
      if (shouldShare && navigator.share && (!navigatorWithShare.canShare || navigatorWithShare.canShare({ files: [file] }))) {
        await navigator.share({ title: `FinTrack Wrapped ${year}`, files: [file] });
      } else {
        downloadAnnualWrappedImage(blob, year);
      }
      setShareState('done');
      window.setTimeout(() => setShareState('idle'), 1800);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') setShareState('idle');
      else setShareState('error');
    }
  };

  const go = (next: number) => setActive(Math.max(0, Math.min(slides.length - 1, next)));
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowLeft') go(active - 1);
      if (event.key === 'ArrowRight') active === slides.length - 1 ? onClose() : go(active + 1);
    };
    window.addEventListener('keydown', handleKey);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', handleKey); };
  }, [active, onClose, slides.length]);

  const slide = slides[active];
  const Icon = slide.icon;
  return <div className="monthly-wrap-overlay fixed inset-0 z-[70] flex items-end justify-center p-0 sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-labelledby="annual-wrapped-title">
    <section className={`monthly-wrap-modal annual-wrapped-modal annual-wrapped-slide-${slide.key} ${slide.tone}`} onTouchStart={(event) => { touchStart.current = event.touches[0].clientX; }} onTouchEnd={(event) => { if (touchStart.current === null) return; const delta = event.changedTouches[0].clientX - touchStart.current; if (Math.abs(delta) > 55) go(active + (delta < 0 ? 1 : -1)); touchStart.current = null; }}>
      <div className="monthly-wrap-progress" aria-label={`${active + 1} / ${slides.length}`}>{slides.map((item, index) => <span key={item.key} className={index <= active ? 'is-active' : ''} />)}</div>
      <button type="button" onClick={onClose} className="monthly-wrap-close" aria-label={pick('Tutup FinTrack Wrapped', 'Close FinTrack Wrapped')}><X className="h-5 w-5" /></button>
      <div className="monthly-wrap-body" key={slide.key}><div className="monthly-wrap-icon"><Icon className="h-6 w-6" /></div><p className="monthly-wrap-eyebrow">{slide.eyebrow}</p><h2 id="annual-wrapped-title">{slide.title}</h2>{slide.content}</div>
      {active === slides.length - 1 ? <footer className="annual-wrapped-final-actions"><button type="button" className="annual-wrapped-report-button" onClick={onOpenReport}><CalendarDays className="h-4 w-4" />{pick('Laporan', 'Report')}</button><button type="button" onClick={() => buildShareImage(false)} disabled={shareState === 'working'}><Download className="h-4 w-4" />{pick('Simpan', 'Save')}</button><button type="button" className="annual-wrapped-share-button" onClick={() => buildShareImage(true)} disabled={shareState === 'working'}><Share2 className="h-4 w-4" />{shareState === 'working' ? pick('Menyiapkan…', 'Preparing…') : shareState === 'done' ? pick('Siap', 'Ready') : pick('Bagikan', 'Share')}</button>{shareState === 'error' && <small>{pick('Gambar belum berhasil dibuat. Silakan coba kembali.', 'The image could not be created. Please try again.')}</small>}</footer> : <footer className="monthly-wrap-nav"><button type="button" onClick={() => go(active - 1)} disabled={active === 0}><ArrowLeft className="h-4 w-4" />{pick('Sebelumnya', 'Previous')}</button><span>{active + 1} / {slides.length}</span><button type="button" onClick={() => go(active + 1)}>{pick('Berikutnya', 'Next')}<ArrowRight className="h-4 w-4" /></button></footer>}
    </section>
  </div>;
}
