"""Campanhas do site: normaliza a origem de uma visita (UTM, site de onde veio e navegador)."""

from __future__ import annotations

import re
from dataclasses import dataclass
from urllib.parse import urlsplit

_APELIDOS = {
    "ig": "instagram", "insta": "instagram", "instagram.com": "instagram",
    "fb": "facebook", "facebook.com": "facebook", "meta": "facebook",
    "wa": "whatsapp", "zap": "whatsapp", "whats": "whatsapp",
    "google.com": "google", "yt": "youtube", "youtube.com": "youtube",
    "linkedin.com": "linkedin", "tiktok.com": "tiktok",
}  # fmt: skip
# Domínio de onde a pessoa veio → fonte, quando o link não tem UTM.
_DOMINIOS = (
    ("instagram.com", "instagram"), ("facebook.com", "facebook"), ("fb.com", "facebook"),
    ("whatsapp", "whatsapp"), ("wa.me", "whatsapp"), ("google.", "google"), ("bing.com", "bing"),
    ("youtube.com", "youtube"), ("linkedin.com", "linkedin"), ("lnkd.in", "linkedin"),
    ("tiktok.com", "tiktok"),
)  # fmt: skip
_ROBOS = re.compile(
    r"bot|crawl|spider|slurp|facebookexternalhit|meta-externalagent|preview|headless|lighthouse"
    r"|curl|wget|python-requests|httpx|monitor",
    re.IGNORECASE,
)
_CELULAR = re.compile(r"mobi|android|iphone|ipad", re.IGNORECASE)
_SEGURO = re.compile(r"[^a-z0-9._ -]+")


@dataclass(frozen=True, slots=True)
class Origem:
    fonte: str | None
    meio: str | None
    campanha: str | None
    conteudo: str | None
    referencia: str | None


def _limpar(valor: str | None, maximo: int) -> str | None:
    if not valor:
        return None
    texto = _SEGURO.sub("", valor.strip().lower())[:maximo].strip()
    return texto or None


def dominio(url: str | None) -> str | None:
    if not url:
        return None
    try:
        host = urlsplit(url).hostname or ""
    except ValueError:
        return None
    host = host.removeprefix("www.").removeprefix("m.").removeprefix("l.").removeprefix("lm.")
    return host[:120] or None


def eh_robo(navegador: str | None) -> bool:
    return not navegador or bool(_ROBOS.search(navegador))


def eh_celular(navegador: str | None) -> bool:
    return bool(navegador and _CELULAR.search(navegador))


def origem_da_visita(
    *,
    fonte: str | None,
    meio: str | None,
    campanha: str | None,
    conteudo: str | None,
    referencia: str | None,
    navegador: str | None,
    proprio: tuple[str, ...] = ("sistemaserrano.com.br",),
) -> Origem:
    """UTM tem prioridade; sem UTM, deduz pelo site de onde veio ou pelo navegador do app."""
    ref = dominio(referencia)
    if ref and any(ref == p or ref.endswith("." + p) for p in proprio):
        ref = None  # navegação dentro do próprio site não é origem
    f = _limpar(fonte, 60)
    f = _APELIDOS.get(f or "", f)
    if f is None and ref:
        f = next((nome for trecho, nome in _DOMINIOS if trecho in ref), ref)
    if f is None and navegador:
        # Navegador interno dos apps, quando o link não manda a referência.
        if "Instagram" in navegador:
            f = "instagram"
        elif "FBAN" in navegador or "FBAV" in navegador:
            f = "facebook"
    return Origem(
        fonte=f,
        meio=_limpar(meio, 60),
        campanha=_limpar(campanha, 100),
        conteudo=_limpar(conteudo, 100),
        referencia=ref,
    )
