import React, { useEffect, useState } from 'react';
import { HelpCircle, Phone, ShieldCheck, Trash2, Plus } from 'lucide-react';
import publicPortalService, {
  EligibilityRuleItem,
  FAQItem,
  PublicContactItem,
} from '../../services/publicPortalService';
import { useAuth } from '../../context/AuthContext';

export const AdminPublicContentPanel: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const [faqs, setFaqs] = useState<FAQItem[]>([]);
  const [contacts, setContacts] = useState<PublicContactItem[]>([]);
  const [rules, setRules] = useState<EligibilityRuleItem[]>([]);
  const [msg, setMsg] = useState('');

  // Quick Add Forms
  const [faqCategory, setFaqCategory] = useState('General');
  const [faqQEn, setFaqQEn] = useState('');
  const [faqAEn, setFaqAEn] = useState('');

  const [cOffice, setCOffice] = useState('');
  const [cRole, setCRole] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cEmail, setCEmail] = useState('');

  const [eTitle, setETitle] = useState('');
  const [eDesc, setEDesc] = useState('');
  const [eEligible, setEEligible] = useState(true);

  const loadAll = async () => {
    const [fq, ct, el] = await Promise.all([
      publicPortalService.adminListFaqs().catch(() => []),
      publicPortalService.adminListContacts().catch(() => []),
      publicPortalService.adminListEligibility().catch(() => []),
    ]);
    setFaqs(fq);
    setContacts(ct);
    setRules(el);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleAddFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    await publicPortalService.adminCreateFaq({
      category: faqCategory,
      question_en: faqQEn,
      answer_en: faqAEn,
    });
    setFaqQEn('');
    setFaqAEn('');
    setMsg('FAQ item added.');
    loadAll();
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    await publicPortalService.adminCreateContact({
      office_name: cOffice,
      role_title: cRole,
      phone: cPhone || undefined,
      email: cEmail || undefined,
    });
    setCOffice('');
    setCRole('');
    setCPhone('');
    setCEmail('');
    setMsg('Public Help Desk contact added.');
    loadAll();
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    await publicPortalService.adminCreateEligibility({
      is_eligible: eEligible,
      title_en: eTitle,
      description_en: eDesc,
    });
    setETitle('');
    setEDesc('');
    setMsg('Eligibility rule added.');
    loadAll();
  };

  return (
    <div className="space-y-6">
      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold flex items-center justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg('')} className="font-bold cursor-pointer">
            ×
          </button>
        </div>
      )}

      {/* FAQs */}
      <div className="gis-card p-6 space-y-4">
        <h3 className="text-sm font-black text-[#1A202C] flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-[#0047BA]" /> Multilingual FAQs ({faqs.length})
        </h3>
        {isAdmin && (
          <form onSubmit={handleAddFaq} className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
            <input
              required
              value={faqCategory}
              onChange={(e) => setFaqCategory(e.target.value)}
              placeholder="Category"
              className="rounded-xl border border-[#E2E8F0] px-3 py-2"
            />
            <input
              required
              value={faqQEn}
              onChange={(e) => setFaqQEn(e.target.value)}
              placeholder="Question (English) *"
              className="rounded-xl border border-[#E2E8F0] px-3 py-2 md:col-span-2"
            />
            <textarea
              required
              rows={2}
              value={faqAEn}
              onChange={(e) => setFaqAEn(e.target.value)}
              placeholder="Answer (English) *"
              className="rounded-xl border border-[#E2E8F0] px-3 py-2 md:col-span-2"
            />
            <button type="submit" className="btn-gis-primary text-xs !py-2 justify-center">
              <Plus className="w-3.5 h-3.5" /> Add FAQ
            </button>
          </form>
        )}
        <div className="space-y-2 text-xs">
          {faqs.map((f) => (
            <div key={f.id} className="p-3 rounded-xl border border-[#EAEEF4] bg-[#F8FAFC] flex items-start justify-between gap-2">
              <div>
                <p className="font-bold text-[#1A202C]">{f.question_en}</p>
                <p className="text-[#475569]">{f.answer_en}</p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={async () => {
                    await publicPortalService.adminDeleteFaq(f.id);
                    loadAll();
                  }}
                  className="text-red-600 p-1 cursor-pointer"
                  title="Delete FAQ"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Contacts */}
      <div className="gis-card p-6 space-y-4">
        <h3 className="text-sm font-black text-[#1A202C] flex items-center gap-2">
          <Phone className="w-4 h-4 text-[#0047BA]" /> Public Help Desk Directory ({contacts.length})
        </h3>
        {isAdmin && (
          <form onSubmit={handleAddContact} className="grid grid-cols-1 md:grid-cols-5 gap-2 text-xs">
            <input required placeholder="Office Name *" value={cOffice} onChange={(e) => setCOffice(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
            <input required placeholder="Role Title *" value={cRole} onChange={(e) => setCRole(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
            <input placeholder="Phone" value={cPhone} onChange={(e) => setCPhone(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
            <input placeholder="Email" value={cEmail} onChange={(e) => setCEmail(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
            <button type="submit" className="btn-gis-primary text-xs !py-2 justify-center">
              <Plus className="w-3.5 h-3.5" /> Add Contact
            </button>
          </form>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
          {contacts.map((c) => (
            <div key={c.id} className="p-3 rounded-xl border border-[#EAEEF4] bg-[#F8FAFC] flex items-center justify-between gap-2">
              <div>
                <p className="font-bold text-[#1A202C]">{c.office_name}</p>
                <p className="text-[#475569]">{c.role_title} • {c.phone || c.email || 'Desk'}</p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={async () => {
                    await publicPortalService.adminDeleteContact(c.id);
                    loadAll();
                  }}
                  className="text-red-600 p-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Eligibility Rules */}
      <div className="gis-card p-6 space-y-4">
        <h3 className="text-sm font-black text-[#1A202C] flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#0047BA]" /> Grievance Eligibility Guidelines ({rules.length})
        </h3>
        {isAdmin && (
          <form onSubmit={handleAddRule} className="grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
            <select value={String(eEligible)} onChange={(e) => setEEligible(e.target.value === 'true')} className="rounded-xl border border-[#E2E8F0] px-3 py-2">
              <option value="true">Eligible (Covered)</option>
              <option value="false">Excluded (Not Taken Up)</option>
            </select>
            <input required placeholder="Rule Title *" value={eTitle} onChange={(e) => setETitle(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
            <input required placeholder="Explanation *" value={eDesc} onChange={(e) => setEDesc(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
            <button type="submit" className="btn-gis-primary text-xs !py-2 justify-center">
              <Plus className="w-3.5 h-3.5" /> Add Guideline
            </button>
          </form>
        )}
        <div className="space-y-2 text-xs">
          {rules.map((r) => (
            <div key={r.id} className="p-3 rounded-xl border border-[#EAEEF4] bg-[#F8FAFC] flex items-center justify-between gap-2">
              <div>
                <span className={`font-bold mr-2 ${r.is_eligible ? 'text-emerald-700' : 'text-red-700'}`}>
                  [{r.is_eligible ? 'COVERED' : 'EXCLUDED'}]
                </span>
                <span className="font-bold text-[#1A202C]">{r.title_en}</span>
                <p className="text-[#475569]">{r.description_en}</p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={async () => {
                    await publicPortalService.adminDeleteEligibility(r.id);
                    loadAll();
                  }}
                  className="text-red-600 p-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default AdminPublicContentPanel;
