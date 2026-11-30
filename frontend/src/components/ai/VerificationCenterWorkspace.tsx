import React from 'react';
import { motion } from 'motion/react';
import {
  ShieldCheck,
  HelpCircle,
  CheckCircle2,
  XCircle,
  Database,
  History,
  FileSearch,
  Sparkles,
  Scale,
  ArrowRight,
} from 'lucide-react';
import { InteractionListItem, InteractionDetail, VerificationOverviewStats } from '../../services/adminService';
import { Badge, Progress } from '../ui';

interface VerificationCenterWorkspaceProps {
  verifOverview: VerificationOverviewStats | null;
  interactions: InteractionListItem[];
  selectedInteraction: InteractionDetail | null;
  loadingInteraction: boolean;
  onSelectInteraction: (id: number) => void;
}

const getNliBadge = (verdictRaw: string) => {
  const v = String(verdictRaw || '').toUpperCase();
  if (v === 'SUPPORTED' || v === 'ENTAILMENT') {
    return (
      <Badge variant="supported">
        <CheckCircle2 className="w-3 h-3" /> Entailment (Supported)
      </Badge>
    );
  }
  if (v === 'CONTRADICTED' || v === 'CONTRADICTION') {
    return (
      <Badge variant="contradicted">
        <XCircle className="w-3 h-3" /> Contradiction
      </Badge>
    );
  }
  return (
    <Badge variant="neutral">
      <HelpCircle className="w-3 h-3" /> Neutral (Insufficient)
    </Badge>
  );
};

const getDecisionBadge = (decisionRaw: string) => {
  const d = String(decisionRaw || '').toUpperCase();
  if (d === 'CORRECT' || d === 'CONTRADICTED') {
    return <Badge variant="warning">CORRECT · Auto-Corrected</Badge>;
  }
  if (d === 'ABSTAIN' || d === 'INSUFFICIENT_EVIDENCE') {
    return <Badge variant="neutral">ABSTAIN · Withheld</Badge>;
  }
  return <Badge variant="supported">SHOW · Verified</Badge>;
};

