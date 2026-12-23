import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../context/AppContext';
import { Invoice, InvoiceStatus } from '../types';
import {
  formatCurrency,
  formatDate,
  formatDateShort,
  isToday,
  formatTimeOnly,
  getLocalDateInputValue,
  getYesterdayDateInputValue,
  isSameLocalDate,
  formatLocalDateInputLabel,
} from '../utils/formatters';
import {
  formatOrderItemQtyLabel,
  getItemDisplayQty,
  getItemSaleUnit,
  findProductForOrderItem,
  getEffectiveDocumentDiscount,
  getResolvedDocumentTaxBreakdown,
} from '../utils/packaging';
import { printThermalElement } from '../utils/printHelper';
import { saveTextFileCrossPlatform } from '../utils/backupDownload';
import {
  FileText,
  Printer,
  Download,
  X,
  Search,
  CheckCircle2,
  Clock,
  AlertCircle,
  Receipt,
  Calendar,
  Percent,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  Warehouse,
  Lock,
} from 'lucide-react';

interface EtatFacturesDetailleModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPrintReceipt?: (data: any) => void;
  reportSwitcher?: React.ReactNode;
}

export const EtatFacturesDetailleModal: React.FC<EtatFacturesDetailleModalProps> = ({
  isOpen,
  onClose,
  onOpenPrintReceipt,
  reportSwitcher,
}) => {
  const { invoices, clients, products, config, depots, visibleDepots, isSuperAdmin, lockedDepotId, activeDepot, hasActionAccess } = useApp();
  const canExportPrint = hasActionAccess('reports.export_print');

  const [dateScope, setDateScope] = useState<'TODAY' | 'DATE' | 'ALL'>('TODAY');
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateInputValue());
  const [selectedDepotId, setSelectedDepotId] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [expandedInvoiceIds, setExpandedInvoiceIds] = useState<Record<string, boolean>>({});
  const [isModalExpanded, setIsModalExpanded] = useState(true);
  const [showSummaryPanel, setShowSummaryPanel] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

  if (!isOpen) return null;

  const todayStr = getLocalDateInputValue();
  const yesterdayStr = getYesterdayDateInputValue();

  const effectiveDepotId = isSuperAdmin ? selectedDepotId : lockedDepotId || activeDepot.id;
  const effectiveDepotLabel =
    effectiveDepotId === 'ALL'
      ? 'Tous les Dépôts'
      : depots.find((d) => d.id === effectiveDepotId)?.name || activeDepot.name;

  const scopedInvoices =
    effectiveDepotId === 'ALL'
      ? invoices
      : invoices.filter((inv) => (inv.depotId || 'depot-1') === effectiveDepotId);

  // Filtrage selon le périmètre date
  const baseInvoices =
    dateScope === 'TODAY'
      ? scopedInvoices.filter((inv) => isToday(inv.date))
      : dateScope === 'DATE'
      ? scopedInvoices.filter((inv) => isSameLocalDate(inv.date, selectedDate))
      : scopedInvoices;

  const isSelectedYesterday = dateScope === 'DATE' && selectedDate === yesterdayStr;
  const isSelectedToday = dateScope === 'TODAY' || (dateScope === 'DATE' && selectedDate === todayStr);
  const scopeDateLabel =
    dateScope === 'ALL'
      ? 'Historique complet'
      : isSelectedToday
      ? `Du Jour (${formatLocalDateInputLabel(todayStr)})`
      : isSelectedYesterday
      ? `Hier (${formatLocalDateInputLabel(selectedDate)})`
      : formatLocalDateInputLabel(selectedDate);
  const printDateIso =
    dateScope === 'DATE' ? `${selectedDate}T12:00:00.000Z` : new Date().toISOString();

  // Filtrage combiné recherche et statut
  const filteredInvoices = baseInvoices.filter((inv) => {
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      inv.invoiceNumber.toLowerCase().includes(q) ||
      inv.clientName.toLowerCase().includes(q) ||
      (inv.clientMF && inv.clientMF.toLowerCase().includes(q)) ||
      (inv.clientPhone && inv.clientPhone.includes(q)) ||
      inv.items.some((it) => it.productName.toLowerCase().includes(q) || it.productCode.toLowerCase().includes(q));

    const matchesStatus = statusFilter === 'ALL' || inv.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  // Indicateurs financiers calculés (hors factures annulées)
  const activeFilteredInvoices = filteredInvoices.filter((inv) => inv.status !== 'CANCELLED');
  const cancelledInFilteredCount = filteredInvoices.length - activeFilteredInvoices.length;
  const totalFactureTTC = Number(activeFilteredInvoices.reduce((sum, inv) => sum + inv.totalTTC, 0).toFixed(3));
  const totalFactureHT = Number(
    activeFilteredInvoices
      .reduce(
        (sum, inv) =>
          sum + getResolvedDocumentTaxBreakdown(inv, config.taxRateDefault || 19, products).totalHT,
        0
      )
      .toFixed(3)
  );
  const totalEncaisse = Number(activeFilteredInvoices.reduce((sum, inv) => sum + inv.paidAmount, 0).toFixed(3));
  const totalResteDu = Number(activeFilteredInvoices.reduce((sum, inv) => sum + inv.remainingAmount, 0).toFixed(3));
  const totalRemises = Number(activeFilteredInvoices.reduce((sum, inv) => sum + getEffectiveDocumentDiscount(inv), 0).toFixed(3));
  const totalArticlesLignes = activeFilteredInvoices.reduce((sum, inv) => sum + inv.items.reduce((s, it) => s + it.quantity, 0), 0);

  const countSoldes = activeFilteredInvoices.filter((i) => i.status === 'PAID').length;
  const countPartiels = activeFilteredInvoices.filter((i) => i.status === 'PARTIAL').length;
  const countNonPayes = activeFilteredInvoices.filter((i) => i.status === 'UNPAID').length;

  const toggleInvoiceExpand = (id: string) => {
    setExpandedInvoiceIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const expandAll = () => {
    const all: Record<string, boolean> = {};
    filteredInvoices.forEach((inv) => {
      all[inv.id] = true;
    });
    setExpandedInvoiceIds(all);
  };

  const collapseAll = () => {
    setExpandedInvoiceIds({});
  };

  // Impression Rouleau 80mm
  const handlePrintThermal = () => {
    if (!canExportPrint) return;
    if (onOpenPrintReceipt) {
      onOpenPrintReceipt({
        type: 'INVOICES_DETAILED_REPORT',
        item: {
          invoices: activeFilteredInvoices,
          dateScope,
          date: printDateIso,
          dateLabel: `${effectiveDepotLabel} · ${scopeDateLabel}`,
          depotLabel: effectiveDepotLabel,
          title: `ÉTAT DÉTAILLÉ FACTURES — ${effectiveDepotLabel.toUpperCase()} (${scopeDateLabel.toUpperCase()})`,
        },
      });
    } else {
      printThermalElement('etat-factures-detaille-printable', 'État Détaillé des Factures (80mm) - Ste Zitouni Frères', true);
    }
  };

  // Impression Page A4
  const handlePrintA4 = () => {
    if (!canExportPrint) return;
    printThermalElement('etat-factures-detaille-printable', 'État Détaillé des Factures - Ste Zitouni Frères de commerce', false);
  };

  // Exportation CSV / Excel
  const handleExportCSV = () => {
    if (!canExportPrint) return;
    const headers = [
      'Dépôt',
      'N° Facture',
      'Date & Heure',
      'Client',
      'MF Client',
      'Téléphone',
      'Statut Facture',
      'Réf Article',
      'Désignation Article',
      'Quantité (Pièces)',
      'Colisage / Unité',
      'Prix Unitaire HT',
      'TVA %',
      'Remise Ligne %',
      'Total Ligne TTC (DT)',
      'Total Facture Net HT (DT)',
      'TVA Facture (DT)',
      'Timbre Fiscal Facture (DT)',
      'Total Facture TTC (DT)',
      'Montant Encaissé (DT)',
      'Reste à Payer (DT)',
    ];

    const rows: (string | number)[][] = [];

    filteredInvoices.forEach((inv) => {
      const invMF = inv.clientMF || clients.find((c) => c.id === inv.clientId)?.matriculeFiscal || '';
      const invTax = getResolvedDocumentTaxBreakdown(inv, config.taxRateDefault || 19, products);
      const invDepotName =
        depots.find((d) => d.id === (inv.depotId || 'depot-1'))?.name || activeDepot.name;
      inv.items.forEach((item) => {
        const prodRef = findProductForOrderItem(products, item);
        rows.push([
          `"${invDepotName.replace(/"/g, '""')}"`,
          `"${inv.invoiceNumber}"`,
          `"${formatDate(inv.date)}"`,
          `"${inv.clientName.replace(/"/g, '""')}"`,
          `"${invMF.replace(/"/g, '""')}"`,
          `"${inv.clientPhone || ''}"`,
          `"${inv.status}"`,
          `"${item.productCode}"`,
          `"${item.productName.replace(/"/g, '""')}"`,
          item.quantity,
          `"${formatOrderItemQtyLabel(item, true, prodRef)}"`,
          item.unitPriceHT.toFixed(3),
          item.vatRate,
          item.discountPercent,
          item.totalTTC.toFixed(3),
          invTax.totalHT.toFixed(3),
          invTax.totalVAT.toFixed(3),
          invTax.timbreFiscal.toFixed(3),
          inv.totalTTC.toFixed(3),
          inv.paidAmount.toFixed(3),
          inv.remainingAmount.toFixed(3),
        ]);
      });
    });

    const csv = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
    const depotSlug =
      effectiveDepotId === 'ALL'
        ? 'tous_depots'
        : effectiveDepotLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    void saveTextFileCrossPlatform({
      fileName: `etat_factures_detaille_${depotSlug}_${new Date().toISOString().slice(0, 10)}.csv`,
      content: csv,
      mimeType: 'text/csv;charset=utf-8;',
      shareTitle: 'État Détaillé des Factures (CSV)',
    });
  };

  const getStatusBadge = (status: InvoiceStatus) => {
    switch (status) {
      case 'PAID':
        return (
          <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 flex items-center gap-1 font-bold">
            <CheckCircle2 size={11} /> Soldée
          </span>
        );
      case 'PARTIAL':
        return (
          <span className="text-[10px] px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800 flex items-center gap-1 font-bold">
            <Clock size={11} /> Partiel
          </span>
        );
      case 'UNPAID':
        return (
          <span className="text-[10px] px-2 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-800 flex items-center gap-1 font-bold">
            <AlertCircle size={11} /> Non Payée
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-rose-400 border border-rose-800 flex items-center gap-1 font-bold">
            <AlertCircle size={11} /> Annulée
          </span>
        );
      default:
        return null;
    }
  };

  const modalContent = (
    <div
      className={`fixed inset-0 z-[60] flex items-center justify-center bg-black/90 ${
        isModalExpanded ? 'p-0' : 'p-1.5 sm:p-3 backdrop-blur-sm'
      }`}
    >
      <div
        className={
          isModalExpanded
            ? 'w-full h-[100dvh] max-h-[100dvh] bg-slate-900 overflow-hidden flex flex-col'
            : 'relative w-full max-w-[96vw] bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col h-[94dvh] max-h-[95dvh]'
        }
      >
        {showSummaryPanel && reportSwitcher}
        {/* Header (never overflows right edge on mobile/PDA) */}
        <div className="flex items-center justify-between px-2.5 sm:px-4 py-2 bg-gradient-to-r from-slate-900 to-slate-800 border-b border-slate-700 shrink-0 gap-1.5">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <FileText size={16} />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-[11px] sm:text-sm font-black text-white uppercase tracking-wide flex items-center gap-1.5 min-w-0">
                <span className="truncate">
                  <span className="sm:hidden">Fact. Détaillé</span>
                  <span className="hidden sm:inline">État des Factures Détaillé</span>
                </span>
                <span className="hidden md:inline-block px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-mono text-[9px] font-black shrink-0">
                  {effectiveDepotLabel.toUpperCase()}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 font-mono text-[9px] font-black shrink-0">
                  {isSelectedToday ? 'JOUR' : isSelectedYesterday ? 'HIER' : dateScope === 'ALL' ? 'TOUT' : selectedDate}
                </span>
              </h3>
              <p className="text-[10px] text-slate-400 truncate hidden sm:block">
                {config.companyName || 'Ste Zitouni Frères de commerce'} · MF: {config.companyMF || '1854487SPM000'} · {effectiveDepotLabel} · {scopeDateLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {canExportPrint && (
              <>
                <button
                  onClick={handleExportCSV}
                  className="p-1.5 sm:px-2.5 sm:py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-lg flex items-center gap-1 border border-slate-700 cursor-pointer transition-colors"
                  title="Exporter vers Excel (CSV)"
                >
                  <Download size={14} className="text-emerald-400" />
                  <span className="hidden lg:inline">Excel</span>
                </button>
                <button
                  onClick={handlePrintA4}
                  className="p-1.5 sm:px-2.5 sm:py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-lg flex items-center gap-1 border border-slate-700 cursor-pointer transition-colors"
                  title="Imprimer au format document A4"
                >
                  <Printer size={14} className="text-slate-300" />
                  <span className="hidden lg:inline">Page A4</span>
                </button>
                <button
                  onClick={handlePrintThermal}
                  className="px-2 sm:px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black rounded-lg flex items-center gap-1 shadow-md shadow-amber-500/20 cursor-pointer transition-colors"
                  title="Imprimer la liste complète détaillée sur rouleau thermique continu 80mm"
                >
                  <Printer size={14} className="stroke-[2.5]" />
                  <span className="hidden md:inline">80mm</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setShowSummaryPanel((prev) => !prev)}
              className={`p-1.5 sm:px-2 sm:py-1.5 rounded-lg flex items-center gap-1 text-xs font-bold border transition-colors cursor-pointer ${
                showSummaryPanel
                  ? 'bg-slate-800 hover:bg-slate-700 text-sky-300 border-sky-500/40'
                  : 'bg-sky-500/20 text-sky-200 border-sky-400/60'
              }`}
              title={showSummaryPanel ? 'Masquer filtres & résumé (vue plein écran maximale)' : 'Afficher filtres, États & résumé'}
            >
              {showSummaryPanel ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              <span className="hidden md:inline">{showSummaryPanel ? 'Masquer' : 'Filtres'}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsModalExpanded((prev) => !prev)}
              className={`p-1.5 sm:px-2 sm:py-1.5 rounded-lg flex items-center gap-1 text-xs font-bold border transition-colors cursor-pointer ${
                isModalExpanded
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-amber-500/40'
              }`}
              title={isModalExpanded ? 'Réduire la fenêtre' : 'Agrandir en plein écran'}
            >
              {isModalExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              <span className="hidden md:inline">{isModalExpanded ? 'Réduire' : 'Agrandir'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer shrink-0"
              title="Fermer"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Global Financial KPI Banner (full when expanded, sleek 1-line Depot+Totals bar when collapsed) */}
        {showSummaryPanel ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 sm:p-2 bg-slate-950 border-b border-slate-800 text-center shrink-0">
            <div className="p-1.5 sm:p-2 bg-slate-900/90 rounded-xl border border-slate-800">
              <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Total Facturé TTC</div>
              <div className="text-sm sm:text-base font-black text-white font-mono mt-0.5 truncate">
                {formatCurrency(totalFactureTTC)}
              </div>
              <div className="text-[9px] text-sky-300 font-mono truncate">
                CA Net HT : {formatCurrency(totalFactureHT)}
              </div>
              <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                {activeFilteredInvoices.length} validée(s) · {totalArticlesLignes} pcs
                {cancelledInFilteredCount > 0 ? ` (${cancelledInFilteredCount} ann.)` : ''}
              </div>
            </div>

            <div className="p-1.5 sm:p-2 bg-slate-900/90 rounded-xl border border-slate-800">
              <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Total Encaissé</div>
              <div className="text-sm sm:text-base font-black text-emerald-400 font-mono mt-0.5 truncate">
                {formatCurrency(totalEncaisse)}
              </div>
              <div className="text-[10px] text-emerald-300 font-mono mt-0.5">
                {countSoldes} facture(s) soldée(s)
              </div>
            </div>

            <div className="p-1.5 sm:p-2 bg-slate-900/90 rounded-xl border border-slate-800">
              <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Reste à Encaisser</div>
              <div className="text-sm sm:text-base font-black text-rose-400 font-mono mt-0.5 truncate">
                {formatCurrency(totalResteDu)}
              </div>
              <div className="text-[10px] text-rose-300 font-mono mt-0.5">
                {countNonPayes + countPartiels} facture(s) en attente
              </div>
            </div>

            <div className="p-1.5 sm:p-2 bg-slate-900/90 rounded-xl border border-slate-800">
              <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Remises Accordées</div>
              <div className="text-sm sm:text-base font-black text-amber-400 font-mono mt-0.5 truncate">
                {formatCurrency(totalRemises)}
              </div>
              <div className="text-[10px] text-amber-300/80 font-mono mt-0.5">
                Déduites des totaux
              </div>
            </div>
          </div>
        ) : (
          <div className="w-full px-2.5 py-1.5 bg-slate-950 border-b border-slate-800 flex items-center gap-2 text-[11px] font-mono text-slate-300 shrink-0 overflow-x-auto flex-nowrap whitespace-nowrap">
            {isSuperAdmin ? (
              <div className="flex items-center gap-1 bg-slate-900 border border-amber-500/40 rounded-lg px-1.5 py-0.5 shrink-0">
                <Warehouse size={12} className="text-amber-400 shrink-0" />
                <select
                  value={selectedDepotId}
                  onChange={(e) => setSelectedDepotId(e.target.value)}
                  className="bg-transparent text-amber-300 text-[11px] font-bold font-sans focus:outline-none cursor-pointer"
                  title="Filtrer par dépôt"
                >
                  <option value="ALL" className="bg-slate-900 text-slate-200">
                    Tous Dépôts
                  </option>
                  {visibleDepots.map((d) => (
                    <option key={d.id} value={d.id} className="bg-slate-900 text-amber-300">
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold font-sans shrink-0">
                <Lock size={10} />
                {effectiveDepotLabel}
              </span>
            )}
            <span className="shrink-0">TTC: <strong className="text-white">{formatCurrency(totalFactureTTC)}</strong></span>
            <span className="shrink-0">Enc.: <strong className="text-emerald-400">{formatCurrency(totalEncaisse)}</strong></span>
            <span className="shrink-0">Reste: <strong className="text-rose-400">{formatCurrency(totalResteDu)}</strong></span>
            <span className="text-slate-400 shrink-0">({activeFilteredInvoices.length} fact.)</span>
            <div className="flex items-center gap-1 ml-auto shrink-0 font-sans">
              <button
                type="button"
                onClick={expandAll}
                className="px-1.5 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[10px] border border-slate-700 cursor-pointer"
              >
                +Tout
              </button>
              <button
                type="button"
                onClick={collapseAll}
                className="px-1.5 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[10px] border border-slate-700 cursor-pointer"
              >
                -Tout
              </button>
            </div>
          </div>
        )}

        {/* Toolbar, Filters & Scope */}
        {showSummaryPanel && (
        <div className="p-2 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap text-xs">
            {/* Depot Selector (Super Admin) or Locked Depot Badge */}
            {isSuperAdmin ? (
              <div className="flex items-center gap-1.5 bg-slate-950 border border-amber-500/40 rounded-lg px-2 py-1">
                <Warehouse size={13} className="text-amber-400 shrink-0" />
                <select
                  value={selectedDepotId}
                  onChange={(e) => setSelectedDepotId(e.target.value)}
                  className="bg-transparent text-amber-300 text-xs font-bold focus:outline-none cursor-pointer"
                  title="Filtrer les factures par dépôt"
                >
                  <option value="ALL" className="bg-slate-900 text-slate-200">
                    Tous les Dépôts (Global)
                  </option>
                  {visibleDepots.map((d) => (
                    <option key={d.id} value={d.id} className="bg-slate-900 text-amber-300">
                      {d.name} ({d.orderPrefix})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 bg-emerald-950/70 border border-emerald-500/40 rounded-lg px-2 py-1 text-emerald-300 text-xs font-bold">
                <Lock size={12} />
                <span>{effectiveDepotLabel}</span>
              </div>
            )}

            {/* Scope Today / Yesterday / Chosen Date / All */}
            <div className="flex flex-wrap items-center gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800">
              <button
                onClick={() => {
                  setSelectedDate(todayStr);
                  setDateScope('TODAY');
                }}
                className={`px-2 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                  isSelectedToday
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Aujourd'hui ({scopedInvoices.filter((i) => isToday(i.date)).length})
              </button>
              <button
                onClick={() => {
                  setSelectedDate(yesterdayStr);
                  setDateScope('DATE');
                }}
                className={`px-2 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                  isSelectedYesterday
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Hier ({scopedInvoices.filter((i) => isSameLocalDate(i.date, yesterdayStr)).length})
              </button>
              <div className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700">
                <Calendar size={12} className="text-amber-400 shrink-0" />
                <input
                  type="date"
                  value={selectedDate}
                  max={todayStr}
                  onChange={(e) => {
                    if (e.target.value) {
                      setSelectedDate(e.target.value);
                      setDateScope(e.target.value === todayStr ? 'TODAY' : 'DATE');
                    }
                  }}
                  className="bg-transparent text-[11px] font-mono font-bold text-white focus:outline-none cursor-pointer"
                  title="Choisir une date"
                />
              </div>
              <button
                onClick={() => setDateScope('ALL')}
                className={`px-2 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                  dateScope === 'ALL'
                    ? 'bg-slate-700 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Tout ({scopedInvoices.length})
              </button>
            </div>

            {/* Status Filter */}
            <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800">
              {[
                { id: 'ALL', label: 'Toutes' },
                { id: 'UNPAID', label: 'Non Payées' },
                { id: 'PARTIAL', label: 'Partielles' },
                { id: 'PAID', label: 'Soldées' },
                { id: 'CANCELLED', label: 'Annulées' },
              ].map((st) => (
                <button
                  key={st.id}
                  onClick={() => setStatusFilter(st.id)}
                  className={`px-2 py-0.5 rounded text-[11px] font-bold transition-all cursor-pointer ${
                    statusFilter === st.id
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={13} />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="N° facture, client, article..."
                className="bg-slate-950 text-slate-100 pl-7 pr-2 py-1 text-xs rounded-lg border border-slate-700 focus:outline-none focus:border-amber-400 w-44 sm:w-56"
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <button
              onClick={expandAll}
              className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[11px] font-medium border border-slate-700 cursor-pointer"
            >
              Déplier Tout
            </button>
            <button
              onClick={collapseAll}
              className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[11px] font-medium border border-slate-700 cursor-pointer"
            >
              Replier Tout
            </button>
          </div>
        </div>
        )}

        {/* Detailed Invoices Printable and Scrollable Canvas */}
        <div id="etat-factures-detaille-printable" className="flex-1 min-h-0 overflow-y-auto p-2 sm:p-3 space-y-3">
          {/* Official Printable Header for A4 / Printout */}
          <div className="hidden print:block pb-3 mb-2 border-b-2 border-black text-black">
            <div className="text-center">
              <h2 className="text-base font-black uppercase tracking-tight">
                {config.companyName || 'Ste Zitouni Frères de commerce'}
              </h2>
              <div className="text-xs font-bold mt-0.5">
                Matricule Fiscal: {config.companyMF || '1854487SPM000'} · Tél: {config.companyPhone || '98405183 / 98231795'}
              </div>
              <div className="text-sm font-black uppercase tracking-wider mt-2 pb-1 border-b border-black">
                ÉTAT DÉTAILLÉ DES FACTURES — {effectiveDepotLabel.toUpperCase()} ({scopeDateLabel.toUpperCase()})
              </div>
              <div className="text-xs mt-1 flex justify-between font-mono flex-wrap gap-2">
                <span>Date d'édition : {new Date().toLocaleDateString('fr-FR')} {new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
                <span>Dépôt : <strong>{effectiveDepotLabel}</strong> · Factures validées : {activeFilteredInvoices.length} · Articles : {totalArticlesLignes} pièces</span>
                <span>CA Net HT : <strong>{formatCurrency(totalFactureHT)}</strong> · TTC : <strong>{formatCurrency(totalFactureTTC)}</strong></span>
              </div>
            </div>
          </div>

          {filteredInvoices.length === 0 ? (
            <div className="text-center py-12 px-4 bg-slate-950 rounded-xl border border-slate-800">
              <Receipt size={36} className="mx-auto mb-2 opacity-30 text-slate-400" />
              <p className="text-xs font-bold text-white">Aucune facture dans cette sélection</p>
              <p className="text-[11px] text-slate-400 mt-1">Modifiez vos filtres ou effectuez une nouvelle facturation.</p>
            </div>
          ) : (
            filteredInvoices.map((inv) => {
              const isExpanded = expandedInvoiceIds[inv.id] ?? true; // déplié par défaut pour vision détaillée
              const invEffDisc = getEffectiveDocumentDiscount(inv);
              const brutTTC = invEffDisc > 0.005 ? (inv.totalBrutTTC || (inv.totalTTC + invEffDisc)) : inv.totalTTC;

              return (
                <div
                  key={inv.id}
                  className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden shadow-sm transition-all"
                >
                  {/* Invoice Header Strip */}
                  <div
                    onClick={() => toggleInvoiceExpand(inv.id)}
                    className="p-3 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 cursor-pointer hover:bg-slate-900 transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <div className="font-mono text-xs sm:text-sm font-black text-amber-400 tracking-wider">
                        {inv.invoiceNumber}
                      </div>
                      {effectiveDepotId === 'ALL' && (() => {
                        const dep = depots.find((d) => d.id === (inv.depotId || 'depot-1'));
                        return (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-sky-300 font-bold">
                            {dep?.orderPrefix || dep?.name || inv.depotId || 'depot-1'}
                          </span>
                        );
                      })()}
                      <span className="text-slate-600">·</span>
                      <div className="text-xs sm:text-sm font-bold text-white truncate">
                        {inv.clientName}
                      </div>
                      {(() => {
                        const invMF = inv.clientMF || clients.find((c) => c.id === inv.clientId)?.matriculeFiscal;
                        return invMF ? (
                          <span className="text-[10px] text-amber-300 font-mono">
                            MF: {invMF}
                          </span>
                        ) : null;
                      })()}
                      {inv.clientPhone && (
                        <span className="text-[10px] text-slate-400 font-mono hidden sm:inline">
                          ({inv.clientPhone})
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[10px] sm:text-[11px] text-slate-400 font-mono">
                        {isToday(inv.date) ? `Aujourd'hui à ${formatTimeOnly(inv.date)}` : formatDate(inv.date)}
                      </span>
                      {getStatusBadge(inv.status)}
                      <div className="text-right font-mono font-black text-white text-xs sm:text-sm ml-1">
                        {formatCurrency(inv.totalTTC)}
                      </div>
                      <button className="text-slate-400 hover:text-white p-1">
                        {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                    </div>
                  </div>

                  {/* Detailed Items Table (Always visible in printout, collapsible on screen) */}
                  {isExpanded && (
                    <div className="p-2.5 sm:p-3 space-y-2 bg-slate-950">
                      <div className="overflow-x-auto rounded-lg border border-slate-800/80">
                        <table className="w-full text-left text-xs sm:text-[13px] border-collapse">
                          <thead>
                            <tr className="bg-slate-900 text-[10px] sm:text-[11px] text-slate-300 font-bold uppercase tracking-wider border-b border-slate-800">
                              <th className="py-2 px-2">#</th>
                              <th className="py-2 px-2">Réf</th>
                              <th className="py-2 px-3">Désignation Article</th>
                              <th className="py-2 px-2 text-center">Quantité</th>
                              <th className="py-2 px-2 text-right">P.U TTC</th>
                              <th className="py-2 px-2 text-right">Remise</th>
                              <th className="py-2 px-3 text-right">Total TTC</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/60 font-mono text-[11px] sm:text-xs">
                            {inv.items.map((it, idx) => {
                              const prodRef = findProductForOrderItem(products, it);
                              const saleUnit = getItemSaleUnit(it, prodRef);
                              const displayQty = getItemDisplayQty(it, prodRef);
                              const unitDisplayTTC = it.totalTTC / Math.max(1, displayQty);
                              return (
                                <tr key={idx} className="hover:bg-slate-900/40">
                                  <td className="py-2 px-2 text-slate-500 font-sans">{idx + 1}</td>
                                  <td className="py-2 px-2 text-amber-400 font-bold whitespace-nowrap">{it.productCode || '-'}</td>
                                  <td className="py-2 px-3 text-white font-sans font-semibold">{it.productName}</td>
                                  <td className="py-2 px-2 text-center text-slate-200 font-bold whitespace-nowrap">
                                    {formatOrderItemQtyLabel(it, true, prodRef)}
                                  </td>
                                  <td className="py-2 px-2 text-right text-slate-300 whitespace-nowrap">
                                    {formatCurrency(unitDisplayTTC)}{saleUnit === 'CARTON' ? '/ctn' : ''}
                                  </td>
                                  <td className="py-2 px-2 text-right text-emerald-400 whitespace-nowrap">
                                    {it.discountPercent > 0 ? `-${it.discountPercent}%` : '-'}
                                  </td>
                                  <td className="py-2 px-3 text-right text-white font-bold whitespace-nowrap">{formatCurrency(it.totalTTC)}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Invoice Summary Strip */}
                      {(() => {
                        const invTax = getResolvedDocumentTaxBreakdown(
                          inv,
                          config.taxRateDefault || 19,
                          products
                        );
                        return (
                          <div className="p-2.5 bg-slate-900/70 rounded-lg border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-3 text-slate-400 text-[11px] font-mono flex-wrap">
                              <span>CA Net HT: <strong className="text-slate-200">{formatCurrency(invTax.totalHT)}</strong></span>
                              <span>{invTax.vatLabel}: <strong className="text-slate-200">{formatCurrency(invTax.totalVAT)}</strong></span>
                              {invTax.timbreFiscal > 0 && (
                                <span className="text-amber-300 font-bold">
                                  Timbre: +{formatCurrency(invTax.timbreFiscal)}
                                </span>
                              )}
                              {invEffDisc > 0.005 && (
                                <span className="text-emerald-400 font-bold">
                                  Remise: -{formatCurrency(invEffDisc)}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-3 font-mono text-xs">
                              <div>
                                <span className="text-slate-400 text-[10px] block text-right">Net Facture</span>
                                <span className="font-black text-amber-400">{formatCurrency(inv.totalTTC)}</span>
                              </div>
                              <div>
                                <span className="text-slate-400 text-[10px] block text-right">Déjà Encaissé</span>
                                <span className="font-bold text-emerald-400">{formatCurrency(inv.paidAmount)}</span>
                              </div>
                              <div>
                                <span className="text-slate-400 text-[10px] block text-right">Solde Dû</span>
                                <span className={`font-black ${inv.remainingAmount > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                                  {formatCurrency(inv.remainingAmount)}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* Table Totals Footer */}
          {filteredInvoices.length > 0 && (
            <div className="p-3 bg-slate-900 rounded-xl border border-slate-700 text-xs font-black text-white flex flex-wrap items-center justify-between gap-2">
              <span className="uppercase text-amber-400 tracking-wider">
                TOTAL ÉTAT DÉTAILLÉ ({activeFilteredInvoices.length} factures validées) :
              </span>
              <div className="flex flex-wrap items-center gap-4 font-mono text-sm">
                <span className="text-sky-300">CA HT: {formatCurrency(totalFactureHT)}</span>
                <span className="text-white">TTC: {formatCurrency(totalFactureTTC)}</span>
                <span className="text-emerald-400">Encaissé: {formatCurrency(totalEncaisse)}</span>
                <span className="text-rose-400">Reste Dû: {formatCurrency(totalResteDu)}</span>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-3 py-1.5 bg-slate-800 border-t border-slate-700 flex items-center justify-between shrink-0 text-[11px] text-slate-300 gap-2">
          <span className="truncate">
            {filteredInvoices.length} facture(s) · {effectiveDepotLabel}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {canExportPrint && (
              <button
                onClick={handlePrintThermal}
                className="hidden sm:flex px-3 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-lg transition-colors items-center gap-1.5 shadow-sm cursor-pointer"
                title="Lancer l'impression détaillée sur rouleau thermique continu 80mm"
              >
                <Printer size={13} />
                <span>Imprimer 80mm</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="px-3 py-1 bg-slate-700 hover:bg-slate-600 text-white font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
