from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from typing import Optional
import os, json, tempfile, logging
from supabase import create_client, Client
from google.cloud import bigquery
from google.oauth2 import service_account
from dotenv import load_dotenv

load_dotenv()
logging.basicConfig(level=logging.INFO)
log = logging.getLogger("api")

app = FastAPI(title="Fechamento 2026 API", version="3.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    return JSONResponse(status_code=500, content={"detail": str(exc)})

# ──────────────────────────────────────────────────────────────────
# Clientes
# ──────────────────────────────────────────────────────────────────

_sb: Client | None = None

def get_sb() -> Client:
    global _sb
    if _sb is None:
        url = os.getenv("SUPABASE_URL")
        key = os.getenv("SUPABASE_SERVICE_KEY")
        if not url or not key:
            raise RuntimeError("SUPABASE_URL e SUPABASE_SERVICE_KEY obrigatórios no .env")
        _sb = create_client(url, key)
    return _sb

def get_bq() -> bigquery.Client:
    creds = service_account.Credentials.from_service_account_info({
        "type":                        os.getenv("GCP_TYPE"),
        "project_id":                  os.getenv("GCP_PROJECT_ID"),
        "private_key_id":              os.getenv("GCP_PRIVATE_KEY_ID"),
        "private_key":                 os.getenv("GCP_PRIVATE_KEY", "").replace("\\n", "\n"),
        "client_email":                os.getenv("GCP_CLIENT_EMAIL"),
        "client_id":                   os.getenv("GCP_CLIENT_ID"),
        "auth_uri":                    os.getenv("GCP_AUTH_URI"),
        "token_uri":                   os.getenv("GCP_TOKEN_URI"),
        "auth_provider_x509_cert_url": os.getenv("GCP_AUTH_PROVIDER_X509_CERT_URL"),
        "client_x509_cert_url":        os.getenv("GCP_CLIENT_X509_CERT_URL"),
    })
    return bigquery.Client(credentials=creds, project=os.getenv("BQ_PROJECT_ID"))

# ──────────────────────────────────────────────────────────────────
# Normalização — padrões do BigQuery
# ──────────────────────────────────────────────────────────────────

def norm_role(v: str | None) -> str | None:
    """Qualquer input → MAIÚSCULO com underscore. Ex: 'copywriter ads' → 'COPYWRITER_ADS'"""
    if not v:
        return v
    return v.strip().upper().replace(" ", "_")

# Padrão id_market no BQ: "🇧🇷 - Brasil", "🇺🇸 - Estados Unidos", "🇩🇪 - Alemanha"
MARKET_NORMALIZE = {
    # já no padrão correto
    "🇧🇷 - Brasil":         "🇧🇷 - Brasil",
    "🇺🇸 - Estados Unidos": "🇺🇸 - Estados Unidos",
    "🇩🇪 - Alemanha":       "🇩🇪 - Alemanha",
    # variações legadas
    "BR":                   "🇧🇷 - Brasil",
    "US":                   "🇺🇸 - Estados Unidos",
    "DE":                   "🇩🇪 - Alemanha",
    "Brasil":               "🇧🇷 - Brasil",
    "Estados Unidos":       "🇺🇸 - Estados Unidos",
    "Alemanha":             "🇩🇪 - Alemanha",
    "🇧🇷 Brasil":           "🇧🇷 - Brasil",
    "🇺🇸 Estados Unidos":   "🇺🇸 - Estados Unidos",
    "🇩🇪 Alemanha":         "🇩🇪 - Alemanha",
}

def norm_market(v: str | None) -> str | None:
    if not v:
        return v
    return MARKET_NORMALIZE.get(v, v)

# Para o dashboard — extrai código BR/US/DE do valor do BQ
MARKET_CODE = {
    "🇧🇷 - Brasil":         "BR",
    "🇺🇸 - Estados Unidos": "US",
    "🇩🇪 - Alemanha":       "DE",
    "BR": "BR", "US": "US", "DE": "DE",
}

def market_to_code(v: str | None) -> str:
    if not v:
        return "BR"
    return MARKET_CODE.get(v, v[:2].upper())

# ──────────────────────────────────────────────────────────────────
# BigQuery config
# ──────────────────────────────────────────────────────────────────

BQ_PROJECT = os.getenv("BQ_PROJECT_ID")   # projeto onde estão as tabelas analíticas
BQ_DATASET = os.getenv("BQ_DATASET", "megalife")

BQ_TABLE_MAP = {
    "db_team":   "megalife_db_team",
    "db_offers": "megalife_db_offers",
    "db_levas":  "megalife_db_levas",
}

BQ_EXCLUDE = {"id", "created_at", "updated_at"}

BQ_FIELDS = {
    "megalife_db_team":   {"id_team", "full_name", "role", "is_active"},
    "megalife_db_offers": {"id_proj", "id_offer", "id_copy_offer", "id_editor_offer",
                           "id_country", "id_nicho", "id_mecanismo", "id_market",
                           "cost_rate", "rt_mediachannel", "rt_adstype", "rt_idleva"},
    "megalife_db_levas":  {"id_leva", "id_copywriter", "id_editor"},
}

# ──────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────

def _clean(d: dict) -> dict:
    return {k: v for k, v in d.items() if v is not None and v != ""}

def _to_float(v) -> Optional[float]:
    if v is None or v == "":
        return None
    try:
        return float(str(v).replace("%", "").replace(",", ".").strip())
    except ValueError:
        return None

# ──────────────────────────────────────────────────────────────────
# Supabase CRUD
# ──────────────────────────────────────────────────────────────────

def sb_insert(table: str, row: dict) -> dict:
    res = get_sb().table(table).insert(_clean(row)).execute()
    if not res.data:
        raise HTTPException(500, f"Supabase insert falhou em '{table}'")
    return res.data[0]

def sb_list(table: str, limit: int = 200) -> list:
    res = get_sb().table(table).select("*").order("created_at", desc=True).limit(limit).execute()
    return res.data or []

def sb_update(table: str, row_id: str, data: dict) -> dict:
    res = get_sb().table(table).update(_clean(data)).eq("id", row_id).execute()
    if not res.data:
        raise HTTPException(404, f"Registro '{row_id}' não encontrado em '{table}'")
    return res.data[0]

def sb_delete(table: str, row_id: str):
    get_sb().table(table).delete().eq("id", row_id).execute()

# ──────────────────────────────────────────────────────────────────
# BigQuery leitura
# ──────────────────────────────────────────────────────────────────

def bq_list(bq_table: str, limit: int = 200) -> list:
    try:
        sql = f"SELECT * FROM `{BQ_PROJECT}.{BQ_DATASET}.{bq_table}` LIMIT {limit}"
        rows = get_bq().query(sql).result()
        return [dict(row) for row in rows]
    except Exception as e:
        log.error(f"[BQ READ] Falha ao ler {bq_table}: {e}")
        return []

# ──────────────────────────────────────────────────────────────────
# BigQuery escrita + sync_queue
# ──────────────────────────────────────────────────────────────────

def _bq_insert_raw(bq_table: str, row: dict) -> bool:
    try:
        table_ref    = f"{BQ_PROJECT}.{BQ_DATASET}.{bq_table}"
        valid_fields = BQ_FIELDS.get(bq_table, set())
        bq_row = {
            k: v for k, v in row.items()
            if k not in BQ_EXCLUDE
            and (not valid_fields or k in valid_fields)
            and v is not None
        }
        with tempfile.NamedTemporaryFile(mode="w", suffix=".ndjson", delete=False) as f:
            f.write(json.dumps(bq_row) + "\n")
            tmp = f.name
        job_config = bigquery.LoadJobConfig(
            source_format=bigquery.SourceFormat.NEWLINE_DELIMITED_JSON,
            write_disposition=bigquery.WriteDisposition.WRITE_APPEND,
            autodetect=False,
        )
        with open(tmp, "rb") as f:
            job = get_bq().load_table_from_file(f, table_ref, job_config=job_config)
        job.result()
        os.unlink(tmp)
        if job.errors:
            log.error(f"[BQ INSERT] Erros em {bq_table}: {job.errors}")
            return False
        log.info(f"[BQ INSERT] OK → {bq_table}")
        return True
    except Exception as e:
        log.error(f"[BQ INSERT] Falha em {bq_table}: {e}")
        return False

def _queue_push(sb_table: str, bq_table: str, row: dict):
    try:
        get_sb().table("sync_queue").insert({
            "sb_table": sb_table, "bq_table": bq_table,
            "payload": row, "status": "pending", "attempts": 0,
        }).execute()
        log.info(f"[QUEUE] Enfileirado → {bq_table}")
    except Exception as e:
        log.error(f"[QUEUE] Falha ao enfileirar: {e}")

def _queue_retry():
    try:
        res = get_sb().table("sync_queue").select("*").eq("status","pending").lte("attempts",5).execute()
        pending = res.data or []
        if not pending:
            return {"retried": 0, "ok": 0, "failed": 0}
        ok = failed = 0
        for item in pending:
            attempts = item.get("attempts", 0) + 1
            success  = _bq_insert_raw(item["bq_table"], item["payload"])
            new_status = "done" if success else ("failed" if attempts >= 5 else "pending")
            get_sb().table("sync_queue").update({
                "status": new_status, "attempts": attempts,
                "error_msg": None if success else f"Tentativa {attempts} falhou",
            }).eq("id", item["id"]).execute()
            if success: ok += 1
            else: failed += 1
        return {"retried": len(pending), "ok": ok, "failed": failed}
    except Exception as e:
        log.error(f"[QUEUE] Erro: {e}")
        return {"retried": 0, "ok": 0, "failed": 0, "error": str(e)}

def dual_write(sb_table: str, row: dict) -> dict:
    """INSERT: salva no Supabase + envia ao BQ."""
    saved    = sb_insert(sb_table, row)
    bq_table = BQ_TABLE_MAP.get(sb_table)
    if bq_table:
        if not _bq_insert_raw(bq_table, row):
            _queue_push(sb_table, bq_table, row)
    return saved

def dual_update(sb_table: str, key_field: str, key_value: str, data: dict) -> dict:
    """
    UPDATE:
    1. Busca registro atual no Supabase pelo campo chave (id_offer, id_team, id_leva)
    2. Atualiza no Supabase
    3. Insere versão atualizada no BQ (append — BQ mantém histórico completo)
    """
    # 1. Busca pelo campo chave no Supabase
    res = get_sb().table(sb_table).select("*").eq(key_field, key_value).execute()
    if not res.data:
        raise HTTPException(404, f"Registro '{key_value}' não encontrado em '{sb_table}'")

    sb_id = res.data[0]["id"]

    # 2. Atualiza no Supabase
    updated = get_sb().table(sb_table).update(_clean(data)).eq("id", sb_id).execute()
    if not updated.data:
        raise HTTPException(500, f"Update falhou em '{sb_table}'")

    # 3. Insere versão atualizada no BQ
    bq_table = BQ_TABLE_MAP.get(sb_table)
    if bq_table:
        merged = {**res.data[0], **_clean(data)}
        if not _bq_insert_raw(bq_table, merged):
            _queue_push(sb_table, bq_table, merged)

    return updated.data[0]

def dual_delete(sb_table: str, key_field: str, key_value: str):
    """
    DELETE:
    1. Busca registro no Supabase pelo campo chave
    2. Deleta no Supabase
    3. Não envia nada ao BQ — BQ mantém o registro original como histórico
    """
    res = get_sb().table(sb_table).select("id").eq(key_field, key_value).execute()
    if not res.data:
        raise HTTPException(404, f"Registro '{key_value}' não encontrado em '{sb_table}'")

    sb_id = res.data[0]["id"]
    get_sb().table(sb_table).delete().eq("id", sb_id).execute()
    log.info(f"[DELETE] Supabase: {sb_table} key={key_value} — BQ mantém histórico")

@app.on_event("startup")
async def startup_retry():
    log.info("[STARTUP] Verificando sync_queue...")
    log.info(f"[STARTUP] {_queue_retry()}")

# ──────────────────────────────────────────────────────────────────
# Pydantic models
# ──────────────────────────────────────────────────────────────────

class OfferRow(BaseModel):
    id_proj:      Optional[str] = None
    id_offer:     Optional[str] = None
    id_country:   Optional[str] = None
    id_mecanismo: Optional[str] = None
    id_nicho:     Optional[str] = None
    id_mercado:   Optional[str] = None   # → id_market normalizado
    Copywriter:   Optional[str] = None   # → id_copy_offer
    Editor:       Optional[str] = None   # → id_editor_offer
    Custo:        Optional[str] = None   # → cost_rate float

class AdsRow(BaseModel):
    id_offer_full: Optional[str]   = None
    id_country:    Optional[str]   = None
    id_nicho:      Optional[str]   = None   # texto livre
    id_mecanismo:  Optional[str]   = None
    rt_campaign:   Optional[str]   = None
    rt_ad:         Optional[str]   = None
    Editor:        Optional[str]   = None
    Vendas:        Optional[float] = None
    Custo_Midia:   Optional[float] = None
    Outros_Custos: Optional[float] = None

class LevaRow(BaseModel):
    ID_leva:    Optional[str] = None   # → id_leva REQUIRED BQ
    Copywriter: Optional[str] = None   # → id_copywriter REQUIRED BQ
    Editor:     Optional[str] = None   # → id_editor REQUIRED BQ

class TeamRow(BaseModel):
    vv:               Optional[str] = None
    nome_colaborador: Optional[str] = None
    id_funcao:        Optional[str] = None   # → role, normalizado p/ MAIÚSCULO
    Status:           Optional[str] = None   # → is_active bool

class FechamentoRow(BaseModel):
    Colaborador:        Optional[str]   = None
    Mercado:            Optional[str]   = None   # → normalizado p/ padrão BQ
    id_offer_mecanismo: Optional[str]   = None
    Vendas:             Optional[float] = None
    Custo_Ads:          Optional[float] = None
    Outros_Custos:      Optional[float] = None
    Custo_Total:        Optional[float] = None
    Lucro:              Optional[float] = None
    ROAS:               Optional[float] = None
    Comissao:           Optional[float] = None
    Periodo:            Optional[str]   = None

FECH_TABLES = [
    "fech_market","fech_gestores",
    "fech_copy_vsl","fech_editor_vsl",
    "fech_copy_ads","fech_editor_ads",
]

# ──────────────────────────────────────────────────────────────────
# Mapeadores
# ──────────────────────────────────────────────────────────────────

def map_offer(d: dict) -> dict:
    return _clean({
        "id_proj":         d.get("id_proj"),
        "id_offer":        d.get("id_offer"),
        "id_country":      d.get("id_country"),
        "id_mecanismo":    d.get("id_mecanismo"),
        "id_nicho":        d.get("id_nicho"),
        "id_market":       norm_market(d.get("id_mercado")),
        "id_copy_offer":   d.get("Copywriter"),
        "id_editor_offer": d.get("Editor"),
        "cost_rate":       _to_float(d.get("Custo")),
    })

def map_offer_out(r: dict) -> dict:
    return {**r,
        "id_mercado": r.get("id_market"),
        "Copywriter": r.get("id_copy_offer"),
        "Editor":     r.get("id_editor_offer"),
        "Custo":      str(r["cost_rate"]) if r.get("cost_rate") is not None else None,
    }

def map_leva(d: dict) -> dict:
    return _clean({
        "id_leva":       d.get("ID_leva"),
        "id_copywriter": d.get("Copywriter"),
        "id_editor":     d.get("Editor"),
    })

def map_leva_out(r: dict) -> dict:
    return {**r,
        "ID_leva":   r.get("id_leva"),
        "Copywriter":r.get("id_copywriter"),
        "Editor":    r.get("id_editor"),
    }

def map_team(d: dict) -> dict:
    is_active = None
    if d.get("Status") == "Ativo":   is_active = True
    if d.get("Status") == "Inativo": is_active = False
    return _clean({
        "id_team":   d.get("vv"),
        "full_name": d.get("nome_colaborador"),
        "role":      norm_role(d.get("id_funcao")),   # MAIÚSCULO automático
        "is_active": is_active,
    })

def map_team_out(r: dict) -> dict:
    return {**r,
        "vv":               r.get("id_team"),
        "nome_colaborador": r.get("full_name"),
        "id_funcao":        r.get("role"),
        "Status":           "Ativo" if r.get("is_active") else "Inativo",
    }

def map_ads(d: dict) -> dict:
    return _clean({
        "id_offer_full": d.get("id_offer_full"),
        "id_country":    d.get("id_country"),
        "id_nicho":      d.get("id_nicho"),
        "id_mecanismo":  d.get("id_mecanismo"),
        "rt_campaign":   d.get("rt_campaign"),
        "rt_ad":         d.get("rt_ad"),
        "editor":        d.get("Editor"),
        "vendas":        d.get("Vendas"),
        "custo_midia":   d.get("Custo_Midia"),
        "outros_custos": d.get("Outros_Custos"),
    })

def map_ads_out(r: dict) -> dict:
    return {**r,
        "Editor":        r.get("editor"),
        "Vendas":        r.get("vendas"),
        "Custo_Midia":   r.get("custo_midia"),
        "Outros_Custos": r.get("outros_custos"),
    }

def map_fech(d: dict) -> dict:
    return _clean({
        "colaborador":        d.get("Colaborador"),
        "mercado":            norm_market(d.get("Mercado")),
        "id_offer_mecanismo": d.get("id_offer_mecanismo"),
        "vendas":             d.get("Vendas"),
        "custo_ads":          d.get("Custo_Ads"),
        "outros_custos":      d.get("Outros_Custos"),
        "custo_total":        d.get("Custo_Total"),
        "lucro":              d.get("Lucro"),
        "roas":               d.get("ROAS"),
        "comissao":           d.get("Comissao"),
        "periodo":            d.get("Periodo"),
    })

def map_fech_out(r: dict) -> dict:
    return {**r,
        "Colaborador":   r.get("colaborador"),
        "Mercado":       r.get("mercado"),
        "Vendas":        r.get("vendas"),
        "Custo_Ads":     r.get("custo_ads"),
        "Outros_Custos": r.get("outros_custos"),
        "Custo_Total":   r.get("custo_total"),
        "Lucro":         r.get("lucro"),
        "ROAS":          r.get("roas"),
        "Comissao":      r.get("comissao"),
        "Periodo":       r.get("periodo"),
    }

# ──────────────────────────────────────────────────────────────────
# Health
# ──────────────────────────────────────────────────────────────────

@app.get("/")
def root():
    return {"status": "ok", "service": "Fechamento 2026 API", "version": "3.0.0"}

@app.get("/health/supabase")
def health_supabase():
    try:
        get_sb().table("db_team").select("id").limit(1).execute()
        return {"status": "connected", "db": "supabase"}
    except Exception as e:
        raise HTTPException(503, str(e))

@app.get("/health/bigquery")
def health_bigquery():
    try:
        get_bq().query("SELECT 1").result()
        return {"status": "connected", "db": "bigquery"}
    except Exception as e:
        raise HTTPException(503, str(e))

# ──────────────────────────────────────────────────────────────────
# Sync Queue
# ──────────────────────────────────────────────────────────────────

@app.post("/sync/retry")
def sync_retry():
    return _queue_retry()

@app.get("/sync/queue")
def sync_queue_status():
    try:
        res = get_sb().table("sync_queue").select("*").order("created_at", desc=True).limit(50).execute()
        items = res.data or []
        return {
            "pending": sum(1 for i in items if i["status"]=="pending"),
            "done":    sum(1 for i in items if i["status"]=="done"),
            "failed":  sum(1 for i in items if i["status"]=="failed"),
            "items":   items,
        }
    except Exception as e:
        raise HTTPException(500, str(e))

# ──────────────────────────────────────────────────────────────────
# Dashboard
# ──────────────────────────────────────────────────────────────────

@app.get("/dashboard/summary")
def dashboard_summary():
    try:
        rows = sb_list("fech_market", 1000)
        total_vendas    = sum(r.get("vendas") or 0 for r in rows)
        total_lucro     = sum(r.get("lucro") or 0 for r in rows)
        total_custo_ads = sum(r.get("custo_ads") or 0 for r in rows)
        roas_geral      = (total_vendas / total_custo_ads) if total_custo_ads else 0

        market_map: dict = {}
        for r in rows:
            raw = r.get("mercado") or ""
            code = market_to_code(raw)   # converte para BR/US/DE para o frontend
            if code not in market_map:
                market_map[code] = {"Mercado": code, "vendas": 0, "lucro": 0, "custo_ads": 0}
            market_map[code]["vendas"]    += r.get("vendas") or 0
            market_map[code]["lucro"]     += r.get("lucro") or 0
            market_map[code]["custo_ads"] += r.get("custo_ads") or 0

        for m in market_map.values():
            m["roas"] = (m["vendas"] / m["custo_ads"]) if m["custo_ads"] else 0

        return {
            "totals": {
                "total_vendas":    total_vendas,
                "total_lucro":     total_lucro,
                "total_custo_ads": total_custo_ads,
                "roas_geral":      roas_geral,
            },
            "markets": list(market_map.values()),
        }
    except Exception as e:
        raise HTTPException(500, str(e))

# ──────────────────────────────────────────────────────────────────
# RedTrack — somente leitura do BigQuery
# ──────────────────────────────────────────────────────────────────

@app.get("/redtrack")
def list_redtrack(limit: int = 100):
    try:
        sql = f"""
            SELECT
                date, rt_campaign, rt_ad,
                rt_idoffer, rt_idleva, rt_mecanismo,
                cost, revenue, roas, profit,
                rt_copywriter, rt_editor, rt_gestor,
                rt_validado, validation_field
            FROM `{BQ_PROJECT}.{BQ_DATASET}.megalife_redtrack`
            ORDER BY date DESC
            LIMIT {limit}
        """
        rows = get_bq().query(sql).result()
        return [dict(row) for row in rows]
    except Exception as e:
        raise HTTPException(500, str(e))



@app.post("/offers")
def create_offer(row: OfferRow):
    if not row.id_offer or not row.id_country:
        raise HTTPException(400, "id_offer e id_country são obrigatórios")
    dual_write("db_offers", map_offer(row.model_dump()))
    return {"ok": True}

@app.get("/offers")
def list_offers(limit: int = 200):
    return [map_offer_out(r) for r in bq_list("megalife_db_offers", limit)]

@app.put("/offers/{offer_id}")
def update_offer(offer_id: str, row: OfferRow):
    # offer_id pode ser UUID do Supabase ou id_offer do BQ
    dual_update("db_offers", "id_offer", offer_id, map_offer(row.model_dump(exclude_unset=True)))
    return {"ok": True}

@app.delete("/offers/{offer_id}")
def delete_offer(offer_id: str):
    dual_delete("db_offers", "id_offer", offer_id)
    return {"ok": True}

# ──────────────────────────────────────────────────────────────────
# ADS
# ──────────────────────────────────────────────────────────────────

@app.post("/ads")
def create_ads(row: AdsRow):
    sb_insert("db_ads", map_ads(row.model_dump()))
    return {"ok": True}

@app.get("/ads")
def list_ads(limit: int = 200):
    return [map_ads_out(r) for r in sb_list("db_ads", limit)]

@app.put("/ads/{ad_id}")
def update_ad(ad_id: str, row: AdsRow):
    sb_update("db_ads", ad_id, map_ads(row.model_dump(exclude_unset=True)))
    return {"ok": True}

@app.delete("/ads/{ad_id}")
def delete_ad(ad_id: str):
    sb_delete("db_ads", ad_id)
    return {"ok": True}

# ──────────────────────────────────────────────────────────────────
# Levas
# ──────────────────────────────────────────────────────────────────

@app.post("/levas")
def create_leva(row: LevaRow):
    if not row.ID_leva or not row.Copywriter or not row.Editor:
        raise HTTPException(400, "ID_leva, Copywriter e Editor são obrigatórios")
    dual_write("db_levas", map_leva(row.model_dump()))
    return {"ok": True}

@app.get("/levas")
def list_levas(limit: int = 200):
    return [map_leva_out(r) for r in bq_list("megalife_db_levas", limit)]

@app.put("/levas/{leva_id}")
def update_leva(leva_id: str, row: LevaRow):
    dual_update("db_levas", "id_leva", leva_id, map_leva(row.model_dump(exclude_unset=True)))
    return {"ok": True}

@app.delete("/levas/{leva_id}")
def delete_leva(leva_id: str):
    dual_delete("db_levas", "id_leva", leva_id)
    return {"ok": True}

# ──────────────────────────────────────────────────────────────────
# Team
# ──────────────────────────────────────────────────────────────────

@app.post("/team")
def create_team(row: TeamRow):
    if not row.nome_colaborador:
        raise HTTPException(400, "nome_colaborador é obrigatório")
    payload = map_team(row.model_dump())
    if not payload.get("id_team"):
        payload["id_team"] = (row.nome_colaborador or "").lower().replace(" ", "_")
    if not payload.get("role"):
        payload["role"] = "INDEFINIDO"
    if payload.get("is_active") is None:
        payload["is_active"] = True
    dual_write("db_team", payload)
    return {"ok": True}

@app.get("/team")
def list_team(limit: int = 200):
    return [map_team_out(r) for r in bq_list("megalife_db_team", limit)]

@app.put("/team/{member_id}")
def update_team(member_id: str, row: TeamRow):
    dual_update("db_team", "id_team", member_id, map_team(row.model_dump(exclude_unset=True)))
    return {"ok": True}

@app.delete("/team/{member_id}")
def delete_team(member_id: str):
    dual_delete("db_team", "id_team", member_id)
    return {"ok": True}

# ──────────────────────────────────────────────────────────────────
# Fechamentos
# ──────────────────────────────────────────────────────────────────

@app.post("/fechamento/{table}")
def create_fechamento(table: str, row: FechamentoRow):
    if table not in FECH_TABLES:
        raise HTTPException(400, "Tabela inválida")
    sb_insert(table, map_fech(row.model_dump()))
    return {"ok": True}

@app.get("/fechamento/{table}")
def list_fechamento(table: str, limit: int = 200):
    if table not in FECH_TABLES:
        raise HTTPException(400, "Tabela inválida")
    return [map_fech_out(r) for r in sb_list(table, limit)]

@app.put("/fechamento/{table}/{row_id}")
def update_fechamento(table: str, row_id: str, row: FechamentoRow):
    if table not in FECH_TABLES:
        raise HTTPException(400, "Tabela inválida")
    sb_update(table, row_id, map_fech(row.model_dump(exclude_unset=True)))
    return {"ok": True}

@app.delete("/fechamento/{table}/{row_id}")
def delete_fechamento(table: str, row_id: str):
    if table not in FECH_TABLES:
        raise HTTPException(400, "Tabela inválida")
    sb_delete(table, row_id)
    return {"ok": True}