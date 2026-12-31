"""High-precision domain policies: additional Python-only semantic checks."""
from __future__ import annotations
import re
from dataclasses import dataclass
from .dependency_rules import strip_label


@dataclass(frozen=True)
class PolicyConflict:
    left: int
    right: int
    title: str
    description: str
    question: str


# Narrowly scoped checkout rules. We deliberately do not consider an absent
# authentication rule proof of a conflict.
GUEST = re.compile(r"\b(?:guest checkout|(?:checkout|check out|purchase|buy|place (?:an )?orders?)\b.{0,50}\bwithout (?:logging in|log(?:ging)? in|signing in|an account|authentication))\b",re.I)
LOGIN_REQUIRED = re.compile(r"\b(?:login|log in|sign in|authentication)\b.{0,35}\b(?:mandatory|required|must)\b.{0,35}\b(?:checkout|purchases?|orders?)\b|\b(?:checkout|purchases?|orders?)\b.{0,45}\b(?:requires|must require|mandatory|required)\b.{0,30}\b(?:login|log in|sign in|authentication)\b",re.I)
RESTRICTED_CONTEXT = re.compile(r"\b(?:admins?|staff|moderators?|employees?|premium|wholesale|enterprise|only for|except)\b",re.I)


def policy_conflicts(texts:list[str]) -> list[PolicyConflict]:
    guests=[]
    required=[]
    for i,text in enumerate(texts):
        text=strip_label(text)
        if RESTRICTED_CONTEXT.search(text):
            continue
        if GUEST.search(text) and not re.search(r"\b(?:not allow|disable|no guest checkout|prohibit)\b",text,re.I):
            guests.append(i)
        if LOGIN_REQUIRED.search(text) and not re.search(r"\b(?:not mandatory|not required|optional)\b",text,re.I):
            required.append(i)
    return [PolicyConflict(i,j,'Conflicting checkout authentication policy',
        'Guest purchases and mandatory login for purchases cannot both be unconditional requirements.',
        'Should purchasing be allowed before login, or should authentication be mandatory for checkout?')
        for i in guests for j in required if i!=j]


# Unit conversion is intentionally limited to common duration units. Unknown
# units must match textually and therefore do not produce speculative conflicts.
TIME_UNITS={"ms":0.001,"millisecond":0.001,"milliseconds":0.001,"s":1,"sec":1,"secs":1,"second":1,"seconds":1,
    "min":60,"mins":60,"minute":60,"minutes":60,"h":3600,"hr":3600,"hrs":3600,"hour":3600,"hours":3600}


def normalize_quantity(value:float,unit:str) -> tuple[float,str]:
    unit=unit.lower()
    if unit in TIME_UNITS:
        return value*TIME_UNITS[unit],"seconds"
    if unit in {"user","users","request","requests","transaction","transactions","item","items"}:
        return value,unit.rstrip('s')
    return value,unit
