import type { ExpenseTransaction } from '../contexts/DataContext'

export function newestFirst(a: ExpenseTransaction, b: ExpenseTransaction) {
  return b.date.localeCompare(a.date) || Number(b.id) - Number(a.id)
}
