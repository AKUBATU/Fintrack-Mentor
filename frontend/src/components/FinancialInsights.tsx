import { Link } from 'react-router-dom'
import { useData } from '../contexts/DataContext'
import { useLanguage } from '../contexts/LanguageContext'
import { useFinancialPrivacy } from '../contexts/FinancialPrivacyContext'
import { compareMonth, forecast } from '../utils/financialInsights'
import { formatCurrency, toLocalDateValue } from '../utils/formatters'

export function BalanceForecast({ compact = false }: { compact?: boolean }) {
  const { recurringTransactions, fundAccounts, accountDataLoading } = useData()
  const { pick, locale } = useLanguage()
  const { hidden } = useFinancialPrivacy()
  const today = toLocalDateValue()
  const result = forecast(fundAccounts, recurringTransactions, today)
  const [year, month] = today.split('-').map(Number)
  const end = new Date(year, month, 0).toLocaleDateString(locale, { day: 'numeric', month: 'long' })
  if (accountDataLoading || !fundAccounts.length || hidden) return null
  if (compact && !recurringTransactions.length) return null
  return <section className="ft-forecast">
    <h3>{pick('Estimasi saldo', 'Estimated balance')} · {end}</h3>
    <strong>{formatCurrency(result.estimated)}</strong>
    <dl>
      <div><dt>{pick('Saldo semua sumber', 'All balances')}</dt><dd>{formatCurrency(result.balance)}</dd></div>
      <div><dt>{pick('Pemasukan terjadwal', 'Scheduled income')}</dt><dd>+{formatCurrency(result.income)}</dd></div>
      <div><dt>{pick('Tagihan', 'Bills')}</dt><dd>−{formatCurrency(result.spending)}</dd></div>
    </dl>
    {!!result.short.size && <p className="text-red-600">{pick('Saldo mungkin kurang saat jatuh tempo', 'Possible shortfall on a due date')} · {Array.from(result.short, source => fundAccounts.find(a => a.source === source)?.name ?? source).join(', ')}</p>}
    {result.spending > 0 && !result.short.size && <p>{pick('Saldo tiap sumber diperkirakan cukup saat tagihan jatuh tempo.', 'Each account is projected to cover its bills when due.')}</p>}
    <small>{pick('Berdasarkan jadwal aktif hingga akhir bulan. Belanja di luar jadwal belum dihitung.', 'Based on active schedules through month-end. Unscheduled spending is excluded.')}</small>
    {!!(result.overdue || result.lateIncome) && <small>{pick(`Termasuk ${result.overdue} tagihan lewat tempo. ${result.lateIncome} pemasukan terlambat dikecualikan.`, `Includes ${result.overdue} overdue bills. Excludes ${result.lateIncome} late income payments.`)}</small>}
    {!compact && <Link className="text-blue-600" to="/expenses#recurring">{pick('Kelola jadwal', 'Manage schedules')} →</Link>}
  </section>
}

export default function FinancialInsights({ month, today, budget }: {
  month: string
  today: string
  budget?: { category: string, source: string, usage: number }
}) {
  const { expenses, accountDataLoading } = useData()
  const { pick, locale, t } = useLanguage()
  const { hidden } = useFinancialPrivacy()
  if (hidden || month > today.slice(0, 7)) return null
  if (accountDataLoading) return <p role="status">{t('common.loading')}</p>
  const { current, prior, previous, day, savings } = compareMonth(expenses, month, today)
  const percent = (n: number) => n.toLocaleString(locale, {style:'percent', maximumFractionDigits:1})
  const label = (key: string) => new Date(key + '-01T00:00:00').toLocaleDateString(locale, {month:'short', year:'numeric'})
  const change = (value: number, before: number) => {
    if (!prior.count) return '—'
    const diff = value - before
    return (diff > 0 ? '+' : '') + (before ? percent(diff / before) : formatCurrency(diff))
  }
  return <div className="ft-insights bg-white rounded-xl border border-gray-200">
    <section>
      <h3>{pick('Kesehatan keuangan', 'Financial health')} · {label(month)}</h3>
      {!current.count ? <p>{pick('Belum ada transaksi pada periode ini.', 'No transactions in this period.')}</p> : <>
        <strong>{savings === null ? pick('Belum ada pemasukan', 'No income yet') : savings < 0
          ? pick(`Defisit ${formatCurrency(current.spending-current.income)}`, `Deficit of ${formatCurrency(current.spending-current.income)}`)
          : pick(`${percent(savings)} pemasukan tersisa`, `${percent(savings)} of income left`)}</strong>
        <small>{savings !== null && savings >= 0 ? pick('Arus kas bersih dibagi pemasukan.', 'Net cash flow divided by income.') : pick('Pengeluaran melebihi pemasukan.', 'Spending exceeds income.')}</small>
        <dl>
          <div><dt>{pick('Pemasukan', 'Income')}</dt><dd>{change(current.income, prior.income)}</dd></div>
          <div><dt>{pick('Pengeluaran', 'Spending')}</dt><dd>{change(current.spending, prior.spending)}</dd></div>
          {current.largest && <div><dt>{pick('Terbesar', 'Top expense')} · {current.largest[0]}</dt><dd>{formatCurrency(current.largest[1])}</dd></div>}
          {budget && <div><dt>Budget · {budget.category === 'Keseluruhan' ? pick('Keseluruhan','Overall') : budget.category} · {budget.source}</dt><dd>{percent(budget.usage / 100)} {pick('terpakai', 'used')}</dd></div>}
        </dl>
        <small>{prior.count ? pick('Perubahan dibanding ', 'Change vs. ') + label(previous) : pick('Belum ada data pembanding.', 'No comparison data.')}
          {day < 31 && pick(` · Hingga tanggal ${day} di kedua bulan`, ` · Through day ${day} of both months`)}</small>
      </>}
    </section>
    {month === today.slice(0, 7) && <BalanceForecast />}
  </div>
}
