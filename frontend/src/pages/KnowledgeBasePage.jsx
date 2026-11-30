import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { adminService } from '../services/adminService';
import { KpiCard, GlassPanel, Card, Badge, Button, Progress } from '../components/ui';
import EmptyState from '../components/common/EmptyState';
import {
  FileText,
  Upload,
  Database,
  PlusCircle,
  CheckCircle2,
  Search,
  ExternalLink,
  ShieldCheck,
  Filter,
  Clock,
  GitBranch,
  RefreshCw,
  Check,
  XCircle,
  X,
  FileCheck2,
  Sparkles,
  AlertTriangle,
} from 'lucide-react';

const PROCESSING_STEPS = [
  { id: 'upload', label: 'File Upload' },
  { id: 'extract', label: 'Text Extraction' },
  { id: 'embed', label: 'Dense Embedding' },
  { id: 'index', label: 'Qdrant Vector Index' },
];

const KnowledgeBasePage = () => {
  const { user } = useAuth();
  const toast = useToast();
  const canUploadDoc = ['ADMIN', 'PANCHAYAT_STAFF', 'RESEARCHER'].includes(user?.role);
  const canApproveVersions = ['ADMIN', 'PANCHAYAT_STAFF'].includes(user?.role);

  const [documents, setDocuments] = useState([]);
  const [kbStats, setKbStats] = useState(null);
  const [expiringDocs, setExpiringDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDept, setSelectedDept] = useState('ALL');

  // Upload Panel & Drag-and-Drop State
  const [showUploadPanel, setShowUploadPanel] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState('Village Water Department');
  const [category, setCategory] = useState('Water Supply');
  const [versionLabel, setVersionLabel] = useState('1.0');
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [activePipelineStage, setActivePipelineStage] = useState(-1);

  // Version Management & Approval Drawer State
  const [versionDoc, setVersionDoc] = useState(null);
  const [versions, setVersions] = useState([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [newVerFile, setNewVerFile] = useState(null);
  const [newVerSummary, setNewVerSummary] = useState('');
  const [newVerValidUntil, setNewVerValidUntil] = useState('');
  const [verActionBusy, setVerActionBusy] = useState(false);
  const [rejectInputs, setRejectInputs] = useState({});

  const fetchDocuments = async () => {
    setLoading(true);
    try {
      const requests = [api.get('/documents')];
      if (canApproveVersions) {
        requests.push(adminService.getKBStats().catch(() => null));
        requests.push(adminService.getExpiringDocuments(30).catch(() => []));
      }
      const results = await Promise.allSettled(requests);
      if (results[0].status === 'fulfilled' && Array.isArray(results[0].value?.data)) {
        setDocuments(results[0].value.data);
      }
      if (results[1]?.status === 'fulfilled' && results[1].value) {
        setKbStats(results[1].value);
      }
      if (results[2]?.status === 'fulfilled' && Array.isArray(results[2].value)) {
        setExpiringDocs(results[2].value);
      }
    } catch (err) {
      console.error('Error fetching documents:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDocuments();
  }, [user?.role]);

  const validateAndAttachFile = (selectedFile, targetSetter = setFile) => {
    if (!selectedFile) return;
    const allowedExt = /\.(pdf|docx?|txt|md)$/i;
    if (!allowedExt.test(selectedFile.name)) {
      toast.error('Unsupported file format', 'Please drop a PDF, DOC/DOCX, TXT, or MD file.');
      return;
    }
    if (selectedFile.size > 15 * 1024 * 1024) {
      toast.error('File too large', 'Maximum allowed document size is 15 MB.');
      return;
    }
    targetSetter(selectedFile);
    if (!title && targetSetter === setFile) {
      setTitle(selectedFile.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '));
    }
    toast.info('Document ready', `${selectedFile.name} (${Math.round(selectedFile.size / 1024)} KB)`);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const droppedFile = e.dataTransfer?.files?.[0];
    validateAndAttachFile(droppedFile, setFile);
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      toast.error('No file attached', 'Drag and drop or select a document first.');
      return;
    }
    setUploading(true);
    setUploadProgress(15);
    setActivePipelineStage(0);

    try {
      const formData = new FormData();
      formData.append('title', title.trim());
      formData.append('department', department);
      formData.append('category', category);
      formData.append('version', versionLabel || '1.0');
      formData.append('file', file);

      const stageTimer = setInterval(() => {
        setActivePipelineStage((prev) => (prev < 2 ? prev + 1 : prev));
        setUploadProgress((prev) => (prev < 88 ? prev + 12 : prev));
      }, 450);

      await api.post('/documents', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (evt.total) {
            const pct = Math.min(45, Math.round((evt.loaded / evt.total) * 45));
            setUploadProgress((prev) => Math.max(prev, pct));
          }
        },
      });

      clearInterval(stageTimer);
      setActivePipelineStage(3);
      setUploadProgress(100);
      toast.success('Document Indexed', 'Uploaded and vectorized into Qdrant Knowledge Base.');

      setTimeout(() => {
        setTitle('');
        setFile(null);
        setShowUploadPanel(false);
        setUploadProgress(0);
        setActivePipelineStage(-1);
        fetchDocuments();
      }, 650);
    } catch (err) {
      const detail = err.response?.data?.detail || 'Document upload or indexing failed.';
      toast.error('Upload Error', detail);
      setUploadProgress(0);
      setActivePipelineStage(-1);
    } finally {
      setUploading(false);
    }
  };

  const openVersionDrawer = async (doc) => {
    setVersionDoc(doc);
    setLoadingVersions(true);
    setNewVerFile(null);
    setNewVerSummary('');
    setNewVerValidUntil('');
    try {
      const res = await adminService.listDocumentVersions(doc.id, { page: 1, page_size: 25 });
      setVersions(res?.items || []);
    } catch {
      setVersions([]);
    } finally {
      setLoadingVersions(false);
    }
  };

  const handleUploadNewVersion = async (e) => {
    e.preventDefault();
    if (!versionDoc || !newVerFile) return;
    setVerActionBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', newVerFile);
      if (newVerSummary.trim()) fd.append('change_summary', newVerSummary.trim());
      if (newVerValidUntil) fd.append('effective_until', new Date(newVerValidUntil).toISOString());
      await adminService.uploadDocumentVersion(versionDoc.id, fd);
      toast.success('Version Uploaded', 'New version queued for approval & Qdrant indexing.');
      setNewVerFile(null);
      setNewVerSummary('');
      await openVersionDrawer(versionDoc);
      await fetchDocuments();
    } catch (err) {
      toast.error('Version Upload Failed', err?.response?.data?.detail || 'Could not upload new version.');
    } finally {
      setVerActionBusy(false);
    }
  };

  const handleApproveVersion = async (versionId) => {
    setVerActionBusy(true);
    try {
      await adminService.approveDocumentVersion(versionId, {});
      toast.success('Version Published', 'Approved version promoted as authoritative RAG ground truth.');
      await openVersionDrawer(versionDoc);
      await fetchDocuments();
    } catch (err) {
      toast.error('Approval Failed', err?.response?.data?.detail || 'Could not approve version.');
    } finally {
      setVerActionBusy(false);
    }
  };

  const handleRejectVersion = async (versionId) => {
    const reason = (rejectInputs[versionId] || '').trim() || 'Superseded or incomplete policy text';
    setVerActionBusy(true);
    try {
      await adminService.rejectDocumentVersion(versionId, reason);
      toast.warning('Version Rejected', 'Version marked rejected with feedback.');
      await openVersionDrawer(versionDoc);
      await fetchDocuments();
    } catch (err) {
      toast.error('Rejection Failed', err?.response?.data?.detail || 'Could not reject version.');
    } finally {
      setVerActionBusy(false);
    }
  };

  const handleReindexVersion = async (versionId) => {
    setVerActionBusy(true);
    try {
      await adminService.reindexDocumentVersion(versionId);
      toast.success('Re-indexed', 'Vector chunks re-extracted and embedded.');
      await openVersionDrawer(versionDoc);
    } catch (err) {
      toast.error('Re-index Failed', err?.response?.data?.detail || 'Could not trigger reindex.');
    } finally {
      setVerActionBusy(false);
    }
  };

  const filteredDocs = useMemo(() => {
    return documents.filter((doc) => {
      const matchesSearch =
        (doc.title || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (doc.department && doc.department.toLowerCase().includes(searchQuery.toLowerCase()));
      const matchesDept = selectedDept === 'ALL' || doc.department === selectedDept;
      return matchesSearch && matchesDept;
    });
  }, [documents, searchQuery, selectedDept]);

  const departments = ['ALL', ...new Set(documents.map((d) => d.department).filter(Boolean))];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* 1. Knowledge Base Studio Header */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="navy-command-surface rounded-3xl p-6 sm:p-8 relative overflow-hidden"
      >
        <div aria-hidden="true" className="absolute inset-0 bg-navy-grid opacity-50 pointer-events-none" />
        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="cyan">
                <Database className="w-3.5 h-3.5" /> Qdrant Grounding Corpus
              </Badge>
              <Badge variant="teal">Versioned Policy Pipeline</Badge>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              Gram Panchayat Knowledge Base Studio
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
              Manage official village charters, welfare rules, and SLA documents. Every document passes extraction, dense embedding, and version approval before grounding AI replies.
            </p>
          </div>

          {canUploadDoc && (
            <Button
              variant={showUploadPanel ? 'secondary' : 'cyan'}
              size="md"
              onClick={() => setShowUploadPanel((p) => !p)}
              className="shrink-0"
            >
              {showUploadPanel ? <X className="w-4 h-4" /> : <PlusCircle className="w-4 h-4" />}
              <span>{showUploadPanel ? 'Close Upload Studio' : 'Upload & Index PDF'}</span>
            </Button>
          )}
        </div>
      </motion.section>

      {/* 2. Knowledge Base Pipeline Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Indexed Documents"
          subtitle="Active grounding charters"
          value={kbStats?.total_documents ?? documents.length}
          icon={FileText}
          accent="navy"
        />
        <KpiCard
          title="Published Versions"
          subtitle="Approved for RAG retrieval"
          value={kbStats?.published_versions ?? documents.filter((d) => d.status === 'indexed').length}
          icon={ShieldCheck}
          accent="teal"
        />
        <KpiCard
          title="Pending Approval"
          subtitle="Awaiting governance review"
          value={kbStats?.pending_approval ?? 0}
          badge={kbStats?.pending_approval > 0 ? 'Action Needed' : 'Clear'}
          icon={Clock}
          accent="amber"
        />
        <KpiCard
          title="Expiring (30d)"
          subtitle="Charter renewal tracking"
          value={kbStats?.expiring_within_30_days ?? expiringDocs.length}
          icon={AlertTriangle}
          accent="violet"
        />
      </div>

      {/* 3. Drag-and-Drop PDF Upload & Processing Progress Panel */}
      <AnimatePresence>
        {showUploadPanel && canUploadDoc && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <GlassPanel accent="cyan">
              <div className="p-6 sm:p-8 space-y-6">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Upload className="w-5 h-5 text-cyan-500" />
                      Document Upload &amp; Vector Processing Pipeline
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Drag and drop a PDF, DOCX, or TXT charter to extract text chunks and index embeddings into Qdrant.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleUploadSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Left: Drag & Drop Dropzone */}
                  <div className="lg:col-span-5 space-y-3">
                    <label
                      htmlFor="kb-dropzone-input"
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDragging(true);
                      }}
                      onDragLeave={() => setIsDragging(false)}
                      onDrop={handleDrop}
                      className={`h-52 flex flex-col items-center justify-center p-6 rounded-2xl border-2 border-dashed transition-all cursor-pointer text-center ${
                        isDragging
                          ? 'border-cyan-400 bg-cyan-50/70 dark:bg-cyan-500/15 scale-[1.01]'
                          : 'border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-[#0B132B]/70 hover:border-cyan-500'
                      }`}
                    >
                      <input
                        id="kb-dropzone-input"
                        type="file"
                        accept=".pdf,.doc,.docx,.txt,.md"
                        onChange={(e) => validateAndAttachFile(e.target.files?.[0], setFile)}
                        className="hidden"
                      />
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-violet-500/20 border border-cyan-500/30 flex items-center justify-center mb-3">
                        <Upload className="w-6 h-6 text-cyan-600 dark:text-cyan-400" />
                      </div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {isDragging ? 'Drop PDF or document here' : 'Drag & drop PDF, DOCX, or TXT'}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        or click to browse local files (Max 15 MB)
                      </span>
                    </label>

                    {file && (
                      <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-500/15 border border-teal-200 dark:border-teal-500/30 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 truncate">
                          <FileCheck2 className="w-4 h-4 text-teal-600 dark:text-teal-300 shrink-0" />
                          <span className="font-bold truncate text-slate-900 dark:text-white">{file.name}</span>
                          <span className="text-[11px] text-slate-500">({Math.round(file.size / 1024)} KB)</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setFile(null)}
                          className="text-rose-600 dark:text-rose-300 font-bold hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Right: Metadata & Real-Time Processing Stepper */}
                  <div className="lg:col-span-7 space-y-4 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label htmlFor="kb-doc-title" className="font-bold block mb-1">Document Title *</label>
                        <input
                          id="kb-doc-title"
                          type="text"
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          required
                          placeholder="e.g. Gram Panchayat Water Charter 2026"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#111C3D] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
                        />
                      </div>
                      <div>
                        <label htmlFor="kb-doc-version" className="font-bold block mb-1">Version</label>
                        <input
                          id="kb-doc-version"
                          type="text"
                          value={versionLabel}
                          onChange={(e) => setVersionLabel(e.target.value)}
                          placeholder="1.0"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#111C3D] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="kb-doc-dept" className="font-bold block mb-1">Department</label>
                        <select
                          id="kb-doc-dept"
                          value={department}
                          onChange={(e) => setDepartment(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#111C3D] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
                        >
                          <option value="Village Water Department">Village Water Department</option>
                          <option value="Roads & Infrastructure">Roads &amp; Infrastructure</option>
                          <option value="Sanitation & Waste Management">Sanitation &amp; Waste Management</option>
                          <option value="Electricity & Power">Electricity &amp; Power</option>
                          <option value="Public Health & Schemes">Public Health &amp; Schemes</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="kb-doc-cat" className="font-bold block mb-1">Category</label>
                        <input
                          id="kb-doc-cat"
                          type="text"
                          value={category}
                          onChange={(e) => setCategory(e.target.value)}
                          placeholder="Water Supply"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#111C3D] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
                        />
                      </div>
                    </div>

                    {/* Multi-stage Processing Progress */}
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-cyan-500" />
                          Ingestion Progress
                        </span>
                        <span className="font-mono font-bold text-cyan-600 dark:text-cyan-300">{uploadProgress}%</span>
                      </div>
                      <Progress value={uploadProgress} color="cyan" />
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                        {PROCESSING_STEPS.map((st, idx) => {
                          const done = activePipelineStage > idx || uploadProgress === 100;
                          const active = activePipelineStage === idx && uploading;
                          return (
                            <div
                              key={st.id}
                              className={`px-2.5 py-1.5 rounded-lg border text-[10.5px] font-bold flex items-center gap-1.5 ${
                                done
                                  ? 'bg-teal-50 dark:bg-teal-500/15 border-teal-200 dark:border-teal-500/30 text-teal-800 dark:text-teal-300'
                                  : active
                                    ? 'bg-cyan-50 dark:bg-cyan-500/15 border-cyan-300 dark:border-cyan-500/40 text-cyan-800 dark:text-cyan-300 animate-pulse'
                                    : 'bg-white dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 text-slate-400'
                              }`}
                            >
                              {done ? <Check className="w-3 h-3 shrink-0" /> : <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                              <span className="truncate">{st.label}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex justify-end gap-3 pt-1">
                      <Button type="button" variant="secondary" onClick={() => setShowUploadPanel(false)}>
                        Cancel
                      </Button>
                      <Button type="submit" variant="primary" disabled={uploading}>
                        {uploading ? 'Vectorizing & Indexing...' : 'Upload & Index Document'}
                      </Button>
                    </div>
                  </div>
                </form>
              </div>
            </GlassPanel>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 4. Search & Filter Toolbar */}
      <Card className="p-4 sm:p-5 flex flex-col sm:flex-row gap-4 justify-between items-stretch sm:items-center">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search charters, schemes, guidelines..."
            className="w-full pl-10 pr-4 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-[#111C3D] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-cyan-500"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
          <span className="text-[11px] font-bold text-slate-500 uppercase flex items-center gap-1 shrink-0">
            <Filter className="w-3.5 h-3.5" /> Department:
          </span>
          {departments.map((dept) => (
            <button
              key={dept}
              type="button"
              onClick={() => setSelectedDept(dept)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                selectedDept === dept
                  ? 'bg-gradient-to-r from-[#1E3A8A] to-violet-600 text-white shadow-xs'
                  : 'bg-white dark:bg-[#111C3D] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-cyan-500/50'
              }`}
            >
              {dept === 'ALL' ? 'All Departments' : dept}
            </button>
          ))}
        </div>
      </Card>

      {/* 5. Document Library Grid */}
      {loading ? (
        <Card className="p-12 text-center text-slate-400 text-sm animate-pulse">
          Loading knowledge base documents and Qdrant vector metrics...
        </Card>
      ) : filteredDocs.length === 0 ? (
        <EmptyState
          title="No matching documents found"
          description="Try adjusting your search keywords or upload an official village policy PDF."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredDocs.map((doc) => {
            const isIndexed = (doc.status || 'indexed') === 'indexed';
            return (
              <Card key={doc.id} hoverGlow className="p-6 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="cyan">{doc.document_type || 'OFFICIAL_RECORD'}</Badge>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="violet">v{doc.version || '1.0'}</Badge>
                      {doc.chunks_count > 0 && <Badge variant="teal">{doc.chunks_count} chunks</Badge>}
                    </div>
                  </div>

                  <h3 className="font-bold text-slate-900 dark:text-white text-base leading-snug line-clamp-2">
                    {doc.title}
                  </h3>

                  <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1.5 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <span>Department:</span>
                      <span className="text-slate-900 dark:text-slate-200 font-semibold truncate">
                        {doc.department || 'Village Administration'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span>Uploaded By:</span>
                      <span className="text-slate-900 dark:text-slate-200 font-semibold">
                        {doc.uploaded_by || 'Staff'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span>Indexed Date:</span>
                      <span className="text-slate-900 dark:text-slate-200 font-semibold">
                        {doc.created_at ? new Date(doc.created_at).toLocaleDateString() : '—'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <Badge variant={isIndexed ? 'supported' : 'warning'}>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {isIndexed ? 'Vector Grounded' : doc.status || 'Pending'}
                  </Badge>

                  <div className="flex items-center gap-3">
                    {canApproveVersions && (
                      <button
                        type="button"
                        onClick={() => openVersionDrawer(doc)}
                        className="font-bold text-violet-700 dark:text-violet-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <GitBranch className="w-3.5 h-3.5" /> Versions
                      </button>
                    )}
                    <a
                      href={`/uploads/${doc.file_path ? doc.file_path.replace(/^uploads\//, '') : ''}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold text-cyan-700 dark:text-cyan-300 hover:underline inline-flex items-center gap-1"
                    >
                      View <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* 6. Version Management & Approval Workflow Modal */}
      {versionDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-cyan-500/30 shadow-2xl">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-[#111C3D] sticky top-0 z-10">
              <div>
                <Badge variant="violet">
                  <GitBranch className="w-3 h-3" /> Document Version &amp; Approval Studio
                </Badge>
                <h3 className="text-base font-bold text-slate-900 dark:text-white mt-1">{versionDoc.title}</h3>
              </div>
              <button
                type="button"
                aria-label="Close version studio"
                onClick={() => setVersionDoc(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6 text-xs">
              {/* Upload New Version Form */}
              <form
                onSubmit={handleUploadNewVersion}
                className="p-4 rounded-xl bg-slate-50 dark:bg-[#111C3D] border border-slate-200 dark:border-slate-700 space-y-3"
              >
                <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Upload className="w-4 h-4 text-cyan-500" /> Stage New Document Version
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.txt,.md"
                    onChange={(e) => validateAndAttachFile(e.target.files?.[0], setNewVerFile)}
                    required
                    className="px-3 py-2 rounded-xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-700"
                  />
                  <input
                    type="date"
                    value={newVerValidUntil}
                    onChange={(e) => setNewVerValidUntil(e.target.value)}
                    title="Optional policy expiry date"
                    className="px-3 py-2 rounded-xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <input
                  type="text"
                  value={newVerSummary}
                  onChange={(e) => setNewVerSummary(e.target.value)}
                  placeholder="Change summary (e.g. Updated water pump SLA to 24 hours)..."
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-700"
                />
                <div className="flex justify-end">
                  <Button type="submit" variant="cyan" size="sm" disabled={verActionBusy || !newVerFile}>
                    {verActionBusy ? 'Uploading...' : 'Submit New Version for Approval'}
                  </Button>
                </div>
              </form>

              {/* Version History & Approval Controls */}
              <div className="space-y-3">
                <h4 className="font-bold text-slate-900 dark:text-white">
                  Version History ({versions.length})
                </h4>

                {loadingVersions ? (
                  <p className="text-slate-500 py-4 text-center">Loading document versions...</p>
                ) : versions.length === 0 ? (
                  <p className="text-slate-500 p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center">
                    No staged version history yet. Upload a new version above to test the approval and re-indexing workflow.
                  </p>
                ) : (
                  versions.map((ver) => {
                    const job = ver.processing_job;
                    const st = String(ver.status || 'PENDING_APPROVAL').toUpperCase();
                    return (
                      <div
                        key={ver.id}
                        className="p-4 rounded-xl bg-slate-50 dark:bg-[#111C3D]/80 border border-slate-200 dark:border-slate-700 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-extrabold text-cyan-700 dark:text-cyan-300">
                              Version #{ver.version_number}
                            </span>
                            <Badge
                              variant={
                                st === 'PUBLISHED'
                                  ? 'supported'
                                  : st === 'REJECTED'
                                    ? 'contradicted'
                                    : 'warning'
                              }
                            >
                              {st.replace(/_/g, ' ')}
                            </Badge>
                          </div>
                          <span className="text-[11px] text-slate-400">
                            {ver.created_at ? new Date(ver.created_at).toLocaleString() : ''}
                          </span>
                        </div>

                        {ver.change_summary && (
                          <p className="text-slate-700 dark:text-slate-200 font-medium">{ver.change_summary}</p>
                        )}
                        {ver.rejection_reason && (
                          <p className="text-rose-600 dark:text-rose-300 font-semibold">
                            Rejection Note: {ver.rejection_reason}
                          </p>
                        )}

                        {job && (
                          <div className="grid grid-cols-3 gap-2 text-[11px] p-2.5 rounded-lg bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800">
                            <div>
                              <span className="text-slate-400 block">Extraction</span>
                              <span className="font-bold text-teal-600 dark:text-teal-300">
                                {job.extraction_status} ({job.chunks_extracted ?? 0})
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-400 block">Embedding</span>
                              <span className="font-bold text-cyan-600 dark:text-cyan-300">
                                {job.embedding_status} ({job.chunks_embedded ?? 0})
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-400 block">Qdrant Index</span>
                              <span className="font-bold text-violet-600 dark:text-violet-300">
                                {job.indexing_status} ({job.chunks_indexed ?? 0})
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Approval / Reject / Reindex Actions */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-2">
                            {st !== 'PUBLISHED' && (
                              <Button
                                type="button"
                                variant="cyan"
                                size="sm"
                                disabled={verActionBusy}
                                onClick={() => handleApproveVersion(ver.id)}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Publish
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              disabled={verActionBusy}
                              onClick={() => handleReindexVersion(ver.id)}
                            >
                              <RefreshCw className="w-3.5 h-3.5" /> Re-Index
                            </Button>
                          </div>

                          {st !== 'REJECTED' && (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                placeholder="Reject reason..."
                                value={rejectInputs[ver.id] || ''}
                                onChange={(e) => setRejectInputs((p) => ({ ...p, [ver.id]: e.target.value }))}
                                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-700 text-[11px]"
                              />
                              <Button
                                type="button"
                                variant="danger"
                                size="sm"
                                disabled={verActionBusy}
                                onClick={() => handleRejectVersion(ver.id)}
                              >
                                <XCircle className="w-3.5 h-3.5" /> Reject
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default KnowledgeBasePage;
