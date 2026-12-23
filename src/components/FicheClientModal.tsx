import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { Client } from '../types';
import { formatCurrency } from '../utils/formatters';
import {
  normalizePriceCategoryName,
  normalizeClientCategoryName,
} from '../utils/packaging';
import {
  Building2,
  X,
  Search,
  Plus,
  Save,
  Tag,
  User,
  Lock,
  Trash2,
  CheckCircle2,
  ArrowLeft,
  Phone,
  MapPin,
  CreditCard,
} from 'lucide-react';

interface FicheClientModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialClientId?: string | null;
  startInCreateMode?: boolean;
  defaultClientCategory?: string;
  onClientSaved?: (client: Client) => void;
}

interface ClientFormState {
  id: string;
  code: string;
  name: string;
  company: string;
  matriculeFiscal: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  priceCategory: string;
  clientCategory: string;
  creditLimit: number;
  initialBalance: number;
  balance: number;
}

const createEmptyForm = (defaultClientCategory = ''): ClientFormState => ({
  id: '',
  code: `CLI-${Math.floor(100 + Math.random() * 900)}`,
  name: '',
  company: '',
  matriculeFiscal: '',
  phone: '',
  email: '',
  address: '',
  city: 'Sfax',
  priceCategory: '',
  clientCategory: defaultClientCategory,
  creditLimit: 2000,
  initialBalance: 0,
  balance: 0,
});

const clientToForm = (client: Client): ClientFormState => ({
  id: client.id,
  code: client.code || '',
  name: client.name || '',
  company: client.company || '',
  matriculeFiscal: client.matriculeFiscal || '',
  phone: client.phone || '',
  email: client.email || '',
  address: client.address || '',
  city: client.city || '',
  priceCategory: client.priceCategory || '',
  clientCategory: client.clientCategory || '',
  creditLimit: client.creditLimit || 0,
  initialBalance: client.initialBalance || 0,
  balance: client.balance || 0,
});

