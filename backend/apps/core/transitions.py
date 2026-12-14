"""
A tiny explicit state machine.

Statuses are not free text that any serializer may overwrite. Each domain declares
its legal edges once; services ask `ensure_allowed` before mutating. The result is
that "how can an appointment be COMPLETED without ever being CHECKED_IN?" has a
single answer in the codebase: it cannot.
"""

from __future__ import annotations

from .exceptions import InvalidTransition


class StateMachine:
    def __init__(self, transitions: dict[str, set[str]], labels: dict[str, str] | None = None):
        self.transitions = transitions
        self.labels = labels or {}

    def allowed_from(self, state: str) -> set[str]:
        return self.transitions.get(state, set())

    def can(self, current: str, target: str) -> bool:
        return target in self.allowed_from(current)

    def ensure_allowed(self, current: str, target: str, subject: str = "record") -> None:
        if current == target:
            raise InvalidTransition(f"This {subject} is already {self._label(target)}.")
        if not self.can(current, target):
            allowed = sorted(self._label(s) for s in self.allowed_from(current))
            allowed_text = ", ".join(allowed) if allowed else "nothing — it is final"
            raise InvalidTransition(
                f"A {subject} that is {self._label(current)} cannot become "
                f"{self._label(target)}. Allowed from here: {allowed_text}."
            )

    def is_terminal(self, state: str) -> bool:
        return not self.allowed_from(state)

    def _label(self, state: str) -> str:
        return self.labels.get(state, state.replace("_", " ").lower())
