"""CLI: ``sistemacampero db migrar``, ``api``, ``worker``, ``assinatura`` e ``login-local``."""

from __future__ import annotations

import argparse
import os
import sys

from sistemacampero.infrastructure.logging_config import configurar_logs


def _dsn(args: argparse.Namespace) -> str:
    dsn = args.database_url or os.environ.get("DATABASE_URL")
    if not dsn:
        sys.exit("Informe --database-url ou a variável DATABASE_URL.")
    return str(dsn)


def _migrar(args: argparse.Namespace) -> int:
    from sistemacampero.infrastructure.persistence import migrations

    dsn = _dsn(args)
    if args.criar_banco:
        migrations.criar_banco_se_preciso(dsn)
    feitas = migrations.aplicar(dsn, bootstrap=args.bootstrap)
    if args.senha_backend_local:
        senha = os.environ.get("CAMPERO_BACKEND_SENHA")
        if not senha:
            sys.exit("--senha-backend-local exige a variável CAMPERO_BACKEND_SENHA.")
        migrations.definir_senha_backend(dsn, senha)
    print(f"{len(feitas)} migration(s) aplicada(s): {', '.join(feitas) or '-'}")
    return 0


def _api(args: argparse.Namespace) -> int:
    import uvicorn

    uvicorn.run(
        "sistemacampero.interfaces.api.app:create_app",
        factory=True,
        host=args.host,
        port=args.port,
        reload=args.reload,
        proxy_headers=True,
        forwarded_allow_ips="*",
        log_config=None,
    )
    return 0


def _worker(_: argparse.Namespace) -> int:
    from sistemacampero.interfaces.worker import main as worker_main

    return worker_main()


_PEDIDOS = (
    "select p.criado_em, o.nome, o.slug, p.plano_codigo, p.ciclo, p.telefone, p.mensagem"
    " from public.pedidos_assinatura p join public.organizacoes o on o.id = p.organizacao_id"
    " where p.status = 'aberto' order by p.criado_em"
)


def _assinatura(args: argparse.Namespace) -> int:
    """Pedidos do painel e ativação manual (enquanto o pagamento não é automático)."""
    import psycopg
    from psycopg.rows import dict_row

    with psycopg.connect(_dsn(args), row_factory=dict_row) as conn:
        if args.acao == "pedidos":
            linhas = conn.execute(_PEDIDOS).fetchall()
            for p in linhas:
                print(
                    f"{p['criado_em']:%d/%m %H:%M}  {p['nome']} ({p['slug']})  "
                    f"{p['plano_codigo']} {p['ciclo']}  {p['telefone'] or ''}  "
                    f"{p['mensagem'] or ''}"
                )
            print(f"{len(linhas)} pedido(s) em aberto.")
            return 0
        org = conn.execute(
            "select id, nome from public.organizacoes where slug = %s or id::text = %s",
            (args.org, args.org),
        ).fetchone()
        if org is None:
            sys.exit(f"Organização não encontrada: {args.org}")
        if args.acao == "ativar":
            conn.execute(
                "update public.assinaturas set plano_codigo = %s, status = 'ativa', inicio = now(),"
                " fim = now() + make_interval(months => %s) where organizacao_id = %s",
                (args.plano, args.meses, org["id"]),
            )
            conn.execute(
                "update public.pedidos_assinatura set status = 'atendido'"
                " where organizacao_id = %s and status = 'aberto'",
                (org["id"],),
            )
            print(f"{org['nome']}: plano {args.plano} ativo por {args.meses} mês(es).")
        else:
            conn.execute(
                "update public.assinaturas set status = 'suspensa' where organizacao_id = %s",
                (org["id"],),
            )
            print(f"{org['nome']}: assinatura suspensa (dados mantidos, envios bloqueados).")
    return 0


def gerar_token_local(
    *, usuario_id: str, email: str, segredo: str, issuer: str | None, horas: float
) -> str:
    """Token no mesmo formato do Supabase Auth, assinado com o segredo do login offline."""
    import time

    import jwt

    agora = int(time.time())
    claims: dict[str, object] = {
        "sub": usuario_id,
        "email": email,
        "aud": "authenticated",
        "role": "authenticated",
        "iat": agora,
        "exp": agora + int(horas * 3600),
    }
    if issuer:
        claims["iss"] = issuer
    return jwt.encode(claims, segredo, algorithm="HS256")


