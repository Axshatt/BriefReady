"""Graph Mode: dependency layers, precise cycle groups and impact analysis."""
from __future__ import annotations
from .graph_algorithms import adjacency, reverse, reachable, cycles, topological_layers
from .models import Graph, GraphNode, GraphEdge, GraphCycle, GraphMetrics, GraphImpact, Project, Severity
from .engine import stable_id


class GraphNotFound(Exception):
    pass


class GraphService:
    """Build graph views from a project snapshot; the graph never invents source facts."""
    def __init__(self, project: Project):
        self.project=project
        self.analysis=project.analysis
        self.ids=[r.id for r in self.analysis.requirements]
        self.requirements={r.id:r for r in self.analysis.requirements}
        self.explicit=adjacency(self.ids, ((d.prerequisite_id,d.dependent_id) for d in self.analysis.dependencies if d.confidence=='explicit'))
        self.all_edges=adjacency(self.ids, ((d.prerequisite_id,d.dependent_id) for d in self.analysis.dependencies))
        self.reverse=reverse(self.explicit)
        self.cycle_groups=cycles(self.explicit)
        self.cycle_ids={n for group in self.cycle_groups for n in group}
        self.layers,self.unscheduled=topological_layers(self.explicit)
        self.layer_by_id={n:i for i,layer in enumerate(self.layers) for n in layer}
        self.problem_nodes={r.id for r in self.analysis.requirements if r.status!='confirmed'} | self.cycle_ids
        self.inferred_nodes={node for d in self.analysis.dependencies if d.confidence=='inferred' for node in (d.prerequisite_id,d.dependent_id)}

    def ordered(self, nodes: set[str]) -> list[str]:
        return [n for n in self.ids if n in nodes]

    def blocked_by(self, requirement_id: str) -> list[str]:
        return self.ordered(reachable(self.reverse,requirement_id) & self.problem_nodes)

    def impact(self, requirement_id: str) -> GraphImpact:
        if requirement_id not in self.requirements:
            raise GraphNotFound(requirement_id)
        downstream=reachable(self.explicit,requirement_id)
        all_downstream=reachable(self.all_edges,requirement_id)
        # Include issues attached to the selected requirement and its definite descendants.
        related={requirement_id}|downstream
        return GraphImpact(project_id=self.project.id,revision=self.project.revision,requirement_id=requirement_id,
            direct_prerequisite_ids=self.ordered(self.reverse[requirement_id]-{requirement_id}),
            prerequisite_ids=self.ordered(reachable(self.reverse,requirement_id)),
            direct_dependent_ids=self.ordered(self.explicit[requirement_id]-{requirement_id}),
            impacted_requirement_ids=self.ordered(downstream),
            inferred_only_impacted_ids=self.ordered(all_downstream-downstream),
            affected_issue_ids=[i.id for i in self.analysis.issues if i.status=='open' and related.intersection(i.requirement_ids)],
            blocked_by=self.blocked_by(requirement_id))

    def graph(self) -> Graph:
        nodes=[]
        for r in self.analysis.requirements:
            blocked=self.blocked_by(r.id)
            status='cycle' if r.id in self.cycle_ids else 'upstream_blocked' if blocked else 'needs_review' if r.id in self.inferred_nodes else 'clear'
            nodes.append(GraphNode(id=r.id,label=r.title,type='requirement',status=r.status,kind=r.kind,description=r.description,
                layer=self.layer_by_id.get(r.id),dependency_status=status,blocked_by=blocked,
                upstream_count=len(reachable(self.reverse,r.id)),downstream_count=len(reachable(self.explicit,r.id))))
        nodes.extend(GraphNode(id=i.id,label=i.title,type='issue',status=i.status,kind=i.severity,description=i.description) for i in self.analysis.issues)
        edges=[GraphEdge(id=d.id,source=d.prerequisite_id,target=d.dependent_id,type='dependency',label=d.reason,confidence=d.confidence)
               for d in self.analysis.dependencies if d.prerequisite_id in self.requirements and d.dependent_id in self.requirements]
        for issue in self.analysis.issues:
            edges.extend(GraphEdge(id=stable_id('edge',issue.id,rid),source=issue.id,target=rid,type='issue',label='affects')
                         for rid in issue.requirement_ids if rid in self.requirements)
        cycle_groups=[GraphCycle(requirement_ids=self.ordered(set(group)),dependency_ids=[d.id for d in self.analysis.dependencies
                if d.confidence=='explicit' and d.prerequisite_id in group and d.dependent_id in group]) for group in self.cycle_groups]
        metrics=GraphMetrics(requirement_count=len(self.ids),issue_count=len(self.analysis.issues),
            explicit_dependency_count=sum(d.confidence=='explicit' for d in self.analysis.dependencies),
            inferred_dependency_count=sum(d.confidence=='inferred' for d in self.analysis.dependencies),
            cycle_count=len(cycle_groups),unscheduled_count=len(self.unscheduled),
            upstream_blocked_count=sum(n.dependency_status=='upstream_blocked' for n in nodes))
        return Graph(project_id=self.project.id,revision=self.project.revision,nodes=nodes,edges=edges,metrics=metrics,
                     cycles=cycle_groups,dependency_layers=self.layers,unscheduled_requirement_ids=self.unscheduled)