export const VerificationCenterWorkspace: React.FC<VerificationCenterWorkspaceProps> = ({
  verifOverview,
  interactions,
  selectedInteraction,
  loadingInteraction,
  onSelectInteraction,
}) => {
  const claims = selectedInteraction?.question_2_extracted_claims || [];
  const evidences = selectedInteraction?.question_3_retrieved_evidence || [];
  const rawAnswer = selectedInteraction?.question_1_raw_generation?.raw_candidate_answer || '—';
  const finalAnswer = selectedInteraction?.question_7_corrections_made?.delivered_final_answer || '—';
  const correctionHistory = selectedInteraction?.question_7_corrections_made?.history || [];
  const decision = selectedInteraction?.decision || 'SHOW';

  return (
    <div className="space-y-6">
      {/* Header Summary Bar */}
      <div className="navy-command-surface rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="cyan">
              <Sparkles className="w-3 h-3" /> Deep Navy Verification Suite
            </Badge>
            <Badge variant="violet">7-Stage Evidence Audit</Badge>
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
            AI Claim-Level Verification &amp; Hallucination Inspector
          </h2>
          <p className="text-xs text-slate-300 max-w-2xl">
            Inspect original LLM synthesis, atomic claims, Qdrant chunks, Entailment/Contradiction/Neutral classifications, confidence scores, and correction diffs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 bg-white/8 border border-white/10 rounded-2xl px-4 py-3 text-xs">
          <div>
            <span className="text-[10px] uppercase text-slate-400 block font-bold">Claims Audited</span>
            <span className="font-black text-white text-base">{verifOverview?.total_claims_verified ?? 0}</span>
          </div>
          <div className="h-7 w-px bg-white/10" />
          <div>
            <span className="text-[10px] uppercase text-teal-300 block font-bold">Entailment</span>
            <span className="font-black text-teal-300 text-base">{verifOverview?.supported_claims ?? 0}</span>
          </div>
          <div className="h-7 w-px bg-white/10" />
          <div>
            <span className="text-[10px] uppercase text-rose-300 block font-bold">Contradictions</span>
            <span className="font-black text-rose-300 text-base">{verifOverview?.contradicted_claims ?? 0}</span>
          </div>
          <div className="h-7 w-px bg-white/10" />
          <div>
            <span className="text-[10px] uppercase text-slate-300 block font-bold">Pass Rate</span>
            <span className="font-black text-cyan-300 text-base">{verifOverview?.verification_pass_rate ?? 0}%</span>
          </div>
        </div>
      </div>

      {/* Split Pane: Interactions Selector + Deep Navy Glassmorphic 7-Part Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Interaction Queue List */}
        <div className="xl:col-span-4 rounded-2xl bg-[#070D21] border border-slate-800 text-slate-100 p-4 space-y-3 shadow-xl">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
              Audited Interactions ({interactions.length})
            </h3>
            <span className="text-[11px] text-slate-400">Select to inspect</span>
          </div>

          <div className="space-y-2 max-h-[680px] overflow-y-auto gis-sidebar-scroll pr-1">
            {interactions.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
                No AI interactions recorded yet. Query the AI Assistant to generate verification traces.
              </div>
            ) : (
              interactions.map((item) => {
                const isSelected = selectedInteraction?.interaction_id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectInteraction(item.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer space-y-2 ${
                      isSelected
                        ? 'bg-gradient-to-r from-cyan-500/20 via-indigo-500/20 to-violet-500/15 border-cyan-400/50 shadow-md shadow-cyan-500/10'
                        : 'bg-[#0B132B] border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-cyan-300">#{item.id}</span>
                      {getDecisionBadge(item.decision)}
                    </div>
                    <p className="text-xs font-semibold text-white line-clamp-2 leading-snug">
                      {item.question}
                    </p>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span>
                        S:{item.supported_count} · C:{item.contradicted_count} · N:{item.insufficient_count}
                      </span>
                      <span className="font-bold text-cyan-200">{item.confidence}% conf</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: 7-Part Glassmorphic Verification Inspector */}
        <div className="xl:col-span-8 rounded-2xl bg-[#070D21] border border-cyan-500/20 text-slate-100 p-5 sm:p-6 shadow-2xl space-y-5">
          {loadingInteraction ? (
            <div className="py-20 text-center space-y-3 text-xs text-cyan-300 animate-pulse">
              <Sparkles className="w-7 h-7 mx-auto animate-spin" />
              <p>Loading 7-Stage claim, evidence &amp; correction breakdown...</p>
            </div>
          ) : !selectedInteraction ? (
            <div className="py-20 text-center space-y-3 max-w-md mx-auto">
              <div className="w-12 h-12 rounded-2xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center mx-auto">
                <FileSearch className="w-6 h-6 text-cyan-300" />
              </div>
              <h3 className="text-sm font-bold text-white">Select an Interaction to Inspect</h3>
              <p className="text-xs text-slate-400">
                Choose any AI interaction on the left to inspect its original answer, extracted claims, retrieved evidence, NLI verdicts, confidence bars, final decision, and correction history.
              </p>
            </div>
          ) : (
            <motion.div
              key={selectedInteraction.interaction_id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="space-y-5"
            >
              {/* Header + Final Verification Decision + Confidence Meter */}
              <div className="glass-navy rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="navy">Interaction #{selectedInteraction.interaction_id}</Badge>
                    {getDecisionBadge(decision)}
                    <Badge variant="violet">{selectedInteraction.configuration || 'rag_verification'}</Badge>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400">
                    {Number(selectedInteraction.processing_time || 0).toFixed(2)}s pipeline latency
                  </span>
                </div>

                <h3 className="text-base sm:text-lg font-extrabold text-white">
                  "{selectedInteraction.question}"
                </h3>

                {/* Confidence Indicator Bar */}
                <div className="pt-2 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                      <Scale className="w-3.5 h-3.5 text-cyan-400" /> Overall Grounding Confidence
                    </span>
                    <span className="font-mono font-extrabold text-cyan-300">
                      {selectedInteraction.confidence}%
                    </span>
                  </div>
                  <Progress
                    value={selectedInteraction.confidence || 0}
                    color={decision === 'CORRECT' ? 'amber' : decision === 'ABSTAIN' ? 'rose' : 'teal'}
                    className="h-2.5 bg-slate-800"
                  />
                </div>
              </div>

              {/* 1. Original AI Answer vs Final Delivered Answer */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-[#0B132B] border border-slate-800 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                      1. Original AI Candidate Answer
                    </span>
                    {selectedInteraction.question_1_raw_generation?.had_regeneration && (
                      <Badge variant="warning">Regenerated</Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {rawAnswer}
                  </p>
                </div>

                <div className="rounded-2xl bg-[#0B132B] border border-teal-500/30 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-teal-300 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" /> 6. Final Verification Output
                    </span>
                    <Badge variant={decision === 'ABSTAIN' ? 'neutral' : 'supported'}>{decision}</Badge>
                  </div>
                  <p className="text-xs text-white leading-relaxed whitespace-pre-wrap">
                    {finalAnswer}
                  </p>
                </div>
              </div>

              {/* 2 & 4. Extracted Factual Claims with Entailment / Contradiction / Neutral Labels + Confidence */}
              <div className="rounded-2xl bg-[#0B132B] border border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-violet-300">
                    2 &amp; 4. Extracted Factual Claims &amp; NLI Verdicts ({claims.length})
                  </h4>
                  <span className="text-[11px] text-slate-400">DeBERTa-v3 Cross-Encoder Labels</span>
                </div>

                {claims.length === 0 ? (
                  <p className="text-xs text-slate-400">No atomic factual claims extracted for this interaction.</p>
                ) : (
                  <div className="space-y-2.5">
                    {claims.map((c, idx) => (
                      <div
                        key={c.claim_id || idx}
                        className="p-3.5 rounded-xl bg-[#111C3D]/70 border border-slate-800 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[10px] text-slate-400">
                            {c.claim_id || `CLAIM-${idx + 1}`}
                          </span>
                          <div className="flex items-center gap-2">
                            {getNliBadge(c.verification_result)}
                            <span className="font-mono text-[11px] font-bold text-cyan-300">
                              {Math.round((c.confidence || 0) * (c.confidence <= 1 ? 100 : 1))}%
                            </span>
                          </div>
                        </div>

                        <p className="text-xs font-semibold text-white">{c.claim_text}</p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                          {c.matched_evidence && (
                            <div className="p-2 rounded-lg bg-[#070D21] border border-slate-800 text-cyan-200 font-mono">
                              Evidence: {c.matched_evidence}
                            </div>
                          )}
                          {c.reason && (
                            <div className="p-2 rounded-lg bg-[#070D21] border border-slate-800 text-slate-300">
                              Rationale: {c.reason}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 3. Retrieved Qdrant Evidence Chunks */}
              <div className="rounded-2xl bg-[#0B132B] border border-slate-800 p-4 space-y-3">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5" /> 3. Retrieved Grounding Evidence ({evidences.length})
                </h4>

                {evidences.length === 0 ? (
                  <p className="text-xs text-slate-400">No retrieved knowledge chunks attached.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {evidences.map((ev) => (
                      <div
                        key={ev.id}
                        className="p-3 rounded-xl bg-[#070D21] border border-slate-800 space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="cyan">{ev.source_type || 'KNOWLEDGE_BASE'}</Badge>
                          {ev.similarity_score != null && (
                            <span className="font-mono text-[11px] text-teal-300 font-bold">
                              Cosine: {Number(ev.similarity_score).toFixed(2)}
                            </span>
                          )}
                        </div>
                        <p className="text-slate-300 text-[11px] leading-relaxed">{ev.evidence_text}</p>
                        {ev.chunk_id && (
                          <span className="font-mono text-[10px] text-slate-500 block">Chunk: {ev.chunk_id}</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 7. Correction History */}
              <div className="rounded-2xl bg-[#0B132B] border border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5" /> 7. Correction &amp; Interception History
                  </h4>
                  <Badge variant={correctionHistory.length > 0 ? 'warning' : 'default'}>
                    {selectedInteraction.question_7_corrections_made?.correction_attempts_count ?? correctionHistory.length}{' '}
                    Attempt(s)
                  </Badge>
                </div>

                {correctionHistory.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No post-generation corrections needed for this response.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {correctionHistory.map((ch: any, idx: number) => (
                      <div
                        key={ch.id || idx}
                        className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-amber-300">
                            Attempt #{ch.attempt_number || idx + 1} · {ch.action || ch.status}
                          </span>
                          <span className="font-mono text-[11px] text-slate-300">
                            {ch.confidence != null ? `${ch.confidence}%` : ''}
                          </span>
                        </div>
                        {ch.prompt_directive && (
                          <p className="text-[11px] text-amber-100/80 font-mono">
                            Directive <ArrowRight className="inline w-3 h-3" /> {ch.prompt_directive}
                          </p>
                        )}
                        {ch.candidate_answer && (
                          <p className="text-slate-200 text-[11px] mt-1">{ch.candidate_answer}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
};

export default VerificationCenterWorkspace;
