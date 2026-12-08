"""Статистические функции: тесты проходят, когда src/abstats.py написан верно."""
import numpy as np
import pytest

from src.abstats import bootstrap_ci, srm_check, two_proportion_ztest, welch_ttest


def test_srm_balanced_split():
    chi2, p = srm_check(5000, 5000)
    assert chi2 == pytest.approx(0, abs=1e-12)
    assert p == pytest.approx(1)


def test_srm_known_values():
    chi2, p = srm_check(4900, 5100)
    assert chi2 == pytest.approx(4.0)
    assert p == pytest.approx(0.0455003, rel=1e-4)


def test_srm_unequal_plan():
    chi2, p = srm_check(380, 620, expected_test_share=0.6)
    assert chi2 == pytest.approx(5 / 3)
    assert p == pytest.approx(0.1967056, rel=1e-4)


def test_ztest_known_values():
    r = two_proportion_ztest(100, 1000, 130, 1000)
    assert r["diff"] == pytest.approx(0.03)
    assert r["z"] == pytest.approx(2.1027406, rel=1e-5)
    assert r["p_value"] == pytest.approx(0.0354885, rel=1e-4)
    assert r["ci_low"] == pytest.approx(0.0020679, rel=1e-3)
    assert r["ci_high"] == pytest.approx(0.0579321, rel=1e-4)


def test_ztest_negative_effect_unequal_groups():
    r = two_proportion_ztest(480, 4000, 410, 3800)
    assert r["diff"] == pytest.approx(-0.0121053, rel=1e-4)
    assert r["z"] == pytest.approx(-1.6807739, rel=1e-5)
    assert r["p_value"] == pytest.approx(0.0928068, rel=1e-4)
    assert r["ci_low"] == pytest.approx(-0.0262020, rel=1e-4)
    assert r["ci_high"] == pytest.approx(0.0019915, rel=1e-3)


def test_ztest_alpha_changes_only_ci():
    r95 = two_proportion_ztest(100, 1000, 130, 1000)
    r90 = two_proportion_ztest(100, 1000, 130, 1000, alpha=0.10)
    assert r90["p_value"] == pytest.approx(r95["p_value"])
    assert r90["ci_low"] == pytest.approx(0.0065587, rel=1e-4)
    assert r90["ci_high"] == pytest.approx(0.0534413, rel=1e-4)


def test_welch_known_values():
    r = welch_ttest(np.array([1, 2, 3, 4, 5.0]), np.array([2, 4, 6, 8, 10, 12.0]))
    assert r["diff"] == pytest.approx(4.0)
    assert r["t"] == pytest.approx(2.3763541, rel=1e-5)
    assert r["df"] == pytest.approx(6.9722557, rel=1e-5)
    assert r["p_value"] == pytest.approx(0.0492843, rel=1e-4)
    assert r["ci_low"] == pytest.approx(0.0165313, rel=1e-3)
    assert r["ci_high"] == pytest.approx(7.9834687, rel=1e-5)


@pytest.fixture(scope="module")
def samples():
    rng = np.random.default_rng(42)
    return rng.normal(10, 2, 2000), rng.normal(10.5, 2, 2000)


def test_bootstrap_is_deterministic(samples):
    a, b = samples
    assert tuple(bootstrap_ci(a, b, n_boot=2000, seed=1)) == tuple(bootstrap_ci(a, b, n_boot=2000, seed=1))


def test_bootstrap_close_to_normal_theory(samples):
    a, b = samples
    low, high = bootstrap_ci(a, b, n_boot=5000, seed=0)
    diff = b.mean() - a.mean()
    se = np.sqrt(a.var(ddof=1) / len(a) + b.var(ddof=1) / len(b))
    assert low < diff < high
    assert low == pytest.approx(diff - 1.959964 * se, abs=0.15 * se)
    assert high == pytest.approx(diff + 1.959964 * se, abs=0.15 * se)


def test_bootstrap_shift_and_other_statistics(samples):
    a, b = samples
    low, high = bootstrap_ci(a, b, stat=np.median, n_boot=2000, seed=3)
    low5, high5 = bootstrap_ci(a, b + 5, stat=np.median, n_boot=2000, seed=3)
    assert low < high
    assert (low5, high5) == pytest.approx((low + 5, high + 5))
