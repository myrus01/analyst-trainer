"""Проверяем, что встроенные эффекты Marketplace реально есть в данных."""
from __future__ import annotations

import pandas as pd
from scipy import stats

from common import load_answers, load_config

CFG = load_config()["marketplace"]


def order_values(mp):
    it = mp["order_items"]
    return (it.price * it.qty).groupby(it.order_id).sum()


def test_schema_and_keys(mp):
    assert len(mp["users"]) == CFG["n_users"]
    assert set(mp["users"].columns) == {"user_id", "signup_date", "city", "platform", "age_group", "acquisition_channel"}
    assert mp["orders"].order_id.is_unique and mp["events"].event_id.is_unique
    assert mp["orders"].user_id.isin(mp["users"].user_id).all()
    assert mp["order_items"].order_id.isin(mp["orders"].order_id).all()
    assert mp["order_items"].product_id.isin(mp["products"].product_id).all()
    assert mp["products"].seller_id.isin(mp["sellers"].seller_id).all()
    assert set(mp["orders"].status) == {"paid", "cancelled", "returned"}
    assert set(mp["orders"].payment_type) == {"card", "installment", "red"}
    assert mp["support_tickets"].csat.between(1, 5).all()
    assert set(mp["events"].event_name) == {"app_open", "search", "view_item", "add_to_cart", "checkout", "purchase"}


def test_each_order_has_purchase_event(mp):
    assert (mp["events"].event_name == "purchase").sum() == len(mp["orders"])


def test_seasonality(mp):
    o = mp["orders"]
    by_month = o.groupby(o.order_ts.dt.month).size() / o.groupby(o.order_ts.dt.month).order_ts.apply(
        lambda s: s.dt.date.nunique())
    assert by_month[11] > by_month[10] * 1.15
    assert by_month[12] > by_month[10] * 1.3
    assert by_month[1] < by_month[12] * 0.75


def test_android_bug(mp):
    e = mp["events"]
    e = e[e.event_name.isin(["checkout", "purchase"])]
    bug = CFG["effects"]["android_bug"]

    def cr(df):
        c = df.event_name.value_counts()
        return c["purchase"] / c["checkout"]

    in_win = e.event_ts.between(bug["start"], pd.Timestamp(bug["end"]) + pd.Timedelta(days=1))
    target = (e.platform == "android") & (e.app_version == "5.2")
    base = cr(e[(e.platform == "android") & e.event_ts.between("2025-07-01", "2025-08-08")])
    assert cr(e[in_win & target]) < base * 0.75          # сломанный сегмент
    assert abs(cr(e[in_win & (e.platform == "ios")]) - base) < 0.05   # iOS в норме
    assert abs(cr(e[in_win & (e.platform == "android") & (e.app_version == "5.1")]) - base) < 0.05
    after = e.event_ts.between("2025-08-20", "2025-09-10") & target
    assert abs(cr(e[after]) - base) < 0.05                # после фикса всё вернулось
    # общий спад конверсии checkout->purchase за окно бага ~15%
    overall_drop = 1 - cr(e[in_win]) / cr(e[e.event_ts.between("2025-07-20", "2025-08-08")])
    assert 0.10 < overall_drop < 0.22


def _exp(mp, exp_id):
    return mp["ab_assignments"][mp["ab_assignments"].experiment_id == exp_id]


def test_srm_checkout_v2(mp):
    cnt = _exp(mp, "exp_checkout_v2").variant.value_counts()
    assert stats.chisquare([cnt["control"], cnt["test"]]).pvalue < 0.01
    assert 0.515 < cnt["test"] / cnt.sum() < 0.525


def test_no_srm_other_experiments(mp):
    for exp_id in ("exp_reco_block", "exp_banner"):
        cnt = _exp(mp, exp_id).variant.value_counts()
        assert stats.chisquare([cnt["control"], cnt["test"]]).pvalue > 0.1


def _orders_in_exp(mp, exp_id):
    e = CFG["effects"]["experiments"][exp_id]
    o = mp["orders"].merge(_exp(mp, exp_id), on="user_id")
    return o[(o.order_ts >= o.assigned_ts) & (o.order_ts < pd.Timestamp(e["end"]) + pd.Timedelta(days=1))]


def test_reco_block_lifts_aov(mp):
    o = _orders_in_exp(mp, "exp_reco_block")
    o = o[o.status == "paid"].assign(v=lambda d: order_values(mp).reindex(d.order_id).values)
    c, t = o[o.variant == "control"].v, o[o.variant == "test"].v
    lift = t.mean() / c.mean() - 1
    assert 0.02 < lift < 0.04
    assert stats.ttest_ind(t, c, equal_var=False).pvalue < 0.01


def test_banner_no_effect(mp):
    a = _exp(mp, "exp_banner")
    o = _orders_in_exp(mp, "exp_banner")
    buyers = set(o[o.status == "paid"].user_id)
    g = a.assign(conv=a.user_id.isin(buyers)).groupby("variant").conv.agg(["sum", "count"])
    table = [[g.loc[v, "sum"], g.loc[v, "count"] - g.loc[v, "sum"]] for v in ("control", "test")]
    assert stats.chi2_contingency(table, correction=False)[1] > 0.3


def test_delivery_complaints_city(mp):
    dc = CFG["effects"]["delivery_city"]
    t = mp["support_tickets"].merge(mp["users"][["user_id", "city"]], on="user_id")
    t = t[t.topic == "delivery"]
    after = t.created_ts >= pd.Timestamp(dc["change_date"]) + pd.Timedelta(days=7)
    before = t.created_ts < pd.Timestamp(dc["change_date"])
    share_after = (t[after].city == dc["city"]).mean()
    share_before = (t[before].city == dc["city"]).mean()
    assert share_after > share_before * 2
    city = t.city == dc["city"]
    assert t[after & city].csat.mean() < t[before & city].csat.mean() - 1
    assert t[after & city].resolved_hours.median() > t[before & city].resolved_hours.median() * 2


def test_answers_match_data(mp):
    ans = load_answers("marketplace")
    cnt = _exp(mp, "exp_checkout_v2").variant.value_counts()
    assert ans["exp_checkout_v2"]["n_test"] == cnt["test"]
    assert ans["exp_checkout_v2"]["decision"] == "broken"
    assert ans["exp_banner"]["p_value"] > 0.3
    assert ans["exp_reco_block"]["welch_p"] < 0.01
