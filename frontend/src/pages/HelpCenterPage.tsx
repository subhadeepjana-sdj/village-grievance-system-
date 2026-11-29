import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  HelpCircle,
  Search,
  CheckCircle2,
  XCircle,
  Phone,
  Mail,
  Clock,
  MapPin,
  ChevronDown,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';
import publicPortalService, {
  EligibilityRuleItem,
  FAQItem,
  ProcessStageItem,
  PublicContactItem,
} from '../services/publicPortalService';
import { setPortalLanguage } from '../i18n';

export const HelpCenterPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language || 'en').slice(0, 2) as 'en' | 'hi' | 'or';

  const [tab, setTab] = useState<'faqs' | 'process' | 'eligibility' | 'contacts'>('faqs');
  const [faqs, setFaqs] = useState<FAQItem[]>([]);
  const [contacts, setContacts] = useState<PublicContactItem[]>([]);
  const [eligibility, setEligibility] = useState<EligibilityRuleItem[]>([]);
  const [processGuide, setProcessGuide] = useState<ProcessStageItem[]>([]);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [openFaqId, setOpenFaqId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      publicPortalService.getFaqs({ lang }).catch(() => []),
      publicPortalService.getContacts().catch(() => []),
      publicPortalService.getEligibility(lang).catch(() => []),
      publicPortalService.getProcessGuide(lang).catch(() => []),
    ])
      .then(([fq, ct, el, pr]) => {
        if (!active) return;
        setFaqs(fq);
        setContacts(ct);
        setEligibility(el);
        setProcessGuide(pr);
        if (fq.length > 0 && openFaqId === null) {
          setOpenFaqId(fq[0].id);
        }
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [lang]);

  const categories = useMemo(() => {
    const set = new Set<string>(['ALL']);
    faqs.forEach((f) => set.add(f.category));
    return Array.from(set);
  }, [faqs]);

  const filteredFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return faqs.filter((f) => {
      if (selectedCategory !== 'ALL' && f.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        f.question.toLowerCase().includes(q) ||
        f.answer.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
      );
    });
  }, [faqs, selectedCategory, search]);

  const coveredRules = eligibility.filter((e) => e.is_eligible);
  const excludedRules = eligibility.filter((e) => !e.is_eligible);

  return (
    <div className="max-w-6xl mx-auto space-y-6 py-4">
      <div className="gis-card p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E8F0FE] text-[#0047BA] text-[11px] font-bold uppercase tracking-wider">
            <HelpCircle className="w-3.5 h-3.5" /> {t('help.badge')}
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#1A202C] tracking-tight">
            {t('help.title')}
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] max-w-2xl">{t('help.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {(['en', 'hi', 'or'] as const).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setPortalLanguage(code)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                lang === code
                  ? 'bg-[#0047BA] text-white border-[#0047BA]'
                  : 'bg-white text-[#475569] border-[#E2E8F0] hover:border-[#0047BA]'
              }`}
            >
              {code === 'en' ? 'English' : code === 'hi' ? 'हिन्दी' : 'ଓଡ଼ିଆ'}
            </button>
          ))}
        </div>
      </div>

      {/* Sub-section Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'faqs', label: t('help.tabs.faqs') },
          { id: 'process', label: t('help.tabs.process') },
          { id: 'eligibility', label: t('help.tabs.eligibility') },
          { id: 'contacts', label: t('help.tabs.contacts') },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as any)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              tab === item.id
                ? 'bg-[#0047BA] text-white shadow-xs'
                : 'bg-white border border-[#EAEEF4] text-[#64748B] hover:text-[#1A202C]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading && (
        <div className="gis-card p-8 text-center text-xs text-[#64748B]">Loading Help Centre...</div>
      )}

      {/* TAB 1: SEARCHABLE FAQs */}
      {!loading && tab === 'faqs' && (
        <div className="space-y-4">
          <div className="gis-card p-4 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('help.searchPlaceholder')}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E2E8F0] text-xs"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-[#E8F0FE] text-[#0047BA] border-[#BFDBFE]'
                      : 'bg-white text-[#64748B] border-[#E2E8F0]'
                  }`}
                >
                  {cat === 'ALL' ? t('help.allCategories') : cat}
                </button>
              ))}
            </div>
          </div>

          {filteredFaqs.length === 0 ? (
            <div className="gis-card p-8 text-center text-xs text-[#64748B]">{t('help.noResults')}</div>
          ) : (
            <div className="space-y-2.5">
              {filteredFaqs.map((faq) => {
                const isOpen = openFaqId === faq.id;
                return (
                  <div key={faq.id} className="gis-card overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                      className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[#F8FAFC]"
                    >
                      <div className="space-y-1">
                        <span className="inline-block text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#E8F0FE] text-[#0047BA]">
                          {faq.category}
                        </span>
                        <p className="text-sm font-bold text-[#1A202C]">{faq.question}</p>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-[#64748B] shrink-0 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-4 pt-1 text-xs text-[#475569] leading-relaxed border-t border-[#F1F5F9] whitespace-pre-wrap">
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PROCESS GUIDE */}
      {!loading && tab === 'process' && (
        <div className="gis-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-black text-[#1A202C] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0047BA]" /> End-to-End Redressal Workflow
            </h2>
            <Link to="/submit" className="btn-gis-primary text-xs !py-2 !px-4 inline-flex items-center gap-1.5">
              {t('nav.submitGrievance')} <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            {processGuide.map((stage) => (
              <div
                key={stage.step}
                className="p-4 rounded-xl border border-[#EAEEF4] bg-[#F8FAFC] flex flex-col justify-between gap-2"
              >
                <div className="space-y-1.5">
                  <span className="inline-block text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#0047BA] text-white">
                    {stage.code}
                  </span>
                  <h3 className="text-xs font-black text-[#1A202C]">{stage.title}</h3>
                  <p className="text-[11px] text-[#475569] leading-relaxed">{stage.summary}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: ELIGIBILITY GUIDE */}
      {!loading && tab === 'eligibility' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="gis-card p-6 space-y-3 border-t-4 border-t-emerald-600">
            <h2 className="text-sm font-black text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" /> {t('help.coveredHeading')}
            </h2>
            {coveredRules.map((rule) => (
              <div key={rule.id} className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-1">
                <p className="text-xs font-bold text-[#1A202C]">{rule.title}</p>
                <p className="text-xs text-[#475569]">{rule.description}</p>
                {rule.reference_note && (
                  <p className="text-[11px] font-semibold text-emerald-700">{rule.reference_note}</p>
                )}
              </div>
            ))}
          </div>

          <div className="gis-card p-6 space-y-3 border-t-4 border-t-red-600">
            <h2 className="text-sm font-black text-red-800 flex items-center gap-2">
              <XCircle className="w-4 h-4" /> {t('help.excludedHeading')}
            </h2>
            {excludedRules.map((rule) => (
              <div key={rule.id} className="p-3.5 rounded-xl border border-red-200 bg-red-50/40 space-y-1">
                <p className="text-xs font-bold text-[#1A202C]">{rule.title}</p>
                <p className="text-xs text-[#475569]">{rule.description}</p>
                {rule.reference_note && (
                  <p className="text-[11px] font-semibold text-red-700">{rule.reference_note}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: PUBLIC CONTACT DIRECTORY */}
      {!loading && tab === 'contacts' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {contacts.map((c) => (
            <div key={c.id} className="gis-card p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-black text-[#1A202C]">{c.office_name}</p>
                  <p className="text-xs font-semibold text-[#0047BA]">{c.role_title}</p>
                </div>
                {c.escalation_level && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E8F0FE] text-[#0047BA]">
                    Tier {c.escalation_level}
                  </span>
                )}
              </div>
              <div className="space-y-1.5 text-xs text-[#475569]">
                {c.phone && (
                  <a href={`tel:${c.phone}`} className="flex items-center gap-1.5 hover:text-[#0047BA] font-semibold">
                    <Phone className="w-3.5 h-3.5 text-[#0047BA]" /> {c.phone}
                  </a>
                )}
                {c.email && (
                  <a href={`mailto:${c.email}`} className="flex items-center gap-1.5 hover:text-[#0047BA] font-semibold">
                    <Mail className="w-3.5 h-3.5 text-[#0047BA]" /> {c.email}
                  </a>
                )}
                {c.office_hours && (
                  <p className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#64748B]" /> {c.office_hours}
                  </p>
                )}
                {c.address && (
                  <p className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#64748B]" /> {c.address}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default HelpCenterPage;
