"""Automated unittest suite for all 18 banking conversation scenarios & API endpoints."""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.call_manager import CallManager
from backend.db import Database
from tests.scenario_runner import run_all_scenarios


class BankingVoiceAgentTestSuite(unittest.TestCase):
    def test_all_18_banking_scenarios(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            db = Database(db_path=Path(tmp) / "test_voice_agent.db")
            manager = CallManager(db)
            summary = run_all_scenarios(manager)
            self.assertEqual(summary["total"], 18)
            failures = [r for r in summary["results"] if not r["passed"]]
            self.assertEqual(failures, [], f"Failed scenarios: {failures}")

            analytics = db.get_analytics()
            self.assertEqual(analytics["total_calls"], 18)
            self.assertGreaterEqual(analytics["failed_calls"], 2)
            self.assertGreaterEqual(analytics["language_breakdown"]["multilingual_switched"], 2)

            csv_text = db.export_calls_csv()
            self.assertIn("Call ID,Direction,Phone", csv_text)
            self.assertIn("Home Loan", csv_text)

            # Verify live banking EMI estimate & sentiment on a Home Loan call
            sample = manager.start_call("inbound", "+91-9999988888", "en")
            updated = manager.process_customer_turn(sample["id"], "My name is Arun, I need a Home Loan of 40 Lakhs.")
            self.assertEqual(updated["sentiment"], "receptive")
            self.assertIsNotNone(updated.get("banking_estimate"))
            self.assertEqual(updated["banking_estimate"]["kind"], "loan")


if __name__ == "__main__":
    unittest.main(verbosity=2)
