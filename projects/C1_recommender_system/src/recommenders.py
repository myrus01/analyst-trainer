"""Бейзлайны рекомендаций: популярное и item-to-item. ALS — в ноутбуке 03_als."""
from __future__ import annotations

import pandas as pd


class PopularRecommender:
    """Рекомендует самые популярные товары.

    Популярность — число уникальных пользователей, взаимодействовавших с товаром в train;
    при равенстве выше товар с меньшим item_id.
    """

    def fit(self, train: pd.DataFrame) -> "PopularRecommender":
        """train: колонки user_id, item_id. Запоминает рейтинг товаров и что видел каждый пользователь."""
        raise NotImplementedError

    def recommend(self, user_id, k: int = 10, exclude_seen: bool = True) -> list:
        """Топ-k товаров; при exclude_seen=True — без товаров, которые пользователь уже видел в train.

        Новому пользователю — просто топ-k. Если подходящих товаров меньше k, список короче.
        """
        raise NotImplementedError


class ItemToItemRecommender:
    """Item-to-item: косинусная близость товаров по пользователям.

    Матрица пользователь × товар бинарная: 1 — было хотя бы одно взаимодействие (повторы не важны).
    """

    def fit(self, train: pd.DataFrame) -> "ItemToItemRecommender":
        """train: колонки user_id, item_id."""
        raise NotImplementedError

    def similar_items(self, item_id, k: int = 10) -> list:
        """До k товаров с положительной близостью к item_id (без него самого), по убыванию близости;
        при равенстве — меньший item_id."""
        raise NotImplementedError

    def recommend(self, user_id, k: int = 10, exclude_seen: bool = True) -> list:
        """Скор товара-кандидата — сумма его близостей к товарам пользователя из train.

        Кандидаты — товары с положительным скором (без уже виденных при exclude_seen=True),
        по убыванию скора, при равенстве — меньший item_id. Если кандидатов меньше k, список
        добивается популярными (как в PopularRecommender), без повторов и без виденных.
        """
        raise NotImplementedError
