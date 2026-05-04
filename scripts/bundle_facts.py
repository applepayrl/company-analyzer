#!/usr/bin/env python3
"""
Pre-fetch SEC EDGAR companyfacts for a curated list of US public companies and
write a slimmed-down version (only the XBRL tags this app uses) into
data/facts/. Each output file is ~30-150KB instead of the 3-7MB raw response,
keeping the repo small enough for github.io while making popular tickers work
out-of-the-box without any proxy.

Usage:  python3 scripts/bundle_facts.py
"""

from __future__ import annotations
import json
import os
import sys
import time
import urllib.request

# Tags used by js/ratios.js — keep in sync with TAGS there.
TAGS = {
    # Income statement
    "Revenues",
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "SalesRevenueNet",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "SalesRevenueGoodsNet",
    "NetIncomeLoss",
    "ProfitLoss",
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments",
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesNoncontrollingInterest",
    "IncomeTaxExpenseBenefit",
    "IncomeTaxExpenseBenefitContinuingOperations",
    "InterestExpense",
    "InterestExpenseDebt",
    "InvestmentIncomeInterest",
    "InterestIncomeOperating",
    "InterestAndDividendIncomeOperating",
    # Balance sheet
    "Assets",
    "AssetsCurrent",
    "Liabilities",
    "LiabilitiesCurrent",
    "LiabilitiesNoncurrent",
    "CashAndCashEquivalentsAtCarryingValue",
    "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
    "Cash",
    "ShortTermInvestments",
    "MarketableSecuritiesCurrent",
    "AvailableForSaleSecuritiesCurrent",
    "ShortTermBorrowings",
    "CommercialPaper",
    "DebtCurrent",
    "LongTermDebtCurrent",
    "LongTermDebtAndCapitalLeaseObligationsCurrent",
    "LongTermDebtNoncurrent",
    "LongTermDebtAndCapitalLeaseObligations",
    "LongTermDebt",
    "OperatingLeaseLiabilityCurrent",
    "OperatingLeaseLiabilityNoncurrent",
    "FinanceLeaseLiabilityCurrent",
    "FinanceLeaseLiabilityNoncurrent",
    "StockholdersEquity",
    "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest",
}

# Field of each fact entry that we actually use. Drop everything else.
FACT_FIELDS = ("val", "end", "start", "form", "fp", "fy", "filed", "accn")

USER_AGENT = "company-analyzer applepayrl@gmail.com"

# Curated set of popular US public tickers.  Edit and re-run to add/remove.
TICKERS = [
    "AAPL", "MSFT", "GOOG", "GOOGL", "META", "AMZN", "NVDA", "TSLA",
    "BRK-B", "V", "MA", "UNH", "XOM", "LLY", "HD", "COST", "NFLX",
    "ORCL", "AVGO", "AMD", "INTC", "DIS", "BA", "GS", "CAT",
    "WMT", "JNJ", "JPM", "TW",
]


def load_ticker_index() -> dict[str, str]:
    """Return ticker → 10-digit CIK mapping."""
    with open("data/company_tickers.json") as f:
        d = json.load(f)
    return {v["ticker"]: str(v["cik_str"]).zfill(10) for v in d.values()}


def fetch_companyfacts(cik10: str) -> dict:
    url = f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik10}.json"
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def slim(facts: dict) -> dict:
    us_gaap = facts.get("facts", {}).get("us-gaap", {})
    out_us_gaap = {}
    for tag, concept in us_gaap.items():
        if tag not in TAGS:
            continue
        usd = concept.get("units", {}).get("USD")
        if not usd:
            continue
        # Keep only annual 10-K entries — we don't use 10-Q/quarterly anywhere.
        kept = []
        for f in usd:
            if f.get("form") != "10-K":
                continue
            if f.get("fp") != "FY":
                continue
            kept.append({k: f[k] for k in FACT_FIELDS if k in f})
        if not kept:
            continue
        out_us_gaap[tag] = {"units": {"USD": kept}}
    return {
        "cik": facts.get("cik"),
        "entityName": facts.get("entityName"),
        "facts": {"us-gaap": out_us_gaap},
    }


def main():
    os.makedirs("data/facts", exist_ok=True)
    idx = load_ticker_index()
    missing = [t for t in TICKERS if t not in idx]
    if missing:
        print(f"warning: tickers not in index: {missing}", file=sys.stderr)
    seen_ciks = set()
    for ticker in TICKERS:
        cik = idx.get(ticker)
        if not cik or cik in seen_ciks:
            continue
        seen_ciks.add(cik)
        out_path = f"data/facts/CIK{cik}.json"
        try:
            print(f"  {ticker:6} CIK{cik}  fetching…", end=" ", flush=True)
            raw = fetch_companyfacts(cik)
            slimmed = slim(raw)
            with open(out_path, "w") as f:
                json.dump(slimmed, f, separators=(",", ":"))
            sz = os.path.getsize(out_path)
            print(f"{sz/1024:6.1f} KB")
            time.sleep(0.15)  # SEC asks ≤10 req/s
        except Exception as e:
            print(f"FAILED: {e}", file=sys.stderr)


if __name__ == "__main__":
    main()
