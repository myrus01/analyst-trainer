"""Генератор датасета Subscriptions (Zimran-like EdTech-подписки).

Запуск: python data-gen/generate_subscriptions.py
Создаёт Parquet-файлы в app/public/data/ и секцию "subscriptions" в data-gen/answers.enc.json.
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from scipy import stats

from common import load_config, pick, save_answers, write_parquet

CHANNEL_CPM = {"meta": 11.0, "tiktok": 7.5, "google": 14.0}
HOOKS = ["pain_point", "social_proof", "before_after", "curiosity", "discount", "testimonial"]


def main() -> None:
    cfg = load_config()["subscriptions"]
    rng = np.random.default_rng(cfg["seed"])
    start, end = pd.Timestamp(cfg["start"]), pd.Timestamp(cfg["end"])
    D = (end - start).days + 1
    sp = cfg["special_creatives"]
    countries = cfg["countries"]
    fn = cfg["funnel"]

    # ------------------------------------------------------------- creatives
    nc = cfg["n_creatives"]
    cr_ids = [f"cr_{i:02d}" for i in range(1, nc + 1)]
    fmt = rng.choice(["static", "video"], nc, p=[0.4, 0.6])
    creatives = pd.DataFrame({
        "creative_id": cr_ids,
        "format": fmt,
        "hook_type": rng.choice(HOOKS, nc),
        "duration_s": np.where(fmt == "video", rng.integers(6, 46, nc), 0).astype(np.int16),
    })
    base_ctr = rng.uniform(0.009, 0.019, nc)
    cpm_mult = rng.uniform(0.85, 1.15, nc)
    quality = rng.uniform(0.8, 1.2, nc)       # множитель конверсии paywall->trial и trial->paid
    decay = np.full(nc, 400.0)                # дней до падения CTR в e раз
    i_ctr, i_cac, i_burn = (cr_ids.index(sp[k]) for k in ("high_ctr_low_cr", "high_cpm_best_cac", "burnout"))
    base_ctr[i_ctr], quality[i_ctr] = 0.034, 0.35
    cpm_mult[i_cac], quality[i_cac], base_ctr[i_cac] = 1.9, 2.7, 0.014
    base_ctr[i_burn], decay[i_burn] = 0.026, 45.0

    # ------------------------------------------------------------- campaigns
    ncmp = cfg["n_campaigns"]
    cmp_cr = np.concatenate([np.arange(nc), np.arange(nc), rng.integers(0, nc, ncmp - 2 * nc)])
    rng.shuffle(cmp_cr)
    cmp_start = rng.integers(0, 122, ncmp)
    cmp_start[np.isin(cmp_cr, [i_burn, i_ctr, i_cac])] = rng.integers(0, 15, np.isin(cmp_cr, [i_burn, i_ctr, i_cac]).sum())
    cmp_len = rng.integers(60, 200, ncmp)
    cmp_len[cmp_cr == i_burn] = 400   # выгорающий креатив крутится до конца периода
    campaigns = pd.DataFrame({
        "campaign_id": [f"cmp_{i:03d}" for i in range(1, ncmp + 1)],
        "channel": pick(rng, {"meta": 0.5, "tiktok": 0.3, "google": 0.2}, ncmp),
        "country": pick(rng, {k: v["share"] for k, v in countries.items()}, ncmp),
        "creative_id": np.array(cr_ids)[cmp_cr],
        "start_date": (start + pd.to_timedelta(cmp_start, unit="D")).date,
    })

    # ------------------------------------------------------------- ad_daily
    rows_c, rows_d = [], []
    for j in range(ncmp):
        d0, d1 = cmp_start[j], min(D - 1, cmp_start[j] + cmp_len[j])
        rows_c.append(np.full(d1 - d0 + 1, j))
        rows_d.append(np.arange(d0, d1 + 1))
    rc, rd = np.concatenate(rows_c), np.concatenate(rows_d)
    age = rd - cmp_start[rc]
    cr = cmp_cr[rc]
    ctr = base_ctr[cr] * np.exp(-age / decay[cr]) * rng.lognormal(0, 0.08, len(rc))
    cmp_country = campaigns.country.values
    cpm = (np.array([CHANNEL_CPM[c] for c in campaigns.channel.values])[rc]
           * np.array([countries[c]["cpm_mult"] for c in cmp_country])[rc]
           * cpm_mult[cr] * rng.lognormal(0, 0.1, len(rc)))
    budget_w = rng.lognormal(0, 0.35, len(rc))
    impr_mean = budget_w / cpm
    impr_mean *= cfg["target_clicks"] / (impr_mean * ctr).sum()
    impressions = rng.poisson(impr_mean)
    clicks = rng.binomial(impressions, np.clip(ctr, 0, 1))
    cost = np.round(impressions / 1000 * cpm, 2)
    ad_daily = pd.DataFrame({
        "date": (start + pd.to_timedelta(rd, unit="D")).date,
        "campaign_id": campaigns.campaign_id.values[rc],
        "creative_id": np.array(cr_ids)[cr],
        "impressions": impressions.astype(np.int32),
        "clicks": clicks.astype(np.int32),
        "cost": cost,
    })

    # ------------------------------------------------------------- funnel
    u_row = np.repeat(np.arange(len(rc)), clicks)
    N = len(u_row)
    u_cr = cr[u_row]
    u_country = cmp_country[rc][u_row]
    t0 = (np.datetime64(start) + rd[u_row].astype("timedelta64[D]")
          + rng.integers(0, 86400, N).astype("timedelta64[s]"))
    q = quality[u_cr]

    ex = cfg["exp_paywall"]
    s_quiz = rng.random(N) < fn["landing_to_quiz_start"]
    s_comp = s_quiz & (rng.random(N) < fn["quiz_start_to_complete"])
    s_pw = s_comp & (rng.random(N) < fn["complete_to_paywall"])
    g1 = rng.integers(20, 90, N).astype("timedelta64[s]")
    g2 = rng.integers(120, 600, N).astype("timedelta64[s]")
    g3 = rng.integers(5, 60, N).astype("timedelta64[s]")
    g4 = rng.integers(20, 300, N).astype("timedelta64[s]")
    ts_quiz, ts_comp = t0 + g1, t0 + g1 + g2
    ts_pw = ts_comp + g3
    ts_trial = ts_pw + g4
    ts_paid = ts_trial + np.timedelta64(cfg["trial_days"] * 86400, "s")

    # эксперимент exp_paywall: назначение при показе пейвола
    in_exp = s_pw & (ts_pw >= np.datetime64(pd.Timestamp(ex["start"]))) & \
        (ts_pw < np.datetime64(pd.Timestamp(ex["end"]) + pd.Timedelta(days=1)))
    exp_idx = np.where(in_exp)[0]
    n_test = int(round(len(exp_idx) * ex["p_test"]))
    is_test = np.zeros(N, bool)
    is_test[exp_idx[rng.permutation(len(exp_idx))[:n_test]]] = True

    s_trial = s_pw & (rng.random(N) < np.clip(fn["paywall_to_trial"] * q, 0, 0.95))
    country_paid = {"US": 1.05, "UK": 1.0, "CA": 1.0, "AU": 0.95, "DE": 0.9}
    p_paid = fn["trial_to_paid"] * q * np.array([country_paid[c] for c in u_country])
    p_paid = np.where(is_test, p_paid * ex["trial_to_paid_mult"], p_paid)
    s_paid = s_trial & (rng.random(N) < np.clip(p_paid, 0, 0.95)) & \
        (ts_paid <= np.datetime64(end + pd.Timedelta(days=1)))

    steps = [("landing", np.ones(N, bool), t0), ("quiz_start", s_quiz, ts_quiz),
             ("quiz_complete", s_comp, ts_comp), ("paywall_view", s_pw, ts_pw),
             ("trial_start", s_trial, ts_trial), ("paid", s_paid, ts_paid)]
    user_ids = np.arange(1, N + 1, dtype=np.int32)
    fe = pd.concat([pd.DataFrame({"user_id": user_ids[m], "ts": ts[m], "step": name,
                                  "creative_id": np.array(cr_ids)[u_cr[m]], "country": u_country[m]})
                    for name, m, ts in steps], ignore_index=True)
    funnel_events = fe.sort_values(["ts", "user_id"], kind="stable").reset_index(drop=True)

    sub_ab = pd.DataFrame({"user_id": user_ids[exp_idx], "experiment_id": "exp_paywall",
                           "variant": np.where(is_test[exp_idx], "test", "control"),
                           "assigned_ts": ts_pw[exp_idx]}).sort_values("assigned_ts").reset_index(drop=True)

    # ------------------------------------------------------------- subscriptions & payments
    plans = cfg["plans"]
    tr = np.where(s_trial)[0]
    nt = len(tr)
    plan = pick(rng, {k: v["share"] for k, v in plans.items()}, nt)
    price = np.array([plans[p]["price"] for p in plan])
    period = np.array([plans[p]["days"] for p in plan])
    paid = s_paid[tr]
    refund_p = np.where(is_test[tr], ex["refund_rate_test"], fn["refund_rate"])
    refunded = paid & (rng.random(nt) < refund_p)
    renew_p = np.array([countries[c]["renewal"] for c in u_country[tr]])
    renew_p *= np.where(plan == "1w", 0.92, np.where(plan == "12w", 1.05, 1.0))
    renew_p = np.clip(renew_p, 0, 0.95)
    potential = rng.geometric(1 - renew_p) - 1          # число продлений без цензуры
    elapsed = ((np.datetime64(end + pd.Timedelta(days=1)) - ts_paid[tr]) / np.timedelta64(1, "D"))
    possible = np.floor(np.maximum(elapsed, 0) / period).astype(int)
    renewals = np.where(paid & ~refunded, np.minimum(potential, possible), 0)
    churned = paid & ~refunded & (potential < possible)
    status = np.where(~paid, "trial_cancelled",
                      np.where(refunded, "refunded", np.where(churned, "cancelled", "active")))
    subscriptions = pd.DataFrame({
        "sub_id": np.arange(1, nt + 1, dtype=np.int32), "user_id": user_ids[tr], "plan": plan,
        "price": price, "start_ts": ts_trial[tr], "status": status,
        "renewals_count": renewals.astype(np.int16), "refunded": refunded,
    })

    pi = np.where(paid)[0]
    pay_init = pd.DataFrame({"sub_id": pi + 1, "ts": ts_paid[tr][pi], "amount": price[pi], "type": "initial"})
    rep = np.repeat(np.arange(nt), renewals)
    k = np.concatenate([np.arange(1, r + 1) for r in renewals[renewals > 0]]) if renewals.sum() else np.array([], int)
    pay_ren = pd.DataFrame({"sub_id": rep + 1,
                            "ts": ts_paid[tr][rep] + (k * period[rep]).astype("timedelta64[D]"),
                            "amount": price[rep], "type": "renewal"})
    ri = np.where(refunded)[0]
    pay_ref = pd.DataFrame({"sub_id": ri + 1,
                            "ts": ts_paid[tr][ri] + rng.integers(3600, 10 * 86400, len(ri)).astype("timedelta64[s]"),
                            "amount": -price[ri], "type": "refund"})
    payments = pd.concat([pay_init, pay_ren, pay_ref], ignore_index=True)
    payments["sub_id"] = payments.sub_id.astype(np.int32)
    payments = payments.sort_values(["ts", "sub_id"], kind="stable").reset_index(drop=True)
    payments.insert(0, "payment_id", np.arange(1, len(payments) + 1, dtype=np.int32))

    for name, df in {"campaigns": campaigns, "ad_daily": ad_daily, "creatives": creatives,
                     "funnel_events": funnel_events, "subscriptions": subscriptions,
                     "payments": payments, "sub_ab_assignments": sub_ab}.items():
        write_parquet(df, name)
        print(f"{name:18s} {len(df):>9,d} rows")

    save_answers("subscriptions", compute_answers(cfg, ad_daily, funnel_events, subscriptions, sub_ab),
                 cfg["seed"])


def creative_stats(ad_daily: pd.DataFrame, fe: pd.DataFrame) -> pd.DataFrame:
    ad = ad_daily.groupby("creative_id")[["impressions", "clicks", "cost"]].sum()
    paid = fe[fe.step == "paid"].groupby("creative_id").size()
    ad["paid"] = paid.reindex(ad.index).fillna(0)
    ad["ctr"] = ad.clicks / ad.impressions
    ad["cpm"] = ad.cost / ad.impressions * 1000
    ad["cr_paid"] = ad.paid / ad.clicks
    ad["cac"] = ad.cost / ad.paid
    return ad


def compute_answers(cfg, ad_daily, fe, subs, ab) -> dict:
    cs = creative_stats(ad_daily, fe)
    ans: dict = {
        "highest_ctr_creative": cs.ctr.idxmax(),
        "worst_cr_paid_creative": cs.cr_paid.idxmin(),
        "highest_cpm_creative": cs.cpm.idxmax(),
        "best_cac_creative": cs.cac.idxmin(),
        "burnout_creative": cfg["special_creatives"]["burnout"],
    }
    # exp_paywall: trial->paid и refund rate
    s = subs.merge(ab, on="user_id")
    s["is_paid"] = s.status != "trial_cancelled"
    g = s.groupby("variant").agg(trials=("sub_id", "size"), paid=("is_paid", "sum"), refunded=("refunded", "sum"))
    _, p_conv, _, _ = stats.chi2_contingency(
        [[g.loc[v, "paid"], g.loc[v, "trials"] - g.loc[v, "paid"]] for v in ("control", "test")], correction=False)
    _, p_ref, _, _ = stats.chi2_contingency(
        [[g.loc[v, "refunded"], g.loc[v, "paid"] - g.loc[v, "refunded"]] for v in ("control", "test")], correction=False)
    cnt = ab.variant.value_counts()
    ans["exp_paywall"] = {
        "trial_to_paid_control": g.loc["control", "paid"] / g.loc["control", "trials"],
        "trial_to_paid_test": g.loc["test", "paid"] / g.loc["test", "trials"],
        "p_trial_to_paid": p_conv,
        "refund_rate_control": g.loc["control", "refunded"] / g.loc["control", "paid"],
        "refund_rate_test": g.loc["test", "refunded"] / g.loc["test", "paid"],
        "p_refund": p_ref,
        "srm_p": stats.chisquare([cnt["control"], cnt["test"]]).pvalue,
        "decision": "rollout_with_caution",
    }
    country = fe[fe.step == "trial_start"][["user_id", "country"]]
    sc = subs.merge(country, on="user_id")
    sc = sc[(sc.status != "trial_cancelled") & (~sc.refunded)]
    ans["avg_renewals_by_country"] = sc.groupby("country").renewals_count.mean().round(4).to_dict()
    return ans


if __name__ == "__main__":
    main()
