"""Serrano OS: o "hoje" e as horas do time são no fuso de Brasília, não no do servidor (UTC)."""

from __future__ import annotations

from datetime import date, datetime
from zoneinfo import ZoneInfo

FUSO = ZoneInfo("America/Sao_Paulo")


def hoje_local() -> date:
    return datetime.now(FUSO).date()


def no_fuso(instante: datetime) -> datetime:
    return instante.astimezone(FUSO)
