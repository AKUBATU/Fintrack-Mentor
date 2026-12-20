export const API_BASE_URL =
  import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';

export interface InvestmentAssetResponse {
  id: number;
  name: string;
  symbol?: string | null;
  asset_type: string;
  quantity: number;
  average_price: number;
  current_price: number;
  currency: string;
  exchange_rate_to_idr: number;
  acquired_date?: string | null;
  notes?: string | null;
  cost_basis: number;
  market_value: number;
  unrealized_pl: number;
  unrealized_pl_percent: number;
}

interface AccountDataResponse {
  expenses: any[];
  budgets: any[];
  transactions: any[];
  dividends: any[];
  reports: any[];
  investment_assets: InvestmentAssetResponse[];
  stock_prices: Record<string, number>;
  preferences: ProfilePreferenceResponse;
  preferences_persisted: boolean;
  fund_accounts: FundAccountResponse[];
  fund_transfers: FundTransferResponse[];
  custom_categories: TransactionCategoryResponse[];
  custom_subcategories: TransactionSubcategoryResponse[];
  recurring_transactions: RecurringTransactionResponse[];
}

export interface ProfilePreferenceResponse {
  dca_strategy: string;
  dca_amount: number;
  dca_frequency: 'weekly' | 'biweekly' | 'monthly';
  focus_stocks: string[];
  compounding_dividends: boolean;
  bonus_week_rule: string;
  base_currency: 'IDR' | 'USD' | 'EUR';
  timezone: 'Asia/Jakarta' | 'Asia/Makassar' | 'Asia/Jayapura';
  onboarding_completed: boolean;
}

export interface FundAccountResponse {
  source: string;
  name: string;
  opening_balance: number;
  balance: number;
}

export interface FundTransferResponse {
  id: number;
  from_source: string;
  to_source: string;
  amount: number;
  date: string;
  notes: string;
}

export interface TransactionCategoryResponse {
  id: number;
  transaction_type: 'income' | 'expense';
  name: string;
}

export interface TransactionSubcategoryResponse {
  id: number;
  transaction_type: 'income' | 'expense';
  category: string;
  name: string;
}

export interface RecurringTransactionResponse {
  version: number;
  id: number;
  name: string;
  transaction_type: 'income' | 'expense';
  amount: number;
  category: string;
  subcategory?: string | null;
  payment_method: string;
  fund_source: string;
  merchant: string;
  notes: string;
  frequency: 'weekly' | 'monthly' | 'yearly';
  next_due_date: string;
  is_active: boolean;
}

