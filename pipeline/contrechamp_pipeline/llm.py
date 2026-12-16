"""Appels à l'API Claude (SDK officiel ``anthropic``) avec sortie structurée.

- modèle configurable (défaut ``claude-opus-5-5``) ; le paramètre ``thinking`` est
  OMIS (réflexion adaptative par défaut sur ce modèle ; ``budget_tokens`` ou
  ``disabled`` renvoient une erreur 400) ; l'effort est fixé explicitement via
  ``output_config={"effort": ...}`` ;
- sortie structurée : ``messages.create(output_config={"format": json_schema, "effort": ...})``
  puis validation Pydantic faite ICI, après lecture de ``stop_reason`` (``messages.parse``
  validerait le texte avant : une sortie tronquée ou un refus lèverait une
  ``ValidationError`` au lieu d'être traités) ;
- repli côté serveur en cas de refus (``betas=["server-side-fallback-2026-07-01"]``,
  ``fallbacks="default"``) si activé ;
- cache de prompt : consignes stables + taxonomie dans ``system`` avec
  ``cache_control`` ; contenu variable (transcription) dans le message utilisateur ;
- ``stop_reason`` toujours vérifié : ``refusal`` -> élément ignoré et journalisé ;
  ``max_tokens`` -> ``OutputTruncated`` (l'appelant réessaie avec un morceau plus petit) ;
- cache disque des réponses (relances gratuites ; ``--dry-run`` rejoue le cache) ;
- consommation de jetons journalisée pour chaque appel (rapport + estimation du coût) ;
- plafonds de dépense (``max_llm_calls``, ``max_cost_usd``) vérifiés AVANT chaque appel
  hors cache : ``BudgetExceeded`` arrête le passage (rien n'est publié ; la relance
  reprend là où le cache s'arrête).
"""

from __future__ import annotations

import logging
import threading
from dataclasses import dataclass, field
from typing import Any, TypeVar

from pydantic import BaseModel, ValidationError

from .config import Settings
from .util import DiskCache, stable_hash

log = logging.getLogger("contrechamp.llm")

M = TypeVar("M", bound=BaseModel)

FALLBACK_BETA = "server-side-fallback-2026-07-01"

#: Tarifs $/million de jetons (claude-opus-5-5). Écriture en cache (5 min) = 1,25 × entrée.
PRICES = {"input": 4.0, "output": 20.0, "cache_read": 0.20, "cache_write": 5.0}


class OutputTruncated(Exception):
    """La réponse a atteint ``max_tokens`` : réessayer avec une entrée plus petite."""


class LLMUnavailable(Exception):
    """Identifiants absents ou invalides : arrêt de l'étape."""


class BudgetExceeded(Exception):
    """Plafond d'appels ou de coût atteint pour ce passage."""


@dataclass
class UsageLog:
    calls: int = 0
    cached_calls: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_tokens: int = 0
    cache_write_tokens: int = 0
    refusals: list[str] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)
    truncations: int = 0
    budget_exhausted: str | None = None
    by_task: dict[str, dict[str, int]] = field(default_factory=dict)
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def add(self, task: str, usage: Any) -> None:
        get = (lambda k: int(getattr(usage, k, 0) or 0))
        with self._lock:
            self.calls += 1
            vals = {
                "input": get("input_tokens"), "output": get("output_tokens"),
                "cache_read": get("cache_read_input_tokens"), "cache_write": get("cache_creation_input_tokens"),
            }
            self.input_tokens += vals["input"]
            self.output_tokens += vals["output"]
            self.cache_read_tokens += vals["cache_read"]
            self.cache_write_tokens += vals["cache_write"]
            t = self.by_task.setdefault(task, {"calls": 0, "input": 0, "output": 0, "cache_read": 0, "cache_write": 0})
            t["calls"] += 1
            for k, v in vals.items():
                t[k] += v
        log.info("[%s] jetons : entrée %d, sortie %d, lecture cache %d, écriture cache %d",
                 task, vals["input"], vals["output"], vals["cache_read"], vals["cache_write"])

    def cost_usd(self) -> float:
        return (
            self.input_tokens * PRICES["input"] + self.output_tokens * PRICES["output"]
            + self.cache_read_tokens * PRICES["cache_read"] + self.cache_write_tokens * PRICES["cache_write"]
        ) / 1_000_000

    def to_dict(self) -> dict[str, Any]:
        return {
            "calls": self.calls, "cachedCalls": self.cached_calls,
            "inputTokens": self.input_tokens, "outputTokens": self.output_tokens,
            "cacheReadTokens": self.cache_read_tokens, "cacheWriteTokens": self.cache_write_tokens,
            "costUsd": round(self.cost_usd(), 4), "byTask": self.by_task,
            "refusals": self.refusals, "errors": self.errors, "truncations": self.truncations,
            "budgetExhausted": self.budget_exhausted,
        }


