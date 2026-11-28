"""Read concrete reset facts from the public ADSP-2156x HWR register tables.

Input is tools/devtools/refstext.py's extraction, never a DSP capture. This supplies
reset values only; it does not emulate register side effects or ROM handoff.

The revision analog.com serves since 2026 (2453 pages) adds a generic DMA register
table whose rows are named `DDE_*` and printed at DMA35's addresses with other reset
values. Such a row describes the register layout of every channel, not one register,
so an instance row (`DMA35_*`) at the same address wins over it; a template row only
fills an address no instance row names.
"""

from __future__ import annotations

import re

_ROW = re.compile(r"^(0x[0-9a-fA-F]{8})\s+(\S+)\s+.+?\s+(0x[0-9a-fA-F]{8})\s*$")
_TEMPLATE_PREFIXES = ("DDE_",)


def _add(
    table: dict[int, tuple[int, str]], address: int, reset: int, name: str
) -> None:
    previous = table.get(address)
    if previous is not None and previous[0] != reset:
        raise ValueError(
            f"conflicting reset values at {address:#x}: {previous[0]:#x} and {reset:#x}"
        )
    table[address] = reset, name


def parse_reset_tables(text: str) -> dict[int, tuple[int, str]]:
    registers: dict[int, tuple[int, str]] = {}
    templates: dict[int, tuple[int, str]] = {}
    for line in text.splitlines():
        match = _ROW.match(line)
        if match is None:
            continue
        address, name, reset = int(match[1], 16), match[2], int(match[3], 16)
        if not 0x30000000 <= address < 0x32000000:
            continue
        target = templates if name.startswith(_TEMPLATE_PREFIXES) else registers
        _add(target, address, reset, name)
    for address, row in templates.items():
        registers.setdefault(address, row)
    if not registers:
        raise ValueError("no ADSP-2156x peripheral reset table rows found")
    return registers
