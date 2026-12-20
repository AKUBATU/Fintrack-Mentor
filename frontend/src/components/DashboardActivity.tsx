import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Banknote, Bus, Coffee, ReceiptText, ShoppingBag, Utensils, Wallet } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useData } from '../contexts/DataContext'
import { useFinancialPrivacy } from '../contexts/FinancialPrivacyContext'
import { useLanguage } from '../contexts/LanguageContext'
import { formatCurrency, toLocalDateValue } from '../utils/formatters'
import { newestFirst } from '../utils/transactionOrder'

const icons = new Map<string, typeof Wallet>(Object.entries({
  Makan: Utensils, 'Makan & Minum': Utensils, Minum: Coffee, Transportasi: Bus,
  Belanja: ShoppingBag, Gaji: Banknote, 'Top Up': Wallet,
}))

export default function DashboardActivity({ today, month, monthLabel }: {
  today: string, month: string, monthLabel: string
}) {
  const { expenses, accountDataLoading, fundAccounts } = useData()
  const { hidden, amount } = useFinancialPrivacy()
  const { pick, locale, t } = useLanguage()
  const [daily, setDaily] = useState(month === today.slice(0, 7))
  const recent = useMemo(() => [...expenses].sort(newestFirst).slice(0, 5), [expenses])
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today + 'T12:00:00')
    date.setDate(date.getDate() + i - 6)
    return {
      key: toLocalDateValue(date),
      label: date.toLocaleDateString(locale, { weekday: 'short' }),
      date: date.toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
    }
  }), [today, locale])

  const trend = useMemo(() => {
    const buckets = daily ? days.map(day => ({ ...day, amount: 0 }))
      : Array.from({ length: 5 }, (_, i) => {
        const label = pick('Minggu', 'Week') + ' ' + (i + 1)
        return { key: label, label, date: label, amount: 0 }
      })
    for (const item of expenses) {
      if (item.transactionType === 'income') continue
      const index = daily ? days.findIndex(day => day.key === item.date)
        : item.date.startsWith(month) ? Math.floor((Number(item.date.slice(8, 10)) - 1) / 7) : -1
      if (buckets[index]) buckets[index].amount += item.amount
    }
    return buckets
  }, [daily, days, expenses, month, pick])
  const total = trend.reduce((sum, item) => sum + item.amount, 0)
  const peak = trend.reduce((highest, item) => item.amount > highest.amount ? item : highest)
  const compact = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 })

  return (
    <div className="dashboard-charts dashboard-activity grid grid-cols-1 lg:grid-cols-2 gap-6">
      <section className="bg-white rounded-xl shadow-sm p-6 border border-gray-200">
        <div className="dashboard-section-heading">
          <h3 className="font-semibold text-gray-900">{pick('Tren pengeluaran', 'Expense trend')}</h3>
          <div className="trend-switch" role="group" aria-label={pick('Periode grafik', 'Chart period')}>
            <button type="button" aria-pressed={daily} onClick={() => setDaily(true)}>{pick('7 hari', '7 days')}</button>
            <button type="button" aria-pressed={!daily} onClick={() => setDaily(false)}>{pick('Bulanan', 'Monthly')}</button>
          </div>
        </div>
        <p className="text-xs text-gray-500">{daily ? days[0].date + ' – ' + days[6].date : monthLabel}</p>
        {accountDataLoading || hidden || !total ? (
          <p className="text-sm text-gray-500 mt-4">{accountDataLoading ? t('common.loading') : hidden ? pick('Nominal disembunyikan', 'Amounts hidden') : pick('Belum ada pengeluaran pada periode ini', 'No expenses in this period')}</p>
        ) : <>
          <strong className="activity-total text-gray-900">{formatCurrency(total)}</strong>
          <p className="text-xs text-gray-500 mb-4">{pick('Tertinggi', 'Highest')} · {peak.label}{daily && ', ' + peak.date} · {formatCurrency(peak.amount)}</p>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={trend} accessibilityLayer margin={{ left: 0, right: 0 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 4" strokeOpacity={0.35} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} interval={0} fontSize={11}
                tickFormatter={(label: string) => daily ? label : label.replace(/.* /, pick('M', 'W'))} />
              <YAxis width={46} axisLine={false} tickLine={false} fontSize={11} tickFormatter={n => compact.format(n)} />
              <Tooltip cursor={{ fill: '#94a3b820' }} contentStyle={{ color: '#172033', borderRadius: 8 }}
                labelFormatter={(label, items) => daily ? items[0]?.payload.date : label}
                formatter={value => [formatCurrency(Number(value)), pick('Pengeluaran', 'Expense')]} />
              <Bar dataKey="amount" maxBarSize={36} radius={[5, 5, 0, 0]} isAnimationActive={false}>
                {trend.map(item => <Cell key={item.key} fill={item === peak ? '#2563eb' : '#83b5fa'} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </>}
      </section>
      <section className="bg-white rounded-xl shadow-sm p-6 border border-gray-200">
        <div className="dashboard-section-heading">
          <h3 className="font-semibold text-gray-900">{pick('Transaksi terbaru', 'Recent transactions')}</h3>
          <Link to="/expenses#finance-history">{pick('Lihat semua', 'View all')} <ArrowRight className="w-4 h-4" /></Link>
        </div>
        {accountDataLoading || !recent.length ? <p className="text-sm text-gray-500">{accountDataLoading ? t('common.loading') : pick('Belum ada transaksi', 'No transactions yet')}</p> :
          <ul>{recent.map(item => {
            const income = item.transactionType === 'income'
            const Icon = icons.get(item.category) || (income ? Banknote : ReceiptText)
            const source = fundAccounts.find(account => account.source === item.fundSource)?.name || item.fundSource
            const date = item.date === today ? pick('Hari ini', 'Today') : item.date === days[5].key ? pick('Kemarin', 'Yesterday')
              : new Date(item.date + 'T12:00:00').toLocaleDateString(locale, { day: 'numeric', month: 'short', year: item.date.slice(0,4) !== today.slice(0,4) ? 'numeric' : undefined })
            return <li key={item.id} className="recent-entry">
              <Icon className="text-blue-600 bg-blue-50" aria-hidden="true" />
              <div>
                <p className="font-medium text-gray-900">{item.merchant || item.category}</p>
                <p className="text-xs text-gray-500">{[item.merchant && item.category, date, source].filter(Boolean).join(' · ')}</p>
              </div>
              <strong className={income ? 'text-green-600' : 'text-red-600'}>
                <span className="sr-only">{income ? pick('Pemasukan', 'Income') : pick('Pengeluaran', 'Expense')}</span>
                {!hidden && (income ? '+' : '−')}{amount(formatCurrency(item.amount))}
              </strong>
            </li>
          })}</ul>}
      </section>
    </div>
  )
}