class ClaudeClient:
    """Enveloppe fine autour du SDK : un appel = une réponse structurée validée ou ``None``."""

    def __init__(self, settings: Settings, cache: DiskCache, usage: UsageLog | None = None,
                 dry_run: bool = False, client: Any | None = None):
        self.settings = settings
        self.cache = cache
        self.usage = usage or UsageLog()
        self.dry_run = dry_run
        self._client = client
        self._fallbacks = settings.server_side_fallbacks
        self._lock = threading.Lock()

    # -- client ------------------------------------------------------------------
    def _sdk(self) -> Any:
        with self._lock:
            if self._client is None:
                import anthropic

                try:
                    # Identifiants : ANTHROPIC_API_KEY ou profil local « ant auth login ».
                    self._client = anthropic.Anthropic(max_retries=4)
                except anthropic.AnthropicError as exc:
                    raise LLMUnavailable(
                        "Aucun identifiant Anthropic : lancer « ant auth login » ou définir ANTHROPIC_API_KEY."
                    ) from exc
            return self._client

    # -- appel structuré -----------------------------------------------------------
    def structured(self, *, task: str, system: str, user: str, output: type[M],
                   max_tokens: int | None = None) -> M | None:
        s = self.settings
        key = stable_hash(task, s.model, s.effort, system, user, output.model_json_schema())
        cached = self.cache.get(key)
        if cached is not None:
            try:
                self.usage.cached_calls += 1
                return output.model_validate(cached)
            except ValidationError:
                pass
        if self.dry_run:
            log.debug("[%s] --dry-run : pas d'appel Claude (absent du cache).", task)
            return None

        import anthropic

        with self._lock:
            reason = None
            if s.max_llm_calls and self.usage.calls + len(self.usage.errors) >= s.max_llm_calls:
                reason = f"plafond de {s.max_llm_calls} appels atteint"
            elif s.max_cost_usd and self.usage.cost_usd() >= s.max_cost_usd:
                reason = f"plafond de coût atteint ({self.usage.cost_usd():.2f} $ ≥ {s.max_cost_usd:.2f} $)"
            if reason:
                self.usage.budget_exhausted = reason
                raise BudgetExceeded(reason)

        from anthropic import transform_schema

        kwargs: dict[str, Any] = {
            "model": s.model,
            "max_tokens": max_tokens or s.max_tokens,
            "system": [{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
            "messages": [{"role": "user", "content": user}],
            "output_config": {
                "format": {"type": "json_schema", "schema": transform_schema(output)},
                "effort": s.effort,
            },
        }
        sdk = self._sdk()
        try:
            try:
                if self._fallbacks:
                    resp = sdk.beta.messages.create(**kwargs, betas=[FALLBACK_BETA], fallbacks="default")
                else:
                    resp = sdk.messages.create(**kwargs)
            except anthropic.BadRequestError as exc:
                if not self._fallbacks:
                    raise
                # Repli serveur non accepté pour ce modèle/compte : on le désactive une fois.
                log.warning("Repli côté serveur refusé (%s) : désactivé pour la suite.", exc.message)
                self._fallbacks = False
                resp = sdk.messages.create(**kwargs)
        except anthropic.AuthenticationError as exc:
            raise LLMUnavailable(f"Authentification Anthropic refusée : {exc.message}") from exc
        except anthropic.RateLimitError as exc:
            self.usage.errors.append(f"{task}: limite de débit ({exc.message})")
            log.error("[%s] limite de débit après les reprises du SDK : élément ignoré.", task)
            return None
        except anthropic.APIStatusError as exc:
            self.usage.errors.append(f"{task}: HTTP {exc.status_code} ({exc.message})")
            log.error("[%s] erreur API %s : %s", task, exc.status_code, exc.message)
            return None
        except anthropic.APIConnectionError as exc:
            self.usage.errors.append(f"{task}: connexion ({exc})")
            log.error("[%s] erreur de connexion : %s", task, exc)
            return None

        if getattr(resp, "usage", None) is not None:
            self.usage.add(task, resp.usage)

        # stop_reason d'abord : le texte d'un refus ou d'une sortie tronquée n'est pas
        # un JSON valide et ne doit jamais être validé ni mis en cache.
        stop = getattr(resp, "stop_reason", None)
        if stop == "refusal":
            details = getattr(resp, "stop_details", None)
            cat = getattr(details, "category", None)
            expl = getattr(details, "explanation", None)
            self.usage.refusals.append(f"{task}: {cat or 'sans catégorie'} — {expl or ''}".strip())
            log.warning("[%s] refus du modèle (%s) : élément ignoré.", task, cat)
            return None
        if stop == "max_tokens":
            with self._lock:
                self.usage.truncations += 1
            raise OutputTruncated(task)

        texts = [b.text for b in getattr(resp, "content", None) or []
                 if getattr(b, "type", "") == "text" and getattr(b, "text", None)]
        if not texts:
            self.usage.errors.append(f"{task}: réponse vide")
            return None
        parsed: M | None = None
        error_count = 0
        for text in reversed(texts):  # avec repli serveur, le dernier bloc fait foi
            try:
                parsed = output.model_validate_json(text)
                break
            except ValidationError as exc:
                error_count = exc.error_count()
        if parsed is None:
            self.usage.errors.append(f"{task}: sortie invalide ({error_count} erreurs)")
            return None
        self.cache.set(key, parsed.model_dump(mode="json"))
        return parsed
