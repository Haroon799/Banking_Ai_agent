"""Configurable rule-based banking lead qualification engine."""

from __future__ import annotations

from typing import Any

from backend.config import load_rules


def evaluate_lead(lead: dict[str, Any], call_status: str = "active", failure_reason: str | None = None) -> dict[str, Any]:
    """Compute qualification status, score, reasoning, and next action from config rules."""
    rules = load_rules()
    weights = rules["scoring"]["weights"]
    thresholds = rules["scoring"]["thresholds"]
    products = rules["products"]

    if call_status == "failed" or failure_reason:
        return {
            "qualification_status": "Incomplete / Failed",
            "qualification_score": 0,
            "next_action": _failure_next_action(failure_reason),
            "reasons": [f"Call ended due to {failure_reason or 'call_failure'}"],
        }

    score = 0
    reasons: list[str] = []

    if lead.get("customer_name"):
        score += weights["has_name"]
        reasons.append("Customer name captured")

    req = lead.get("requirement")
    product_cfg = products.get(req) if req else None
    if req and product_cfg:
        score += weights["has_requirement"]
        reasons.append(f"Product identified: {product_cfg['label']}")

    budget_inr = lead.get("budget_inr")
    if budget_inr is not None and product_cfg:
        min_b = product_cfg.get("min_budget_inr", 0)
        high_b = product_cfg.get("high_value_inr", 1000000)
        if budget_inr >= min_b:
            score += weights["meets_min_budget"]
            reasons.append(f"Meets minimum ticket size (₹{min_b:,})")
            if budget_inr >= high_b:
                score += weights["high_value_bonus"]
                reasons.append(f"High-value banking opportunity (>= ₹{high_b:,})")
        else:
            reasons.append(f"Below minimum threshold for {product_cfg['label']} (₹{min_b:,})")

    if lead.get("preferred_callback_time"):
        score += weights["has_callback_time"]
        reasons.append(f"Callback scheduled: {lead['preferred_callback_time']}")

    interest = lead.get("interest_level")
    if interest == "high":
        score += weights["interest_high"]
        reasons.append("High customer intent")
    elif interest == "medium":
        score += weights["interest_medium"]
        reasons.append("Moderate customer intent")
    elif interest == "low":
        score += weights["interest_low"]
        reasons.append("Low / exploratory intent")
    elif interest == "not_interested":
        score += weights["interest_not_interested"]
        reasons.append("Customer opted out / not interested")

    score = max(0, min(100, score))

    if interest == "not_interested":
        status = "Disqualified"
        next_action = "Mark Do-Not-Disturb & Close Lead Politely"
    elif budget_inr is not None and product_cfg and budget_inr < product_cfg.get("min_budget_inr", 0):
        status = "Disqualified"
        next_action = "Suggest Alternative Micro-Product or Close Politely"
    elif score >= thresholds["hot_qualified"]:
        status = "Qualified (Hot)"
        next_action = "Assign Senior Relationship Manager & Trigger Callback"
    elif score >= thresholds["warm_follow_up"]:
        status = "Follow-Up (Warm)"
        next_action = "Send Product Brochure & Schedule Follow-Up Call"
    elif score >= thresholds["cold_nurture"]:
        status = "Nurture (Cold)"
        next_action = "Add to Monthly Banking Newsletter / Digital Nurture"
    else:
        status = "Pending Discovery"
        next_action = "Collect Requirement, Budget & Callback Window"

    return {
        "qualification_status": status,
        "qualification_score": score,
        "next_action": next_action,
        "reasons": reasons,
    }


def _failure_next_action(failure_reason: str | None) -> str:
    mapping = {
        "silence_timeout": "Schedule Automated Retry After 4 Hours",
        "asr_comprehension_failure": "Route to Human Multilingual Agent",
        "customer_declined": "Close Lead & Respect Opt-Out",
        "network_drop": "Trigger Immediate Outbound Reconnect",
    }
    return mapping.get(failure_reason or "", "Review Call Log & Retry")
