"""Бейзлайны на игрушечных данных: тесты проходят, когда src/recommenders.py написан верно."""
import pandas as pd
import pytest

from src.recommenders import ItemToItemRecommender, PopularRecommender

# u1: 1, 2 (товар 1 дважды) · u2: 1, 2, 3 · u3: 2, 3 · u4: 3, 4 · u5: 4
PAIRS = [(1, 1), (1, 1), (1, 2), (2, 1), (2, 2), (2, 3), (3, 2), (3, 3), (4, 3), (4, 4), (5, 4)]


@pytest.fixture()
def train():
    return pd.DataFrame(PAIRS, columns=["user_id", "item_id"])


def test_popular(train):
    model = PopularRecommender().fit(train)
    assert model.recommend(99, k=2) == [2, 3]  # новый пользователь
    assert model.recommend(3, k=2) == [1, 4]  # без виденных 2 и 3
    assert model.recommend(3, k=2, exclude_seen=False) == [2, 3]
    assert model.recommend(1, k=10) == [3, 4]  # больше нечего предложить


def test_similar_items(train):
    model = ItemToItemRecommender().fit(train)
    assert model.similar_items(1, k=3) == [2, 3]  # с товаром 4 близость 0
    assert model.similar_items(2, k=3) == [1, 3]


def test_item_to_item_recommend(train):
    model = ItemToItemRecommender().fit(train)
    assert model.recommend(4, k=2) == [2, 1]  # по убыванию скора
    assert model.recommend(1, k=2) == [3, 4]  # 4 — добивка популярным
    assert model.recommend(5, k=3) == [3, 2, 1]
    assert model.recommend(99, k=2) == [2, 3]  # новый пользователь — популярное
