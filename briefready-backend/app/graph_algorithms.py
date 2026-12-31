"""Small, dependency-free directed graph algorithms. Arrows point prerequisite → dependent."""
from __future__ import annotations
from collections import deque
from typing import Hashable, TypeVar, Iterable

T = TypeVar('T', bound=Hashable)


def adjacency(nodes: Iterable[T], edges: Iterable[tuple[T,T]]) -> dict[T,set[T]]:
    result = {n:set() for n in nodes}
    for a,b in edges:
        if a in result and b in result:
            result[a].add(b)
    return result


def reverse(graph: dict[T,set[T]]) -> dict[T,set[T]]:
    return adjacency(graph, ((b,a) for a,targets in graph.items() for b in targets))


def reachable(graph: dict[T,set[T]], start: T) -> set[T]:
    seen = {start}
    queue = deque([start])
    while queue:
        for target in graph.get(queue.popleft(),set()):
            if target not in seen:
                seen.add(target)
                queue.append(target)
    seen.discard(start)
    return seen


def strong_components(graph: dict[T,set[T]]) -> list[list[T]]:
    """Tarjan's SCC algorithm. Cyclic components are exact, not downstream nodes."""
    indices: dict[T,int] = {}
    low: dict[T,int] = {}
    stack: list[T] = []
    active: set[T] = set()
    components: list[list[T]] = []
    def visit(node: T) -> None:
        indices[node] = low[node] = len(indices)
        stack.append(node)
        active.add(node)
        for target in sorted(graph[node],key=str):
            if target not in indices:
                visit(target)
                low[node] = min(low[node],low[target])
            elif target in active:
                low[node] = min(low[node],indices[target])
        if low[node] == indices[node]:
            component = []
            while True:
                target = stack.pop()
                active.remove(target)
                component.append(target)
                if target == node:
                    break
            components.append(sorted(component,key=str))
    for node in graph:
        if node not in indices:
            visit(node)
    return components


def cycles(graph: dict[T,set[T]]) -> list[list[T]]:
    return [c for c in strong_components(graph) if len(c)>1 or c[0] in graph[c[0]]]


def topological_layers(graph: dict[T,set[T]]) -> tuple[list[list[T]],list[T]]:
    """Kahn's algorithm. Nodes in or downstream of cycles remain unscheduled."""
    in_degree = {n:0 for n in graph}
    for targets in graph.values():
        for target in targets:
            in_degree[target] += 1
    frontier = [n for n in graph if in_degree[n] == 0]
    layers = []
    scheduled = set()
    while frontier:
        layers.append(frontier)
        next_layer = []
        for node in frontier:
            scheduled.add(node)
            for target in sorted(graph[node],key=str):
                in_degree[target] -= 1
                if in_degree[target] == 0:
                    next_layer.append(target)
        frontier = next_layer
    return layers,[n for n in graph if n not in scheduled]
