"""bsq: a company file from Open Accounting Canada on SlowBooks 2.23.5 opens."""

from app.services import migration_floor


def test_files_at_a_bsq_revision_are_not_refused():
    for revision in sorted(migration_floor.BSQ_REVISIONS):
        assert migration_floor.refusal([revision]) is None, revision


def test_upstream_files_below_the_floor_are_still_refused():
    assert migration_floor.refusal(["915defbcc493"]) is not None