export const FicheClientModal: React.FC<FicheClientModalProps> = ({
  isOpen,
  onClose,
  initialClientId,
  startInCreateMode = false,
  defaultClientCategory = '',
  onClientSaved,
}) => {
  const {
    clients,
    saveClient,
    deleteClient,
    getClientFinancialSummary,
    config,
    priceCategories,
    addPriceCategory,
    clientCategories,
    addClientCategory,
    isSuperAdmin,
    hasActionAccess,
  } = useApp();

  const canCreateClient = isSuperAdmin || hasActionAccess('clients.create');
  const canEditExistingClient = isSuperAdmin || hasActionAccess('clients.edit');

  const [searchTerm, setSearchTerm] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const canEditClients = isCreatingNew ? canCreateClient : canEditExistingClient;
  const [mobileShowForm, setMobileShowForm] = useState(false);
  const [form, setForm] = useState<ClientFormState>(() => createEmptyForm(defaultClientCategory));
  const [newPriceCatInput, setNewPriceCatInput] = useState('');
  const [newClientCatInput, setNewClientCatInput] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Initialize selection whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    setSearchTerm('');
    setFilterCategory('ALL');
    setNewPriceCatInput('');
    setNewClientCatInput('');
    setFeedback(null);
    setConfirmDelete(false);

    if (startInCreateMode && canCreateClient) {
      setIsCreatingNew(true);
      setSelectedClientId('');
      setForm(createEmptyForm(defaultClientCategory));
      setMobileShowForm(true);
      return;
    }

    if (initialClientId) {
      const target = clients.find((c) => c.id === initialClientId);
      if (target) {
        setIsCreatingNew(false);
        setSelectedClientId(target.id);
        setForm(clientToForm(target));
        setMobileShowForm(true);
        return;
      }
    }

    if (clients.length > 0) {
      setIsCreatingNew(false);
      setSelectedClientId(clients[0].id);
      setForm(clientToForm(clients[0]));
      setMobileShowForm(false);
    } else {
      setIsCreatingNew(true);
      setSelectedClientId('');
      setForm(createEmptyForm(defaultClientCategory));
      setMobileShowForm(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialClientId, startInCreateMode]);

  const categoryFilterOptions = useMemo(() => {
    const set = new Set<string>(clientCategories);
    clients.forEach((c) => {
      if (c.clientCategory?.trim()) set.add(c.clientCategory.trim());
    });
    return ['ALL', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [clientCategories, clients]);

  const filteredClients = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...clients]
      .sort((a, b) => a.name.localeCompare(b.name))
      .filter((c) => {
        if (filterCategory !== 'ALL') {
          if ((c.clientCategory || '').trim().toLowerCase() !== filterCategory.toLowerCase()) {
            return false;
          }
        }
        if (!q) return true;
        return (
          (c.name || '').toLowerCase().includes(q) ||
          (c.company || '').toLowerCase().includes(q) ||
          (c.code || '').toLowerCase().includes(q) ||
          (c.phone || '').toLowerCase().includes(q) ||
          (c.city || '').toLowerCase().includes(q) ||
          (c.matriculeFiscal || '').toLowerCase().includes(q)
        );
      });
  }, [clients, searchTerm, filterCategory]);

  const selectedSummary = useMemo(() => {
    if (isCreatingNew || !selectedClientId) return null;
    return getClientFinancialSummary(selectedClientId);
  }, [isCreatingNew, selectedClientId, getClientFinancialSummary]);

  if (!isOpen) return null;

  const handleSelectClient = (client: Client) => {
    setIsCreatingNew(false);
    setSelectedClientId(client.id);
    setForm(clientToForm(client));
    setNewPriceCatInput('');
    setNewClientCatInput('');
    setFeedback(null);
    setConfirmDelete(false);
    setMobileShowForm(true);
  };

  const handleStartNewClient = () => {
    if (!canCreateClient) return;
    setIsCreatingNew(true);
    setSelectedClientId('');
    setForm(createEmptyForm(defaultClientCategory));
    setNewPriceCatInput('');
    setNewClientCatInput('');
    setFeedback(null);
    setConfirmDelete(false);
    setMobileShowForm(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditClients || !form.name.trim()) return;

    const cleanPriceCategory = normalizePriceCategoryName(form.priceCategory) || undefined;
    const cleanClientCategory = normalizeClientCategoryName(form.clientCategory) || undefined;

    const saved = saveClient({
      id: isCreatingNew ? undefined : form.id || undefined,
      code: form.code.trim() || `CLI-${Math.floor(100 + Math.random() * 900)}`,
      name: form.name.trim(),
      company: form.company.trim(),
      matriculeFiscal: form.matriculeFiscal.trim().toUpperCase() || undefined,
      phone: form.phone.trim(),
      email: form.email.trim() || undefined,
      address: form.address.trim() || 'Adresse client',
      city: form.city.trim() || 'Sfax',
      priceCategory: cleanPriceCategory,
      clientCategory: cleanClientCategory,
      creditLimit: Math.max(0, Number(form.creditLimit) || 0),
      ...(isSuperAdmin
        ? { initialBalance: Math.max(0, Number(form.initialBalance) || 0) }
        : {}),
    });

    setIsCreatingNew(false);
    setSelectedClientId(saved.id);
    setForm(clientToForm(saved));
    setFeedback(
      isCreatingNew
        ? `Client "${saved.name}" créé avec succès.`
        : `Fiche client "${saved.name}" enregistrée.`
    );
    setConfirmDelete(false);

    if (onClientSaved) {
      onClientSaved(saved);
    }

    setTimeout(() => setFeedback(null), 3500);
  };

  const handleDelete = () => {
    if (!isSuperAdmin || isCreatingNew || !selectedClientId) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      setTimeout(() => setConfirmDelete(false), 4000);
      return;
    }
    const targetName = form.name;
    deleteClient(selectedClientId);
    setConfirmDelete(false);
    const remaining = clients.filter((c) => c.id !== selectedClientId);
    if (remaining.length > 0) {
      handleSelectClient(remaining[0]);
    } else {
      handleStartNewClient();
    }
    setFeedback(`Client "${targetName}" supprimé.`);
    setTimeout(() => setFeedback(null), 3500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
      <div className="w-full max-w-4xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] h-[92vh] sm:h-[680px]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-slate-800 border-b border-slate-700 shrink-0 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center shrink-0">
              <Building2 size={15} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-black text-white uppercase tracking-wider truncate">
                Fiche Clients ({clients.length})
              </h3>
              <p className="text-[10px] text-slate-400 truncate">
                Sélectionnez n&apos;importe quel client pour consulter ou modifier sa fiche
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canCreateClient && (
              <button
                type="button"
                onClick={handleStartNewClient}
                className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] rounded-lg flex items-center gap-1 cursor-pointer shadow-sm"
              >
                <Plus size={13} />
                <span className="hidden xs:inline">Nouveau Client</span>
                <span className="xs:hidden">Nouveau</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-white cursor-pointer"
              title="Fermer"
            >
              <X size={19} />
            </button>
          </div>
        </div>

        {/* Body: 2-column responsive layout */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* LEFT: Searchable client list */}
          <div
            className={`${
              mobileShowForm ? 'hidden md:flex' : 'flex'
            } flex-col w-full md:w-72 lg:w-80 border-r border-slate-800 bg-slate-950/70 shrink-0 min-h-0`}
          >
            <div className="p-2.5 space-y-2 border-b border-slate-800 shrink-0">
              <div className="relative">
                <Search
                  size={13}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Rechercher nom, tél, MF, ville..."
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg pl-8 pr-7 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {categoryFilterOptions.length > 2 && (
                <div className="flex items-center gap-1 overflow-x-auto pb-0.5 scrollbar-none">
                  {categoryFilterOptions.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setFilterCategory(cat)}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                        filterCategory === cat
                          ? 'bg-violet-500 text-white font-bold'
                          : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
                      }`}
                    >
                      {cat === 'ALL' ? `Tous (${clients.length})` : cat}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {filteredClients.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">
                  Aucun client trouvé.
                </div>
              ) : (
                filteredClients.map((cl) => {
                  const isSelected = !isCreatingNew && selectedClientId === cl.id;
                  const summary = getClientFinancialSummary(cl.id);
                  return (
                    <button
                      key={cl.id}
                      type="button"
                      onClick={() => handleSelectClient(cl)}
                      className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer space-y-1 ${
                        isSelected
                          ? 'bg-amber-500/15 border-amber-400 shadow-sm'
                          : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-white truncate">
                            {cl.name}
                          </div>
                          {cl.company && (
                            <div className="text-[10px] text-slate-400 truncate">
                              {cl.company}
                            </div>
                          )}
                        </div>
                        <span
                          className={`text-[10px] font-mono font-bold shrink-0 ${
                            summary.totalDue > 0.005 ? 'text-rose-400' : 'text-emerald-400'
                          }`}
                        >
                          {summary.totalDue > 0.005
                            ? formatCurrency(summary.totalDue)
                            : 'Soldé'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap text-[9px] text-slate-400">
                        <span className="font-mono">{cl.code}</span>
                        {cl.phone && (
                          <span className="flex items-center gap-0.5">
                            <Phone size={9} />
                            {cl.phone}
                          </span>
                        )}
                        {cl.city && (
                          <span className="flex items-center gap-0.5">
                            <MapPin size={9} />
                            {cl.city}
                          </span>
                        )}
                      </div>

                      {(cl.priceCategory || cl.clientCategory) && (
                        <div className="flex items-center gap-1 flex-wrap pt-0.5">
                          {cl.priceCategory && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-bold">
                              {cl.priceCategory}
                            </span>
                          )}
                          {cl.clientCategory && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded bg-violet-500/15 text-violet-300 border border-violet-500/30 font-bold">
                              {cl.clientCategory}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* RIGHT: Client Sheet Form */}
          <form
            onSubmit={handleSave}
            className={`${
              mobileShowForm ? 'flex' : 'hidden md:flex'
            } flex-col flex-1 min-w-0 min-h-0 bg-slate-900`}
          >
            {/* Mobile back bar */}
            <div className="md:hidden px-3 py-2 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setMobileShowForm(false)}
                className="flex items-center gap-1 text-xs font-bold text-amber-300 cursor-pointer"
              >
                <ArrowLeft size={14} />
                <span>Liste des clients ({clients.length})</span>
              </button>
              <span className="text-[10px] font-mono text-slate-400">
                {isCreatingNew ? 'NOUVEAU' : form.code}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {feedback && (
                <div className="p-2.5 bg-emerald-950/80 border border-emerald-500/50 rounded-xl text-emerald-300 text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
                  <span>{feedback}</span>
                </div>
              )}

              {/* Header summary strip */}
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800 flex-wrap">
                <div>
                  <div className="text-xs font-black text-white uppercase tracking-wide">
                    {isCreatingNew ? 'Nouveau Client' : form.name || 'Fiche Client'}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400">
                    Réf : {form.code || 'CLI-NOUV'}
                  </div>
                </div>
                {!isCreatingNew && selectedSummary && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[10px]">
                      <span className="text-slate-400">Solde dû : </span>
                      <span
                        className={`font-mono font-black ${
                          selectedSummary.totalDue > 0.005
                            ? 'text-rose-400'
                            : 'text-emerald-400'
                        }`}
                      >
                        {formatCurrency(selectedSummary.totalDue)}
                      </span>
                    </div>
                    <div className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[10px] flex items-center gap-1">
                      <CreditCard size={11} className="text-amber-400" />
                      <span className="text-slate-400">Fact. impayées :</span>
                      <span className="font-mono font-bold text-amber-300">
                        {selectedSummary.unpaidInvoices.length}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Nom & Prénom / Responsable *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!canEditClients}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Ex: Mohamed Zitouni"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Raison Sociale / Nom Entreprise
                  </label>
                  <input
                    type="text"
                    disabled={!canEditClients}
                    value={form.company}
                    onChange={(e) => setForm({ ...form, company: e.target.value })}
                    placeholder="Ex: Quincaillerie Zitouni Frères"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Code Client
                  </label>
                  <input
                    type="text"
                    disabled={!canEditClients}
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                    placeholder="CLI-101"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-amber-300 font-mono uppercase focus:outline-none focus:border-amber-400 disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Matricule Fiscal (MF)
                  </label>
                  <input
                    type="text"
                    disabled={!canEditClients}
                    value={form.matriculeFiscal}
                    onChange={(e) =>
                      setForm({ ...form, matriculeFiscal: e.target.value.toUpperCase() })
                    }
                    placeholder="Ex: 1234567/A/M/000"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono uppercase focus:outline-none focus:border-amber-400 disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Téléphone *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!canEditClients}
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="98 405 183"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-amber-400 disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Ville
                  </label>
                  <input
                    type="text"
                    disabled={!canEditClients}
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    placeholder="Sfax, Tunis..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-60"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Adresse complète
                </label>
                <input
                  type="text"
                  disabled={!canEditClients}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Route de Gabès Km 3, Sfax..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-60"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Email (optionnel)
                  </label>
                  <input
                    type="email"
                    disabled={!canEditClients}
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="contact@client.tn"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    Plafond Crédit ({config.currency})
                  </label>
                  <input
                    type="number"
                    step="100"
                    min="0"
                    disabled={!canEditClients}
                    value={form.creditLimit}
                    onChange={(e) =>
                      setForm({ ...form, creditLimit: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-amber-400 disabled:opacity-60"
                  />
                </div>
              </div>

              {/* Catégorie de Prix (Tarif TTC) */}
              <div className="p-2.5 bg-sky-500/10 border border-sky-500/30 rounded-xl space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-black text-sky-300 flex items-center gap-1.5">
                    <Tag size={12} />
                    <span>Catégorie de Prix (Tarif TTC)</span>
                  </label>
                  <span className="text-[10px] text-sky-300/80 font-medium">
                    Import auto en vente
                  </span>
                </div>
                <select
                  disabled={!canEditClients}
                  value={form.priceCategory}
                  onChange={(e) => setForm({ ...form, priceCategory: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-semibold focus:outline-none focus:border-sky-400 disabled:opacity-60"
                >
                  <option value="">Tarif Standard (Catalogue)</option>
                  {priceCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                  {form.priceCategory &&
                    !priceCategories.some(
                      (c) => c.toLowerCase() === form.priceCategory.toLowerCase()
                    ) && (
                      <option value={form.priceCategory}>{form.priceCategory}</option>
                    )}
                </select>
                {canEditClients && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newPriceCatInput}
                      onChange={(e) => setNewPriceCatInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const added = addPriceCategory(newPriceCatInput);
                          if (added) {
                            setForm((prev) => ({ ...prev, priceCategory: added }));
                            setNewPriceCatInput('');
                          }
                        }
                      }}
                      placeholder="Nouveau tarif (ex: Super Gros, VIP...)"
                      className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-[11px] text-white focus:outline-none focus:border-sky-400"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const added = addPriceCategory(newPriceCatInput);
                        if (added) {
                          setForm((prev) => ({ ...prev, priceCategory: added }));
                          setNewPriceCatInput('');
                        }
                      }}
                      className="px-2.5 py-1 bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[11px] rounded-lg flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Plus size={12} />
                      <span>Ajouter</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Catégorie client (Filtrage par dépôt) */}
              <div className="p-2.5 bg-violet-500/10 border border-violet-500/30 rounded-xl space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-black text-violet-300 flex items-center gap-1.5">
                    <User size={12} />
                    <span>Catégorie client</span>
                  </label>
                  <span className="text-[10px] text-violet-300/80 font-medium">
                    Visibilité par dépôt
                  </span>
                </div>
                <select
                  disabled={!canEditClients}
                  value={form.clientCategory}
                  onChange={(e) => setForm({ ...form, clientCategory: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-semibold focus:outline-none focus:border-violet-400 disabled:opacity-60"
                >
                  <option value="">Aucune catégorie</option>
                  {clientCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                  {form.clientCategory &&
                    !clientCategories.some(
                      (c) => c.toLowerCase() === form.clientCategory.toLowerCase()
                    ) && (
                      <option value={form.clientCategory}>{form.clientCategory}</option>
                    )}
                </select>
                {canEditClients && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newClientCatInput}
                      onChange={(e) => setNewClientCatInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const added = addClientCategory(newClientCatInput);
                          if (added) {
                            setForm((prev) => ({ ...prev, clientCategory: added }));
                            setNewClientCatInput('');
                          }
                        }
                      }}
                      placeholder="Nouvelle catégorie (ex: Épicerie, Superette...)"
                      className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-[11px] text-white focus:outline-none focus:border-violet-400"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const added = addClientCategory(newClientCatInput);
                        if (added) {
                          setForm((prev) => ({ ...prev, clientCategory: added }));
                          setNewClientCatInput('');
                        }
                      }}
                      className="px-2.5 py-1 bg-violet-500 hover:bg-violet-400 text-white font-bold text-[11px] rounded-lg flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Plus size={12} />
                      <span>Ajouter</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Ancien Solde / Créance Antérieure (Super Admin uniquement) */}
              <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-black text-amber-300">
                    Ancien Solde / Créance Antérieure ({config.currency})
                  </label>
                  {isSuperAdmin ? (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[9px] font-black uppercase">
                      Super Admin
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-400 text-[9px] font-bold flex items-center gap-1">
                      <Lock size={9} className="text-amber-400" />
                      Super Admin uniquement
                    </span>
                  )}
                </div>
                {isSuperAdmin ? (
                  <div className="relative">
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={form.initialBalance}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          initialBalance: Math.max(0, parseFloat(e.target.value) || 0),
                        })
                      }
                      placeholder="0.000"
                      className="w-full bg-slate-950 border border-amber-500/50 rounded-lg px-3 py-1.5 text-sm font-black text-white font-mono text-right pr-12 focus:outline-none focus:border-amber-400"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-amber-400 font-bold">
                      {config.currency}
                    </span>
                  </div>
                ) : (
                  <div className="w-full bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-1.5 text-xs font-mono font-bold text-slate-300 flex items-center justify-between">
                    <span>Lecture seule</span>
                    <span className="text-amber-300">
                      {formatCurrency(form.initialBalance)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="px-4 py-3 bg-slate-800 border-t border-slate-700 flex items-center justify-between gap-2 shrink-0 flex-wrap">
              <div>
                {isSuperAdmin && !isCreatingNew && selectedClientId && (
                  <button
                    type="button"
                    onClick={handleDelete}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer border ${
                      confirmDelete
                        ? 'bg-rose-600 text-white border-rose-500'
                        : 'bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 border-rose-800/70'
                    }`}
                  >
                    <Trash2 size={13} />
                    <span>{confirmDelete ? 'Confirmer suppression ?' : 'Supprimer'}</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-300 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Fermer
                </button>
                {canEditClients && (
                  <button
                    type="submit"
                    className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-lg flex items-center gap-1.5 shadow-md shadow-amber-500/20 cursor-pointer"
                  >
                    <Save size={14} />
                    <span>
                      {isCreatingNew ? 'Créer Client' : 'Enregistrer Modifications'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
