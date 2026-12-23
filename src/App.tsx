import React, { useState, useMemo, useCallback } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { HeaderPDA } from './components/HeaderPDA';
import { BottomNavPDA } from './components/BottomNavPDA';
import { ReportSwitcherBar, type ReportModalId } from './components/ReportSwitcherBar';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { StockView } from './views/StockView';
import { OrdersView } from './views/OrdersView';
import { InvoicesView } from './views/InvoicesView';
import { PaymentsView } from './views/PaymentsView';
import { ScannerModal } from './components/ScannerModal';
import { PrintReceiptModal, type PrintableType } from './components/PrintReceiptModal';
import { DownloadAppModal } from './components/DownloadAppModal';
import { ConsultationStockModal } from './components/ConsultationStockModal';
import { ConsultationFacturesJourModal } from './components/ConsultationFacturesJourModal';
import { EtatStockModal } from './components/EtatStockModal';
import { EtatBonSortieModal } from './components/EtatBonSortieModal';
import { EtatArticlesInactifsModal } from './components/EtatArticlesInactifsModal';
import { EtatFacturesDetailleModal } from './components/EtatFacturesDetailleModal';
import { EtatCreditsModal } from './components/EtatCreditsModal';
import { EtatEntreeSortieCreditModal } from './components/EtatEntreeSortieCreditModal';
import { EtatMargeModal } from './components/EtatMargeModal';
import { EtatCaisseTresorerieModal } from './components/EtatCaisseTresorerieModal';
import { CompanySettingsModal } from './components/CompanySettingsModal';
import { BonEntreeModal } from './components/BonEntreeModal';
import { DepotAuthModal } from './components/DepotAuthModal';
import { BackupRestoreModal } from './components/BackupRestoreModal';
import { CloudSupervisionModal } from './components/CloudSupervisionModal';
import { FicheClientModal } from './components/FicheClientModal';
import { QuitAppModal, type AppExitedSummary } from './components/QuitAppModal';
import { Product, Invoice } from './types';
import { getFirstPermittedTab } from './utils/permissions';
import { isProductActive } from './utils/packaging';
import { APP_VERSION_LABEL } from './utils/appVersion';
import { ScanBarcode, Lock, CheckCircle2, RotateCcw, ShieldCheck, Ban, KeyRound, Eye, EyeOff, AlertTriangle } from 'lucide-react';

