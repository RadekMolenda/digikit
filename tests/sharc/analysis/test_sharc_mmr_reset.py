"""Reset-table parsing stays explicit and rejects contradictory inputs."""

import pytest

from tools.sharc_dev.sharc_mmr_reset import parse_reset_tables


def test_reads_concrete_rows_and_deduplicates_identical_facts():
    text = """Register Address Reset
0x3108D004 CGU0_PLLCTL PLL Control Register 0x00000000
0x3108D008 CGU0_STAT Status Register 0x0000000F
0x3108D004 CGU0_PLLCTL PLL Control Register 0x00000000
0x10000000 NOT_A_REGISTER Synthetic address 0x00000000
0x3108D000 CGU0_CTL Unspecified reset varies
"""
    assert parse_reset_tables(text) == {
        0x3108D004: (0, "CGU0_PLLCTL"),
        0x3108D008: (15, "CGU0_STAT"),
    }


def test_conflicting_reset_fact_is_an_error():
    with pytest.raises(ValueError, match="conflicting reset values"):
        parse_reset_tables(
            "0x3108D008 CGU0_STAT Status 0x0000000F\n"
            "0x3108D008 CGU0_STAT Status 0x00000005\n"
        )


def test_missing_reset_table_is_an_error():
    with pytest.raises(ValueError, match="no ADSP-2156x"):
        parse_reset_tables("not a reset register extraction")


def test_instance_row_wins_over_generic_dde_template_row():
    # The 2453-page HWR revision prints a generic DDE_ table at DMA35's addresses.
    text = """0x31026108   DDE_CFG       DDE Configuration Register     0x00000220
0x31026130   DDE_STAT      DDE Status Register            0x0000B000
0x3102614C   DDE_BWMCNT_CUR DDE Bandwidth Monitor Count Current Register 0x00000000
0x31026108   DMA35_CFG     DMA35 Configuration Register   0x00000000
0x31026130   DMA35_STAT    DMA35 Status Register          0x00006000
"""
    assert parse_reset_tables(text) == {
        0x31026108: (0, "DMA35_CFG"),
        0x31026130: (0x6000, "DMA35_STAT"),
        0x3102614C: (0, "DDE_BWMCNT_CUR"),
    }


def test_conflicting_template_rows_are_an_error():
    with pytest.raises(ValueError, match="conflicting reset values"):
        parse_reset_tables(
            "0x31026108 DDE_CFG Configuration 0x00000220\n"
            "0x31026108 DDE_CFG Configuration 0x00000000\n"
        )
