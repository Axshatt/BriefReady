export type Severity='error'|'warning'|'info';
export type Mode='projects'|'compile'|'graph'|'resolve';
export type Status='confirmed'|'needs_clarification'|'blocked';
export interface Health {status:string; engine_configured:'rules'|'llm';analysis_mode:'rules'|'hybrid';auth_mode:'required'|'dev';auth_configured:boolean;auth_database:string;database:string}
export interface User {id:string;email:string;display_name:string;created_at:string}
export interface Session {user:User;access_token:string;refresh_token:string;token_type:'bearer';expires_in:number}
export interface Requirement {id:string;title:string;description:string;kind:string;source_text:string;status:Status;decision_ids:string[]}
export interface Issue {id:string;title:string;description:string;severity:Severity;kind:string;requirement_ids:string[];status:'open'|'answered';question_id:string|null}
export interface Question {id:string;issue_id:string;prompt:string;rationale:string;options:string[];status:'open'|'answered';answer:string|null}
export interface Dependency {id:string;prerequisite_id:string;dependent_id:string;reason:string;confidence:'explicit'|'inferred'}
export interface Decision {id:string;question_id:string;issue_id:string;question:string;answer:string;created_at:string;requirement_ids:string[];action:'record_only'|'source_fix';result:string}
export interface Analysis {engine:'rules'|'llm';notice:string|null;requirements:Requirement[];issues:Issue[];questions:Question[];dependencies:Dependency[];decisions:Decision[];readiness_score:number;ready:boolean}
export interface ChatMessage {role:'user'|'assistant';content:string;created_at:string}
export interface Project {id:string;title:string;raw_brief:string;revision:number;created_at:string;updated_at:string;analysis:Analysis;chat_messages?:ChatMessage[]}
export interface ProjectSummary {id:string;title:string;revision:number;updated_at:string;readiness_score:number;ready:boolean}
export interface SourceSpan {start_offset:number;end_offset:number;start_line:number;start_column:number;end_line:number;end_column:number;text:string}
export interface SuggestedFix {action:string;instruction:string;question:string|null;options:string[];allowed_operations:('replace'|'append')[]}
export interface CompileDiagnostic {id:string;code:string;severity:Severity;kind:string;title:string;message:string;requirement_ids:string[];evidence:SourceSpan[];fix:SuggestedFix}
export interface CompileRequirement {requirement:Requirement;evidence:SourceSpan[]}
export interface CompileReport {source_hash:string;offset_encoding:'unicode_codepoint';engine:'rules'|'llm';notice:string|null;readiness_score:number;ready:boolean;summary:{errors:number;warnings:number;information:number;requirements:number;confirmed_requirements:number;missing_decisions:number;unresolved_requirements:number};requirements:CompileRequirement[];confirmed_requirement_ids:string[];diagnostics:CompileDiagnostic[]}
export interface GraphNode {id:string;label:string;type:'requirement'|'issue';status:string;kind:string;description:string;layer:number|null;dependency_status:'clear'|'needs_review'|'upstream_blocked'|'cycle'|null;blocked_by:string[];upstream_count:number;downstream_count:number}
export interface GraphEdge {id:string;source:string;target:string;type:'dependency'|'issue';label:string;confidence:'explicit'|'inferred'|null}
export interface GraphReport {project_id:string;revision:number;nodes:GraphNode[];edges:GraphEdge[];metrics:{requirement_count:number;issue_count:number;explicit_dependency_count:number;inferred_dependency_count:number;cycle_count:number;unscheduled_count:number;upstream_blocked_count:number};cycles:{requirement_ids:string[];dependency_ids:string[]}[];dependency_layers:string[][];unscheduled_requirement_ids:string[]}
export interface Impact {project_id:string;revision:number;requirement_id:string;direct_prerequisite_ids:string[];prerequisite_ids:string[];direct_dependent_ids:string[];impacted_requirement_ids:string[];inferred_only_impacted_ids:string[];affected_issue_ids:string[];blocked_by:string[]}
export interface ResolveItem {issue_id:string;question_id:string;diagnostic_id:string;code:string;severity:Severity;title:string;question:string;rationale:string;evidence:SourceSpan[];suggested_fix:SuggestedFix;affected_requirement_ids:string[];downstream_requirement_ids:string[];recorded_answer:string|null;priority:'blocker'|'clarification'|'cleanup'}
export interface ResolveQueue {project_id:string;revision:number;readiness_score:number;ready:boolean;open_count:number;blocker_count:number;clarification_count:number;cleanup_count:number;recorded_decision_count:number;validated_fix_count:number;next_question_id:string|null;items:ResolveItem[]}
export interface ResolveEdit {expected_revision:number;question_id:string;answer:string;operation:'replace'|'append';span_index:number|null;replacement:string}
export interface FixPreview {raw_brief:string;previous_source_hash:string;edited_diagnostic_id:string;target_status:'still_detected'|'not_detected_after_recompile';removed_diagnostic_ids:string[];added_diagnostic_ids:string[];previous_readiness_score:number;report:CompileReport;note:string}
export interface ResolveResult {project:Project;decision:Decision;preview:FixPreview;queue:ResolveQueue}
export interface Revision {revision:number;reason:string;created_at:string;readiness_score:number;ready:boolean}
export interface Brief {project_id:string;revision:number;title:string;ready:boolean;readiness_score:number;requirements:Requirement[];dependencies:Dependency[];decisions:Decision[];unresolved_issues:Issue[];markdown:string}