function getToken() {
  return localStorage.getItem('access_token');
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE_URL}${path}`;
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };

  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  // default json
  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = headers['Content-Type'] || 'application/json';
  }

  let res: Response;
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 15000);
  try {
    res = await fetch(url, { ...options, headers, signal: options.signal ?? controller.signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('Server terlalu lama merespons. Silakan coba lagi.');
    }
    throw new Error(`Backend tidak dapat dihubungi di ${API_BASE_URL}. Pastikan server FastAPI sudah berjalan.`);
  } finally {
    window.clearTimeout(timeoutId);
  }

  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');

  let data: any = null;
  try {
    data = isJson ? await res.json() : await res.text();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const detail = data?.detail ?? data ?? 'Request failed';
    if (res.status === 401 && getToken()) {
      localStorage.removeItem('access_token');
      window.dispatchEvent(new Event('auth:unauthorized'));
    }
    if (Array.isArray(detail)) {
      const message = detail.map((item) => {
        const field = Array.isArray(item?.loc) ? item.loc[item.loc.length - 1] : null;
        return `${field ? `${field}: ` : ''}${item?.msg || 'Data tidak valid'}`;
      }).join(', ');
      throw new Error(message || 'Data tidak valid');
    }
    throw new Error(typeof detail === 'string' ? detail : JSON.stringify(detail));
  }

  return data as T;
}

/* =====================================================
   Normalizers (Frontend payload -> Backend schema)
   FastAPI/Pydantic sering pakai snake_case & required fields
===================================================== */

function normalizeExpensePayload(payload: any) {
  // BE biasanya butuh: date, amount, category, payment_method, merchant, notes, description
  const merchant = payload?.merchant ?? '';
  const notes = payload?.notes ?? '';

  return {
    date: payload.date,
    amount: payload.amount,
    transaction_type: payload.transactionType ?? payload.transaction_type ?? 'expense',
    category: payload.category,
    subcategory: payload.subcategory || null,
    payment_method: payload.paymentMethod ?? payload.payment_method ?? '',
    fund_source: payload.fundSource ?? payload.fund_source ?? 'bank',
    merchant,
    notes,
    predicted_category: payload.predictedCategory ?? payload.predicted_category,
    confidence: payload.confidence,
    model_used: payload.modelUsed ?? payload.model_used,
  };
}

function normalizeBudgetPayload(payload: any) {
  return {
    category: payload.category,
    amount: payload.amount,
    period: payload.period ?? 'monthly',
    fund_source: payload.fundSource ?? payload.fund_source ?? 'all',
    reference_date: payload.referenceDate ?? payload.reference_date,
  };
}

function normalizeDividendPayload(payload: any) {
  // BE sering require: ticker, amount, record_date, payment_date
  // FE kamu: recordDate/paymentDate (camelCase)
  const recordDate = payload.recordDate ?? payload.record_date;
  const paymentDate = payload.paymentDate ?? payload.payment_date;

  return {
    ticker: payload.ticker,
    amount: payload.amount,
    record_date: recordDate,
    payment_date: paymentDate,
  };
}

function normalizeReportPayload(payload: any) {
  // BE sering require: date, portfolio_value, notes, screenshot_url (optional)
  return {
    date: payload.date,
    portfolio_value: payload.portfolioValue ?? payload.portfolio_value,
    notes: payload.notes ?? '',
    screenshot_url: payload.screenshotUrl ?? payload.screenshot_url,
  };
}

export const api = {
  async accountData() {
    return request<AccountDataResponse>(`/api/account-data`);
  },
  async exportAccountData() {
    return request<Record<string, unknown>>(`/api/account-data/export`);
  },

  async register(name: string, email: string, password: string) {
    return request<{ id: number; email: string; name: string }>(`/api/auth/register`, {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
  },
  async verifyEmail(token: string) {
    return request<{ message: string }>(`/api/auth/verify-email`, { method: 'POST', body: JSON.stringify({ token }) });
  },
  async resendVerification(email: string) {
    return request<{ message: string }>(`/api/auth/resend-verification`, { method: 'POST', body: JSON.stringify({ email }) });
  },

  async login(email: string, password: string) {
    const form = new URLSearchParams();
    form.set('username', email);
    form.set('password', password);

    return request<{ user: { id: number; email: string; name: string }; access_token: string; token_type: string }>(
      `/api/auth/login`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      }
    );
  },

  async forgotPassword(email: string) {
    return request<{ message: string; reset_url?: string | null }>(`/api/auth/forgot-password`, {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async resetPassword(token: string, password: string) {
    return request<{ message: string }>(`/api/auth/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    });
  },

  async me() {
    return request<{ id: number; email: string; name: string }>(`/api/auth/me`);
  },
  async deleteAccount(password: string) {
    return request<{ ok: boolean }>(`/api/auth/account`, { method: 'DELETE', body: JSON.stringify({ password }) });
  },

  // Expenses
  async listExpenses() {
    return request<any[]>(`/api/expenses`);
  },
  async createExpense(payload: any) {
    const body = normalizeExpensePayload(payload);
    return request<any>(`/api/expenses`, { method: 'POST', body: JSON.stringify(body) });
  },
  async updateExpense(id: number, payload: any) {
    const body = normalizeExpensePayload(payload);
    return request<any>(`/api/expenses/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
  },
  async deleteExpense(id: number) {
    return request<{ ok: boolean }>(`/api/expenses/${id}`, { method: 'DELETE' });
  },
  async uploadReceipt(id: number, receipt: File) {
    const body = new FormData();
    body.append('receipt', receipt);
    return request<{ has_receipt: boolean }>(`/api/expenses/${id}/receipt`, {
      method: 'POST',
      body,
    });
  },
  async scanReceipt(receipts: File[]) {
    const body = new FormData();
    receipts.forEach((receipt) => body.append('receipts', receipt));
    return request<{
      merchant: string;
      date: string | null;
      amount: number | null;
      payment_method: string;
      category: string;
      notes: string;
      receipt_number: string;
      tax: number | null;
      discount: number | null;
      line_items: Array<{ name?: string; quantity?: number; unit_price?: number; total?: number }>;
      raw_text: string;
    }>(`/api/expenses/scan-receipt`, { method: 'POST', body });
  },
  async getReceiptBlob(id: number) {
    const token = getToken();
    const res = await fetch(`${API_BASE_URL}/api/expenses/${id}/receipt`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error('Foto struk tidak dapat dimuat');
    return res.blob();
  },

  // Budgets
  async listBudgets() {
    return request<any[]>(`/api/budgets`);
  },
  async createBudget(payload: any) {
    const body = normalizeBudgetPayload(payload);
    return request<any>(`/api/budgets`, { method: 'POST', body: JSON.stringify(body) });
  },
  async updateBudget(id: number, payload: any) {
    const body = normalizeBudgetPayload(payload);
    return request<any>(`/api/budgets/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
  },
  async deleteBudget(id: number) {
    return request<{ ok: boolean }>(`/api/budgets/${id}`, { method: 'DELETE' });
  },

  async updatePreferences(payload: ProfilePreferenceResponse) {
    return request<ProfilePreferenceResponse>(`/api/profile/preferences`, {
      method: 'PUT', body: JSON.stringify(payload),
    });
  },

  async listFundAccounts() {
    return request<FundAccountResponse[]>(`/api/fund-accounts`);
  },
  async updateFundAccount(source: string, payload: { name: string; opening_balance: number }) {
    return request<FundAccountResponse>(`/api/fund-accounts/${source}`, {
      method: 'PUT', body: JSON.stringify(payload),
    });
  },
  async createFundAccount(payload: { name: string; opening_balance: number }) {
    return request<FundAccountResponse>(`/api/fund-accounts`, { method: 'POST', body: JSON.stringify(payload) });
  },
  async deleteFundAccount(source: string) {
    return request<{ ok: boolean }>(`/api/fund-accounts/${encodeURIComponent(source)}`, { method: 'DELETE' });
  },
  async addFundTransfer(payload: Omit<FundTransferResponse, 'id'>) {
    return request<FundTransferResponse>(`/api/fund-accounts/transfers`, {
      method: 'POST', body: JSON.stringify(payload),
    });
  },
  async deleteFundTransfer(id: number) {
    return request<{ ok: boolean }>(`/api/fund-accounts/transfers/${id}`, { method: 'DELETE' });
  },
  async createTransactionCategory(payload: { transaction_type: 'income' | 'expense'; name: string }) {
    return request<TransactionCategoryResponse>(`/api/transaction-categories`, { method: 'POST', body: JSON.stringify(payload) });
  },
  async deleteTransactionCategory(id: number) {
    return request<{ ok: boolean }>(`/api/transaction-categories/${id}`, { method: 'DELETE' });
  },
  async createTransactionSubcategory(payload: { transaction_type: 'income' | 'expense'; category: string; name: string }) {
    return request<TransactionSubcategoryResponse>(`/api/transaction-subcategories`, { method: 'POST', body: JSON.stringify(payload) });
  },
  async deleteTransactionSubcategory(id: number) {
    return request<{ ok: boolean }>(`/api/transaction-subcategories/${id}`, { method: 'DELETE' });
  },
  async createRecurringTransaction(payload: Omit<RecurringTransactionResponse, 'id' | 'version'>) {
    return request<RecurringTransactionResponse>(`/api/recurring-transactions`, { method: 'POST', body: JSON.stringify(payload) });
  },
  async updateRecurringTransaction(id: number, payload: Partial<Omit<RecurringTransactionResponse, 'id'>>) {
    return request<RecurringTransactionResponse>(`/api/recurring-transactions/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
  },
  async deleteRecurringTransaction(id: number) {
    return request<{ ok: boolean }>(`/api/recurring-transactions/${id}`, { method: 'DELETE' });
  },
  async recordRecurringTransaction(id: number, date: string, version: number) {
    return request<{ transaction: any; recurring_transaction: RecurringTransactionResponse }>(`/api/recurring-transactions/${id}/record`, { method: 'POST', body: JSON.stringify({ date, version }) });
  },

  // Portfolio
  async listTransactions() {
    return request<any[]>(`/api/portfolio/transactions`);
  },
  async addTransaction(payload: any) {
    // transaksi kamu sudah cocok (ticker/type/shares/price/date)
    return request<any>(`/api/portfolio/transactions`, { method: 'POST', body: JSON.stringify(payload) });
  },
  async updateTransaction(id: number, payload: any) {
    return request<any>(`/api/portfolio/transactions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  async deleteTransaction(id: number) {
    return request<{ ok: boolean }>(`/api/portfolio/transactions/${id}`, { method: 'DELETE' });
  },
  async updateStockPrice(ticker: string, price: number) {
    return request<{ ticker: string; price: number }>(`/api/portfolio/prices/${encodeURIComponent(ticker)}`, {
      method: 'PUT',
      body: JSON.stringify({ price }),
    });
  },
  async listDividends() {
    return request<any[]>(`/api/portfolio/dividends`);
  },
  async addDividend(payload: any) {
    const body = normalizeDividendPayload(payload);
    return request<any>(`/api/portfolio/dividends`, { method: 'POST', body: JSON.stringify(body) });
  },
  async updateDividend(id: number, payload: any) {
    const body = normalizeDividendPayload(payload);
    return request<any>(`/api/portfolio/dividends/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
  },
  async deleteDividend(id: number) {
    return request<{ ok: boolean }>(`/api/portfolio/dividends/${id}`, { method: 'DELETE' });
  },
  async portfolioSummary() {
    return request<any>(`/api/portfolio/summary`);
  },

  // Generic investment assets
  async listInvestmentAssets() {
    return request<InvestmentAssetResponse[]>(`/api/investment-assets`);
  },
  async createInvestmentAsset(payload: any) {
    return request<InvestmentAssetResponse>(`/api/investment-assets`, { method: 'POST', body: JSON.stringify(payload) });
  },
  async updateInvestmentAsset(id: number, payload: any) {
    return request<InvestmentAssetResponse>(`/api/investment-assets/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
  },
  async deleteInvestmentAsset(id: number) {
    return request<{ ok: boolean }>(`/api/investment-assets/${id}`, { method: 'DELETE' });
  },
  async portfolioHealth() {
    return request<any>(`/api/investment-assets/health/summary`);
  },

  // Reports
  async listReports() {
    return request<any[]>(`/api/reports`);
  },
  async addReport(payload: any) {
    const body = normalizeReportPayload(payload);
    return request<any>(`/api/reports`, { method: 'POST', body: JSON.stringify(body) });
  },

  // ML
  async predictCategory(text: string, amount?: number) {
    return request<any>(`/api/ml/predict-category`, {
      method: 'POST',
      body: JSON.stringify({ text, amount }),
    });
  },
  async feedbackCategory(text: string, amount: number, category: string) {
    return request<any>(`/api/ml/feedback`, {
      method: 'POST',
      body: JSON.stringify({ text, amount, correct_category: category }),
    });
  },
  async anomalies() {
    return request<any[]>(`/api/ml/anomalies`);
  },

  // Chat
  async chat(message: string, locale: 'id' | 'en' = 'id') {
    return request<{ reply: string }>(`/api/chat`, {
      method: 'POST',
      body: JSON.stringify({ message, locale }),
    });
  },
  async chatHistory() {
    return request<Array<{ id: number; role: 'user' | 'assistant'; content: string; created_at: string }>>(`/api/chat/history`);
  },
};
