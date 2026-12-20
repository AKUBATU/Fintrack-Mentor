import { useEffect, useMemo, useState } from 'react'
import { useData } from '../contexts/DataContext'
import { TrendingUp, TrendingDown, Wallet, PieChart, AlertCircle, CalendarDays, Sparkles, Plus, ArrowRight, CalendarClock } from 'lucide-react'
import {
  BarChart,
  Bar,
  PieChart as RechartsPie,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts'
import { formatCurrency } from '../utils/formatters'
import { Link } from 'react-router-dom'
import { useLanguage } from '../contexts/LanguageContext'
import { useAuth } from '../contexts/AuthContext'
import MonthlyWrap from '../components/MonthlyWrap'
import AnnualWrapped from '../components/AnnualWrapped'
import FinancialReportPreview from '../components/FinancialReportPreview'
import { downloadTransactionsCsv } from '../utils/exportTransactionsCsv'
import { useModalFocusTrap } from '../utils/useModalFocusTrap'
import FinancialPrivacyToggle from '../components/FinancialPrivacyToggle'
import FinancialInsights from '../components/FinancialInsights'
import { useFinancialPrivacy } from '../contexts/FinancialPrivacyContext'

const getLocalDateValue = () => {
  const today = new Date()
  const year = today.getFullYear()
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const isInBudgetPeriod = (dateValue: string, referenceDateValue: string, period: string) => {
  const date = new Date(`${dateValue}T00:00:00`)
  const referenceDate = new Date(`${referenceDateValue}T00:00:00`)
  if (period === 'daily') return dateValue === referenceDateValue
  if (period === 'weekly') {
    const weekStart = (value: Date) => {
      const start = new Date(value)
      start.setDate(value.getDate() - ((value.getDay() + 6) % 7))
      return start.getTime()
    }
    return weekStart(date) === weekStart(referenceDate)
  }
  if (period === 'yearly') return date.getFullYear() === referenceDate.getFullYear()
  return date.getMonth() === referenceDate.getMonth() && date.getFullYear() === referenceDate.getFullYear()
}

export default function Dashboard() {
  const { user } = useAuth()
  const { locale, t, pick } = useLanguage()
  const { hidden: financialValuesHidden, amount: privateAmount, percentage: privatePercentage } = useFinancialPrivacy()
  const { accountDataLoading, expenses, holdings, budgets, investmentAssets, userProfile, stockTransactions, dividends, fundAccounts, recurringTransactions } = useData()
  const portfolioLoading = accountDataLoading
  const currentMonth = getLocalDateValue().slice(0, 7)
  const currentDateValue = getLocalDateValue()
  const currentYear = Number(currentDateValue.slice(0, 4))
  const preferredWrappedYear = new Date().getMonth() === 0 ? currentYear - 1 : currentYear
  const [selectedMonth, setSelectedMonth] = useState(currentMonth)
  const [showMonthlyWrap, setShowMonthlyWrap] = useState(false)
  const [showPreviousReport, setShowPreviousReport] = useState(false)
  const [showAnnualWrapped, setShowAnnualWrapped] = useState(false)
  const [showAnnualReport, setShowAnnualReport] = useState(false)
  const [wrappedYear, setWrappedYear] = useState(preferredWrappedYear)
  const previousMonthDate = useMemo(() => {
    const date = new Date()
    date.setDate(1)
    date.setMonth(date.getMonth() - 1)
    return date
  }, [])
  const previousMonth = `${previousMonthDate.getFullYear()}-${String(previousMonthDate.getMonth() + 1).padStart(2, '0')}`
  const previousMonthEnd = `${previousMonth}-${String(new Date(previousMonthDate.getFullYear(), previousMonthDate.getMonth() + 1, 0).getDate()).padStart(2, '0')}`
  const previousMonthLabel = previousMonthDate.toLocaleDateString(locale, { month: 'long', year: 'numeric' })
  const previousMonthHasData = useMemo(() => expenses.some((item) => item.date.startsWith(previousMonth))
    || stockTransactions.some((item) => item.date.startsWith(previousMonth))
    || dividends.some((item) => item.paymentDate.startsWith(previousMonth)), [dividends, expenses, previousMonth, stockTransactions])
  const fundSourceLabels = useMemo(() => ({ all: pick('Semua saldo', 'All balances'), ...Object.fromEntries(fundAccounts.map((account) => [account.source, account.name])) }), [fundAccounts, pick])
  const wrappedYears = useMemo(() => {
    const counts = new Map<number, number>()
    const add = (value: string) => {
      const year = Number(value.slice(0, 4))
      if (Number.isFinite(year)) counts.set(year, (counts.get(year) || 0) + 1)
    }
    expenses.forEach((item) => add(item.date))
    stockTransactions.forEach((item) => add(item.date))
    dividends.forEach((item) => add(item.paymentDate))
    return Array.from(counts.entries()).filter(([, count]) => count >= 5).map(([year]) => year).sort((a, b) => b - a)
  }, [dividends, expenses, stockTransactions])
  const wrappedYearHasData = wrappedYears.includes(wrappedYear)
  const wrappedIsYearToDate = wrappedYear === currentYear
  const wrappedReportEnd = wrappedIsYearToDate ? currentDateValue : `${wrappedYear}-12-31`
  useModalFocusTrap(showMonthlyWrap || showPreviousReport || showAnnualWrapped || showAnnualReport, '.monthly-wrap-overlay, .financial-report-overlay')

  useEffect(() => {
    if (!wrappedYears.length || wrappedYears.includes(wrappedYear)) return
    setWrappedYear(wrappedYears.includes(preferredWrappedYear) ? preferredWrappedYear : wrappedYears[0])
  }, [preferredWrappedYear, wrappedYear, wrappedYears])

  useEffect(() => {
    if (accountDataLoading || !user || new Date().getMonth() !== 0 || !wrappedYears.includes(currentYear - 1)) return
    const autoYear = currentYear - 1
    const key = `fintrack-annual-wrapped-seen:${user.id}:${autoYear}:full`
    try {
      if (!localStorage.getItem(key)) {
        setWrappedYear(autoYear)
        setShowAnnualWrapped(true)
      }
    } catch {
      setWrappedYear(autoYear)
      setShowAnnualWrapped(true)
    }
  }, [accountDataLoading, currentYear, user, wrappedYears])

  useEffect(() => {
    if (accountDataLoading || !user || !previousMonthHasData || new Date().getMonth() === 0) return
    const key = `fintrack-monthly-wrap-seen:${user.id}:${previousMonth}`
    try { if (!localStorage.getItem(key)) setShowMonthlyWrap(true) } catch { setShowMonthlyWrap(true) }
  }, [accountDataLoading, previousMonth, previousMonthHasData, user])

  useEffect(() => {
    if (!showPreviousReport && !showAnnualReport) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setShowPreviousReport(false)
      setShowAnnualReport(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', closeOnEscape) }
  }, [showAnnualReport, showPreviousReport])

  const closeMonthlyWrap = () => {
    if (user) try { localStorage.setItem(`fintrack-monthly-wrap-seen:${user.id}:${previousMonth}`, '1') } catch { /* Continue without persistence. */ }
    setShowMonthlyWrap(false)
  }

  const openPreviousReport = () => {
    closeMonthlyWrap()
    setShowPreviousReport(true)
  }
  const closeAnnualWrapped = () => {
    if (user) try { localStorage.setItem(`fintrack-annual-wrapped-seen:${user.id}:${wrappedYear}:${wrappedIsYearToDate ? 'ytd' : 'full'}`, '1') } catch { /* Continue without persistence. */ }
    setShowAnnualWrapped(false)
  }

  const openAnnualReport = () => {
    closeAnnualWrapped()
    setShowAnnualReport(true)
  }
  const selectedMonthLabel = new Date(`${selectedMonth}-01T00:00:00`).toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric',
  })
  const monthlyExpenses = useMemo(
    () => (expenses ?? []).filter((expense) => expense.date.startsWith(selectedMonth)),
    [expenses, selectedMonth],
  )

  // Calculate metrics
  const metrics = useMemo(() => {
    const totalExpenses = monthlyExpenses
      .filter((e) => e.transactionType !== 'income')
      .reduce((sum, e) => sum + e.amount, 0)
    const totalIncome = monthlyExpenses
      .filter((e) => e.transactionType === 'income')
      .reduce((sum, e) => sum + e.amount, 0)
    const activeHoldings = (holdings ?? []).filter((holding) => Number(holding.marketValue) > 0)
    const activeInvestmentAssets = investmentAssets.filter((asset) => Number(asset.market_value) > 0)
    const stockPortfolioValue = activeHoldings.reduce((sum, h) => sum + (h.marketValue ?? 0), 0)
    const stockTotalCost = activeHoldings.reduce((sum, h) => sum + (h.costBasis ?? 0), 0)
    const otherPortfolioValue = activeInvestmentAssets.reduce((sum, asset) => sum + Number(asset.market_value || 0), 0)
    const otherTotalCost = activeInvestmentAssets.reduce((sum, asset) => sum + Number(asset.cost_basis || 0), 0)
    const portfolioValue = stockPortfolioValue + otherPortfolioValue
    const totalCost = stockTotalCost + otherTotalCost
    const unrealizedPL = portfolioValue - totalCost
    const unrealizedPLPercent = totalCost > 0 ? (unrealizedPL / totalCost) * 100 : 0

    // A monthly dashboard only compares spending with a monthly budget. Daily,
    // weekly, and yearly limits remain available in the detailed Finance page.
    const monthlyBudgets = (budgets ?? []).filter((budget) =>
      budget.period === 'monthly' && (budget.referenceDate || '').startsWith(selectedMonth)
    )
    const activeBudget = monthlyBudgets.find((budget) => budget.category === 'Keseluruhan') ?? monthlyBudgets[0]
    const budgetSpent = activeBudget
      ? monthlyExpenses
          .filter((expense) => expense.transactionType !== 'income'
            && (activeBudget.category === 'Keseluruhan' || expense.category === activeBudget.category)
            && (activeBudget.fundSource === 'all' || expense.fundSource === activeBudget.fundSource)
            && isInBudgetPeriod(expense.date, activeBudget.referenceDate, activeBudget.period))
          .reduce((sum, expense) => sum + expense.amount, 0)
      : 0
    const totalBudget = activeBudget?.amount ?? 0
    const budgetUsage = totalBudget > 0 ? (budgetSpent / totalBudget) * 100 : 0
    const budgetPeriodLabel = activeBudget ? selectedMonthLabel : ''

    return {
      totalExpenses,
      totalIncome,
      cashFlowBalance: totalIncome - totalExpenses,
      portfolioValue,
      unrealizedPL,
      unrealizedPLPercent,
      totalBudget,
      budgetSpent,
      budgetUsage,
      budgetPeriodLabel,
      budgetCategory: activeBudget?.category ?? '',
      budgetSource: activeBudget?.fundSource,
    }
  }, [monthlyExpenses, holdings, budgets, investmentAssets, selectedMonth, selectedMonthLabel])

  // Expense by category
  const expenseByCategory = useMemo(() => {
    const categoryMap = new Map<string, number>()
    monthlyExpenses.forEach((e) => {
      if (e.transactionType !== 'income') {
        categoryMap.set(e.category, (categoryMap.get(e.category) || 0) + e.amount)
      }
    })

    return Array.from(categoryMap.entries()).map(([name, value]) => ({
      name,
      value,
    }))
  }, [monthlyExpenses])

  // Weekly totals keep a full month readable without squeezing 28–31 bars.
  const expenseTrend = useMemo(() => {
    const weeks = Array.from({ length: 5 }, (_, index) => ({ date: `${pick('Minggu', 'Week')} ${index + 1}`, amount: 0 }))
    monthlyExpenses.forEach((expense) => {
      if (expense.transactionType === 'income') return
      const day = Number(expense.date.slice(8, 10))
      const weekIndex = Math.min(4, Math.floor((day - 1) / 7))
      weeks[weekIndex].amount += expense.amount
    })
    return weeks
  }, [monthlyExpenses, pick])

  const COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899']
  const activeHoldings = useMemo(() => (holdings ?? []).filter((holding) => Number(holding.marketValue) > 0), [holdings])
  const activeOtherAssets = useMemo(() => investmentAssets.filter((asset) => Number(asset.market_value) > 0), [investmentAssets])
  const activeAssetCount = activeHoldings.length + activeOtherAssets.length
  const upcomingRecurring = useMemo(() => {
    const today = new Date(`${currentDateValue}T00:00:00`).getTime()
    const sevenDays = 7 * 24 * 60 * 60 * 1000
    return recurringTransactions.filter((item) => {
      if (!item.isActive) return false
      const due = new Date(`${item.nextDueDate}T00:00:00`).getTime()
      return due - today <= sevenDays
    }).sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate))
  }, [currentDateValue, recurringTransactions])

  return (
    <div className="space-y-6">
      {!accountDataLoading && !userProfile.onboardingCompleted && (
        <section className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="font-semibold text-blue-900">{pick('Selamat datang di FinTrack', 'Welcome to FinTrack')}</p><p className="mt-1 text-sm text-blue-700">{pick('Atur preferensi dan sumber dana agar FinTrack sesuai dengan kebutuhan Anda.', 'Set your preferences and fund sources to tailor FinTrack to your needs.')}</p></div>
          <Link to="/settings" className="shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-center text-sm font-medium text-white hover:bg-blue-700">{pick('Mulai pengaturan', 'Start setup')}</Link>
        </section>
      )}
      {/* Header */}
      <div className="dashboard-header flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('dashboard.title')}</h1>
          <p className="text-gray-600">{t('dashboard.subtitle')}</p>
        </div>
        <div className="dashboard-header-actions">
          <div className="dashboard-period-controls flex items-center gap-2 min-w-0">
            <label className="dashboard-month-field relative min-w-0">
              <span className="sr-only">{pick('Pilih bulan laporan', 'Select report month')}</span>
              <CalendarDays className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
              <input type="month" value={selectedMonth} onChange={(event) => setSelectedMonth(event.target.value || currentMonth)} className="dashboard-month-input w-full min-w-0 pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500" />
            </label>
            {selectedMonth !== currentMonth && <button type="button" onClick={() => setSelectedMonth(currentMonth)} className="dashboard-current-month px-3 py-2 text-sm font-medium text-blue-600 bg-blue-50 rounded-lg hover:bg-blue-100">{pick('Bulan ini', 'This month')}</button>}
          </div>
          <Link to="/expenses" className="dashboard-secondary-action">{pick('Buka Keuangan', 'Open Finance')}</Link>
          <Link to="/expenses?add=1" className="dashboard-primary-action"><Plus className="h-4 w-4" />{pick('Tambah transaksi', 'Add transaction')}</Link>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="dashboard-metrics-grid">
        <div className="dashboard-metric dashboard-expense-card bg-white rounded-xl shadow-sm p-5 border border-gray-200">
          <div className="flex items-center justify-between mb-4">
            <div className="p-2 bg-red-100 rounded-lg">
              <Wallet className="w-6 h-6 text-red-600" />
            </div>
          </div>
          <p className="text-sm text-gray-600 mb-1">{pick('Total Pengeluaran', 'Total Expenses')}</p>
          <p className="text-2xl font-bold text-gray-900">{privateAmount(formatCurrency(metrics.totalExpenses))}</p>
          <div className="mt-2">
            <div className="flex items-center text-sm">
              <span className="text-gray-600">
                {metrics.totalBudget > 0
                  ? `${pick('Budget', 'Budget')} ${metrics.budgetCategory === 'Keseluruhan' ? '' : `${metrics.budgetCategory} `}${metrics.budgetPeriodLabel}: ${privateAmount(formatCurrency(metrics.totalBudget))}`
                  : pick(`Belum ada budget bulanan untuk ${selectedMonthLabel}`, `No monthly budget for ${selectedMonthLabel}`)}
              </span>
            </div>
            {metrics.totalBudget > 0 && <>
              <div className="w-full bg-gray-200 rounded-full h-2 mt-2">
                <div
                  className={`h-2 rounded-full ${metrics.budgetUsage > 90 ? 'bg-red-500' : 'bg-blue-500'}`}
                  style={{ width: financialValuesHidden ? '0%' : `${Math.min(metrics.budgetUsage, 100)}%` }}
                />
              </div>
              <p className="text-xs text-gray-500 mt-1">{pick('Terpakai', 'Used')} {privateAmount(formatCurrency(metrics.budgetSpent))} ({privatePercentage(`${metrics.budgetUsage.toFixed(1)}%`)})</p>
            </>}
          </div>
        </div>

        <div className="dashboard-metric dashboard-income-card bg-white rounded-xl shadow-sm p-5 border border-gray-200">
          <div className="p-2 bg-green-100 rounded-lg w-fit mb-4">
            <TrendingUp className="w-6 h-6 text-green-600" />
          </div>
          <p className="text-sm text-gray-600 mb-1">{pick('Total Pemasukan', 'Total Income')}</p>
          <p className="text-2xl font-bold text-green-600">{privateAmount(formatCurrency(metrics.totalIncome))}</p>
        </div>

        <div className="dashboard-metric dashboard-balance-card bg-white rounded-xl shadow-sm p-5 border border-gray-200">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div className={`p-2 rounded-lg ${metrics.cashFlowBalance >= 0 ? 'bg-green-100' : 'bg-red-100'}`}>
              <Wallet className={`w-6 h-6 ${metrics.cashFlowBalance >= 0 ? 'text-green-600' : 'text-red-600'}`} />
            </div>
            <FinancialPrivacyToggle />
          </div>
          <p className="text-sm text-gray-600 mb-1">{pick('Arus Kas Bersih', 'Net Cash Flow')}</p>
          <p className={`text-3xl font-bold ${metrics.cashFlowBalance >= 0 ? 'text-green-600' : 'text-red-600'}`}>{privateAmount(formatCurrency(metrics.cashFlowBalance))}</p>
          <p className="text-xs text-gray-500 mt-2">{pick(`Pemasukan dikurangi pengeluaran pada ${selectedMonthLabel}`, `Income minus expenses in ${selectedMonthLabel}`)}</p>
        </div>

        <div className="dashboard-metric dashboard-portfolio-card bg-white rounded-xl shadow-sm p-5 border border-gray-200">
          <div className="flex items-center justify-between mb-4">
            <div className="p-2 bg-blue-100 rounded-lg">
              <PieChart className="w-6 h-6 text-blue-600" />
            </div>
          </div>
          <p className="text-sm text-gray-600 mb-1">{pick('Nilai Portofolio', 'Portfolio Value')}</p>
          {portfolioLoading
            ? <div className="mt-2 h-8 w-40 animate-pulse rounded bg-gray-100" />
            : <p className="text-2xl font-bold text-gray-900">{privateAmount(formatCurrency(metrics.portfolioValue))}</p>}
          <p className="text-xs text-gray-500 mt-2">{activeAssetCount} {pick('instrumen aktif', 'active instruments')}</p>
        </div>

        <div className="dashboard-metric dashboard-profit-card bg-white rounded-xl shadow-sm p-5 border border-gray-200">
          <div className="flex items-center justify-between mb-4">
            <div className={`p-2 rounded-lg ${metrics.unrealizedPL >= 0 ? 'bg-green-100' : 'bg-red-100'}`}>
              {metrics.unrealizedPL >= 0 ? (
                <TrendingUp className="w-6 h-6 text-green-600" />
              ) : (
                <TrendingDown className="w-6 h-6 text-red-600" />
              )}
            </div>
          </div>
          <p className="text-sm text-gray-600 mb-1">Unrealized P/L</p>
          {portfolioLoading ? <div className="mt-2 space-y-2"><div className="h-8 w-40 animate-pulse rounded bg-gray-100" /><div className="h-4 w-16 animate-pulse rounded bg-gray-100" /></div> : <>
            <p className={`text-2xl font-bold ${metrics.unrealizedPL >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              {privateAmount(formatCurrency(metrics.unrealizedPL))}
            </p>
            <p className={`text-sm mt-1 ${metrics.unrealizedPL >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              {financialValuesHidden ? '' : metrics.unrealizedPLPercent > 0 ? '+' : ''}
              {privatePercentage(`${metrics.unrealizedPLPercent.toFixed(2)}%`)}
            </p>
          </>}
        </div>

      </div>

      <FinancialInsights month={selectedMonth} today={currentDateValue}
        budget={metrics.totalBudget > 0 ? {
          category: metrics.budgetCategory, source: fundSourceLabels[metrics.budgetSource],
          usage: metrics.budgetUsage,
        } : undefined} />

      {(previousMonthHasData || wrappedYearHasData) && <section className="dashboard-report-center">
        <div className="dashboard-report-center-heading"><div><p>{pick('Laporan & Wrapped', 'Reports & Wrapped')}</p><span>{pick('Tinjau kembali perjalanan finansial Anda.', 'Review your financial journey.')}</span></div></div>
        {previousMonthHasData && <div className="dashboard-monthly-wrap-prompt">
          <div className="dashboard-monthly-wrap-mark"><Sparkles className="h-5 w-5" /></div>
          <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-gray-900">{pick(`Monthly Wrap ${previousMonthLabel} sudah siap`, `Your ${previousMonthLabel} Monthly Wrap is ready`)}</p><p className="mt-0.5 text-sm text-gray-500">{pick('Lihat kembali pemasukan, pengeluaran, budget, dan aktivitas investasimu.', 'Look back at your income, expenses, budgets, and investment activity.')}</p></div>
          <button type="button" onClick={() => setShowMonthlyWrap(true)}>{pick('Lihat rangkuman', 'View wrap')}</button>
        </div>}
        {wrappedYearHasData && <div className="dashboard-annual-wrapped-prompt">
          <div className="dashboard-annual-wrapped-mark"><Sparkles className="h-5 w-5" /></div>
          <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-gray-900">FinTrack Wrapped {wrappedYear}</p><p className="mt-0.5 text-sm text-gray-500">{wrappedIsYearToDate ? pick('Lihat perjalanan finansialmu sejauh tahun ini.', 'See your financial journey so far this year.') : pick('Pemasukan, pengeluaran, budget, dan investasi dalam satu cerita.', 'Income, spending, budgets, and investments in one story.')}</p></div>
          <div className="dashboard-annual-wrapped-actions">
            {wrappedYears.length > 1 && <select value={wrappedYear} onChange={(event) => setWrappedYear(Number(event.target.value))} aria-label={pick('Pilih tahun Wrapped', 'Choose Wrapped year')}>{wrappedYears.map((year) => <option key={year} value={year}>{year}</option>)}</select>}
            <button type="button" onClick={() => setShowAnnualWrapped(true)}>{pick('Buka Wrapped', 'Open Wrapped')}</button>
          </div>
        </div>}
      </section>}

      {/* Budget Alert */}
      {metrics.totalBudget > 0 && metrics.budgetUsage > 80 && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4 flex items-start">
          <AlertCircle className="w-5 h-5 text-yellow-600 mr-3 mt-0.5" />
          <div>
            <p className="font-medium text-yellow-900">{pick('Budget hampir terpakai', 'Budget nearly used')}</p>
            <p className="text-sm text-yellow-700 mt-1">
              {pick(`Penggunaan budget ${metrics.budgetPeriodLabel} sudah melewati batas pengingat.`, `Your ${metrics.budgetPeriodLabel} budget has passed the reminder threshold.`)}
            </p>
          </div>
        </div>
      )}

      {upcomingRecurring.length > 0 && (
        <section className="dashboard-upcoming-recurring">
          <div className="dashboard-upcoming-recurring-icon"><CalendarClock className="h-5 w-5" /></div>
          <div className="min-w-0 flex-1"><p>{pick('Jadwal keuangan terdekat', 'Upcoming financial schedule')}</p><span>{upcomingRecurring.slice(0, 2).map((item) => item.name).join(' · ')}{upcomingRecurring.length > 2 ? ` +${upcomingRecurring.length - 2}` : ''}</span></div>
          <Link to="/expenses#recurring">{pick('Lihat jadwal', 'View schedule')}<ArrowRight className="h-4 w-4" /></Link>
        </section>
      )}

      {/* Charts Row */}
      <div className="dashboard-charts grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Expense Trend */}
        <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-200">
          <div className="mb-4"><h3 className="font-semibold text-gray-900">{pick('Tren pengeluaran', 'Expense Trend')}</h3><p className="text-xs text-gray-500 mt-0.5">{pick('Per minggu', 'Weekly')} · {selectedMonthLabel}</p></div>
          {accountDataLoading || financialValuesHidden || !expenseByCategory.length ? (
            <p className="text-sm text-gray-500">{accountDataLoading ? t('common.loading') : financialValuesHidden ? pick('Nominal disembunyikan', 'Amounts hidden') : pick('Belum ada data pengeluaran', 'No expense data yet')}</p>
          ) : <ResponsiveContainer width="100%" height={250}>
            <BarChart data={expenseTrend}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" />
              <YAxis />
              <Tooltip formatter={(value) => privateAmount(formatCurrency(Number(value)))} />
              <Bar dataKey="amount" fill="#3B82F6" />
            </BarChart>
          </ResponsiveContainer>}
        </div>

        {/* Expense by Category */}
        <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-200">
          <div className="mb-4"><h3 className="font-semibold text-gray-900">{pick('Komposisi pengeluaran', 'Expense Breakdown')}</h3><p className="text-xs text-gray-500 mt-0.5">{pick('Berdasarkan transaksi', 'Based on transactions in')} {selectedMonthLabel}</p></div>
          {accountDataLoading || financialValuesHidden ? <p className="text-sm text-gray-500">{accountDataLoading ? t('common.loading') : pick('Nominal disembunyikan', 'Amounts hidden')}</p> : expenseByCategory.length > 0 ? (
            <ResponsiveContainer width="100%" height={250}>
              <RechartsPie>
                <Pie
                  data={expenseByCategory}
                  cx="50%"
                  cy="50%"
                  outerRadius={80}
                  fill="#8884d8"
                  dataKey="value"
                >
                  {expenseByCategory.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(value) => privateAmount(formatCurrency(Number(value)))} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
              </RechartsPie>
            </ResponsiveContainer>
          ) : (
            <p className="text-sm text-gray-500">{pick('Belum ada data pengeluaran', 'No expense data yet')}</p>
          )}
        </div>
      </div>

      {/* Investment Summary */}
      <div className="dashboard-investment-summary bg-white rounded-xl shadow-sm p-6 border border-gray-200">
        <div className="dashboard-section-heading"><div><h3 className="font-semibold text-gray-900">{pick('Ringkasan investasi', 'Investment summary')}</h3><p className="text-xs text-gray-500 mt-0.5">{pick('Maksimal lima instrumen aktif', 'Up to five active instruments')}</p></div><Link to="/portfolio">{pick('Lihat portofolio', 'View portfolio')}<ArrowRight className="h-4 w-4" /></Link></div>
        <div className="space-y-3">
          {activeHoldings.slice(0, 5).map((holding) => (
            <div key={holding.ticker} className="dashboard-holding-row flex items-center justify-between gap-3 p-3 bg-gray-50 rounded-lg">
              <div className="min-w-0">
                <p className="font-medium text-gray-900">{holding.ticker}</p>
                <p className="text-sm text-gray-600">
                  {holding.totalLots} lot ({holding.totalShares} {pick('lembar', 'shares')})
                </p>
              </div>
              <div className="dashboard-holding-value text-right shrink-0">
                <p className="font-medium text-gray-900">{privateAmount(formatCurrency(holding.marketValue))}</p>
                <p className={`text-sm ${holding.unrealizedPL >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {financialValuesHidden ? '' : holding.unrealizedPL >= 0 ? '+' : ''}
                  {privateAmount(formatCurrency(holding.unrealizedPL))} ({privatePercentage(`${holding.unrealizedPLPercent.toFixed(2)}%`)})
                </p>
              </div>
            </div>
          ))}
          {activeOtherAssets.slice(0, Math.max(0, 5 - activeHoldings.length)).map((asset) => (
            <div key={`asset-${asset.id}`} className="dashboard-holding-row flex items-center justify-between gap-3 p-3 bg-gray-50 rounded-lg">
              <div className="min-w-0"><p className="font-medium text-gray-900">{asset.name}</p><p className="text-sm text-gray-600">{asset.symbol ? `${asset.symbol} · ` : ''}{asset.asset_type}</p></div>
              <div className="dashboard-holding-value text-right shrink-0"><p className="font-medium text-gray-900">{privateAmount(formatCurrency(asset.market_value))}</p><p className={`text-sm ${asset.unrealized_pl >= 0 ? 'text-green-600' : 'text-red-600'}`}>{financialValuesHidden ? '' : asset.unrealized_pl >= 0 ? '+' : ''}{privateAmount(formatCurrency(asset.unrealized_pl))} ({privatePercentage(`${Number(asset.unrealized_pl_percent || 0).toFixed(2)}%`)})</p></div>
            </div>
          ))}
          {portfolioLoading ? <p role="status">{t('common.loading')}</p> : activeAssetCount === 0 && <div className="dashboard-empty-state"><p>{pick('Belum ada instrumen investasi aktif.', 'No active investment instruments yet.')}</p><Link to="/portfolio">{pick('Tambahkan instrumen', 'Add an instrument')}</Link></div>}
        </div>
      </div>

      {showMonthlyWrap && <MonthlyWrap monthKey={previousMonth} userName={user?.name} expenses={expenses} budgets={budgets} stockTransactions={stockTransactions} dividends={dividends} onClose={closeMonthlyWrap} onOpenReport={openPreviousReport} />}
      {showPreviousReport && <FinancialReportPreview allTransactions={expenses} budgets={budgets} initialDate={previousMonthEnd} fundSourceLabels={fundSourceLabels} onClose={() => setShowPreviousReport(false)} onDownloadCsv={(transactions, periodKey) => downloadTransactionsCsv(transactions, periodKey, fundSourceLabels)} />}
      {showAnnualWrapped && <AnnualWrapped year={wrappedYear} isYearToDate={wrappedIsYearToDate} userName={user?.name} expenses={expenses} budgets={budgets} stockTransactions={stockTransactions} dividends={dividends} holdings={holdings} investmentAssets={investmentAssets} fundSourceLabels={fundSourceLabels} onClose={closeAnnualWrapped} onOpenReport={openAnnualReport} />}
      {showAnnualReport && <FinancialReportPreview allTransactions={expenses} budgets={budgets} initialDate={wrappedReportEnd} initialPeriod="yearly" fundSourceLabels={fundSourceLabels} onClose={() => setShowAnnualReport(false)} onDownloadCsv={(transactions, periodKey) => downloadTransactionsCsv(transactions, periodKey, fundSourceLabels)} />}
    </div>
  )
}