function PDAAppContent() {
  const {
    products,
    activeTab,
    setActiveTab,
    deviceMode,
    ruggedBezel,
    accessRole,
    isSuperAdmin,
    hasFormAccess,
    hasActionAccess,
    remoteBlockedInfo,
    unlockBlockedDeviceWithAdminPassword,
  } = useApp();

  const [showAdminUnlockForm, setShowAdminUnlockForm] = useState(false);
  const [adminUnlockPwd, setAdminUnlockPwd] = useState('');
  const [showAdminUnlockPwd, setShowAdminUnlockPwd] = useState(false);
  const [adminUnlockErr, setAdminUnlockErr] = useState<string | null>(null);
  const [adminUnlockBusy, setAdminUnlockBusy] = useState(false);

  // Scanner modal state
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scannerCallback, setScannerCallback] = useState<((prod: Product) => void) | null>(null);

  // Download / Install, Backup & Cloud modals state
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isCloudModalOpen, setIsCloudModalOpen] = useState(false);

  // Unified Consultation & États modal state
  const [activeReportModal, setActiveReportModal] = useState<ReportModalId | null>(null);
  const [creditsModalClientId, setCreditsModalClientId] = useState<string | undefined>(undefined);

  // Paramétrage Société & Bons d'Entrée & Authentification Dépôt & Quitter
  const [isCompanySettingsOpen, setIsCompanySettingsOpen] = useState(false);
  const [isBonEntreeOpen, setIsBonEntreeOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isQuitModalOpen, setIsQuitModalOpen] = useState(false);
  const [isClientsModalOpen, setIsClientsModalOpen] = useState(false);
  const [clientsModalClientId, setClientsModalClientId] = useState<string | null>(null);
  const [exitedSummary, setExitedSummary] = useState<AppExitedSummary | null>(null);

  // Settlement prefill
  const [invoiceForPayment, setInvoiceForPayment] = useState<Invoice | null>(null);
  const [clientForPayment, setClientForPayment] = useState<string | null>(null);

  // Thermal Receipt & Continuous Roll Modal
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [printData, setPrintData] = useState<{
    type: PrintableType;
    item: any;
  } | null>(null);

  const handleOpenScanner = useCallback((callback?: (prod: Product) => void) => {
    if (callback) {
      setScannerCallback(() => callback);
    } else {
      setScannerCallback(null);
    }
    setIsScannerOpen(true);
  }, []);

  const handleOpenPaymentForInvoice = useCallback(
    (invoice: Invoice) => {
      setActiveReportModal(null);
      setClientForPayment(null);
      setInvoiceForPayment(invoice);
      setActiveTab('payments');
    },
    [setActiveTab]
  );

  const handleOpenPaymentForClient = useCallback(
    (clientId: string) => {
      setActiveReportModal(null);
      setInvoiceForPayment(null);
      setClientForPayment(clientId);
      setActiveTab('payments');
    },
    [setActiveTab]
  );

  const handleOpenCreditsModal = useCallback((clientId?: string) => {
    setCreditsModalClientId(clientId);
    setActiveReportModal('credits');
  }, []);

  const canStockReport =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_stock_consultation'));
  const canTodayInvoices =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_today_invoices'));
  const canEtatStock =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_stock_report'));
  const canBonSortie =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_bon_sortie'));
  const canInactiveProducts =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_inactive_products'));
  const canDetailedInvoices =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_detailed_invoices'));
  const canCreditsReport =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_credits'));
  const canCreditFlowReport =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_credit_flow'));
  const canViewMarginReport =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_margin_report'));
  const canViewTreasuryReport =
    isSuperAdmin ||
    (hasFormAccess('reports') && hasActionAccess('reports.view_treasury'));

  const allowedReports = useMemo(
    () => ({
      stock: canStockReport,
      today_invoices: canTodayInvoices,
      etat_stock: canEtatStock,
      bon_sortie: canBonSortie,
      inactifs: canInactiveProducts,
      detailed_invoices: canDetailedInvoices,
      credits: canCreditsReport,
      credit_flow: canCreditFlowReport,
      margin: canViewMarginReport,
      treasury: canViewTreasuryReport,
    }),
    [
      canStockReport,
      canTodayInvoices,
      canEtatStock,
      canBonSortie,
      canInactiveProducts,
      canDetailedInvoices,
      canCreditsReport,
      canCreditFlowReport,
      canViewMarginReport,
      canViewTreasuryReport,
    ]
  );

  const inactiveProductsCount = useMemo(
    () => products.filter((p) => !isProductActive(p)).length,
    [products]
  );

  const renderReportSwitcher = (current: ReportModalId) => (
    <ReportSwitcherBar
      activeReport={current}
      onSwitch={(next) => {
        if (next === 'credits') {
          setCreditsModalClientId(undefined);
        }
        setActiveReportModal(next);
      }}
      allowedReports={allowedReports}
      inactiveCount={inactiveProductsCount}
    />
  );

  const handleOpenPrintReceipt = useCallback((data: { type: PrintableType; item: any }) => {
    setPrintData(data);
    setIsPrintModalOpen(true);
  }, []);

  const canCameraScan = hasFormAccess('scanner') && hasActionAccess('scanner.camera');
  const canPayCreate = hasFormAccess('payments') && hasActionAccess('payments.create');
  const canBonEntree = hasFormAccess('bon_entree');
  const canOpenClientSheet = isSuperAdmin || hasFormAccess('clients');

  const openScannerToolbar = useMemo(
    () => (canCameraScan ? () => handleOpenScanner() : undefined),
    [canCameraScan, handleOpenScanner]
  );
  const openDownloadModal = useMemo(
    () => (isSuperAdmin ? () => setIsDownloadModalOpen(true) : undefined),
    [isSuperAdmin]
  );
  const openStockConsultation = useMemo(
    () => (canStockReport ? () => setActiveReportModal('stock') : undefined),
    [canStockReport]
  );
  const openTodayInvoices = useMemo(
    () => (canTodayInvoices ? () => setActiveReportModal('today_invoices') : undefined),
    [canTodayInvoices]
  );
  const openEtatStock = useMemo(
    () => (canEtatStock ? () => setActiveReportModal('etat_stock') : undefined),
    [canEtatStock]
  );
  const openBonSortie = useMemo(
    () => (canBonSortie ? () => setActiveReportModal('bon_sortie') : undefined),
    [canBonSortie]
  );
  const openInactiveProducts = useMemo(
    () => (canInactiveProducts ? () => setActiveReportModal('inactifs') : undefined),
    [canInactiveProducts]
  );
  const openDetailedInvoices = useMemo(
    () => (canDetailedInvoices ? () => setActiveReportModal('detailed_invoices') : undefined),
    [canDetailedInvoices]
  );
  const openCreditsModalGlobal = useMemo(
    () => (canCreditsReport ? () => handleOpenCreditsModal() : undefined),
    [canCreditsReport, handleOpenCreditsModal]
  );
  const openCreditFlowReport = useMemo(
    () => (canCreditFlowReport ? () => setActiveReportModal('credit_flow') : undefined),
    [canCreditFlowReport]
  );
  const openMarginReport = useMemo(
    () => (canViewMarginReport ? () => setActiveReportModal('margin') : undefined),
    [canViewMarginReport]
  );
  const openTreasuryReport = useMemo(
    () => (canViewTreasuryReport ? () => setActiveReportModal('treasury') : undefined),
    [canViewTreasuryReport]
  );
  const openCompanySettings = useMemo(
    () => (isSuperAdmin ? () => setIsCompanySettingsOpen(true) : undefined),
    [isSuperAdmin]
  );
  const openAuthModal = useCallback(() => setIsAuthModalOpen(true), []);
  const openBackupModal = useMemo(
    () => (isSuperAdmin ? () => setIsBackupModalOpen(true) : undefined),
    [isSuperAdmin]
  );
  const openCloudModal = useCallback(() => setIsCloudModalOpen(true), []);
  const openQuitModal = useCallback(() => setIsQuitModalOpen(true), []);
  const openClientsModal = useMemo(
    () =>
      canOpenClientSheet
        ? () => {
            setClientsModalClientId(null);
            setIsClientsModalOpen(true);
          }
        : undefined,
    [canOpenClientSheet]
  );

  const openBonEntreeCallback = useMemo(
    () => (canBonEntree ? () => setIsBonEntreeOpen(true) : undefined),
    [canBonEntree]
  );
  const openNavigateToInvoices = useMemo(
    () => (hasFormAccess('invoices') ? () => setActiveTab('invoices') : undefined),
    [hasFormAccess, setActiveTab]
  );
  const handleBottomNavScan = useCallback(() => handleOpenScanner(), [handleOpenScanner]);

  const headerProps = useMemo(
    () => ({
      onOpenScanner: openScannerToolbar,
      onOpenDownloadModal: openDownloadModal,
      onOpenStockConsultation: openStockConsultation,
      onOpenTodayInvoices: openTodayInvoices,
      onOpenEtatStock: openEtatStock,
      onOpenBonSortie: openBonSortie,
      onOpenInactiveProducts: openInactiveProducts,
      onOpenDetailedInvoices: openDetailedInvoices,
      onOpenCreditsModal: openCreditsModalGlobal,
      onOpenCreditFlowReport: openCreditFlowReport,
      onOpenMarginReport: openMarginReport,
      onOpenTreasuryReport: openTreasuryReport,
      onOpenCompanySettings: openCompanySettings,
      onOpenAuthModal: openAuthModal,
      onOpenBackupModal: openBackupModal,
      onOpenCloudModal: openCloudModal,
      onOpenQuitModal: openQuitModal,
      onOpenClientsModal: openClientsModal,
    }),
    [
      openScannerToolbar,
      openDownloadModal,
      openStockConsultation,
      openTodayInvoices,
      openEtatStock,
      openBonSortie,
      openInactiveProducts,
      openDetailedInvoices,
      openCreditsModalGlobal,
      openCreditFlowReport,
      openMarginReport,
      openTreasuryReport,
      openCompanySettings,
      openAuthModal,
      openBackupModal,
      openCloudModal,
      openQuitModal,
      openClientsModal,
    ]
  );

  // Render current active tab content (strictly respecting form permissions)
  const renderTabContent = () => {
    const canStock = hasFormAccess('stock');
    const canOrders = hasFormAccess('orders');
    const canInvoices = hasFormAccess('invoices');
    const canPayments = hasFormAccess('payments');

    if (!canStock && !canOrders && !canInvoices && !canPayments) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3 bg-slate-950">
          <div className="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-700 flex items-center justify-center text-amber-400">
            <Lock size={26} />
          </div>
          <h3 className="text-sm font-black text-white uppercase">Accès aux formulaires limité</h3>
          <p className="text-xs text-slate-400 max-w-xs">
            Aucun formulaire principal (Stock, Commandes, Factures, Règlements) n'est activé pour ce compte.
            {hasFormAccess('reports') && " Utilisez la barre d'États ci-dessus pour consulter vos rapports autorisés."}
          </p>
          <div className="flex flex-wrap gap-2 justify-center pt-1">
            {canBonEntree && (
              <button
                onClick={() => setIsBonEntreeOpen(true)}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                Ouvrir Bon d'Entrée
              </button>
            )}
            <button
              onClick={() => setIsAuthModalOpen(true)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold rounded-xl border border-slate-700 cursor-pointer"
            >
              Changer d'utilisateur
            </button>
          </div>
        </div>
      );
    }

    const isTabPermitted =
      (activeTab === 'stock' && canStock) ||
      (activeTab === 'orders' && canOrders) ||
      (activeTab === 'invoices' && canInvoices) ||
      (activeTab === 'payments' && canPayments);

    const targetTab = isTabPermitted ? activeTab : getFirstPermittedTab(hasFormAccess);

    switch (targetTab) {
      case 'stock':
        return (
          <StockView
            onOpenScanner={handleOpenScanner}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            onNavigateToInvoices={openNavigateToInvoices}
            onOpenBonEntree={openBonEntreeCallback}
            onOpenBonSortie={openBonSortie}
            onOpenInactiveProducts={openInactiveProducts}
          />
        );
      case 'orders':
        return (
          <OrdersView
            onOpenScanner={handleOpenScanner}
            onOpenPrintReceipt={handleOpenPrintReceipt}
          />
        );
      case 'invoices':
        return (
          <InvoicesView
            onOpenScanner={handleOpenScanner}
            onOpenPaymentForInvoice={canPayCreate ? handleOpenPaymentForInvoice : undefined}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            onOpenDetailedInvoices={openDetailedInvoices}
            onOpenCreditsModal={openCreditsModalGlobal}
            onOpenMarginReport={openMarginReport}
          />
        );
      case 'payments':
        return (
          <PaymentsView
            initialInvoiceToPay={invoiceForPayment}
            onClearInitialInvoice={() => setInvoiceForPayment(null)}
            initialClientIdToPay={clientForPayment}
            onClearInitialClient={() => setClientForPayment(null)}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            onOpenCreditsModal={openCreditsModalGlobal}
            onOpenTreasuryReport={openTreasuryReport}
          />
        );
      default:
        return (
          <OrdersView
            onOpenScanner={handleOpenScanner}
            onOpenPrintReceipt={handleOpenPrintReceipt}
          />
        );
    }
  };

  const showScanner = canCameraScan && isScannerOpen;
  const showDownload = isSuperAdmin && isDownloadModalOpen;
  const showBackup = isSuperAdmin && isBackupModalOpen;
  const showCloud = isCloudModalOpen;
  const showStockConsult = canStockReport && activeReportModal === 'stock';
  const showTodayInvoices = canTodayInvoices && activeReportModal === 'today_invoices';
  const showEtatStock = canEtatStock && activeReportModal === 'etat_stock';
  const showBonSortie = canBonSortie && activeReportModal === 'bon_sortie';
  const showInactiveProducts = canInactiveProducts && activeReportModal === 'inactifs';
  const showDetailedInvoices = canDetailedInvoices && activeReportModal === 'detailed_invoices';
  const showCreditsReport = canCreditsReport && activeReportModal === 'credits';
  const showCreditFlowReport = canCreditFlowReport && activeReportModal === 'credit_flow';
  const showMarginReport = canViewMarginReport && activeReportModal === 'margin';
  const showTreasuryReport = canViewTreasuryReport && activeReportModal === 'treasury';
  const showCompanySettings = isSuperAdmin && isCompanySettingsOpen;
  const showBonEntree = canBonEntree && isBonEntreeOpen;
  const showPrintModal = isPrintModalOpen;
  const showClientsModal = canOpenClientSheet && isClientsModalOpen;
  const isDeviceRemotelyBlocked = Boolean(remoteBlockedInfo?.blocked);
  const showAuthModal = !exitedSummary && !isDeviceRemotelyBlocked && (accessRole === null || isAuthModalOpen);
  const showQuitModal = isQuitModalOpen;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-center items-center">
      {/* Offline Status Floating Pill */}
      <OfflineIndicator />

      {/* If deviceMode is expanded (Desktop / PC full-width mode) */}
      {deviceMode === 'expanded' ? (
        <div className="w-full h-[100dvh] flex flex-col bg-slate-950 overflow-hidden">
          <HeaderPDA {...headerProps} />
          <main className="flex-1 flex flex-col min-h-0 w-full overflow-hidden bg-slate-900">
            {renderTabContent()}
            <BottomNavPDA onOpenScanner={handleBottomNavScan} />
          </main>
        </div>
      ) : (
        /* PDA Handheld Mode */
        <div className="w-full flex justify-center items-center p-0 sm:p-4 md:p-6 lg:p-8">
          {ruggedBezel ? (
            /* Rugged Industrial Handheld Enclosure (Zebra/Honeywell style) */
            <div className="relative w-full max-w-[440px] h-[100dvh] sm:h-[840px] bg-slate-900 sm:rounded-[42px] sm:border-[8px] sm:border-slate-800 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden sm:ring-4 sm:ring-slate-950">
              {/* Rugged Top Emitter & Scanner Lens */}
              <div className="hidden sm:flex items-center justify-between px-6 py-2 bg-slate-900 border-b border-slate-800/80 shrink-0 select-none">
                <div className="flex items-center gap-1.5">
                  <div className="w-2 h-2 rounded-full bg-amber-500" />
                  <span className="text-[10px] font-mono font-bold text-slate-400">ZEBRA / HONEYWELL COMPATIBLE</span>
                </div>
                <div className="w-16 h-2 rounded-full bg-red-950 border border-red-700/60 shadow-[0_0_8px_#ef4444]" />
              </div>

              {/* Touch Screen Area */}
              <div className="flex-1 flex flex-col min-h-0 bg-slate-950 overflow-hidden relative">
                <HeaderPDA {...headerProps} />
                <div className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
                  {renderTabContent()}
                </div>
                <BottomNavPDA onOpenScanner={handleBottomNavScan} />
              </div>

              {/* Rugged Bottom Chin with Physical Scan & Keypad Grips */}
              <div className="hidden sm:flex items-center justify-between px-6 py-2.5 bg-slate-900 border-t border-slate-800 shrink-0 select-none">
                <div className="w-8 h-2 rounded-full bg-slate-800" />

                {canCameraScan ? (
                  <button
                    onClick={() => handleOpenScanner()}
                    className="px-6 py-1.5 bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 rounded-xl font-black text-xs tracking-wider flex items-center gap-1.5 shadow-lg shadow-amber-500/20 border-2 border-slate-800 transition-all cursor-pointer"
                    title="Déclencheur Matériel Laser"
                  >
                    <ScanBarcode size={15} />
                    <span>DÉCLENCHEUR SCAN</span>
                  </button>
                ) : (
                  <div className="text-[10px] font-mono text-slate-500">SESSION RESTREINTE</div>
                )}

                <div className="w-8 h-2 rounded-full bg-slate-800" />
              </div>
            </div>
          ) : (
            /* Clean Full Mobile View */
            <div className="w-full max-w-[430px] h-[100dvh] flex flex-col bg-slate-950 overflow-hidden border-x border-slate-800 shadow-2xl">
              <HeaderPDA {...headerProps} />
              <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                {renderTabContent()}
              </div>
              <BottomNavPDA onOpenScanner={handleBottomNavScan} />
            </div>
          )}
        </div>
      )}

      {/* Strictly Conditional Modals */}
      <>
        {showScanner && (
          <ScannerModal
            isOpen
            onClose={() => setIsScannerOpen(false)}
            onProductScanned={(prod) => {
              if (scannerCallback) {
                scannerCallback(prod);
              }
            }}
            title="Scanner Code-Barres Laser"
          />
        )}

        {showDownload && (
          <DownloadAppModal
            isOpen
            onClose={() => setIsDownloadModalOpen(false)}
          />
        )}

        {showBackup && (
          <BackupRestoreModal
            isOpen
            onClose={() => setIsBackupModalOpen(false)}
          />
        )}

        {showCloud && (
          <CloudSupervisionModal
            isOpen
            onClose={() => setIsCloudModalOpen(false)}
          />
        )}

        {showStockConsult && (
          <ConsultationStockModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            onOpenScanner={handleOpenScanner}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            reportSwitcher={renderReportSwitcher('stock')}
          />
        )}

        {showTodayInvoices && (
          <ConsultationFacturesJourModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            onOpenPaymentForInvoice={canPayCreate ? handleOpenPaymentForInvoice : undefined}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            reportSwitcher={renderReportSwitcher('today_invoices')}
          />
        )}

        {showEtatStock && (
          <EtatStockModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            reportSwitcher={renderReportSwitcher('etat_stock')}
          />
        )}

        {showBonSortie && (
          <EtatBonSortieModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            reportSwitcher={renderReportSwitcher('bon_sortie')}
          />
        )}

        {showInactiveProducts && (
          <EtatArticlesInactifsModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            reportSwitcher={renderReportSwitcher('inactifs')}
          />
        )}

        {showDetailedInvoices && (
          <EtatFacturesDetailleModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            reportSwitcher={renderReportSwitcher('detailed_invoices')}
          />
        )}

        {showCreditsReport && (
          <EtatCreditsModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            onOpenPaymentForInvoice={canPayCreate ? handleOpenPaymentForInvoice : undefined}
            onOpenPaymentForClient={canPayCreate ? handleOpenPaymentForClient : undefined}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            initialClientId={creditsModalClientId}
            reportSwitcher={renderReportSwitcher('credits')}
          />
        )}

        {showCreditFlowReport && (
          <EtatEntreeSortieCreditModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            onOpenPaymentForInvoice={canPayCreate ? handleOpenPaymentForInvoice : undefined}
            reportSwitcher={renderReportSwitcher('credit_flow')}
          />
        )}

        {showMarginReport && (
          <EtatMargeModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            reportSwitcher={renderReportSwitcher('margin')}
          />
        )}

        {showTreasuryReport && (
          <EtatCaisseTresorerieModal
            isOpen
            onClose={() => setActiveReportModal(null)}
            onOpenPrintReceipt={handleOpenPrintReceipt}
            reportSwitcher={renderReportSwitcher('treasury')}
          />
        )}

        {showCompanySettings && (
          <CompanySettingsModal
            isOpen
            onClose={() => setIsCompanySettingsOpen(false)}
          />
        )}

        {showBonEntree && (
          <BonEntreeModal
            isOpen
            onClose={() => setIsBonEntreeOpen(false)}
            onOpenScanner={handleOpenScanner}
            onOpenPrintReceipt={handleOpenPrintReceipt}
          />
        )}

        {showPrintModal && (
          <PrintReceiptModal
            isOpen
            onClose={() => setIsPrintModalOpen(false)}
            data={printData}
          />
        )}

        {showAuthModal && (
          <DepotAuthModal
            isOpen
            canDismiss={accessRole !== null}
            onClose={() => setIsAuthModalOpen(false)}
          />
        )}

        {showQuitModal && (
          <QuitAppModal
            isOpen
            onClose={() => setIsQuitModalOpen(false)}
            onAppExited={(summary) => setExitedSummary(summary)}
          />
        )}

        {showClientsModal && (
          <FicheClientModal
            isOpen
            onClose={() => {
              setIsClientsModalOpen(false);
              setClientsModalClientId(null);
            }}
            initialClientId={clientsModalClientId}
          />
        )}
      </>

      {/* Écran de fermeture sécurisée (pour navigateurs / PWA où window.close est bloqué) */}
      {exitedSummary && (
        <div className="fixed inset-0 z-[130] bg-slate-950 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-emerald-500/40 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 size={30} />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-black text-white uppercase tracking-wide">
                Application Sauvegardée &amp; Fermée
              </h2>
              <p className="text-xs text-slate-300">
                Toutes vos données ont été sauvegardées en toute sécurité à{' '}
                <strong className="text-emerald-400 font-mono">{exitedSummary.savedAt}</strong>.
              </p>
            </div>

            <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-[11px] text-slate-300 space-y-1.5 text-left">
              <div className="flex items-center gap-1.5 font-bold text-emerald-300">
                <ShieldCheck size={14} />
                <span>Résumé enregistré sur l&apos;appareil :</span>
              </div>
              <div className="text-slate-400">
                {exitedSummary.counts.products} articles · {exitedSummary.counts.clients} clients ·{' '}
                {exitedSummary.counts.orders} commandes · {exitedSummary.counts.invoices} factures ·{' '}
                {exitedSummary.counts.payments} règlements
              </div>
              {exitedSummary.backupFileSavedPath && (
                <div className="text-emerald-300 font-medium">
                  Fichier Back Up : {exitedSummary.backupFileSavedPath}
                </div>
              )}
              {exitedSummary.syncedToCloud && (
                <div className="text-sky-300 font-medium">
                  Synchronisation Google Cloud terminée.
                </div>
              )}
              {exitedSummary.cloudPending && (
                <div className="text-amber-300 font-medium">
                  Copie locale sécurisée (envoi Cloud reprendra à la prochaine connexion).
                </div>
              )}
            </div>

            <p className="text-[11px] text-slate-400">
              Vous pouvez maintenant fermer cet onglet ou cette fenêtre en toute tranquillité.
            </p>

            <button
              onClick={() => setExitedSummary(null)}
              className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw size={15} />
              <span>Rouvrir l&apos;application</span>
            </button>

            <div className="pt-2 border-t border-slate-800 text-[10px] font-mono text-slate-400">
              {APP_VERSION_LABEL}
            </div>
          </div>
        </div>
      )}

      {/* Écran de blocage à distance (Super Admin) */}
      {isDeviceRemotelyBlocked && remoteBlockedInfo && (
        <div className="fixed inset-0 z-[150] bg-slate-950 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border-2 border-rose-500/60 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-rose-500/20 border border-rose-500/50 text-rose-400 flex items-center justify-center mx-auto">
              <Ban size={34} />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-lg font-black text-white uppercase tracking-wide">
                Application Bloquée à Distance
              </h2>
              <p className="text-xs text-rose-200 font-semibold leading-relaxed">
                {remoteBlockedInfo.reason ||
                  'L’accès à l’application sur cet appareil a été suspendu par le Super Admin.'}
              </p>
            </div>

            <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl text-[11px] text-slate-300 space-y-1 text-left font-mono">
              <div>
                Terminal :{' '}
                <strong className="text-white">
                  {remoteBlockedInfo.deviceLabel || 'Appareil'} ({remoteBlockedInfo.deviceSerial || 'PDA'})
                </strong>
              </div>
              {remoteBlockedInfo.blockedAt && (
                <div className="text-slate-400">
                  Bloqué le : {new Date(remoteBlockedInfo.blockedAt).toLocaleString('fr-FR')}
                </div>
              )}
              <div className="text-emerald-400 font-sans pt-1">
                Cet écran se débloquera automatiquement dès réactivation par le Super Admin.
              </div>
            </div>

            {!showAdminUnlockForm ? (
              <button
                type="button"
                onClick={() => {
                  setShowAdminUnlockForm(true);
                  setAdminUnlockErr(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[11px] font-bold cursor-pointer"
              >
                <KeyRound size={12} />
                <span>Débloquer (Super Admin)</span>
              </button>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setAdminUnlockBusy(true);
                  setAdminUnlockErr(null);
                  const res = await unlockBlockedDeviceWithAdminPassword(adminUnlockPwd);
                  setAdminUnlockBusy(false);
                  if (res.ok) {
                    setAdminUnlockPwd('');
                    setShowAdminUnlockForm(false);
                  } else {
                    setAdminUnlockErr(res.error || 'Déblocage refusé.');
                  }
                }}
                className="space-y-2.5 text-left pt-2 border-t border-slate-800"
              >
                <label className="block text-[11px] font-bold text-slate-300">
                  Mot de passe Super Admin
                </label>
                <div className="relative">
                  <input
                    type={showAdminUnlockPwd ? 'text' : 'password'}
                    required
                    value={adminUnlockPwd}
                    onChange={(e) => {
                      setAdminUnlockPwd(e.target.value);
                      if (adminUnlockErr) setAdminUnlockErr(null);
                    }}
                    placeholder="Mot de passe Super Admin..."
                    className="w-full bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-xl px-3 py-2 pr-9 text-xs font-mono text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminUnlockPwd(!showAdminUnlockPwd)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showAdminUnlockPwd ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                {adminUnlockErr && (
                  <div className="p-2 rounded-lg bg-rose-950/90 border border-rose-700 text-rose-200 text-[11px] flex items-start gap-1.5">
                    <AlertTriangle size={13} className="shrink-0 mt-0.5 text-rose-400" />
                    <span>{adminUnlockErr}</span>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={adminUnlockBusy}
                    className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black text-xs rounded-xl cursor-pointer"
                  >
                    {adminUnlockBusy ? 'Vérification...' : 'Débloquer ce terminal'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAdminUnlockForm(false);
                      setAdminUnlockPwd('');
                      setAdminUnlockErr(null);
                    }}
                    className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold rounded-xl cursor-pointer"
                  >
                    Annuler
                  </button>
                </div>
              </form>
            )}

            <div className="pt-2 border-t border-slate-800 text-[10px] font-mono text-slate-500">
              {APP_VERSION_LABEL}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <PDAAppContent />
      </AppProvider>
    </ErrorBoundary>
  );
}
