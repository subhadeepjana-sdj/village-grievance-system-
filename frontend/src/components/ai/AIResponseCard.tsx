import React, { useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  HelpCircle,
  Sparkles,
  Database,
  ChevronDown,
  ChevronUp,
  FileText,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { AIResponseData } from '../../types';
import { Badge, Progress } from '../ui';

interface AIResponseCardProps {
  data?: AIResponseData;
  isVerifying?: boolean;
}

const getVerdictLabel = (status: string) => {
  const s = (status || '').toUpperCase();
  if (s === 'SUPPORTED' || s === 'ENTAILMENT') return 'Entailment · Supported';
  if (s === 'CONTRADICTED' || s === 'CONTRADICTION') return 'Contradiction';
  return 'Neutral · Insufficient';
};

export const AIResponseCard: React.FC<AIResponseCardProps> = ({ data, isVerifying }) => {
  const [showSources, setShowSources] = useState(false);
  const [showClaimTable, setShowClaimTable] = useState(false);

  if (isVerifying) {
    return (
      <div className="p-5 rounded-2xl bg-[#0B132B] text-white border border-cyan-500/30 shadow-lg space-y-3 animate-pulse">
        <div className="flex items-center gap-2 text-xs text-cyan-300 font-semibold">
          <Sparkles className="w-4 h-4 animate-spin" />
          <span>Executing Hybrid Retrieval &amp; NLI Hallucination Verification...</span>
        </div>
        <div className="h-3.5 bg-slate-800 rounded w-5/6" />
        <div className="h-3.5 bg-slate-800 rounded w-3/5" />
      </div>
    );
  }

  if (!data) return null;

  const { decision, verification_status, answer, confidence, evidences = [], verification_results = [] } = data;
  const normStatus =
    verification_status ||
    (decision === 'SHOW' ? 'SUPPORTED' : decision === 'CORRECT' ? 'CONTRADICTED' : 'INSUFFICIENT_EVIDENCE');

  if (normStatus === 'SUPPORTED' || decision === 'SHOW') {
    return (
      <div className="p-6 rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-teal-500/30 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <Badge variant="supported">
            <ShieldCheck className="w-3.5 h-3.5" />
            Verified by Grounded Evidence
          </Badge>

          <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
            {confidence > 0 && (
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px]">
                  Confidence: <strong className="text-teal-600 dark:text-teal-300">{confidence}%</strong>
                </span>
                <div className="w-16">
                  <Progress value={confidence} color="teal" className="h-1.5" />
                </div>
              </div>
            )}
            <Badge variant="teal">Decision: SHOW</Badge>
          </div>
        </div>

        <div className="text-sm leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap">
          {answer}
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSources(!showSources)}
              className="text-xs font-semibold text-cyan-700 dark:text-cyan-300 transition flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-50 dark:bg-cyan-500/15 border border-cyan-200 dark:border-cyan-500/30 cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              <span>Retrieved Evidence ({evidences.length})</span>
              {showSources ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {verification_results.length > 0 && (
              <button
                type="button"
                onClick={() => setShowClaimTable(!showClaimTable)}
                className="text-xs font-semibold text-violet-700 dark:text-violet-300 transition flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-50 dark:bg-violet-500/15 border border-violet-200 dark:border-violet-500/30 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Extracted Claims ({verification_results.length})</span>
                {showClaimTable ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>

          {showSources && (
            <div className="space-y-2 pt-2">
              {evidences.map((ev, i) => (
                <div
                  key={i}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#111C3D] border border-slate-200 dark:border-slate-700/70 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-bold text-cyan-700 dark:text-cyan-300">
                      Source #{i + 1}: {ev.source_type || 'Official Record'}
                    </span>
                    {ev.similarity_score != null && (
                      <Badge variant="cyan">Sim: {ev.similarity_score}</Badge>
                    )}
                  </div>
                  <p className="text-slate-800 dark:text-slate-200 text-xs leading-relaxed italic bg-white dark:bg-[#0B132B] p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    "{ev.evidence_text}"
                  </p>
                </div>
              ))}
            </div>
          )}

          {showClaimTable && verification_results.length > 0 && (
            <div className="mt-3 overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#081026] text-xs">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-[#111C3D] border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    <th className="p-2.5">Candidate Claim</th>
                    <th className="p-2.5">Verification Rationale</th>
                    <th className="p-2.5">NLI Label</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {verification_results.map((vr, idx) => {
                    const resUpper = String(vr.verification_result || 'SUPPORTED').toUpperCase();
                    const variant =
                      resUpper === 'CONTRADICTED'
                        ? 'contradicted'
                        : resUpper === 'INSUFFICIENT_EVIDENCE'
                          ? 'neutral'
                          : 'supported';
                    return (
                      <tr key={idx}>
                        <td className="p-2.5 font-medium text-slate-900 dark:text-slate-100">{vr.claim}</td>
                        <td className="p-2.5 text-slate-600 dark:text-slate-400 text-[11px]">
                          {vr.reason || 'Record match'}
                        </td>
                        <td className="p-2.5">
                          <Badge variant={variant}>
                            <CheckCircle2 className="w-3 h-3" /> {getVerdictLabel(resUpper)}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (normStatus === 'CONTRADICTED' || decision === 'CORRECT') {
    return (
      <div className="p-6 rounded-2xl bg-white dark:bg-[#0B132B] border-2 border-rose-300 dark:border-rose-500/40 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-rose-100 dark:border-rose-900/50">
          <Badge variant="contradicted">
            <AlertTriangle className="w-3.5 h-3.5" />
            Contradiction Detected — Response Auto-Corrected
          </Badge>
          <Badge variant="contradicted">Decision: CORRECT</Badge>
        </div>

        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-900 dark:text-rose-200 leading-relaxed">
          <strong>Hallucination Intercepted:</strong> The initial candidate contained a claim that contradicted verified Gram Panchayat records. The delivered response below is grounded strictly in retrieved evidence.
        </div>

        <div className="text-sm leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-wrap">
          {answer}
        </div>

        {verification_results.length > 0 && (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#081026] text-xs">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#111C3D] border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  <th className="p-2.5">Candidate Claim</th>
                  <th className="p-2.5">Retrieved Ground Truth</th>
                  <th className="p-2.5">NLI Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {verification_results.map((vr, idx) => (
                  <tr key={idx}>
                    <td className="p-2.5 line-through text-rose-700 dark:text-rose-300 font-medium">{vr.claim}</td>
                    <td className="p-2.5 text-teal-700 dark:text-teal-300 font-medium">
                      {vr.reason || 'Verified Ground Truth'}
                    </td>
                    <td className="p-2.5">
                      <Badge variant="contradicted">
                        <XCircle className="w-3 h-3" /> Contradiction
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="p-6 rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
        <Badge variant="neutral">
          <HelpCircle className="w-3.5 h-3.5" />
          Safe Abstention (Neutral / Insufficient Evidence)
        </Badge>
        <Badge variant="neutral">Decision: ABSTAIN</Badge>
      </div>

      <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111C3D] border border-slate-200 dark:border-slate-700/70">
        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <strong>Selective Abstention Active:</strong> The verification gate withheld speculative generation because indexed records lack sufficient grounded support for this inquiry.
        </p>
      </div>

      <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{answer}</div>
    </div>
  );
};

export default AIResponseCard;