def _login_local(args: argparse.Namespace) -> int:
    """Entra no painel sem internet: gera o link com um token assinado localmente."""
    import psycopg

    from sistemacampero.infrastructure.config import Settings

    cfg = Settings()
    if cfg.login_local_segredo is None:
        sys.exit("Defina LOGIN_LOCAL_SEGREDO (32 caracteres ou mais) no .env.casa.")
    segredo = cfg.login_local_segredo.get_secret_value()
    if len(segredo) < 32:
        sys.exit("LOGIN_LOCAL_SEGREDO precisa ter 32 caracteres ou mais.")
    # auth.users não é legível pelo papel da aplicação: use --database-url com o dono do banco.
    with psycopg.connect(_dsn(args)) as conn:
        linha = conn.execute(
            "select id::text, email::text from auth.users where lower(email) = lower(%s) limit 1",
            (args.email,),
        ).fetchone()
    if linha is None:
        sys.exit(
            f"Nenhuma conta com o e-mail {args.email} neste banco (entre online uma vez antes)."
        )
    token = gerar_token_local(
        usuario_id=linha[0],
        email=linha[1],
        segredo=segredo,
        issuer=cfg.jwt_issuer,
        horas=args.horas,
    )
    print(f"{args.painel.rstrip('/')}/#login-local={token}")
    return 0


def main(argv: list[str] | None = None) -> int:
    configurar_logs(os.environ.get("LOG_LEVEL", "INFO"), json_=False)
    parser = argparse.ArgumentParser(prog="sistemacampero")
    sub = parser.add_subparsers(dest="comando", required=True)

    db = sub.add_parser("db", help="banco de dados").add_subparsers(dest="acao", required=True)
    migrar = db.add_parser("migrar", help="aplica supabase/migrations pendentes")
    migrar.add_argument("--database-url")
    migrar.add_argument(
        "--bootstrap",
        action="store_true",
        help="cria papéis/schemas do Supabase num PostGIS comum (só dev/teste)",
    )
    migrar.add_argument("--criar-banco", action="store_true", help="cria o banco se não existir")
    migrar.add_argument(
        "--senha-backend-local",
        action="store_true",
        help="define a senha de campero_backend com CAMPERO_BACKEND_SENHA (só dev/teste)",
    )
    migrar.set_defaults(func=_migrar)

    api = sub.add_parser("api", help="sobe a API (uvicorn)")
    api.add_argument("--host", default="0.0.0.0")
    api.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8000")))
    api.add_argument("--reload", action="store_true")
    api.set_defaults(func=_api)

    sub.add_parser("worker", help="processa a fila de jobs").set_defaults(func=_worker)

    ass = sub.add_parser("assinatura", help="pedidos e ativação de planos").add_subparsers(
        dest="acao", required=True
    )
    pedidos = ass.add_parser("pedidos", help="lista os pedidos feitos pelo painel")
    pedidos.add_argument("--database-url")
    ativar = ass.add_parser("ativar", help="ativa o plano depois do pagamento")
    ativar.add_argument("org", help="slug ou id da organização")
    ativar.add_argument("--plano", required=True, choices=["produtor", "fazenda", "grupo"])
    ativar.add_argument("--meses", type=int, default=1)
    ativar.add_argument("--database-url")
    suspender = ass.add_parser("suspender", help="suspende (falta de pagamento)")
    suspender.add_argument("org", help="slug ou id da organização")
    suspender.add_argument("--database-url")
    for p in (pedidos, ativar, suspender):
        p.set_defaults(func=_assinatura)

    login = sub.add_parser("login-local", help="link de acesso ao painel sem internet")
    login.add_argument("--email", required=True, help="e-mail de uma conta que já existe no banco")
    login.add_argument("--horas", type=float, default=12, help="validade do acesso (padrão: 12 h)")
    login.add_argument("--painel", default="http://localhost:5173", help="endereço do painel local")
    login.add_argument("--database-url", help="conexão com o dono do banco (lê auth.users)")
    login.set_defaults(func=_login_local)

    args = parser.parse_args(argv)
    resultado: int = args.func(args)
    return resultado


if __name__ == "__main__":
    raise SystemExit(main())
