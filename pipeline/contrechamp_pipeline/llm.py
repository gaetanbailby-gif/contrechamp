"""Appels à l'API Claude (SDK officiel ``anthropic``) avec sortie structurée.

- modèle configurable (défaut ``claude-opus-5-5``) ; le paramètre ``thinking`` est
  OMIS (réflexion adaptative par défaut sur ce modèle ; ``budget_tokens`` ou
  ``disabled`` renvoient une erreur 400) ; l'effort est fixé explicitement via
  ``output_config={"effort": ...}`` ;
- sortie structurée Pydantic : ``messages.parse(..., output_format=Model)`` (le SDK
  fusionne le format JSON et l'effort dans ``output_config``) ;
- repli côté serveur en cas de refus (``betas=["server-side-fallback-2026-07-01"]``,
  ``fallbacks="default"``) si activé ;
- cache de prompt : consignes stables + taxonomie dans ``system`` avec
  ``cache_control`` ; contenu variable (transcription) dans le message utilisateur ;
- ``stop_reason`` toujours vérifié : ``refusal`` -> élément ignoré et journalisé ;
  ``max_tokens`` -> ``OutputTruncated`` (l'appelant réessaie avec un morceau plus petit) ;
- cache disque des réponses (relances gratuites ; ``--dry-run`` rejoue le cache) ;
- consommation de jetons journalisée pour chaque appel (rapport + estimation du coût).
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
            "refusals": self.refusals, "errors": self.errors,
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

        kwargs: dict[str, Any] = {
            "model": s.model,
            "max_tokens": max_tokens or s.max_tokens,
            "system": [{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
            "messages": [{"role": "user", "content": user}],
            "output_format": output,
            "output_config": {"effort": s.effort},
        }
        sdk = self._sdk()
        try:
            try:
                if self._fallbacks:
                    resp = sdk.beta.messages.parse(**kwargs, betas=[FALLBACK_BETA], fallbacks="default")
                else:
                    resp = sdk.messages.parse(**kwargs)
            except anthropic.BadRequestError as exc:
                if not self._fallbacks:
                    raise
                # Repli serveur non accepté pour ce modèle/compte : on le désactive une fois.
                log.warning("Repli côté serveur refusé (%s) : désactivé pour la suite.", exc.message)
                self._fallbacks = False
                resp = sdk.messages.parse(**kwargs)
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

        stop = getattr(resp, "stop_reason", None)
        if stop == "refusal":
            details = getattr(resp, "stop_details", None)
            cat = getattr(details, "category", None)
            expl = getattr(details, "explanation", None)
            self.usage.refusals.append(f"{task}: {cat or 'sans catégorie'} — {expl or ''}".strip())
            log.warning("[%s] refus du modèle (%s) : élément ignoré.", task, cat)
            return None
        if stop == "max_tokens":
            raise OutputTruncated(task)

        parsed = getattr(resp, "parsed_output", None)
        if parsed is None:
            text = next((b.text for b in getattr(resp, "content", []) if getattr(b, "type", "") == "text"), None)
            if text:
                try:
                    parsed = output.model_validate_json(text)
                except ValidationError as exc:
                    self.usage.errors.append(f"{task}: sortie invalide ({exc.error_count()} erreurs)")
                    return None
        if parsed is None:
            self.usage.errors.append(f"{task}: réponse vide")
            return None
        if not isinstance(parsed, output):
            parsed = output.model_validate(parsed if isinstance(parsed, dict) else parsed.model_dump())
        self.cache.set(key, parsed.model_dump(mode="json"))
        return parsed
