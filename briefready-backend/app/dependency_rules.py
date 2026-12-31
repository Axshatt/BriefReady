"""Deterministic extraction of explicit dependencies from requirement text."""
from __future__ import annotations
from dataclasses import dataclass
import re

LABEL = re.compile(r"^\s*(?:REQ[-_ ]?|R)(\d+)\s*[:.)-]\s*", re.I)
REFERENCE = re.compile(r"\b(?:REQ[-_ ]?|R)(\d+)\b", re.I)
RELATION = re.compile(r"\b(depends on|requires|only after|after|before|needs)\b", re.I)
STOP = set('a an the and or of for to users user system app must should can will shall it be by from is are must only not may'.split())


@dataclass(frozen=True)
class Edge:
    prerequisite: int
    dependent: int
    reason: str


@dataclass(frozen=True)
class Problem:
    title: str
    description: str
    indices: tuple[int,...]
    question: str


def strip_label(text: str) -> str:
    return LABEL.sub('',text,count=1)


def tokens(text: str) -> set[str]:
    words = re.findall(r"[a-zA-Z0-9]+",text.lower())
    result = set()
    for word in words:
        if word in STOP:
            continue
        if len(word)>5 and word.endswith('ing'):
            word=word[:-3]
        elif len(word)>4 and word.endswith('ed'):
            word=word[:-2]
        elif len(word)>3 and word.endswith('s'):
            word=word[:-1]
        result.add(word)
    return result


def explicit_dependencies(texts: list[str], feature_patterns: dict[str,str]) -> tuple[list[Edge],list[Problem]]:
    labels: dict[str,list[int]]={}
    for i,text in enumerate(texts):
        label=LABEL.match(text)
        if label:
            labels.setdefault(label[1],[]).append(i)
    edges: list[Edge]=[]
    problems: list[Problem]=[]
    for label,indices in labels.items():
        if len(indices)>1:
            problems.append(Problem('Duplicate requirement reference',f'Reference R{label} identifies multiple different statements.',tuple(indices),f'Assign unique identifiers to the statements labelled R{label}.'))
    # Compare independent action text, excluding the prerequisite clause.
    bodies=[RELATION.split(strip_label(t),maxsplit=1)[0] for t in texts]
    for i,text in enumerate(texts):
        body=strip_label(text)
        relation=RELATION.search(body)
        if not relation:
            continue
        tail=body[relation.end():].strip()
        refs=list(dict.fromkeys(REFERENCE.findall(tail)))
        targets=[]
        if refs:
            missing=[]
            for ref in refs:
                matches=labels.get(ref,[])
                if not matches:
                    missing.append('R'+ref)
                elif len(matches)>1:
                    problems.append(Problem('Ambiguous dependency reference',f'R{ref} refers to more than one requirement.',tuple([i]+matches),f'Which uniquely identified requirement is the intended prerequisite or successor?'))
                else:
                    targets.extend(matches)
            if missing:
                refs_text=', '.join(missing)
                problems.append(Problem('Missing dependency reference',f'The statement references {refs_text}, which are not defined.',(i,),f'Which existing requirements should replace {refs_text}, or what prerequisites should be added?'))
        else:
            # A unique lexical match is stronger than generic feature similarity.
            words=tokens(tail)
            matches=[j for j,b in enumerate(bodies) if j!=i and words and words<=tokens(b)]
            if len(matches)==1:
                targets=matches
            else:
                # Match a known concept only if it identifies exactly one other action.
                feature_matches=set()
                for name,pattern in feature_patterns.items():
                    if name=='users' or not re.search(pattern,tail,re.I):
                        continue
                    feature_matches.update(j for j,b in enumerate(bodies) if j!=i and re.search(pattern,b,re.I))
                if not matches and len(feature_matches)==1:
                    targets=list(feature_matches)
                elif len(matches)>1 or len(feature_matches)>1:
                    candidates=matches or sorted(feature_matches)
                    problems.append(Problem('Ambiguous dependency reference','The named prerequisite or successor matches multiple requirements.',tuple([i]+candidates),'Which specific requirement does this dependency reference? Use a unique label such as R1.'))
                # Unmatched unlabelled phrases may describe external constraints
                # rather than requirements, so do not fabricate broken references.
        for j in dict.fromkeys(targets):
            a,b=(i,j) if relation[1].lower()=='before' else (j,i)
            edges.append(Edge(a,b,f'Explicit source relationship: {text[:180]}'))
    return edges,problems
