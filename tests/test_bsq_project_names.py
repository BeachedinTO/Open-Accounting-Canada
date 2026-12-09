"""Customers named by project address: different street numbers are
different places, not a duplicate."""

from app.services.duplicate_detection import similarity


def test_different_numbers_are_not_duplicates():
    assert similarity("12 Elm Street", "14 Elm Street") == 0.0
    assert similarity("12 Elm Street", "12 Elm Street.") == 1.0
