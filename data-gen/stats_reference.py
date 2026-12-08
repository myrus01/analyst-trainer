"""Эталонные значения scipy/statsmodels для unit-тестов статистики в приложении.

Запуск:  python stats_reference.py   ->  app/tests/fixtures/stats-reference.json
Здесь нет ответов к задачам — только значения функций распределений, тестов и мощности.
"""

import json
import warnings
from pathlib import Path

import numpy as np
from scipy import special, stats
from statsmodels.stats.power import NormalIndPower
from statsmodels.stats.proportion import (
    confint_proportions_2indep,
    proportion_effectsize,
    proportions_ztest,
)

OUT = Path(__file__).resolve().parent.parent / "app" / "tests" / "fixtures" / "stats-reference.json"


def f(x):
    return float(x)


def main() -> None:
    ref: dict = {}

    xs = [-8, -5, -3.5, -2, -1.96, -1, -0.3, 0, 0.25, 1, 1.645, 2.5, 4, 6, 9]
    ref["norm_cdf"] = [[x, f(stats.norm.cdf(x))] for x in xs]
    ref["norm_sf"] = [[x, f(stats.norm.sf(x))] for x in xs]
    ps = [1e-12, 1e-6, 0.001, 0.01, 0.025, 0.05, 0.1, 0.3, 0.5, 0.7, 0.8, 0.9, 0.95, 0.975, 0.99, 0.999999]
    ref["norm_ppf"] = [[p, f(stats.norm.ppf(p))] for p in ps]

    ref["gammaln"] = [[x, f(special.gammaln(x))] for x in [0.1, 0.5, 1, 1.5, 2, 3.7, 10, 50.5, 171, 1000.25]]
    ref["gammainc"] = [
        [a, x, f(special.gammainc(a, x)), f(special.gammaincc(a, x))]
        for a, x in [(0.5, 0.1), (0.5, 3), (1, 1), (2.5, 1), (2.5, 10), (10, 5), (10, 15), (50, 40), (50, 70)]
    ]
    ref["betainc"] = [
        [a, b, x, f(special.betainc(a, b, x))]
        for a, b, x in [(0.5, 0.5, 0.2), (1, 1, 0.3), (2, 3, 0.4), (5, 0.5, 0.9), (10, 20, 0.3), (50, 50, 0.55), (0.5, 15, 0.01)]
    ]

    tgrid = [(-3, 1), (-2.1, 5), (-0.5, 10), (0, 3), (0.7, 2), (1.3, 30), (2.0, 15), (2.6, 100), (4, 7), (12, 4)]
    ref["t_cdf"] = [[t, df, f(stats.t.cdf(t, df))] for t, df in tgrid]
    pgrid = [(0.001, 3), (0.025, 5), (0.05, 10), (0.1, 1), (0.5, 7), (0.9, 2), (0.95, 30), (0.975, 12), (0.995, 60), (0.9999, 4)]
    ref["t_ppf"] = [[p, df, f(stats.t.ppf(p, df))] for p, df in pgrid]

    cgrid = [(0.5, 1), (3.84, 1), (6.635, 1), (21.37, 1), (5, 3), (12, 5), (30, 20), (80, 60), (0.01, 2)]
    ref["chi2_sf"] = [[x, k, f(stats.chi2.sf(x, k))] for x, k in cgrid]
    ref["chi2_cdf"] = [[x, k, f(stats.chi2.cdf(x, k))] for x, k in cgrid]

    bgrid = [(0, 10, 0.1), (3, 10, 0.25), (7, 20, 0.3), (15, 30, 0.5), (2, 50, 0.02), (45, 50, 0.9), (120, 1000, 0.11)]
    ref["binom_pmf"] = [[k, n, p, f(stats.binom.pmf(k, n, p))] for k, n, p in bgrid]
    ref["binom_cdf"] = [[k, n, p, f(stats.binom.cdf(k, n, p))] for k, n, p in bgrid]
    pogrid = [(0, 0.5), (2, 3), (5, 4.2), (10, 7.5), (30, 25), (1, 12)]
    ref["poisson_pmf"] = [[k, lam, f(stats.poisson.pmf(k, lam))] for k, lam in pogrid]
    ref["poisson_cdf"] = [[k, lam, f(stats.poisson.cdf(k, lam))] for k, lam in pogrid]
    ref["geom_pmf"] = [[k, p, f(stats.geom.pmf(k, p))] for k, p in [(1, 0.3), (4, 0.2), (10, 0.05)]]
    hgrid = [(0, 100, 5, 10), (1, 100, 5, 10), (2, 50, 10, 8), (3, 500, 40, 30)]  # k, N, K, n
    ref["hypergeom_pmf"] = [[k, N, K, n, f(stats.hypergeom.pmf(k, N, K, n))] for k, N, K, n in hgrid]
    ref["hypergeom_cdf"] = [[k, N, K, n, f(stats.hypergeom.cdf(k, N, K, n))] for k, N, K, n in hgrid]
    ref["comb"] = [[n, k, f(special.comb(n, k, exact=True))] for n, k in [(5, 2), (10, 3), (52, 5), (60, 30), (100, 3)]]

    # z-тест для двух долей (объединённая оценка); statsmodels считает z для p1 - p2
    zgrid = [(120, 1000, 150, 1000), (500, 10000, 560, 10000), (30, 200, 31, 210), (4012, 6405, 4400, 6939)]
    ref["prop_ztest"] = []
    for x1, n1, x2, n2 in zgrid:
        z, p = proportions_ztest([x1, x2], [n1, n2])
        lo, hi = confint_proportions_2indep(x2, n2, x1, n1, method="wald", compare="diff", alpha=0.05)
        ref["prop_ztest"].append({"x1": x1, "n1": n1, "x2": x2, "n2": n2, "z_1minus2": f(z), "p": f(p), "ci_2minus1": [f(lo), f(hi)]})

    ref["chisquare"] = []
    for obs in ([6405, 6939], [5000, 5010], [100, 120, 80]):
        r = stats.chisquare(obs)
        ref["chisquare"].append({"obs": obs, "chi2": f(r.statistic), "p": f(r.pvalue)})

    # Welch t-тест по сводным статистикам
    ref["welch"] = []
    rng = np.random.default_rng(7)
    for m1, s1, n1, m2, s2, n2 in [(100, 20, 50, 108, 25, 60), (25000, 18000, 9000, 25800, 19000, 9100), (5, 1, 8, 6, 3, 5)]:
        a = rng.normal(m1, s1, n1)
        b = rng.normal(m2, s2, n2)
        r = stats.ttest_ind(b, a, equal_var=False)
        ci = r.confidence_interval(0.95)
        ref["welch"].append({
            "m1": f(a.mean()), "v1": f(a.var(ddof=1)), "n1": n1,
            "m2": f(b.mean()), "v2": f(b.var(ddof=1)), "n2": n2,
            "t": f(r.statistic), "df": f(r.df), "p": f(r.pvalue), "ci": [f(ci.low), f(ci.high)],
        })

    # Манн — Уитни: асимптотика с поправкой на связи и непрерывность
    rng2 = np.random.default_rng(11)
    ref["mannwhitney"] = []
    for n1, n2, shift in [(40, 35, 0.0), (60, 80, 0.4), (200, 180, 0.15)]:
        a = np.round(rng2.exponential(1.0, n1) * 4) / 4  # округление даёт связи
        b = np.round((rng2.exponential(1.0, n2) + shift) * 4) / 4
        r = stats.mannwhitneyu(b, a, alternative="two-sided", method="asymptotic")
        ref["mannwhitney"].append({"control": a.tolist(), "test": b.tolist(), "u": f(r.statistic), "p": f(r.pvalue)})

    # мощность и размер выборки — как в калькуляторе дизайна
    analysis = NormalIndPower()
    ref["sample_size"] = []
    for p0, p1, alpha, power, ratio, alt in [
        (0.10, 0.11, 0.05, 0.8, 1, "two-sided"),
        (0.05, 0.055, 0.05, 0.8, 1, "two-sided"),
        (0.30, 0.33, 0.01, 0.9, 1, "two-sided"),
        (0.02, 0.025, 0.05, 0.8, 2, "two-sided"),
        (0.12, 0.13, 0.05, 0.8, 1, "larger"),
        (0.50, 0.52, 0.10, 0.95, 1, "two-sided"),
        (0.15, 0.12, 0.05, 0.8, 1, "two-sided"),
    ]:
        es = proportion_effectsize(p1, p0)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            n1 = analysis.solve_power(effect_size=es, nobs1=None, alpha=alpha, power=power, ratio=ratio, alternative=alt)
        ref["sample_size"].append({"p0": p0, "p1": p1, "alpha": alpha, "power": power, "ratio": ratio, "alternative": alt, "h": f(es), "n1": f(n1)})
    ref["power"] = []
    for h, n1, alpha, ratio, alt in [(0.05, 3000, 0.05, 1, "two-sided"), (0.1, 500, 0.05, 1, "larger"), (0.02, 20000, 0.01, 1.5, "two-sided"), (-0.08, 1500, 0.05, 1, "two-sided")]:
        ref["power"].append({"h": h, "n1": n1, "alpha": alpha, "ratio": ratio, "alternative": alt, "power": f(analysis.power(h, n1, alpha, ratio=ratio, alternative=alt))})

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(ref, indent=1), encoding="utf-8")
    print(f"ok -> {OUT}")


if __name__ == "__main__":
    main()
