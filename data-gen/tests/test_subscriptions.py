"""Проверяем, что встроенные эффекты Subscriptions реально есть в данных."""
from __future__ import annotations

import numpy as np
import pandas as pd
from scipy import stats

from common import DATA_DIR, load_answers, load_config
from generate_subscriptions import creative_stats

CFG = load_config()["subscriptions"]
SP = CFG["special_creatives"]


def test_schema_and_keys(sb):
    assert 70_000 <= sb["funnel_events"].query("step == 'landing'").user_id.nunique() <= 90_000
    assert sb["ad_daily"].campaign_id.isin(sb["campaigns"].campaign_id).all()
    assert sb["campaigns"].creative_id.isin(sb["creatives"].creative_id).all()
    assert sb["payments"].sub_id.isin(sb["subscriptions"].sub_id).all()
    assert set(sb["campaigns"].channel) == {"meta", "tiktok", "google"}
    assert set(sb["campaigns"].country) == {"US", "UK", "CA", "AU", "DE"}
    assert set(sb["payments"].type) == {"initial", "renewal", "refund"}
    # клики в рекламе = лендинги в воронке
    assert sb["ad_daily"].clicks.sum() == (sb["funnel_events"].step == "landing").sum()


def test_funnel_monotonic(sb):
    c = sb["funnel_events"].step.value_counts()
    order = ["landing", "quiz_start", "quiz_complete", "paywall_view", "trial_start", "paid"]
    assert all(c[a] > c[b] for a, b in zip(order, order[1:]))


def test_highest_ctr_has_worst_cr(sb):
    cs = creative_stats(sb["ad_daily"], sb["funnel_events"])
    assert cs.ctr.idxmax() == SP["high_ctr_low_cr"]
    assert cs.cr_paid.idxmin() == SP["high_ctr_low_cr"]


def test_high_cpm_best_cac(sb):
    cs = creative_stats(sb["ad_daily"], sb["funnel_events"])
    assert cs.cpm.idxmax() == SP["high_cpm_best_cac"]
    assert cs.cac.idxmin() == SP["high_cpm_best_cac"]


def test_creative_burnout(sb):
    ad = sb["ad_daily"]
    a = ad[ad.creative_id == SP["burnout"]].groupby("date")[["impressions", "clicks"]].sum()
    ctr = a.clicks / a.impressions
    first, last = ctr.iloc[:14].mean(), ctr.iloc[-14:].mean()
    assert last < first * 0.3
    days = np.arange(len(ctr))
    assert stats.spearmanr(days, ctr.values).statistic < -0.8


def test_paywall_experiment(sb):
    s = sb["subscriptions"].merge(sb["sub_ab_assignments"], on="user_id")
    s["is_paid"] = s.status != "trial_cancelled"
    g = s.groupby("variant").agg(trials=("sub_id", "size"), paid=("is_paid", "sum"), ref=("refunded", "sum"))
    conv = g.paid / g.trials
    ref = g.ref / g.paid
    assert conv["test"] > conv["control"]
    assert ref["test"] > ref["control"] * 1.5
    t1 = [[g.loc[v, "paid"], g.loc[v, "trials"] - g.loc[v, "paid"]] for v in ("control", "test")]
    t2 = [[g.loc[v, "ref"], g.loc[v, "paid"] - g.loc[v, "ref"]] for v in ("control", "test")]
    assert stats.chi2_contingency(t1, correction=False)[1] < 0.01
    assert stats.chi2_contingency(t2, correction=False)[1] < 0.01
    cnt = sb["sub_ab_assignments"].variant.value_counts()
    assert stats.chisquare([cnt["control"], cnt["test"]]).pvalue > 0.1


def test_renewals_differ_by_country(sb):
    fe = sb["funnel_events"]
    country = fe[fe.step == "trial_start"][["user_id", "country"]]
    s = sb["subscriptions"].merge(country, on="user_id")
    s = s[s.status.isin(["active", "cancelled"])]
    s = s.assign(churned=s.status == "cancelled")
    rate = s.groupby("country").churned.mean()
    assert rate["DE"] > rate["US"] + 0.1
    table = pd.crosstab(s.country, s.churned)
    assert stats.chi2_contingency(table)[1] < 0.001


def test_payments_consistent(sb):
    p, s = sb["payments"], sb["subscriptions"]
    ren = p[p.type == "renewal"].groupby("sub_id").size()
    assert (ren.reindex(s.sub_id).fillna(0).values == s.renewals_count.values).all()
    assert (p[p.type == "refund"].amount < 0).all()
    assert p[p.type == "refund"].sub_id.nunique() == s.refunded.sum()


def test_answers_decode():
    a = load_answers("subscriptions")
    assert a["best_cac_creative"] == SP["high_cpm_best_cac"]
    raw = (DATA_DIR.parents[2] / "data-gen" / "answers.enc.json").read_text(encoding="utf-8")
    assert SP["high_cpm_best_cac"] not in raw   # ответы не лежат в открытом виде


def test_total_size_limit():
    total = sum(f.stat().st_size for f in DATA_DIR.glob("*.parquet"))
    assert total <= 30 * 1024 * 1024
