import type { ExpenseTransaction, FundAccount, RecurringTransaction } from '../contexts/DataContext'

export function compareMonth(rows: ExpenseTransaction[], month: string, today: string) {
  const [year, number] = month.split('-').map(Number)
  const previousEnd = new Date(Date.UTC(year, number - 1, 0))
  const previous = previousEnd.toISOString().slice(0, 7)
  const day = month === today.slice(0, 7) ? Number(today.slice(8)) : 31
  const totals = (period: string) => {
    let income = 0, spending = 0, count = 0
    const categories = new Map<string, number>()
    for (const row of rows) {
      if (!row.date.startsWith(period) || Number(row.date.slice(8)) > day) continue
      count++
      if (row.transactionType === 'income') income += row.amount
      else {
        spending += row.amount
        categories.set(row.category, (categories.get(row.category) ?? 0) + row.amount)
      }
    }
    return { income, spending, count, largest: [...categories].sort((a, b) => b[1] - a[1])[0] }
  }
  const current = totals(month)
  return {
    current, prior: totals(previous), previous, day,
    savings: current.income ? (current.income - current.spending) / current.income : null,
  }
}

export function forecast(accounts: FundAccount[], schedules: RecurringTransaction[], today: string) {
  const [year, month] = today.split('-').map(Number)
  const end = Date.UTC(year, month, 0)
  const now = Date.parse(today)
  const week = 7 * 86400000
  const balances = new Map(accounts.map(account => [account.source, account.balance]))
  const balance = accounts.reduce((sum, account) => sum + account.balance, 0)
  const events: { date: number, source: string, value: number }[] = []
  let income = 0, spending = 0, overdue = 0, lateIncome = 0
  for (const item of schedules) {
    if (!item.isActive) continue
    const due = Date.parse(item.nextDueDate)
    if (!Number.isFinite(due) || due > end) continue
    const isIncome = item.transactionType === 'income'
    const start = new Date(due)
    const months = (year - start.getUTCFullYear()) * 12 + month - start.getUTCMonth() - 1
    // For a monthly or annual schedule only one occurrence can fall in this month.
    const past = item.frequency === 'weekly' ? Math.max(0, Math.ceil((now - due) / week))
      : item.frequency === 'monthly' ? months : Math.ceil(months / 12)
    const first = item.frequency === 'weekly' ? due + past * week
      : item.frequency === 'yearly' && months % 12 !== 0 ? Infinity
      : Date.UTC(year, month - 1, Math.min(start.getUTCDate(), new Date(end).getUTCDate()))
    const missed = past + Number(first < now)
    if (isIncome) lateIncome += missed
    else if (missed) {
      overdue += missed
      spending += missed * item.amount
      events.push({ date: now, source: item.fundSource, value: -missed * item.amount })
    }
    for (let date = first; date >= now && date <= end; date += week) {
      if (isIncome) income += item.amount
      else spending += item.amount
      events.push({ date, source: item.fundSource, value: isIncome ? item.amount : -item.amount })
      if (item.frequency !== 'weekly') break
    }
  }
  const short = new Set<string>()
  for (const event of events.sort((a,b) => a.date - b.date || b.value - a.value)) {
    const next = (balances.get(event.source) ?? 0) + event.value
    balances.set(event.source, next)
    if (event.value < 0 && next < 0) short.add(event.source)
  }
  return { balance, income, spending, estimated: balance + income - spending, overdue, lateIncome, short }
}
