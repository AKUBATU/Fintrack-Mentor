import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.base import Base
from app.core.db import get_db
from app.main import app
from app import models as _models  # noqa: F401 - register all tables in metadata
from app.services.receipt_service import _category
from app.core.config import settings


class ApiIntegrationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        cls.Session = sessionmaker(bind=cls.engine, autoflush=False, autocommit=False)
        Base.metadata.create_all(cls.engine)

        def override_db():
            db = cls.Session()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_db
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls):
        app.dependency_overrides.clear()
        Base.metadata.drop_all(cls.engine)
        cls.engine.dispose()

    def register_and_login(self, suffix: str):
        email = f"user-{suffix}@example.com"
        response = self.client.post(
            "/api/auth/register",
            json={"name": f"User {suffix}", "email": email, "password": "rahasia123"},
        )
        self.assertEqual(response.status_code, 200, response.text)
        response = self.client.post(
            "/api/auth/login",
            data={"username": email, "password": "rahasia123"},
        )
        self.assertEqual(response.status_code, 200, response.text)
        return {"Authorization": f"Bearer {response.json()['access_token']}"}

    def test_receipt_food_and_drink_categories_are_distinct(self):
        self.assertEqual(_category("Nasi ayam goreng"), "Makan")
        self.assertEqual(_category("Es kopi susu"), "Minum")
        self.assertEqual(_category("Nasi ayam dan es teh"), "Makan & Minum")

    def test_financial_data_persists_and_is_isolated_per_user(self):
        first = self.register_and_login("first")
        second = self.register_and_login("second")

        payloads = [
            ("/api/expenses", {
                "date": "2026-08-29", "amount": 25000, "category": "Makan",
                "payment_method": "QRIS", "fund_source": "cash",
                "merchant": "Warung", "notes": "Makan siang",
            }),
            ("/api/budgets", {
                "category": "Makan", "amount": 1000000, "period": "monthly",
                "fund_source": "bank",
                "reference_date": "2026-08-01",
            }),
            ("/api/portfolio/transactions", {
                "ticker": "bbri", "type": "BUY", "shares": 100,
                "price": 4500, "date": "2026-08-29",
            }),
            ("/api/portfolio/dividends", {
                "ticker": "BBRI", "amount": 15000,
                "record_date": "2026-08-20", "payment_date": "2026-08-29",
            }),
            ("/api/reports", {
                "date": "2026-08-29", "portfolio_value": 450000,
                "notes": "Daily close", "screenshot_url": None,
            }),
        ]

        created = {}
        for path, payload in payloads:
            response = self.client.post(path, json=payload, headers=first)
            self.assertEqual(response.status_code, 200, response.text)
            created[path] = response.json()

        list_paths = [
            "/api/expenses", "/api/budgets", "/api/portfolio/transactions",
            "/api/portfolio/dividends", "/api/reports",
        ]
        for path in list_paths:
            self.assertEqual(len(self.client.get(path, headers=first).json()), 1)
            self.assertEqual(self.client.get(path, headers=second).json(), [])

        account_data = self.client.get("/api/account-data", headers=first)
        self.assertEqual(account_data.status_code, 200, account_data.text)
        data = account_data.json()
        self.assertEqual(len(data["expenses"]), 1)
        self.assertEqual(len(data["budgets"]), 1)
        self.assertEqual(len(data["transactions"]), 1)
        self.assertEqual(len(data["dividends"]), 1)
        self.assertEqual(len(data["reports"]), 1)
        self.assertEqual(data["investment_assets"], [])
        self.assertEqual(data["stock_prices"], {})
        self.assertEqual({row["source"] for row in data["fund_accounts"]}, {"bank", "cash"})
        self.assertEqual(data["fund_transfers"], [])
        self.assertFalse(data["preferences_persisted"])
        second_account_data = self.client.get("/api/account-data", headers=second)
        self.assertEqual(second_account_data.status_code, 200, second_account_data.text)
        second_data = second_account_data.json()
        self.assertEqual(second_data["expenses"], [])
        self.assertEqual(second_data["budgets"], [])
        self.assertEqual(second_data["transactions"], [])
        self.assertEqual(second_data["dividends"], [])
        self.assertEqual(second_data["investment_assets"], [])
        self.assertEqual(account_data.json()["expenses"][0]["fund_source"], "cash")
        self.assertEqual(account_data.json()["budgets"][0]["fund_source"], "bank")

        previous_budget = self.client.post(
            "/api/budgets",
            json={
                "category": "Keseluruhan", "amount": 700000,
                "period": "daily", "reference_date": "2026-08-28",
            },
            headers=first,
        )
        current_budget = self.client.post(
            "/api/budgets",
            json={
                "category": "Keseluruhan", "amount": 700000,
                "period": "daily", "reference_date": "2026-08-29",
            },
            headers=first,
        )
        self.assertEqual(previous_budget.status_code, 200, previous_budget.text)
        self.assertEqual(current_budget.status_code, 200, current_budget.text)
        self.assertEqual(
            self.client.delete(f"/api/budgets/{current_budget.json()['id']}", headers=first).status_code,
            200,
        )
        remaining_budget_dates = {
            row["reference_date"] for row in self.client.get("/api/budgets", headers=first).json()
        }
        self.assertIn("2026-08-28", remaining_budget_dates)
        self.assertNotIn("2026-08-29", remaining_budget_dates)
        self.client.delete(f"/api/budgets/{previous_budget.json()['id']}", headers=first)

        income = self.client.post(
            "/api/expenses",
            json={
                "transaction_type": "income", "date": "2026-08-29",
                "amount": 5000000, "category": "Gaji", "payment_method": "Transfer Bank",
                "merchant": "Perusahaan", "notes": "Gaji bulanan",
            },
            headers=first,
        )
        self.assertEqual(income.status_code, 200, income.text)
        financial_rows = self.client.get("/api/expenses", headers=first).json()
        self.assertEqual({row["transaction_type"] for row in financial_rows}, {"income", "expense"})

        summary = self.client.get("/api/portfolio/summary", headers=first)
        self.assertEqual(summary.status_code, 200, summary.text)
        self.assertEqual(summary.json()["holdings"][0]["ticker"], "BBRI")

        saved_price = self.client.put(
            "/api/portfolio/prices/BBRI", json={"price": 4750}, headers=first,
        )
        self.assertEqual(saved_price.status_code, 200, saved_price.text)
        self.assertEqual(saved_price.json(), {"ticker": "BBRI", "price": 4750.0})
        self.assertEqual(
            self.client.get("/api/account-data", headers=first).json()["stock_prices"],
            {"BBRI": 4750.0},
        )
        self.assertEqual(
            self.client.get("/api/account-data", headers=second).json()["stock_prices"],
            {},
        )

        transaction_id = created["/api/portfolio/transactions"]["id"]
        edited_transaction = self.client.patch(
            f"/api/portfolio/transactions/{transaction_id}",
            json={"ticker": "bbca", "shares": 200, "price": 9000},
            headers=first,
        )
        self.assertEqual(edited_transaction.status_code, 200, edited_transaction.text)
        self.assertEqual(edited_transaction.json()["ticker"], "BBCA")
        self.assertEqual(edited_transaction.json()["shares"], 200)
        self.assertEqual(
            self.client.patch(
                f"/api/portfolio/transactions/{transaction_id}",
                json={"price": 1},
                headers=second,
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.delete(
                f"/api/portfolio/transactions/{transaction_id}",
                headers=second,
            ).status_code,
            404,
        )
        deleted_transaction = self.client.delete(
            f"/api/portfolio/transactions/{transaction_id}",
            headers=first,
        )
        self.assertEqual(deleted_transaction.status_code, 200, deleted_transaction.text)
        self.assertEqual(
            self.client.get("/api/portfolio/transactions", headers=first).json(),
            [],
        )

        expense_id = created["/api/expenses"]["id"]
        receipt = self.client.post(
            f"/api/expenses/{expense_id}/receipt",
            files={"receipt": ("receipt.png", b"\x89PNG\r\n\x1a\nreceipt-test", "image/png")},
            headers=first,
        )
        self.assertEqual(receipt.status_code, 200, receipt.text)
        self.assertEqual(
            self.client.get(f"/api/expenses/{expense_id}/receipt", headers=first).status_code,
            200,
        )
        self.assertEqual(
            self.client.get(f"/api/expenses/{expense_id}/receipt", headers=second).status_code,
            404,
        )

        updated = self.client.patch(
            f"/api/expenses/{expense_id}",
            json={"amount": 30000, "notes": "Updated"},
            headers=first,
        )
        self.assertEqual(updated.status_code, 200, updated.text)
        self.assertEqual(updated.json()["amount"], 30000)
        deleted = self.client.delete(f"/api/expenses/{expense_id}", headers=first)
        self.assertEqual(deleted.status_code, 200, deleted.text)
        remaining = self.client.get("/api/expenses", headers=first).json()
        self.assertEqual(len(remaining), 1)
        self.assertEqual(remaining[0]["transaction_type"], "income")

        chat = self.client.post("/api/chat", json={"message": "Ringkas data saya"}, headers=first)
        self.assertEqual(chat.status_code, 200, chat.text)
        self.assertTrue(chat.json()["reply"])
        chat_history = self.client.get("/api/chat/history", headers=first)
        self.assertEqual(chat_history.status_code, 200, chat_history.text)
        self.assertEqual([item["role"] for item in chat_history.json()], ["user", "assistant"])
        self.assertEqual(chat_history.json()[0]["content"], "Ringkas data saya")
        self.assertEqual(self.client.get("/api/chat/history", headers=second).json(), [])

    def test_profile_preferences_and_fund_accounts_persist_per_user(self):
        first = self.register_and_login("phase5-first")
        second = self.register_and_login("phase5-second")

        preference = {
            "dca_strategy": "Income dan growth",
            "dca_amount": 750000,
            "dca_frequency": "biweekly",
            "focus_stocks": ["BBCA", "TLKM"],
            "compounding_dividends": False,
            "bonus_week_rule": "Bonus masuk RDPU",
        }
        saved = self.client.put("/api/profile/preferences", json=preference, headers=first)
        self.assertEqual(saved.status_code, 200, saved.text)
        for key, value in preference.items():
            self.assertEqual(saved.json()[key], value)
            self.assertEqual(self.client.get("/api/profile/preferences", headers=first).json()[key], value)
        self.assertNotEqual(self.client.get("/api/profile/preferences", headers=second).json()["dca_strategy"], preference["dca_strategy"])
        self.assertTrue(self.client.get("/api/account-data", headers=first).json()["preferences_persisted"])

        account = self.client.put(
            "/api/fund-accounts/bank",
            json={"name": "Mandiri Utama", "opening_balance": 1000000},
            headers=first,
        )
        self.assertEqual(account.status_code, 200, account.text)
        self.assertEqual(account.json()["balance"], 1000000)

        transfer = self.client.post(
            "/api/fund-accounts/transfers",
            json={
                "from_source": "bank", "to_source": "cash", "amount": 200000,
                "date": "2026-09-08", "notes": "Tarik tunai",
            },
            headers=first,
        )
        self.assertEqual(transfer.status_code, 200, transfer.text)
        balances = {row["source"]: row["balance"] for row in self.client.get("/api/fund-accounts", headers=first).json()}
        self.assertEqual(balances, {"bank": 800000, "cash": 200000})
        second_balances = {row["source"]: row["balance"] for row in self.client.get("/api/fund-accounts", headers=second).json()}
        self.assertEqual(second_balances, {"bank": 0, "cash": 0})
        self.assertEqual(self.client.get("/api/fund-accounts/transfers", headers=second).json(), [])
        self.assertEqual(
            self.client.delete(f"/api/fund-accounts/transfers/{transfer.json()['id']}", headers=second).status_code,
            404,
        )
        self.assertEqual(
            self.client.delete(f"/api/fund-accounts/transfers/{transfer.json()['id']}", headers=first).status_code,
            200,
        )

        custom_account = self.client.post(
            "/api/fund-accounts", json={"name": "Dompet Digital", "opening_balance": 150000}, headers=first,
        )
        self.assertEqual(custom_account.status_code, 200, custom_account.text)
        self.assertEqual(custom_account.json()["balance"], 150000)
        self.assertNotIn(custom_account.json()["source"], {row["source"] for row in self.client.get("/api/fund-accounts", headers=second).json()})
        self.assertEqual(self.client.delete(f"/api/fund-accounts/{custom_account.json()['source']}", headers=first).status_code, 200)

        category = self.client.post(
            "/api/transaction-categories", json={"transaction_type": "expense", "name": "Peliharaan"}, headers=first,
        )
        self.assertEqual(category.status_code, 200, category.text)
        self.assertEqual(self.client.get("/api/transaction-categories", headers=second).json(), [])
        self.assertEqual(len(self.client.get("/api/transaction-categories", headers=first).json()), 1)
        self.assertEqual(self.client.delete(f"/api/transaction-categories/{category.json()['id']}", headers=first).status_code, 200)

    def test_protected_data_requires_login(self):
        response = self.client.get("/api/expenses")
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.headers.get("x-content-type-options"), "nosniff")
        self.assertEqual(response.headers.get("x-frame-options"), "DENY")
        self.assertTrue(response.headers.get("x-request-id"))

        feedback = self.client.post(
            "/api/ml/feedback",
            json={"text": "kopi", "amount": 20000, "correct_category": "Makan"},
        )
        self.assertEqual(feedback.status_code, 401)

    def test_receipt_scan_requires_login_and_returns_structured_data(self):
        receipt_file = [
            ("receipts", ("receipt.png", b"\x89PNG\r\n\x1a\nreceipt-test", "image/png"))
        ]
        self.assertEqual(
            self.client.post("/api/expenses/scan-receipt", files=receipt_file).status_code,
            401,
        )

        headers = self.register_and_login("receipt-scan")
        extracted = {
            "merchant": "Toko Contoh",
            "date": "2026-08-29",
            "amount": 42500,
            "payment_method": "E-Wallet",
            "category": "Makan",
            "notes": "Nasi dan minuman",
            "receipt_number": "INV-123",
            "tax": 3500,
            "discount": 0,
            "line_items": [{"name": "Nasi", "quantity": 1, "total": 39000}],
            "raw_text": "TOKO CONTOH TOTAL 42.500 QRIS",
        }
        with patch("app.api.expenses.scan_receipts", return_value=extracted):
            response = self.client.post(
                "/api/expenses/scan-receipt",
                files=receipt_file,
                headers=headers,
            )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["merchant"], "Toko Contoh")
        self.assertEqual(response.json()["amount"], 42500)

    def test_generic_investment_assets_and_health_are_user_isolated(self):
        first = self.register_and_login("assets-first")
        second = self.register_and_login("assets-second")
        payload = {
            "name": "Bitcoin", "symbol": "BTC", "asset_type": "crypto",
            "quantity": 0.1, "average_price": 80000, "current_price": 100000,
            "currency": "IDR (Rupiah)", "exchange_rate_to_idr": 16000,
            "acquired_date": "2026-01-10", "notes": "Cold wallet",
        }
        created = self.client.post("/api/investment-assets", json=payload, headers=first)
        self.assertEqual(created.status_code, 200, created.text)
        asset_id = created.json()["id"]
        self.assertEqual(created.json()["currency"], "IDR")
        self.assertEqual(created.json()["market_value"], 160000000)
        self.assertEqual(self.client.get("/api/investment-assets", headers=second).json(), [])

        rdpu = self.client.post("/api/investment-assets", json={
            "name": "RDPU Likuid", "symbol": "RDPU", "asset_type": "money_market_fund",
            "quantity": 1000, "average_price": 1500, "current_price": 1600,
            "currency": "IDR", "exchange_rate_to_idr": 1,
        }, headers=second)
        self.assertEqual(rdpu.status_code, 200, rdpu.text)
        self.assertEqual(rdpu.json()["market_value"], 1600000)

        health = self.client.get("/api/investment-assets/health/summary", headers=first)
        self.assertEqual(health.status_code, 200, health.text)
        self.assertGreater(health.json()["total_value"], 0)
        self.assertIn(health.json()["status"], {"Sehat", "Cukup sehat", "Perlu perhatian", "Berisiko tinggi"})

        updated = self.client.patch(
            f"/api/investment-assets/{asset_id}", json={"current_price": 110000}, headers=first,
        )
        self.assertEqual(updated.status_code, 200, updated.text)
        self.assertEqual(
            self.client.delete(f"/api/investment-assets/{asset_id}", headers=second).status_code,
            404,
        )
        self.assertEqual(
            self.client.delete(f"/api/investment-assets/{asset_id}", headers=first).status_code,
            200,
        )

    def test_ml_prediction_falls_back_without_artifacts(self):
        headers = self.register_and_login("ml-prediction")
        response = self.client.post(
            "/api/ml/predict-category",
            json={"text": "kopi susu", "amount": 20000},
            headers=headers,
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["model_used"], "heuristic")

    def test_invalid_financial_sources_and_stock_oversells_are_rejected(self):
        headers = self.register_and_login("integrity")
        expense = self.client.post("/api/expenses", json={
            "date": "2026-09-14", "amount": 10000, "category": "Makan",
            "payment_method": "Cash", "fund_source": "unknown",
        }, headers=headers)
        self.assertEqual(expense.status_code, 422, expense.text)

        buy = self.client.post("/api/portfolio/transactions", json={
            "ticker": "BBCA", "type": "BUY", "shares": 100,
            "price": 8000, "date": "2026-09-01",
        }, headers=headers)
        self.assertEqual(buy.status_code, 200, buy.text)
        oversell = self.client.post("/api/portfolio/transactions", json={
            "ticker": "BBCA", "type": "SELL", "shares": 200,
            "price": 9000, "date": "2026-09-02",
        }, headers=headers)
        self.assertEqual(oversell.status_code, 422, oversell.text)

    def test_public_registration_is_immediately_active_when_smtp_is_enabled(self):
        email = "verify-flow@example.com"
        previous_host = settings.SMTP_HOST
        settings.SMTP_HOST = "smtp.example.com"
        try:
            with patch("app.api.auth.send_email_verification") as sender:
                registered = self.client.post("/api/auth/register", json={
                    "name": "Verify Flow", "email": email.upper(), "password": "rahasia123",
                })
                self.assertEqual(registered.status_code, 200, registered.text)
                sender.assert_not_called()
            login = self.client.post("/api/auth/login", data={"username": email.upper(), "password": "rahasia123"})
            self.assertEqual(login.status_code, 200, login.text)
        finally:
            settings.SMTP_HOST = previous_host

    def test_login_rate_limit_is_enforced(self):
        for _ in range(10):
            response = self.client.post(
                "/api/auth/login",
                data={"username": "rate-limit-check@example.com", "password": "wrong-password"},
            )
            self.assertEqual(response.status_code, 401, response.text)
        limited = self.client.post(
            "/api/auth/login",
            data={"username": "rate-limit-check@example.com", "password": "wrong-password"},
        )
        self.assertEqual(limited.status_code, 429, limited.text)
        self.assertTrue(limited.headers.get("retry-after"))

    def test_anomaly_detection_works_without_scientific_runtime_dependencies(self):
        headers = self.register_and_login("anomaly-lightweight")
        for index, amount in enumerate([10000] * 10 + [500000]):
            response = self.client.post(
                "/api/expenses",
                json={
                    "date": f"2026-09-{index + 1:02d}",
                    "amount": amount,
                    "category": "Belanja",
                    "payment_method": "Cash",
                    "fund_source": "cash",
                    "merchant": "Toko",
                    "notes": "",
                },
                headers=headers,
            )
            self.assertEqual(response.status_code, 200, response.text)
        anomalies = self.client.get("/api/ml/anomalies", headers=headers)
        self.assertEqual(anomalies.status_code, 200, anomalies.text)
        self.assertEqual(len(anomalies.json()), 1)
        self.assertEqual(anomalies.json()[0]["amount"], 500000)

    def test_subcategories_are_user_scoped_and_preserve_legacy_transactions(self):
        first = self.register_and_login("subcategories-first")
        second = self.register_and_login("subcategories-second")

        created_subcategory = self.client.post(
            "/api/transaction-subcategories",
            json={"transaction_type": "expense", "category": "Makan & Minum", "name": "coffee shop"},
            headers=first,
        )
        self.assertEqual(created_subcategory.status_code, 200, created_subcategory.text)
        self.assertEqual(created_subcategory.json()["name"], "Coffee Shop")
        self.assertEqual(self.client.get("/api/transaction-subcategories", headers=second).json(), [])

        transaction = self.client.post(
            "/api/expenses",
            json={
                "date": "2026-12-19", "amount": 45000,
                "category": "Makan & Minum", "subcategory": "Coffee Shop",
                "payment_method": "QRIS", "fund_source": "bank",
                "merchant": "Kedai Kopi", "notes": "",
            },
            headers=first,
        )
        self.assertEqual(transaction.status_code, 200, transaction.text)
        self.assertEqual(transaction.json()["subcategory"], "Coffee Shop")
        self.assertEqual(
            self.client.get("/api/account-data", headers=first).json()["custom_subcategories"][0]["name"],
            "Coffee Shop",
        )

        deleted = self.client.delete(
            f"/api/transaction-subcategories/{created_subcategory.json()['id']}",
            headers=first,
        )
        self.assertEqual(deleted.status_code, 200, deleted.text)
        saved_transaction = self.client.get("/api/expenses", headers=first).json()[0]
        self.assertEqual(saved_transaction["subcategory"], "Coffee Shop")

        legacy = self.client.post(
            "/api/expenses",
            json={
                "date": "2026-12-18", "amount": 20000,
                "category": "Makan", "payment_method": "Cash",
                "fund_source": "cash", "merchant": "Warung", "notes": "",
            },
            headers=first,
        )
        self.assertEqual(legacy.status_code, 200, legacy.text)
        self.assertIsNone(legacy.json()["subcategory"])

    def test_password_reset_token_is_single_use(self):
        email = "user-reset@example.com"
        registered = self.client.post(
            "/api/auth/register",
            json={"name": "User Reset", "email": email, "password": "password-lama"},
        )
        self.assertEqual(registered.status_code, 200, registered.text)
        login_before_reset = self.client.post(
            "/api/auth/login", data={"username": email, "password": "password-lama"},
        )
        old_session = {
            "Authorization": f"Bearer {login_before_reset.json()['access_token']}"
        }

        with (
            patch("app.api.auth.settings.SMTP_HOST", None),
            patch("app.api.auth.settings.PASSWORD_RESET_DEV_MODE", True),
        ):
            forgot = self.client.post("/api/auth/forgot-password", json={"email": email})
        self.assertEqual(forgot.status_code, 200, forgot.text)
        reset_url = forgot.json()["reset_url"]
        token = parse_qs(urlparse(reset_url).query)["token"][0]

        reset = self.client.post(
            "/api/auth/reset-password",
            json={"token": token, "password": "password-baru"},
        )
        self.assertEqual(reset.status_code, 200, reset.text)
        self.assertEqual(self.client.get("/api/auth/me", headers=old_session).status_code, 401)

        old_login = self.client.post(
            "/api/auth/login", data={"username": email, "password": "password-lama"},
        )
        self.assertEqual(old_login.status_code, 401)
        new_login = self.client.post(
            "/api/auth/login", data={"username": email, "password": "password-baru"},
        )
        self.assertEqual(new_login.status_code, 200, new_login.text)

        reused = self.client.post(
            "/api/auth/reset-password",
            json={"token": token, "password": "password-ketiga"},
        )
        self.assertEqual(reused.status_code, 400)

    def test_recurring_transactions_are_scoped_and_record_atomically(self):
        first = self.register_and_login("recurring-first")
        second = self.register_and_login("recurring-second")
        payload = {
            "name": "Internet rumah",
            "transaction_type": "expense",
            "amount": 350000,
            "category": "Tagihan",
            "subcategory": "Internet",
            "payment_method": "Transfer Bank",
            "fund_source": "bank",
            "merchant": "Provider",
            "notes": "Paket bulanan",
            "frequency": "monthly",
            "next_due_date": "2027-01-31",
            "is_active": True,
        }
        created = self.client.post("/api/recurring-transactions", json=payload, headers=first)
        self.assertEqual(created.status_code, 200, created.text)
        recurring_id = created.json()["id"]
        self.assertEqual(self.client.get("/api/recurring-transactions", headers=second).json(), [])
        self.assertEqual(
            self.client.patch(f"/api/recurring-transactions/{recurring_id}", json={"amount": 1, "version": 1}, headers=second).status_code,
            404,
        )
        account_data = self.client.get("/api/account-data", headers=first).json()
        self.assertEqual(account_data["recurring_transactions"][0]["name"], "Internet rumah")

        first_record = self.client.post(
            f"/api/recurring-transactions/{recurring_id}/record",
            json={"date": "2027-01-31", "version": 1},
            headers=first,
        )
        self.assertEqual(first_record.status_code, 200, first_record.text)
        self.assertEqual(first_record.json()["recurring_transaction"]["next_due_date"], "2027-02-28")
        self.assertEqual(first_record.json()["transaction"]["amount"], 350000)
        replay = self.client.post(
            f"/api/recurring-transactions/{recurring_id}/record",
            json={"date": "2027-01-31", "version": 1}, headers=first,
        )
        self.assertEqual(replay.status_code, 409)
        changed = self.client.patch(
            f"/api/recurring-transactions/{recurring_id}",
            json={"version": 2, "name": "Internet", "next_due_date": "2027-02-28"}, headers=first,
        )
        self.assertEqual(changed.status_code, 200, changed.text)
        second_record = self.client.post(
            f"/api/recurring-transactions/{recurring_id}/record",
            json={"date": "2027-02-28", "version": 3},
            headers=first,
        )
        self.assertEqual(second_record.status_code, 200, second_record.text)
        self.assertEqual(second_record.json()["recurring_transaction"]["next_due_date"], "2027-03-31")
        expenses = self.client.get("/api/expenses", headers=first).json()
        self.assertEqual(len([row for row in expenses if row["merchant"] == "Provider"]), 2)

        paused = self.client.patch(
            f"/api/recurring-transactions/{recurring_id}", json={"is_active": False, "version": 4}, headers=first,
        )
        self.assertEqual(paused.status_code, 200, paused.text)
        blocked = self.client.post(
            f"/api/recurring-transactions/{recurring_id}/record", json={"date": "2027-03-31", "version": 5}, headers=first,
        )
        self.assertEqual(blocked.status_code, 409, blocked.text)
        self.assertEqual(self.client.delete(f"/api/recurring-transactions/{recurring_id}", headers=first).status_code, 200)


if __name__ == "__main__":
    unittest.main()
