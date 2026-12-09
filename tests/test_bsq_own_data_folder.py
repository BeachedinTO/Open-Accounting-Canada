"""Openbooks keeps its own folder and only ever copies out of the old one."""

import desktop_launcher as dl


def _old_books(tmp_path, monkeypatch):
    monkeypatch.delenv("SLOWBOOKS_DATA_DIR", raising=False)
    monkeypatch.setattr(dl.sys, "platform", "win32")
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    old = tmp_path / "SlowBooksPro"
    (old / "data" / "companies").mkdir(parents=True)
    (old / "data" / "companies" / "made-up.db").write_bytes(b"books")
    (old / "data" / "companies.json").write_text("{}")
    (old / ".env").write_text("PAYROLL_ENCRYPTION_SECRET=made-up\n")
    return old


def test_first_start_copies_and_leaves_the_original(tmp_path, monkeypatch):
    old = _old_books(tmp_path, monkeypatch)
    new = tmp_path / "OpenAccountingCanada"
    assert dl.copy_from_shared_folder()
    assert (new / "data" / "companies" / "made-up.db").read_bytes() == b"books"
    assert (new / ".env").read_text() == (old / ".env").read_text()
    assert (old / "data" / "companies" / "made-up.db").read_bytes() == b"books"


def test_a_second_start_never_overwrites_newer_books(tmp_path, monkeypatch):
    _old_books(tmp_path, monkeypatch)
    dl.copy_from_shared_folder()
    mine = tmp_path / "OpenAccountingCanada" / "data" / "companies" / "made-up.db"
    mine.write_bytes(b"newer")
    assert not dl.copy_from_shared_folder()
    assert mine.read_bytes() == b"newer"


def test_a_test_copy_works_on_a_copy_of_the_installed_books(tmp_path, monkeypatch):
    monkeypatch.delenv("SLOWBOOKS_DATA_DIR", raising=False)
    monkeypatch.setattr(dl.sys, "platform", "win32")
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    program = tmp_path / "unzipped"
    program.mkdir()
    (program / dl.TEST_COPY_MARKER).write_text("test copy")
    monkeypatch.setattr(dl, "FROZEN", True)
    monkeypatch.setattr(dl.sys, "executable", str(program / "SlowBooksPro.exe"))
    real = tmp_path / "OpenAccountingCanada"
    (real / "data" / "companies").mkdir(parents=True)
    (real / "data" / "companies" / "made-up.db").write_bytes(b"books")
    (real / ".env").write_text("PAYROLL_ENCRYPTION_SECRET=made-up\n")

    test = tmp_path / "OpenAccountingCanada-TestCopy"
    assert dl.get_data_dir() == test / "data"
    assert dl.copy_from_shared_folder()
    assert (test / ".env").read_text() == (real / ".env").read_text()
    (test / "data" / "companies" / "made-up.db").write_bytes(b"changed in test")
    assert (real / "data" / "companies" / "made-up.db").read_bytes() == b"books"


def test_a_test_copy_finds_books_still_in_the_shared_folder(tmp_path, monkeypatch):
    old = _old_books(tmp_path, monkeypatch)
    program = tmp_path / "unzipped"
    program.mkdir()
    (program / dl.TEST_COPY_MARKER).write_text("test copy")
    monkeypatch.setattr(dl, "FROZEN", True)
    monkeypatch.setattr(dl.sys, "executable", str(program / "SlowBooksPro.exe"))
    assert dl.copy_from_shared_folder()
    test = tmp_path / "OpenAccountingCanada-TestCopy"
    assert (test / "data" / "companies" / "made-up.db").read_bytes() == b"books"
    assert (old / "data" / "companies" / "made-up.db").read_bytes() == b"books"
