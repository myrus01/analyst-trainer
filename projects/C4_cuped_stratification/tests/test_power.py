"""Мощность и длительность: тесты проходят, когда src/power.py написан верно."""
from src.power import duration_days, sample_size_per_group


def test_sample_size():
    assert sample_size_per_group(10, 1) == 1570
    assert sample_size_per_group(10, 1, power=0.9) == 2102
    assert sample_size_per_group(10, 2) == 393  # вдвое больший MDE — вчетверо меньше выборка (с округлением)


def test_duration():
    assert duration_days(1570, 500, traffic_share=0.5) == 13
    assert duration_days(100, 1000) == 1
    assert duration_days(1000, 100, groups=3) == 30
