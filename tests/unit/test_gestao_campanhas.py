"""Origem das visitas do site: UTM, site de onde veio, navegador do Instagram e robôs."""

from __future__ import annotations

from sistemacampero.domain.gestao.campanhas import eh_celular, eh_robo, origem_da_visita

IG = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)"
    " Mobile/15E148 Instagram 300.0.0.0"
)
CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"


def _o(**k: str | None) -> tuple[str | None, str | None]:
    base: dict[str, str | None] = dict.fromkeys(
        ("fonte", "meio", "campanha", "conteudo", "referencia", "navegador")
    )
    o = origem_da_visita(**{**base, **k})  # type: ignore[arg-type]
    return o.fonte, o.campanha


def test_utm_tem_prioridade_e_e_normalizada() -> None:
    assert _o(fonte=" IG ", campanha="Story-Dez", referencia="https://google.com/") == (
        "instagram", "story-dez",
    )  # fmt: skip
    assert _o(fonte="<script>x", campanha="a" * 300)[0] == "scriptx"
    assert len(_o(fonte="x", campanha="a" * 300)[1] or "") == 100


def test_sem_utm_deduz_pelo_site_ou_pelo_app() -> None:
    assert _o(referencia="https://l.instagram.com/?u=x") == ("instagram", None)
    assert _o(referencia="https://www.google.com.br/") == ("google", None)
    assert _o(referencia="https://blog.exemplo.com/post") == ("blog.exemplo.com", None)
    assert _o(navegador=IG) == ("instagram", None)
    assert _o(navegador=CHROME) == (None, None)
    # navegar dentro do próprio site não é origem
    assert _o(referencia="https://sistemaserrano.com.br/privacidade") == (None, None)


def test_robos_e_aparelho() -> None:
    assert eh_robo("facebookexternalhit/1.1") and eh_robo("Googlebot/2.1") and eh_robo(None)
    assert not eh_robo(IG) and not eh_robo(CHROME)
    assert eh_celular(IG) and not eh_celular(CHROME)
