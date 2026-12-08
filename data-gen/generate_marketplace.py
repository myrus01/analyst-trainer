"""Генератор датасета Marketplace (Kaspi-like).

Запуск: python data-gen/generate_marketplace.py
Создаёт Parquet-файлы в app/public/data/ и секцию "marketplace" в data-gen/answers.enc.json.
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from scipy import stats

from common import load_config, pick, sample_in_intervals, save_answers, write_parquet

CATEGORIES: dict[str, dict[str, float]] = {
    # категория -> подкатегория -> медианная цена, тг
    "Electronics": {"smartphones": 42000, "laptops": 55000, "headphones": 18000, "accessories": 5000},
    "Home": {"furniture": 30000, "kitchen": 12000, "decor": 7000},
    "Fashion": {"clothes": 11000, "shoes": 17000, "bags": 13000},
    "Beauty": {"skincare": 6000, "makeup": 5000, "perfume": 16000},
    "Grocery": {"snacks": 2500, "drinks": 2000, "household": 3500},
    "Kids": {"toys": 7000, "kids_clothes": 6000},
    "Sports": {"equipment": 16000, "sportswear": 11000},
}
CAT_SHARE = {"Electronics": 0.22, "Home": 0.15, "Fashion": 0.2, "Beauty": 0.13,
             "Grocery": 0.12, "Kids": 0.09, "Sports": 0.09}
HOUR_W = np.array([1, 0.5, 0.3, 0.2, 0.2, 0.3, 0.8, 1.5, 2.2, 2.6, 2.8, 3, 3.2, 3.1,
                   3, 3, 3.1, 3.3, 3.8, 4.4, 4.8, 4.5, 3.4, 2], dtype=float)


def main() -> None:
    cfg = load_config()["marketplace"]
    eff = cfg["effects"]
    rng = np.random.default_rng(cfg["seed"])
    start, end = pd.Timestamp(cfg["start"]), pd.Timestamp(cfg["end"])
    days = pd.date_range(start, end, freq="D")
    D = len(days)

    # веса дней: сезонность по месяцам, рост за год, выходные
    month_mult = np.array(cfg["month_multipliers"])[days.month.values - 1]
    weekend = np.where(days.dayofweek.values >= 5, 1.08, 1.0)
    day_w = month_mult * weekend * (1 + cfg["yearly_growth"] * np.arange(D) / D)
    cum_w = np.cumsum(day_w / day_w.mean())

    # ------------------------------------------------------------- users
    n = cfg["n_users"]
    pre = rng.random(n) < cfg["share_signed_before"]
    pre_offset = rng.integers(1, 366, n)
    in_year_idx = rng.choice(D, n, p=day_w / day_w.sum())
    signup = np.where(pre, start.value - pre_offset * 86_400 * 10**9,
                      days.values[in_year_idx].astype("datetime64[ns]").astype(np.int64))
    signup = pd.to_datetime(signup)
    users = pd.DataFrame({
        "user_id": np.arange(1, n + 1, dtype=np.int32),
        "signup_date": signup.date,
        "city": pick(rng, cfg["cities"], n),
        "platform": pick(rng, {"android": 0.5, "ios": 0.33, "web": 0.17}, n),
        "age_group": pick(rng, {"18-24": 0.2, "25-34": 0.35, "35-44": 0.25, "45-54": 0.13, "55+": 0.07}, n),
        "acquisition_channel": pick(rng, {"organic": 0.4, "referral": 0.12, "google_ads": 0.15,
                                          "meta_ads": 0.13, "tiktok_ads": 0.1, "offline": 0.1}, n),
    })
    activity = rng.lognormal(0, 0.9, n)

    # ------------------------------------------------------------- sellers / products
    ns = cfg["n_sellers"]
    seller_cat = pick(rng, CAT_SHARE, ns)
    sellers = pd.DataFrame({
        "seller_id": np.arange(1, ns + 1, dtype=np.int32),
        "city": pick(rng, cfg["cities"], ns),
        "category_main": seller_cat,
        "joined_date": (pd.Timestamp("2019-01-01")
                        + pd.to_timedelta(rng.integers(0, 365 * 6.9, ns), unit="D")).date,
        "rating": np.clip(rng.normal(4.55, 0.3, ns), 2.5, 5.0).round(2),
    })
    npr = cfg["n_products"]
    p_seller = rng.integers(0, ns, npr)
    p_cat = np.where(rng.random(npr) < 0.85, seller_cat[p_seller], pick(rng, CAT_SHARE, npr))
    p_sub = np.empty(npr, dtype=object)
    p_med = np.empty(npr)
    for cat, subs in CATEGORIES.items():
        m = p_cat == cat
        names = list(subs.keys())
        chosen = rng.choice(len(names), m.sum())
        p_sub[m] = np.array(names, dtype=object)[chosen]
        p_med[m] = np.array(list(subs.values()))[chosen]
    p_price = np.round(p_med * rng.lognormal(0, 0.3, npr), -1)
    products = pd.DataFrame({
        "product_id": np.arange(1, npr + 1, dtype=np.int32),
        "seller_id": (p_seller + 1).astype(np.int32),
        "category": p_cat, "subcategory": p_sub, "price": p_price,
    })
    popularity = 1 / (rng.permutation(npr) + 1) ** 0.75
    popularity /= popularity.sum()

    # ------------------------------------------------------------- активные интервалы пользователей
    signup_idx = np.clip((signup - start).days.values, 0, None)
    # ранний отток: часть пользователей уходит в первые недели, остальные живут долго
    short = rng.random(n) < cfg["short_life_share"]
    life = np.where(short, rng.exponential(cfg["short_life_mean_days"], n),
                    rng.exponential(cfg["life_mean_days"], n))
    life[~short & (rng.random(n) < cfg["loyal_share"])] = 10_000
    last_idx = np.floor((signup - start).days.values + life).astype(int)
    active = (last_idx >= signup_idx) & (signup_idx < D)
    a = signup_idx
    b = np.clip(last_idx, 0, D - 1)
    span_w = np.where(active, cum_w[b] - np.where(a > 0, cum_w[np.maximum(a - 1, 0)], 0), 0)
    lam = activity * span_w
    lam *= cfg["target_orders"] / lam.sum()

    def make_sessions(lam_u: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        cnt = rng.poisson(lam_u)
        uidx = np.repeat(np.arange(n), cnt)
        didx = sample_in_intervals(rng, cum_w, a[uidx], b[uidx])
        return uidx, didx

    o_u, o_d = make_sessions(lam)
    br_u, br_d = make_sessions(lam * cfg["browse_sessions_per_order"] + 0.3 * active)
    # онбординг: большинство новых пользователей открывают приложение в день регистрации
    onb = np.where(~pre & (signup_idx < D) & (rng.random(n) < cfg["onboarding_session_prob"]))[0]
    br_u = np.concatenate([br_u, onb])
    br_d = np.concatenate([br_d, signup_idx[onb]])

    # сессии: сначала покупочные, затем просмотровые
    s_u = np.concatenate([o_u, br_u])
    s_d = np.concatenate([o_d, br_d])
    s_purchase = np.concatenate([np.ones(len(o_u), bool), np.zeros(len(br_u), bool)])
    S = len(s_u)
    hour = rng.choice(24, S, p=HOUR_W / HOUR_W.sum())
    s_start = (days.values[s_d].astype("datetime64[ns]")
               + (hour * 3600 + rng.integers(0, 3600, S)).astype("timedelta64[s]"))
    # сессии не переходят через конец периода
    s_start = np.minimum(s_start, np.datetime64(end + pd.Timedelta(hours=23)))
    s_platform = users["platform"].values[s_u]

    # версии приложения
    d_ts = days[s_d]
    rel = pd.Timestamp("2025-08-08")
    hotfix = pd.Timestamp("2025-08-20")
    k1 = (d_ts - rel).days.values
    k2 = (d_ts - hotfix).days.values
    r = rng.random(S)
    ver = np.where(d_ts < pd.Timestamp("2025-05-01"), "5.0", "5.1").astype(object)
    m1 = (d_ts >= rel) & (d_ts < hotfix)
    ver[m1 & (r < np.minimum(0.85, 0.25 + 0.1 * k1))] = "5.2"
    m2 = d_ts >= hotfix
    p_hot = np.minimum(0.9, 0.3 + 0.08 * k2)
    ver[m2 & (r < p_hot)] = "5.2.1"
    ver[m2 & (r >= p_hot) & (r < p_hot + (1 - p_hot) * 0.6)] = "5.2"
    # iOS не получил хотфикс 5.2.1 (бага не было)
    ver[(s_platform == "ios") & (ver == "5.2.1")] = "5.2"
    ver[s_platform == "web"] = "web"

    # глубина сессий
    n_search = (rng.random(S) < np.where(s_purchase, 0.7, 0.6)).astype(int)
    n_view = np.where(s_purchase, rng.integers(1, 4, S),
                      (rng.random(S) < 0.8) * rng.integers(1, 4, S))
    n_cart = np.where(s_purchase, 1, (n_view > 0) & (rng.random(S) < 0.3)).astype(int)
    n_checkout = np.where(s_purchase, 1, (n_cart > 0) & (rng.random(S) < 0.35)).astype(int)
    n_purch = s_purchase.astype(int)

    # баг Android 5.2: часть checkout не превращается в purchase
    bug = eff["android_bug"]
    bug_mask = (s_purchase & (s_platform == bug["platform"]) & (ver == bug["app_version"])
                & (d_ts >= pd.Timestamp(bug["start"])) & (d_ts <= pd.Timestamp(bug["end"]))
                & (rng.random(S) < bug["purchase_drop"]))
    n_purch[bug_mask] = 0

    # ------------------------------------------------------------- events
    types = ["app_open", "search", "view_item", "add_to_cart", "checkout", "purchase"]
    counts = [np.ones(S, int), n_search, n_view, n_cart, n_checkout, n_purch]
    ev_s = np.concatenate([np.repeat(np.arange(S), c) for c in counts])
    ev_t = np.concatenate([np.full(c.sum(), i, dtype=np.int8) for i, c in enumerate(counts)])
    order = np.lexsort((ev_t, ev_s))
    ev_s, ev_t = ev_s[order], ev_t[order]
    gaps = rng.integers(5, 120, len(ev_s)).astype(np.int64)
    first = np.r_[True, ev_s[1:] != ev_s[:-1]]
    gaps[first] = 0
    cs = np.cumsum(gaps)
    seg_start = np.maximum.accumulate(np.where(first, np.arange(len(ev_s)), 0))
    offs = cs - cs[seg_start]
    ev_ts = s_start[ev_s] + offs.astype("timedelta64[s]")

    events = pd.DataFrame({
        "user_id": (s_u[ev_s] + 1).astype(np.int32),
        "event_ts": ev_ts,
        "event_name": np.array(types, dtype=object)[ev_t],
        "platform": s_platform[ev_s],
        "app_version": ver[ev_s],
    })
    events = events.sort_values(["event_ts", "user_id"], kind="stable").reset_index(drop=True)
    events.insert(0, "event_id", np.arange(1, len(events) + 1, dtype=np.int32))

    # ------------------------------------------------------------- orders
    purch_sess = np.where(n_purch == 1)[0]
    purch_ts = pd.Series(ev_ts[ev_t == 5], index=ev_s[ev_t == 5]).loc[purch_sess].values
    no = len(purch_sess)
    ord_df = pd.DataFrame({
        "sess": purch_sess,
        "user_id": (s_u[purch_sess] + 1).astype(np.int32),
        "order_ts": purch_ts,
    }).sort_values("order_ts", kind="stable").reset_index(drop=True)
    ord_df["order_id"] = np.arange(1, no + 1, dtype=np.int32)
    ord_df["status"] = pick(rng, {"paid": 0.88, "cancelled": 0.07, "returned": 0.05}, no)
    ord_df["payment_type"] = pick(rng, {"card": 0.58, "installment": 0.32, "red": 0.10}, no)
    ord_df["delivery_type"] = pick(rng, {"courier": 0.45, "pickup": 0.30, "postomat": 0.25}, no)

    # order_items
    n_items = rng.choice([1, 2, 3], no, p=[0.62, 0.28, 0.10])
    it_o = np.repeat(np.arange(no), n_items)
    ni = len(it_o)
    it_p = rng.choice(npr, ni, p=popularity)
    items = pd.DataFrame({
        "order_idx": it_o,
        "product_id": (it_p + 1).astype(np.int32),
        "qty": rng.choice([1, 2, 3], ni, p=[0.86, 0.11, 0.03]).astype(np.int16),
        "price": np.round(p_price[it_p] * rng.uniform(0.9, 1.0, ni), -1),
    })

    # ------------------------------------------------------------- A/B assignments
    sess_df = pd.DataFrame({"user_id": (s_u + 1).astype(np.int32), "ts": s_start, "d": d_ts})
    assign_parts = []
    exps = eff["experiments"]
    for exp_id, e in exps.items():
        w = sess_df[(sess_df.d >= pd.Timestamp(e["start"])) & (sess_df.d <= pd.Timestamp(e["end"]))]
        first_s = w.groupby("user_id", sort=True)["ts"].min().reset_index()
        # назначение как хэш-сплит: ровно round(N * p_test) пользователей в test
        is_test = np.zeros(len(first_s), bool)
        if e.get("balanced_on_outcome"):
            # «эффекта нет» по построению: делим поровну и конвертировавшихся, и остальных
            win_end = np.datetime64(pd.Timestamp(e["end"]) + pd.Timedelta(days=1))
            po = ord_df[(ord_df.status == "paid") & (ord_df.order_ts < win_end)][["user_id", "order_ts"]]
            po = po.merge(first_s, on="user_id")
            converted = first_s.user_id.isin(po[po.order_ts >= po.ts].user_id).values
            for stratum in (converted, ~converted):
                idx = np.where(stratum)[0]
                is_test[idx[rng.permutation(len(idx))[: int(round(len(idx) * e["p_test"]))]]] = True
        else:
            n_test = int(round(len(first_s) * e["p_test"]))
            is_test[rng.permutation(len(first_s))[:n_test]] = True
        variant = np.where(is_test, "test", "control")
        assign_parts.append(pd.DataFrame({
            "user_id": first_s["user_id"].values.astype(np.int32), "experiment_id": exp_id,
            "variant": variant, "assigned_ts": first_s["ts"].values,
        }))
    ab = pd.concat(assign_parts, ignore_index=True)

    # эффект exp_reco_block: доп. товар из блока рекомендаций -> ~ +3% AOV
    reco = exps["exp_reco_block"]
    reco_a = ab[ab.experiment_id == "exp_reco_block"].set_index("user_id")
    o_var = reco_a["variant"].reindex(ord_df.user_id).values
    o_ats = reco_a["assigned_ts"].reindex(ord_df.user_id).values
    in_win = ((ord_df.order_ts.values >= o_ats)
              & (ord_df.order_ts.values < np.datetime64(pd.Timestamp(reco["end"]) + pd.Timedelta(days=1))))
    items["value"] = items.price * items.qty
    o_value = items.groupby("order_idx")["value"].sum().reindex(np.arange(no)).values
    # калибровка: подбираем вероятность доп. товара так, чтобы реализованный
    # лифт AOV (по оплаченным заказам) был равен target_lift
    paid_m = in_win & (ord_df.status.values == "paid")
    c_aov = o_value[paid_m & (o_var == "control")].mean()
    t_mask = paid_m & (o_var == "test")
    need = (1 + reco["target_lift"]) * c_aov * t_mask.sum() - o_value[t_mask].sum()
    prob = float(np.clip(need / (reco["extra_item_frac"] * o_value[t_mask].sum()), 0, 1))
    lucky = (o_var == "test") & in_win & (rng.random(no) < prob)
    lucky_idx = np.where(lucky)[0]
    order_by_price = np.argsort(p_price)
    target = o_value[lucky_idx] * reco["extra_item_frac"]
    pos = np.clip(np.searchsorted(p_price[order_by_price], target), 0, npr - 1)
    extra_p = order_by_price[pos]
    extra = pd.DataFrame({
        "order_idx": lucky_idx, "product_id": (extra_p + 1).astype(np.int32),
        "qty": np.ones(len(lucky_idx), np.int16), "price": p_price[extra_p],
    })
    items = pd.concat([items.drop(columns="value"), extra], ignore_index=True)
    items = items.sort_values("order_idx", kind="stable")
    items["order_id"] = ord_df["order_id"].values[items.order_idx.values]
    order_items = items[["order_id", "product_id", "qty", "price"]].reset_index(drop=True)

    orders = ord_df[["order_id", "user_id", "order_ts", "status", "payment_type", "delivery_type"]]

    # ------------------------------------------------------------- support tickets
    dc = eff["delivery_city"]
    o_city = users["city"].values[orders.user_id.values - 1]
    change = np.datetime64(pd.Timestamp(dc["change_date"]))
    base_t = rng.random(no) < np.where(orders.status == "returned", 0.35, 0.045)
    topic_base = pick(rng, {"delivery": 0.32, "payment": 0.16, "return": 0.18, "app": 0.12, "other": 0.22}, no)
    topic_base[(orders.status == "returned").values & (rng.random(no) < 0.7)] = "return"
    hit = (o_city == dc["city"]) & (orders.order_ts.values >= change)
    extra_t = hit & (rng.random(no) < dc["extra_ticket_rate"])
    t_idx = np.concatenate([np.where(base_t)[0], np.where(extra_t)[0]])
    t_topic = np.concatenate([topic_base[base_t], np.full(extra_t.sum(), "delivery", dtype=object)])
    nt = len(t_idx)
    t_ts = orders.order_ts.values[t_idx] + (rng.integers(1 * 3600, 8 * 86400, nt)).astype("timedelta64[s]")
    bad = hit[t_idx] & (t_topic == "delivery")
    csat = np.where(bad, rng.choice([1, 2, 3, 4, 5], nt, p=[0.3, 0.27, 0.2, 0.15, 0.08]),
                    rng.choice([1, 2, 3, 4, 5], nt, p=[0.05, 0.07, 0.13, 0.35, 0.40]))
    hours = np.where(bad, rng.lognormal(np.log(34), 0.6, nt), rng.lognormal(np.log(10), 0.7, nt))
    tickets = pd.DataFrame({
        "user_id": orders.user_id.values[t_idx], "created_ts": t_ts, "topic": t_topic,
        "csat": csat.astype(np.int8), "resolved_hours": np.round(hours, 1),
    })
    tickets = tickets[tickets.created_ts <= end + pd.Timedelta(days=1)]
    tickets = tickets.sort_values("created_ts", kind="stable").reset_index(drop=True)
    tickets.insert(0, "ticket_id", np.arange(1, len(tickets) + 1, dtype=np.int32))

    # ------------------------------------------------------------- write
    for name, df in {"users": users, "sellers": sellers, "products": products, "orders": orders,
                     "order_items": order_items, "events": events, "ab_assignments": ab,
                     "support_tickets": tickets}.items():
        write_parquet(df, name)
        print(f"{name:16s} {len(df):>9,d} rows")

    save_answers("marketplace", compute_answers(cfg, users, orders, order_items, events, ab, tickets),
                 cfg["seed"])


# ---------------------------------------------------------------------------
# эталонные ответы (считаются по уже сгенерированным данным)
# ---------------------------------------------------------------------------

def experiment_frame(ab: pd.DataFrame, orders: pd.DataFrame, items: pd.DataFrame,
                     exp_id: str, end: str) -> tuple[pd.DataFrame, pd.DataFrame]:
    a = ab[ab.experiment_id == exp_id]
    ov = items.assign(v=items.price * items.qty).groupby("order_id")["v"].sum()
    o = orders.merge(a, on="user_id")
    o = o[(o.order_ts >= o.assigned_ts) & (o.order_ts < pd.Timestamp(end) + pd.Timedelta(days=1))]
    o = o.assign(value=ov.reindex(o.order_id).values)
    return a, o


def compute_answers(cfg, users, orders, items, events, ab, tickets) -> dict:
    exps = cfg["effects"]["experiments"]
    ans: dict = {}

    # SRM checkout_v2
    a = ab[ab.experiment_id == "exp_checkout_v2"]
    cnt = a.variant.value_counts()
    chi2, p = stats.chisquare([cnt["control"], cnt["test"]])
    ans["exp_checkout_v2"] = {"n_control": cnt["control"], "n_test": cnt["test"],
                              "srm_chi2": chi2, "srm_p": p, "decision": "broken"}

    # reco block: AOV на оплаченных заказах после назначения
    _, o = experiment_frame(ab, orders, items, "exp_reco_block", exps["exp_reco_block"]["end"])
    o = o[o.status == "paid"]
    c, t = o[o.variant == "control"].value, o[o.variant == "test"].value
    welch = stats.ttest_ind(t, c, equal_var=False)
    cnt = ab[ab.experiment_id == "exp_reco_block"].variant.value_counts()
    ans["exp_reco_block"] = {"aov_control": c.mean(), "aov_test": t.mean(),
                             "lift_rel": t.mean() / c.mean() - 1, "welch_p": welch.pvalue,
                             "srm_p": stats.chisquare([cnt["control"], cnt["test"]]).pvalue,
                             "decision": "rollout"}

    # banner: конверсия пользователя в оплаченный заказ
    a, o = experiment_frame(ab, orders, items, "exp_banner", exps["exp_banner"]["end"])
    buyers = set(o[o.status == "paid"].user_id)
    conv = a.assign(conv=a.user_id.isin(buyers)).groupby("variant")["conv"].agg(["sum", "count"])
    _, p_b, _, _ = stats.chi2_contingency([[conv.loc[v, "sum"], conv.loc[v, "count"] - conv.loc[v, "sum"]]
                                           for v in ("control", "test")], correction=False)
    cnt = a.variant.value_counts()
    ans["exp_banner"] = {"conv_control": conv.loc["control", "sum"] / conv.loc["control", "count"],
                         "conv_test": conv.loc["test", "sum"] / conv.loc["test", "count"],
                         "p_value": p_b,
                         "srm_p": stats.chisquare([cnt["control"], cnt["test"]]).pvalue,
                         "decision": "no_rollout"}

    bug = cfg["effects"]["android_bug"]
    ans["android_bug"] = {"platform": bug["platform"], "app_version": bug["app_version"],
                          "start": bug["start"], "end": bug["end"],
                          "step": "checkout -> purchase"}
    ans["delivery_city"] = dict(cfg["effects"]["delivery_city"])
    paid = orders[orders.status == "paid"]
    gmv = items.assign(v=items.price * items.qty).merge(paid[["order_id", "order_ts"]], on="order_id")
    ans["monthly_gmv"] = gmv.groupby(gmv.order_ts.dt.month)["v"].sum().round(2).to_dict()
    return ans


if __name__ == "__main__":
    main()
