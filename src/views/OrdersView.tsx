import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useApp, getProductStockInDepot } from '../context/AppContext';
import { Order, OrderItem, Product, OrderStatus, SaleUnitType } from '../types';
import {
  formatCurrency,
  formatDate,
  formatLocalDateInputLabel,
  getLocalDateInputValue,
  isSameLocalDate,
  isToday,
  resolveDateInputToIso,
} from '../utils/formatters';
import {
  isProductActive,
  hasProductColisage,
  getPiecesPerCarton,
  getItemSaleUnit,
  getItemDisplayQty,
  formatOrderItemQtyLabel,
  getStockDisplayParts,
  getCartonSellPriceHT,
  getCartonSellPriceTTC,
  getPieceSellPriceHT,
  getPieceSellPriceTTC,
  getOrderItemCatalogDisplayTTC,
  getOrderItemGrossLineTTC,
  getDefaultProductSaleUnit,
  isProductUnitCarton,
  findProductForOrderItem,
  getEffectiveDocumentDiscount,
  computeDocumentTaxTotals,
  getResolvedDocumentTaxBreakdown,
  getStockPurchaseValueHT,
  getCategoryCartonSellPriceHT,
  getCategoryCartonSellPriceTTC,
  getCategoryPieceSellPriceHT,
  getCategoryPieceSellPriceTTC,
  repriceOrderItemsForCategory,
  doesProductMatchDepotSuppliers,
  normalizeClientCategoryList,
  doesClientMatchDepotCategories,
} from '../utils/packaging';
import { BarcodeDisplay } from '../components/BarcodeDisplay';
import { ClientIconSelector } from '../components/ClientIconSelector';
import { ProductIconGrid } from '../components/ProductIconGrid';
import {
  Search,
  Plus,
  ShoppingCart,
  User,
  Trash2,
  CheckCircle2,
  Clock,
  Truck,
  FileCheck,
  XCircle,
  Receipt,
  Scan,
  X,
  ArrowLeft,
  ArrowRight,
  Printer,
  AlertTriangle,
  Calendar,
  ShieldCheck,
  Edit3,
  Save,
  Building2,
  Phone,
  MapPin,
  CreditCard,
  Percent,
  Tag,
  Check,
  Package,
  Warehouse,
  Lock,
  ChevronUp,
  ChevronDown,
  Maximize2,
  Minimize2,
  List,
  LayoutGrid,
} from 'lucide-react';

interface OrdersViewProps {
  onOpenScanner: (onProductFound?: (prod: Product) => void) => void;
  onOpenPrintReceipt: (data: { type: 'ORDER' | 'INVOICE' | 'PAYMENT'; item: Order }) => void;
}

export const OrdersView: React.FC<OrdersViewProps> = ({ onOpenScanner, onOpenPrintReceipt }) => {
  const {
    orders,
    products,
    clients,
    createOrder,
    updateOrder,
    updateOrderStatus,
    convertOrderToInvoice,
    setActiveTab,
    config,
    depots,
    visibleDepots,
    activeDepot,
    isSuperAdmin,
    lockedDepotId,
    hasFormAccess,
    hasActionAccess,
  } = useApp();

  const canCreateOrder = hasActionAccess('orders.create');
  const canEditOrder = hasActionAccess('orders.edit');
  const canChangeOrderPrice = hasActionAccess('orders.change_price');
  const canApplyOrderDiscount = hasActionAccess('orders.apply_discount');
  const canChangeOrderStatus = hasActionAccess('orders.change_status');
  const canCancelOrder = hasActionAccess('orders.cancel');
  const canConvertOrder = hasFormAccess('invoices') && hasActionAccess('orders.convert_to_invoice');
  const canPrintOrder = hasActionAccess('orders.print');
  const canUseScannerCamera = hasFormAccess('scanner') && hasActionAccess('scanner.camera');

  const todayStr = getLocalDateInputValue();
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [dateScope, setDateScope] = useState<'TODAY' | 'DATE' | 'ALL'>('TODAY');
  const [selectedListDate, setSelectedListDate] = useState<string>(() => getLocalDateInputValue());
  const [displayLimit, setDisplayLimit] = useState(120);
  const [isListExpanded, setIsListExpanded] = useState(false);
  const [showFiltersPanel, setShowFiltersPanel] = useState(true);
  const [listViewMode, setListViewMode] = useState<'cards' | 'compact'>('cards');
  const [selectedOrderDepotId, setSelectedOrderDepotId] = useState<string>(
    lockedDepotId || activeDepot?.id || depots[0]?.id || ''
  );

  useEffect(() => {
    if (!isSuperAdmin && lockedDepotId) {
      setSelectedOrderDepotId(lockedDepotId);
    } else if (visibleDepots.some((d) => d.id === activeDepot?.id)) {
      setSelectedOrderDepotId(activeDepot.id);
    } else if (visibleDepots[0]?.id) {
      setSelectedOrderDepotId(visibleDepots[0].id);
    }
  }, [isSuperAdmin, lockedDepotId, activeDepot?.id, visibleDepots]);

  // Stock deduction is always enforced on orders (negative stock forbidden)
  const [orderStockError, setOrderStockError] = useState<string | null>(null);
  const [editStockError, setEditStockError] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Order Details Modal
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  // Modification Mode for selectedOrder ("Modifier la Commande")
  const [isEditingOrder, setIsEditingOrder] = useState(false);
  const [editedOrderItems, setEditedOrderItems] = useState<OrderItem[]>([]);
  const [editedOrderDate, setEditedOrderDate] = useState<string>(() => getLocalDateInputValue());
  const [editedOrderNotes, setEditedOrderNotes] = useState('');
  const [editedOrderClientId, setEditedOrderClientId] = useState('');
  const [editProductSearch, setEditProductSearch] = useState('');

  // New Order Creation Modal State
  const [isCreatingOrder, setIsCreatingOrder] = useState(false);
  const [isCatalogFullscreen, setIsCatalogFullscreen] = useState(false);
  const [isCartOnlyView, setIsCartOnlyView] = useState(false);
  const [showCartOptions, setShowCartOptions] = useState(false);
  const [orderDate, setOrderDate] = useState<string>(() => getLocalDateInputValue());
  const [selectedClientId, setSelectedClientId] = useState<string>(clients[0]?.id || '');
  const [cartItems, setCartItems] = useState<OrderItem[]>([]);
  const [orderNotes, setOrderNotes] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [editSelectedCategory, setEditSelectedCategory] = useState<string>('ALL');
  const [orderGlobalDiscount, setOrderGlobalDiscount] = useState<number>(0);
  const [editedOrderGlobalDiscount, setEditedOrderGlobalDiscount] = useState<number>(0);

  const effectiveLockedDepotId = !isSuperAdmin ? lockedDepotId : null;
  const targetOrderDepotId = isSuperAdmin
    ? selectedOrderDepotId || activeDepot?.id || depots[0]?.id || 'depot-1'
    : visibleDepots.some((d) => d.id === selectedOrderDepotId)
    ? selectedOrderDepotId
    : effectiveLockedDepotId || activeDepot?.id || visibleDepots[0]?.id || 'depot-1';

  const targetOrderDepot = useMemo(
    () => depots.find((d) => d.id === targetOrderDepotId) || activeDepot,
    [depots, targetOrderDepotId, activeDepot]
  );
  const targetOrderDepotClientCats = useMemo(
    () => normalizeClientCategoryList(targetOrderDepot?.clientCategories),
    [targetOrderDepot?.clientCategories]
  );
  const orderDepotClients = useMemo(
    () =>
      targetOrderDepotClientCats.length === 0
        ? clients
        : clients.filter((c) => doesClientMatchDepotCategories(c, targetOrderDepot)),
    [clients, targetOrderDepotClientCats, targetOrderDepot]
  );

  const editOrderDepot = useMemo(
    () => depots.find((d) => d.id === (selectedOrder?.depotId || targetOrderDepotId)) || targetOrderDepot,
    [depots, selectedOrder?.depotId, targetOrderDepotId, targetOrderDepot]
  );
  const editOrderDepotClientCats = useMemo(
    () => normalizeClientCategoryList(editOrderDepot?.clientCategories),
    [editOrderDepot?.clientCategories]
  );
  const editOrderDepotClients = useMemo(
    () =>
      editOrderDepotClientCats.length === 0
        ? clients
        : clients.filter(
            (c) =>
              c.id === selectedOrder?.clientId ||
              c.id === editedOrderClientId ||
              doesClientMatchDepotCategories(c, editOrderDepot)
          ),
    [clients, editOrderDepotClientCats, editOrderDepot, selectedOrder?.clientId, editedOrderClientId]
  );

  useEffect(() => {
    if (!isCreatingOrder) return;
    if (orderDepotClients.length === 0) {
      if (selectedClientId) setSelectedClientId('');
      return;
    }
    if (!orderDepotClients.some((c) => c.id === selectedClientId)) {
      setSelectedClientId(orderDepotClients[0].id);
    }
  }, [isCreatingOrder, orderDepotClients, selectedClientId]);

  const activeNewOrderClient = useMemo(
    () => orderDepotClients.find((c) => c.id === selectedClientId) || orderDepotClients[0],
    [orderDepotClients, selectedClientId]
  );
  const activeNewOrderPriceCategory = activeNewOrderClient?.priceCategory || '';

  const activeEditOrderClient = useMemo(
    () =>
      clients.find((c) => c.id === editedOrderClientId) ||
      clients.find((c) => c.id === selectedOrder?.clientId),
    [clients, editedOrderClientId, selectedOrder]
  );
  const activeEditOrderPriceCategory = activeEditOrderClient?.priceCategory || '';

  const handleSelectNewOrderClient = (nextClientId: string) => {
    setSelectedClientId(nextClientId);
    const nextClient = clients.find((c) => c.id === nextClientId);
    setCartItems((prev) =>
      prev.length > 0
        ? repriceOrderItemsForCategory(prev, products, nextClient?.priceCategory, config.taxRateDefault || 19)
        : prev
    );
    if (nextClientId) {
      setIsCartOnlyView(false);
      setIsCatalogFullscreen(true);
    }
  };

  const handleSelectEditedOrderClient = (nextClientId: string) => {
    setEditedOrderClientId(nextClientId);
    const nextClient = clients.find((c) => c.id === nextClientId);
    setEditedOrderItems((prev) =>
      prev.length > 0
        ? repriceOrderItemsForCategory(prev, products, nextClient?.priceCategory, config.taxRateDefault || 19)
        : prev
    );
  };

  const scopedOrders = useMemo(() => {
    if (isSuperAdmin) return orders;
    const allowedIds = new Set(visibleDepots.map((d) => d.id));
    return orders.filter((o) => allowedIds.has(o.depotId || 'depot-1'));
  }, [orders, isSuperAdmin, visibleDepots]);

  const targetOrderDepotObj = useMemo(
    () => depots.find((d) => d.id === targetOrderDepotId) || activeDepot,
    [depots, targetOrderDepotId, activeDepot]
  );
  const editOrderDepotObj = useMemo(() => {
    const depId = selectedOrder?.depotId || targetOrderDepotId;
    return depots.find((d) => d.id === depId) || targetOrderDepotObj;
  }, [depots, selectedOrder, targetOrderDepotId, targetOrderDepotObj]);

  const activeProducts = useMemo(
    () =>
      products.filter(
        (p) => isProductActive(p) && doesProductMatchDepotSuppliers(p, targetOrderDepotObj)
      ),
    [products, targetOrderDepotObj]
  );
  const editActiveProducts = useMemo(
    () =>
      products.filter(
        (p) => isProductActive(p) && doesProductMatchDepotSuppliers(p, editOrderDepotObj)
      ),
    [products, editOrderDepotObj]
  );
  const productCategories = useMemo(
    () => ['ALL', ...Array.from(new Set(activeProducts.map((p) => p.category).filter(Boolean)))],
    [activeProducts]
  );
  const editProductCategories = useMemo(
    () => ['ALL', ...Array.from(new Set(editActiveProducts.map((p) => p.category).filter(Boolean)))],
    [editActiveProducts]
  );

  const filteredCatalogProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return activeProducts.filter((p) => {
      const matchesCategory = selectedCategory === 'ALL' || p.category === selectedCategory;
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.supplier || '').toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [activeProducts, selectedCategory, productSearch]);

  const filteredEditCatalogProducts = useMemo(() => {
    const q = editProductSearch.trim().toLowerCase();
    return editActiveProducts.filter((p) => {
      const matchesCategory = editSelectedCategory === 'ALL' || p.category === editSelectedCategory;
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.supplier || '').toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [editActiveProducts, editSelectedCategory, editProductSearch]);

  // Orders count calculations
  const todayOrders = useMemo(
    () => scopedOrders.filter((o) => isToday(o.date)),
    [scopedOrders]
  );

  // Filtered orders list (Conserve tout le stock et l'historique complet, affiche par défaut aujourd'hui)
  const filteredOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const base =
      dateScope === 'ALL'
        ? scopedOrders
        : dateScope === 'DATE'
        ? scopedOrders.filter((o) => isSameLocalDate(o.date, selectedListDate))
        : todayOrders;
    return base.filter((o) => {
      const matchesSearch =
        q === '' ||
        o.orderNumber.toLowerCase().includes(q) ||
        o.clientName.toLowerCase().includes(q);

      const matchesStatus = filterStatus === 'ALL' || o.status === filterStatus;
      return matchesSearch && matchesStatus;
    });
  }, [scopedOrders, todayOrders, dateScope, selectedListDate, searchTerm, filterStatus]);

  useEffect(() => {
    setDisplayLimit(120);
  }, [searchTerm, filterStatus, dateScope, selectedListDate, effectiveLockedDepotId]);

  const visibleOrders = useMemo(
    () => (filteredOrders.length > displayLimit ? filteredOrders.slice(0, displayLimit) : filteredOrders),
    [filteredOrders, displayLimit]
  );

  // Calculate cart totals with explicit discount deduction & per-article VAT/HT accuracy
  const {
    totalBrutTTC,
    totalBrutHT,
    totalDiscount,
    netGoodsTTC: totalTTC,
    totalHT,
    totalVAT,
  } = computeDocumentTaxTotals(
    cartItems,
    orderGlobalDiscount || 0,
    config.taxRateDefault || 19,
    products
  );

  // Calculate edited order totals with explicit discount deduction & per-article VAT/HT accuracy
  const {
    totalBrutTTC: editedTotalBrutTTC,
    totalBrutHT: editedTotalBrutHT,
    totalDiscount: editedTotalDiscount,
    netGoodsTTC: editedTotalTTC,
    totalHT: editedTotalHT,
    totalVAT: editedTotalVAT,
  } = computeDocumentTaxTotals(
    editedOrderItems,
    editedOrderGlobalDiscount || 0,
    config.taxRateDefault || 19,
    products
  );

  // Stock violations check for New Order
  const cartStockViolations = cartItems.filter((item) => {
    const prodRef = products.find((p) => p.id === item.productId);
    const availInDepot = prodRef ? getProductStockInDepot(prodRef, targetOrderDepotId) : 0;
    return !prodRef || availInDepot <= 0 || item.quantity > availInDepot;
  });

  // Helper: max allowed quantity in Edit Order for a product
  const getEditMaxAllowedQty = (productId: string): number => {
    const prodRef = products.find((p) => p.id === productId);
    const editDepotId = selectedOrder?.depotId || targetOrderDepotId;
    const availInDepot = prodRef ? getProductStockInDepot(prodRef, editDepotId) : 0;
    const orderWasDeducted =
      selectedOrder &&
      selectedOrder.deductStock !== false &&
      selectedOrder.status !== 'CANCELLED' &&
      selectedOrder.status !== 'INVOICED';
    const originalQty = orderWasDeducted
      ? selectedOrder.items
          .filter((it) => it.productId === productId)
          .reduce((s, it) => s + it.quantity, 0)
      : 0;
    return availInDepot + originalQty;
  };

  const editStockViolations = editedOrderItems.filter((item) => {
    const maxAllowed = getEditMaxAllowedQty(item.productId);
    return item.quantity > maxAllowed || maxAllowed <= 0;
  });

  const handleAddToCart = (prod: Product, qtyInUnit = 1, unit?: SaleUnitType) => {
    const prodColis = hasProductColisage(prod);
    const unitCartonOnly = !prodColis && isProductUnitCarton(prod);
    const ppc = prodColis ? getPiecesPerCarton(prod) : 1;
    const availInDepot = getProductStockInDepot(prod, targetOrderDepotId);
    let requestedUnit = unit ?? getDefaultProductSaleUnit(prod);
    if (unit === undefined && prodColis && availInDepot > 0 && availInDepot < ppc) {
      requestedUnit = 'PIECE';
    }
    const effectiveUnit: SaleUnitType =
      requestedUnit === 'CARTON' && (prodColis || unitCartonOnly) ? 'CARTON' : 'PIECE';
    const qtyToAddPieces = effectiveUnit === 'CARTON' && prodColis ? qtyInUnit * ppc : qtyInUnit;

    const existingItem = cartItems.find((item) => item.productId === prod.id);
    const currentQty = existingItem ? existingItem.quantity : 0;

    if (availInDepot <= 0) {
      setOrderStockError(
        `Rupture de stock : "${prod.name}" a 0 ${prod.unit} disponible dans ce dépôt. Stock négatif interdit.`
      );
      return;
    }

    if (currentQty + qtyToAddPieces > availInDepot) {
      setOrderStockError(
        `Stock insuffisant pour "${prod.name}" : maximum disponible ${availInDepot} ${prod.unit} dans ce dépôt.`
      );
      return;
    }

    setOrderStockError(null);
    setCartItems((prev) => {
      const existing = prev.find((item) => item.productId === prod.id);
      const defaultVat = config.taxRateDefault || 19;
      const catalogPieceHT = getCategoryPieceSellPriceHT(prod, activeNewOrderPriceCategory, defaultVat);
      const catalogPieceTTC = getCategoryPieceSellPriceTTC(prod, activeNewOrderPriceCategory, defaultVat);
      const catalogCartonHT =
        prodColis || unitCartonOnly
          ? getCategoryCartonSellPriceHT(prod, activeNewOrderPriceCategory, defaultVat)
          : catalogPieceHT;
      const catalogCartonTTC =
        prodColis || unitCartonOnly
          ? getCategoryCartonSellPriceTTC(prod, activeNewOrderPriceCategory, defaultVat)
          : catalogPieceTTC;

      if (existing) {
        const newQty = existing.quantity + qtyToAddPieces;
        const existingUnit = getItemSaleUnit(existing, prod);
        const itemPpc = getPiecesPerCarton(prod, existing);

        let nextSaleUnit: SaleUnitType = existingUnit;
        let nextPackCount: number | undefined = existing.packCount;
        let lineTTC: number;

        if (existingUnit === 'CARTON' && effectiveUnit === 'CARTON') {
          const curCartons = getItemDisplayQty(existing, prod);
          nextPackCount = curCartons + qtyInUnit;
          const unitCartonTTC = Number((existing.totalTTC / Math.max(1, curCartons)).toFixed(3));
          lineTTC = Number((unitCartonTTC * nextPackCount).toFixed(3));
        } else if (existingUnit === 'PIECE' && effectiveUnit === 'PIECE') {
          const unitPieceTTC = existing.totalTTC / Math.max(1, existing.quantity);
          lineTTC = Number((unitPieceTTC * newQty).toFixed(3));
          nextSaleUnit = 'PIECE';
          nextPackCount = undefined;
        } else if (itemPpc > 1 && newQty % itemPpc === 0) {
          nextSaleUnit = 'CARTON';
          nextPackCount = newQty / itemPpc;
          const catCartonTTC = existing.catalogCartonUnitPriceTTC || catalogCartonTTC;
          lineTTC = Number((catCartonTTC * (1 - (existing.discountPercent || 0) / 100) * nextPackCount).toFixed(3));
        } else {
          nextSaleUnit = 'PIECE';
          nextPackCount = undefined;
          const catPieceTTC = existing.catalogUnitPriceTTC || catalogPieceTTC;
          lineTTC = Number((catPieceTTC * (1 - (existing.discountPercent || 0) / 100) * newQty).toFixed(3));
        }

        const lineHT = Number((lineTTC / (1 + existing.vatRate / 100)).toFixed(3));
        const unitPriceHT = Number(((lineTTC / Math.max(1, newQty)) / (1 + existing.vatRate / 100)).toFixed(3));
        const nextItemTemp = {
          ...existing,
          quantity: newQty,
          saleUnit: nextSaleUnit,
          packCount: nextPackCount,
          piecesPerCarton: itemPpc > 1 ? itemPpc : existing.piecesPerCarton,
          catalogPriceHT: existing.catalogPriceHT || catalogPieceHT,
          catalogUnitPriceTTC: existing.catalogUnitPriceTTC || catalogPieceTTC,
          catalogCartonPriceHT: existing.catalogCartonPriceHT || catalogCartonHT,
          catalogCartonUnitPriceTTC: existing.catalogCartonUnitPriceTTC || catalogCartonTTC,
        };
        const hasExistingDiscount = (existing.discountPercent || 0) > 0 || (existing.discountAmount || 0) > 0.005;
        const grossLine = hasExistingDiscount ? getOrderItemGrossLineTTC(nextItemTemp, prod) : lineTTC;
        const rawDiff = hasExistingDiscount ? Math.max(0, Number((grossLine - lineTTC).toFixed(3))) : 0;
        const discountAmount = rawDiff > 0.005 ? rawDiff : 0;
        return prev.map((item) =>
          item.productId === prod.id
            ? {
                ...nextItemTemp,
                unitPriceHT,
                totalHT: lineHT,
                totalTTC: lineTTC,
                discountAmount,
              }
            : item
        );
      } else {
        const lineTTC =
          effectiveUnit === 'CARTON'
            ? Number((qtyInUnit * catalogCartonTTC).toFixed(3))
            : Number((qtyToAddPieces * catalogPieceTTC).toFixed(3));
        const lineHT =
          effectiveUnit === 'CARTON'
            ? Number((qtyInUnit * catalogCartonHT).toFixed(3))
            : Number((qtyToAddPieces * catalogPieceHT).toFixed(3));
        const unitPriceHT =
          effectiveUnit === 'CARTON'
            ? Number((catalogCartonHT / Math.max(1, ppc)).toFixed(3))
            : catalogPieceHT;
        return [
          ...prev,
          {
            productId: prod.id,
            productCode: prod.code,
            productName: prod.name,
            quantity: qtyToAddPieces,
            saleUnit: effectiveUnit,
            packCount: effectiveUnit === 'CARTON' ? qtyInUnit : undefined,
            piecesPerCarton: prodColis ? ppc : undefined,
            unitPriceHT,
            vatRate: prod.vatRate,
            discountPercent: 0,
            discountAmount: 0,
            totalHT: lineHT,
            totalTTC: lineTTC,
            catalogPriceHT: catalogPieceHT,
            catalogUnitPriceTTC: catalogPieceTTC,
            catalogCartonPriceHT: prodColis || unitCartonOnly ? catalogCartonHT : undefined,
            catalogCartonUnitPriceTTC: prodColis || unitCartonOnly ? catalogCartonTTC : undefined,
            purchasePriceHT: Math.max(0, Number(prod.purchasePrice) || 0),
            purchaseCostHT: getStockPurchaseValueHT(qtyToAddPieces, prod),
            purchaseHasColisage: prodColis,
            purchasePiecesPerCarton: prodColis ? ppc : undefined,
          },
        ];
      }
    });
  };

  const handleChangeItemSaleUnit = (productId: string, targetUnit: SaleUnitType) => {
    const prodRef = products.find((p) => p.id === productId);
    const existing = cartItems.find((i) => i.productId === productId);
    if (!existing) return;
    const ppc = getPiecesPerCarton(prodRef, existing);
    if (ppc <= 1) return;
    if (getItemSaleUnit(existing) === targetUnit) return;

    const availInDepot = prodRef ? getProductStockInDepot(prodRef, targetOrderDepotId) : 0;

    if (targetUnit === 'CARTON') {
      const maxCartons = Math.floor(availInDepot / ppc);
      if (maxCartons < 1) {
        setOrderStockError(
          `Stock insuffisant pour passer en Carton (disponible : ${getStockDisplayParts(availInDepot, prodRef).inlineText}).`
        );
        return;
      }
      const desiredCartons = Math.max(1, Math.min(maxCartons, Math.round(existing.quantity / ppc)));
      const newQtyPieces = desiredCartons * ppc;
      setOrderStockError(null);
      setCartItems((prev) =>
        prev.map((item) => {
          if (item.productId !== productId) return item;
          const defaultVat = config.taxRateDefault || 19;
          const catCartonTTC =
            item.catalogCartonUnitPriceTTC ||
            (prodRef && (hasProductColisage(prodRef) || isProductUnitCarton(prodRef))
              ? getCategoryCartonSellPriceTTC(prodRef, activeNewOrderPriceCategory, defaultVat)
              : undefined) ||
            Number(((item.catalogUnitPriceTTC || item.unitPriceHT * (1 + item.vatRate / 100)) * ppc).toFixed(3));
          const catCartonHT =
            item.catalogCartonPriceHT ||
            (prodRef
              ? getCategoryCartonSellPriceHT(prodRef, activeNewOrderPriceCategory, defaultVat)
              : Number((catCartonTTC / (1 + item.vatRate / 100)).toFixed(3)));
          const effCartonTTC = Number((catCartonTTC * (1 - (item.discountPercent || 0) / 100)).toFixed(3));
          const lineTTC = Number((effCartonTTC * desiredCartons).toFixed(3));
          const lineHT = Number((lineTTC / (1 + item.vatRate / 100)).toFixed(3));
          const unitPriceHT = Number(((lineTTC / newQtyPieces) / (1 + item.vatRate / 100)).toFixed(3));
          const hasLineDiscount = (item.discountPercent || 0) > 0 || (item.discountAmount || 0) > 0.005;
          const rawDiff = hasLineDiscount ? Math.max(0, Number((catCartonTTC * desiredCartons - lineTTC).toFixed(3))) : 0;
          const discountAmount = rawDiff > 0.005 ? rawDiff : 0;
          return {
            ...item,
            quantity: newQtyPieces,
            saleUnit: 'CARTON',
            packCount: desiredCartons,
            piecesPerCarton: ppc,
            unitPriceHT,
            totalHT: lineHT,
            totalTTC: lineTTC,
            discountAmount,
            catalogCartonPriceHT: catCartonHT,
            catalogCartonUnitPriceTTC: catCartonTTC,
          };
        })
      );
    } else {
      setOrderStockError(null);
      setCartItems((prev) =>
        prev.map((item) => {
          if (item.productId !== productId) return item;
          const defaultVat = config.taxRateDefault || 19;
          const catPieceTTC =
            item.catalogUnitPriceTTC ||
            (prodRef
              ? getCategoryPieceSellPriceTTC(prodRef, activeNewOrderPriceCategory, defaultVat)
              : Number((item.unitPriceHT * (1 + item.vatRate / 100)).toFixed(3)));
          const catPieceHT =
            item.catalogPriceHT ||
            (prodRef
              ? getCategoryPieceSellPriceHT(prodRef, activeNewOrderPriceCategory, defaultVat)
              : item.unitPriceHT);
          const effPieceTTC = Number((catPieceTTC * (1 - (item.discountPercent || 0) / 100)).toFixed(3));
          const lineTTC = Number((effPieceTTC * item.quantity).toFixed(3));
          const lineHT = Number((lineTTC / (1 + item.vatRate / 100)).toFixed(3));
          const unitPriceHT = Number(((lineTTC / Math.max(1, item.quantity)) / (1 + item.vatRate / 100)).toFixed(3));
          const hasLineDiscount = (item.discountPercent || 0) > 0 || (item.discountAmount || 0) > 0.005;
          const rawDiff = hasLineDiscount ? Math.max(0, Number((catPieceTTC * item.quantity - lineTTC).toFixed(3))) : 0;
          const discountAmount = rawDiff > 0.005 ? rawDiff : 0;
          return {
            ...item,
            saleUnit: 'PIECE',
            packCount: undefined,
            piecesPerCarton: ppc,
            unitPriceHT,
            totalHT: lineHT,
            totalTTC: lineTTC,
            discountAmount,
            catalogPriceHT: catPieceHT,
            catalogUnitPriceTTC: catPieceTTC,
          };
        })
      );
    }
  };

  const handleUpdateItemUnitPriceTTC = (productId: string, newUnitPriceTTC: number) => {
    if (!canChangeOrderPrice) return;
    setCartItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const safeUnitPriceTTC = Math.max(0, newUnitPriceTTC);
        const prodRef = findProductForOrderItem(products, item);
        const saleUnit = getItemSaleUnit(item, prodRef);
        const displayQty = saleUnit === 'CARTON' ? getItemDisplayQty(item, prodRef) : item.quantity;

        const baseCatalogDisplayTTC = getOrderItemCatalogDisplayTTC(item, prodRef);
        let discountPercent = 0;
        if (baseCatalogDisplayTTC > 0 && safeUnitPriceTTC < baseCatalogDisplayTTC) {
          discountPercent = Number((((baseCatalogDisplayTTC - safeUnitPriceTTC) / baseCatalogDisplayTTC) * 100).toFixed(2));
        }
        const lineTTC = Number((safeUnitPriceTTC * displayQty).toFixed(3));
        const lineHT = Number((lineTTC / (1 + item.vatRate / 100)).toFixed(3));
        const unitPriceHT = Number(((lineTTC / Math.max(1, item.quantity)) / (1 + item.vatRate / 100)).toFixed(3));
        const rawDiff = discountPercent > 0 ? Math.max(0, Number((baseCatalogDisplayTTC * displayQty - lineTTC).toFixed(3))) : 0;
        const discountAmount = rawDiff > 0.005 ? rawDiff : 0;
        return {
          ...item,
          unitPriceHT,
          discountPercent,
          discountAmount,
          totalHT: lineHT,
          totalTTC: lineTTC,
        };
      })
    );
  };

  const handleUpdateItemQty = (productId: string, newDisplayQty: number) => {
    if (newDisplayQty <= 0) {
      setOrderStockError(null);
      handleRemoveItem(productId);
      return;
    }

    const prodRef = products.find((p) => p.id === productId);
    const currentItem = cartItems.find((i) => i.productId === productId);
    const saleUnit = currentItem ? getItemSaleUnit(currentItem, prodRef) : 'PIECE';
    const ppc = saleUnit === 'CARTON' ? getPiecesPerCarton(prodRef, currentItem) : 1;

    const availInDepot = prodRef ? getProductStockInDepot(prodRef, targetOrderDepotId) : 0;
    if (availInDepot <= 0) {
      setOrderStockError(
        `Rupture de stock : "${prodRef?.name || 'Article'}" n'a plus de stock disponible dans ce dépôt.`
      );
      return;
    }

    let safeDisplayQty = Math.floor(newDisplayQty);
    if (saleUnit === 'CARTON') {
      const maxCartons = Math.floor(availInDepot / ppc);
      if (maxCartons <= 0) {
        setOrderStockError(
          `Stock insuffisant : "${prodRef?.name || 'Article'}" a ${availInDepot} pcs (< 1 carton de ${ppc} pcs). Passez en mode Pièce.`
        );
        return;
      }
      if (safeDisplayQty > maxCartons) {
        safeDisplayQty = maxCartons;
        setOrderStockError(
          `Stock négatif interdit : "${prodRef?.name || 'Article'}" limité à ${maxCartons} carton(s) (${maxCartons * ppc} pcs) sur ${availInDepot} disponible(s).`
        );
      } else {
        setOrderStockError(null);
      }
    } else if (safeDisplayQty > availInDepot) {
      safeDisplayQty = availInDepot;
      setOrderStockError(
        `Stock négatif interdit : "${prodRef?.name || 'Article'}" limité à ${availInDepot} ${prodRef?.unit || ''} disponible(s).`
      );
    } else {
      setOrderStockError(null);
    }

    const safePieces = saleUnit === 'CARTON' ? safeDisplayQty * ppc : safeDisplayQty;

    setCartItems((prev) =>
      prev.map((item) => {
        if (item.productId === productId) {
          const prevDisplayQty = saleUnit === 'CARTON' ? getItemDisplayQty(item, prodRef) : item.quantity;
          const currentUnitDisplayTTC = Number((item.totalTTC / Math.max(1, prevDisplayQty)).toFixed(3));
          const lineTTC = Number((currentUnitDisplayTTC * safeDisplayQty).toFixed(3));
          const lineHT = Number((lineTTC / (1 + item.vatRate / 100)).toFixed(3));
          const unitPriceHT = Number(((lineTTC / Math.max(1, safePieces)) / (1 + item.vatRate / 100)).toFixed(3));
          const hasLineDiscount = (item.discountPercent || 0) > 0 || (item.discountAmount || 0) > 0.005;
          const baseCatalogDisplayTTC = getOrderItemCatalogDisplayTTC(item, prodRef);
          const rawDiff = hasLineDiscount ? Math.max(0, Number((baseCatalogDisplayTTC * safeDisplayQty - lineTTC).toFixed(3))) : 0;
          const discountAmount = rawDiff > 0.005 ? rawDiff : 0;
          return {
            ...item,
            quantity: safePieces,
            packCount: saleUnit === 'CARTON' ? safeDisplayQty : undefined,
            unitPriceHT,
            totalHT: lineHT,
            totalTTC: lineTTC,
            discountAmount,
          };
        }
        return item;
      })
    );
  };

  const handleUpdateDiscount = (productId: string, discount: number) => {
    if (!canApplyOrderDiscount) return;
    const validDiscount = Math.min(100, Math.max(0, discount));
    setCartItems((prev) =>
      prev.map((item) => {
        if (item.productId === productId) {
          const prodRef = findProductForOrderItem(products, item);
          const saleUnit = getItemSaleUnit(item, prodRef);
          const displayQty = saleUnit === 'CARTON' ? getItemDisplayQty(item, prodRef) : item.quantity;

          const baseCatalogDisplayTTC = getOrderItemCatalogDisplayTTC(item, prodRef);
          const unitDisplayTTC = Number((baseCatalogDisplayTTC * (1 - validDiscount / 100)).toFixed(3));
          const lineTTC = Number((unitDisplayTTC * displayQty).toFixed(3));
          const lineHT = Number((lineTTC / (1 + item.vatRate / 100)).toFixed(3));
          const unitPriceHT = Number(((lineTTC / Math.max(1, item.quantity)) / (1 + item.vatRate / 100)).toFixed(3));
          const rawDiff = validDiscount > 0 ? Math.max(0, Number((baseCatalogDisplayTTC * displayQty - lineTTC).toFixed(3))) : 0;
          const discountAmount = rawDiff > 0.005 ? rawDiff : 0;
          return {
            ...item,
            unitPriceHT,
            discountPercent: validDiscount,
            discountAmount,
            totalHT: lineHT,
            totalTTC: lineTTC,
          };
        }
        return item;
      })
    );
  };

  // Modification directe du montant total TTC de la ligne (Nouvelle Commande)
  const handleUpdateItemTotalTTC = (productId: string, newTotalTTC: number) => {
    if (!canChangeOrderPrice) return;
    setCartItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const safeTotalTTC = Math.max(0, newTotalTTC);
        const prodRef = products.find((p) => p.id === item.productId);
        const safeQty = Math.max(1, item.quantity);
        const unitPieceTTC = safeTotalTTC / safeQty;
        const grossLine = getOrderItemGrossLineTTC(item, prodRef);
        let discountPercent = 0;
        if (grossLine > 0 && safeTotalTTC < grossLine) {
          discountPercent = Number((((grossLine - safeTotalTTC) / grossLine) * 100).toFixed(2));
        }
        const unitPriceHT = Number((unitPieceTTC / (1 + item.vatRate / 100)).toFixed(3));
        const totalHT = Number((safeTotalTTC / (1 + item.vatRate / 100)).toFixed(3));
        const rawDiff = discountPercent > 0 ? Math.max(0, Number((grossLine - safeTotalTTC).toFixed(3))) : 0;
        const discountAmount = rawDiff > 0.005 ? rawDiff : 0;
        return {
          ...item,
          unitPriceHT,
          discountPercent,
          discountAmount,
          totalHT,
          totalTTC: safeTotalTTC,
        };
      })
    );
  };

  const handleRemoveItem = (productId: string) => {
    setCartItems((prev) => prev.filter((i) => i.productId !== productId));
  };

  // --- Handlers pour l'édition d'une commande existante (selectedOrder) ---
  const handleStartEditOrder = () => {
    if (!selectedOrder || !canEditOrder) return;
    const orderClient = clients.find((c) => c.id === selectedOrder.clientId);
    const orderPriceCat = orderClient?.priceCategory;
    const defaultVat = config.taxRateDefault || 19;
    const initialized: OrderItem[] = selectedOrder.items.map((it) => {
      const prod = products.find((p) => p.id === it.productId);
      const catalogPriceHT =
        it.catalogPriceHT ||
        (prod ? getCategoryPieceSellPriceHT(prod, orderPriceCat, defaultVat) : it.unitPriceHT);
      const catalogUnitPriceTTC =
        it.catalogUnitPriceTTC || Number((catalogPriceHT * (1 + it.vatRate / 100)).toFixed(3));
      const ppc = hasProductColisage(prod) ? getPiecesPerCarton(prod, it) : it.piecesPerCarton;
      const catalogCartonPriceHT =
        it.catalogCartonPriceHT ||
        (prod && hasProductColisage(prod)
          ? getCategoryCartonSellPriceHT(prod, orderPriceCat, defaultVat)
          : undefined);
      const catalogCartonUnitPriceTTC =
        it.catalogCartonUnitPriceTTC ||
        (prod && hasProductColisage(prod)
          ? getCategoryCartonSellPriceTTC(prod, orderPriceCat, defaultVat)
          : undefined);
      const hasLineDiscount = (it.discountPercent || 0) > 0 || (it.discountAmount || 0) > 0.005;
      return {
        ...it,
        piecesPerCarton: ppc,
        discountAmount: hasLineDiscount ? it.discountAmount : 0,
        catalogPriceHT,
        catalogUnitPriceTTC,
        catalogCartonPriceHT,
        catalogCartonUnitPriceTTC,
      };
    });
    setEditedOrderItems(initialized);
    setEditedOrderDate(getLocalDateInputValue(selectedOrder.date));
    setEditedOrderNotes(selectedOrder.notes || '');
    setEditedOrderClientId(selectedOrder.clientId);
    setEditedOrderGlobalDiscount(selectedOrder.globalDiscountAmount || 0);
    setEditProductSearch('');
    setEditSelectedCategory('ALL');
    setEditStockError(null);
    setIsEditingOrder(true);
  };

  const handleCancelEditOrder = () => {
    setIsEditingOrder(false);
    setEditedOrderItems([]);
    setEditProductSearch('');
    setEditStockError(null);
  };

  const handleAddProductToEditedOrder = (prod: Product, qtyInUnit = 1, unit?: SaleUnitType) => {
    const prodColis = hasProductColisage(prod);
    const unitCartonOnly = !prodColis && isProductUnitCarton(prod);
    const ppc = prodColis ? getPiecesPerCarton(prod) : 1;
    const maxAllowed = getEditMaxAllowedQty(prod.id);
    let requestedUnit = unit ?? getDefaultProductSaleUnit(prod);
    if (unit === undefined && prodColis && maxAllowed > 0 && maxAllowed < ppc) {
      requestedUnit = 'PIECE';
    }
    const effectiveUnit: SaleUnitType =
      requestedUnit === 'CARTON' && (prodColis || unitCartonOnly) ? 'CARTON' : 'PIECE';
    const qtyToAddPieces = effectiveUnit === 'CARTON' && prodColis ? qtyInUnit * ppc : qtyInUnit;

    const existingItem = editedOrderItems.find((item) => item.productId === prod.id);
    const currentQty = existingItem ? existingItem.quantity : 0;

    if (maxAllowed <= 0) {
      setEditStockError(
        `Rupture de stock : "${prod.name}" a 0 ${prod.unit} disponible dans ce dépôt. Stock négatif interdit.`
      );
      return;
    }
    if (currentQty + qtyToAddPieces > maxAllowed) {
      setEditStockError(
        `Stock insuffisant pour "${prod.name}" : maximum autorisé ${maxAllowed} ${prod.unit}.`
      );
      return;
    }

    setEditStockError(null);
    setEditedOrderItems((prev) => {
      const existing = prev.find((item) => item.productId === prod.id);
      const defaultVat = config.taxRateDefault || 19;
      const catalogPieceHT = getCategoryPieceSellPriceHT(prod, activeEditOrderPriceCategory, defaultVat);
      const catalogPieceTTC = getCategoryPieceSellPriceTTC(prod, activeEditOrderPriceCategory, defaultVat);
      const catalogCartonHT =
        prodColis || unitCartonOnly
          ? getCategoryCartonSellPriceHT(prod, activeEditOrderPriceCategory, defaultVat)
          : catalogPieceHT;
      const catalogCartonTTC =
        prodColis || unitCartonOnly
          ? getCategoryCartonSellPriceTTC(prod, activeEditOrderPriceCategory, defaultVat)
          : catalogPieceTTC;

      if (existing) {
        const newQty = existing.quantity + qtyToAddPieces;
        const existingUnit = getItemSaleUnit(existing, prod);
        const itemPpc = getPiecesPerCarton(prod, existing);

        let nextSaleUnit: SaleUnitType = existingUnit;
        let nextPackCount: number | undefined = existing.packCount;
        let lineTTC: number;

        if (existingUnit === 'CARTON' && effectiveUnit === 'CARTON') {
          const curCartons = getItemDisplayQty(existing, prod);
          nextPackCount = curCartons + qtyInUnit;
          const unitCartonTTC = Number((existing.totalTTC / Math.max(1, curCartons)).toFixed(3));
          lineTTC = Number((unitCartonTTC * nextPackCount).toFixed(3));
        } else if (existingUnit === 'PIECE' && effectiveUnit === 'PIECE') {
          const unitPieceTTC = existing.totalTTC / Math.max(1, existing.quantity);
          lineTTC = Number((unitPieceTTC * newQty).toFixed(3));
          nextSaleUnit = 'PIECE';
          nextPackCount = undefined;
        } else if (itemPpc > 1 && newQty % itemPpc === 0) {
          nextSaleUnit = 'CARTON';
          nextPackCount = newQty / itemPpc;
          const catCartonTTC = existing.catalogCartonUnitPriceTTC || catalogCartonTTC;
          lineTTC = Number((catCartonTTC * (1 - (existing.discountPercent || 0) / 100) * nextPackCount).toFixed(3));
        } else {
          nextSaleUnit = 'PIECE';
          nextPackCount = undefined;
          const catPieceTTC = existing.catalogUnitPriceTTC || catalogPieceTTC;
          lineTTC = Number((catPieceTTC * (1 - (existing.discountPercent || 0) / 100) * newQty).toFixed(3));
        }

        const lineHT = Number((lineTTC / (1 + existing.vatRate / 100)).toFixed(3));
        const unitPriceHT = Number(((lineTTC / Math.max(1, newQty)) / (1 + existing.vatRate / 100)).toFixed(3));
        const nextItemTemp = {
          ...existing,
          quantity: newQty,
          saleUnit: nextSaleUnit,
          packCount: nextPackCount,
          piecesPerCarton: itemPpc > 1 ? itemPpc : existing.piecesPerCarton,
          catalogPriceHT: existing.catalogPriceHT || catalogPieceHT,
          catalogUnitPriceTTC: existing.catalogUnitPriceTTC || catalogPieceTTC,
          catalogCartonPriceHT: existing.catalogCartonPriceHT || catalogCartonHT,
          catalogCartonUnitPriceTTC: existing.catalogCartonUnitPriceTTC || catalogCartonTTC,
        };
        const hasExistingDiscount = (existing.discountPercent || 0) > 0 || (existing.discountAmount || 0) > 0.005;
        const grossLine = hasExistingDiscount ? getOrderItemGrossLineTTC(nextItemTemp, prod) : lineTTC;
        const rawDiff = hasExistingDiscount ? Math.max(0, Number((grossLine - lineTTC).toFixed(3))) : 0;
        const discountAmount = rawDiff > 0.005 ? rawDiff : 0;
        return prev.map((item) =>
          item.productId === prod.id
            ? {
                ...nextItemTemp,
                unitPriceHT,
                totalHT: lineHT,
                totalTTC: lineTTC,
                discountAmount,
              }
            : item
        );
      } else {
        const lineTTC =
          effectiveUnit === 'CARTON'
            ? Number((qtyInUnit * catalogCartonTTC).toFixed(3))
            : Number((qtyToAddPieces * catalogPieceTTC).toFixed(3));
        const lineHT =
          effectiveUnit === 'CARTON'
            ? Number((qtyInUnit * catalogCartonHT).toFixed(3))
            : Number((qtyToAddPieces * catalogPieceHT).toFixed(3));
        const unitPriceHT =
          effectiveUnit === 'CARTON'
            ? Number((catalogCartonHT / Math.max(1, ppc)).toFixed(3))
            : catalogPieceHT;
        return [
          ...prev,
          {
            productId: prod.id,
            productCode: prod.code,
            productName: prod.name,
            quantity: qtyToAddPieces,
            saleUnit: effectiveUnit,
            packCount: effectiveUnit === 'CARTON' ? qtyInUnit : undefined,
            piecesPerCarton: prodColis ? ppc : undefined,
            unitPriceHT,
            vatRate: prod.vatRate,
            discountPercent: 0,
            discountAmount: 0,
            totalHT: lineHT,
            totalTTC: lineTTC,
            catalogPriceHT: catalogPieceHT,
            catalogUnitPriceTTC: catalogPieceTTC,
            catalogCartonPriceHT: prodColis || unitCartonOnly ? catalogCartonHT : undefined,
            catalogCartonUnitPriceTTC: prodColis || unitCartonOnly ? catalogCartonTTC : undefined,
            purchasePriceHT: Math.max(0, Number(prod.purchasePrice) || 0),
            purchaseCostHT: getStockPurchaseValueHT(qtyToAddPieces, prod),
            purchaseHasColisage: prodColis,
            purchasePiecesPerCarton: prodColis ? ppc : undefined,
          },
        ];
      }
    });
  };

  const handleChangeEditedItemSaleUnit = (productId: string, targetUnit: SaleUnitType) => {
    const prodRef = products.find((p) => p.id === productId);
    const existing = editedOrderItems.find((i) => i.productId === productId);
    if (!existing) return;
    const ppc = getPiecesPerCarton(prodRef, existing);
    if (ppc <= 1) return;
    if (getItemSaleUnit(existing) === targetUnit) return;

    const maxAllowed = getEditMaxAllowedQty(productId);

    if (targetUnit === 'CARTON') {
      const maxCartons = Math.floor(maxAllowed / ppc);
      if (maxCartons < 1) {
        setEditStockError(
          `Stock insuffisant pour passer en Carton (maximum : ${getStockDisplayParts(maxAllowed, prodRef).inlineText}).`
        );
        return;
      }
      const desiredCartons = Math.max(1, Math.min(maxCartons, Math.round(existing.quantity / ppc)));
      const newQtyPieces = desiredCartons * ppc;
      setEditStockError(null);
      setEditedOrderItems((prev) =>
        prev.map((item) => {
          if (item.productId !== productId) return item;
          const defaultVat = config.taxRateDefault || 19;
          const catCartonTTC =
            item.catalogCartonUnitPriceTTC ||
            (prodRef && (hasProductColisage(prodRef) || isProductUnitCarton(prodRef))
              ? getCategoryCartonSellPriceTTC(prodRef, activeEditOrderPriceCategory, defaultVat)
              : undefined) ||
            Number(((item.catalogUnitPriceTTC || item.unitPriceHT * (1 + item.vatRate / 100)) * ppc).toFixed(3));
          const catCartonHT =
            item.catalogCartonPriceHT ||
            (prodRef
              ? getCategoryCartonSellPriceHT(prodRef, activeEditOrderPriceCategory, defaultVat)
              : Number((catCartonTTC / (1 + item.vatRate / 100)).toFixed(3)));
          const effCartonTTC = Number((catCartonTTC * (1 - (item.discountPercent || 0) / 100)).toFixed(3));
          const lineTTC = Number((effCartonTTC * desiredCartons).toFixed(3));
          const lineHT = Number((lineTTC / (1 + item.vatRate / 100)).toFixed(3));
          const unitPriceHT = Number(((lineTTC / newQtyPieces) / (1 + item.vatRate / 100)).toFixed(3));
          const hasLineDiscount = (item.discountPercent || 0) > 0 || (item.discountAmount || 0) > 0.005;
          const rawDiff = hasLineDiscount ? Math.max(0, Number((catCartonTTC * desiredCartons - lineTTC).toFixed(3))) : 0;
          const discountAmount = rawDiff > 0.005 ? rawDiff : 0;
          return {
            ...item,
            quantity: newQtyPieces,
            saleUnit: 'CARTON',
            packCount: desiredCartons,
            piecesPerCarton: ppc,
            unitPriceHT,
            totalHT: lineHT,
            totalTTC: lineTTC,
            discountAmount,
            catalogCartonPriceHT: catCartonHT,
            catalogCartonUnitPriceTTC: catCartonTTC,
          };
        })
      );
    } else {
      setEditStockError(null);
      setEditedOrderItems((prev) =>
        prev.map((item) => {
          if (item.productId !== productId) return item;
          const defaultVat = config.taxRateDefault || 19;
          const catPieceTTC =
            item.catalogUnitPriceTTC ||
            (prodRef
              ? getCategoryPieceSellPriceTTC(prodRef, activeEditOrderPriceCategory, defaultVat)
              : Number((item.unitPriceHT * (1 + item.vatRate / 100)).toFixed(3)));
          const catPieceHT =
            item.catalogPriceHT ||
            (prodRef
              ? getCategoryPieceSellPriceHT(prodRef, activeEditOrderPriceCategory, defaultVat)
              : item.unitPriceHT);
          const effPieceTTC = Number((catPieceTTC * (1 - (item.discountPercent || 0) / 100)).toFixed(3));
          const lineTTC = Number((effPieceTTC * item.quantity).toFixed(3));
          const lineHT = Number((lineTTC / (1 + item.vatRate / 100)).toFixed(3));
          const unitPriceHT = Number(((lineTTC / Math.max(1, item.quantity)) / (1 + item.vatRate / 100)).toFixed(3));
          const hasLineDiscount = (item.discountPercent || 0) > 0 || (item.discountAmount || 0) > 0.005;
          const rawDiff = hasLineDiscount ? Math.max(0, Number((catPieceTTC * item.quantity - lineTTC).toFixed(3))) : 0;
          const discountAmount = rawDiff > 0.005 ? rawDiff : 0;
          return {
            ...item,
            saleUnit: 'PIECE',
            packCount: undefined,
            piecesPerCarton: ppc,
            unitPriceHT,
            totalHT: lineHT,
            totalTTC: lineTTC,
            discountAmount,
            catalogPriceHT: catPieceHT,
            catalogUnitPriceTTC: catPieceTTC,
          };
        })
      );
    }
  };

  const handleUpdateEditedItemUnitPriceTTC = (productId: string, newUnitPriceTTC: number) => {
    if (!canChangeOrderPrice) return;
    setEditedOrderItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const safeUnitPriceTTC = Math.max(0, newUnitPriceTTC);
        const prodRef = findProductForOrderItem(products, item);
        const saleUnit = getItemSaleUnit(item, prodRef);
        const displayQty = saleUnit === 'CARTON' ? getItemDisplayQty(item, prodRef) : item.quantity;

        const baseCatalogDisplayTTC = getOrderItemCatalogDisplayTTC(item, prodRef);

        let discountPercent = 0;
        if (baseCatalogDisplayTTC > 0 && safeUnitPriceTTC < baseCatalogDisplayTTC) {
          discountPercent = Number((((baseCatalogDisplayTTC - safeUnitPriceTTC) / baseCatalogDisplayTTC) * 100).toFixed(2));
        }

        const totalTTC = Number((safeUnitPriceTTC * displayQty).toFixed(3));
        const totalHT = Number((totalTTC / (1 + item.vatRate / 100)).toFixed(3));
        const unitPriceHT = Number(((totalTTC / Math.max(1, item.quantity)) / (1 + item.vatRate / 100)).toFixed(3));
        const rawDiff = discountPercent > 0 ? Math.max(0, Number((baseCatalogDisplayTTC * displayQty - totalTTC).toFixed(3))) : 0;
        const discountAmount = rawDiff > 0.005 ? rawDiff : 0;

        return {
          ...item,
          unitPriceHT,
          discountPercent,
          discountAmount,
          totalHT,
          totalTTC,
        };
      })
    );
  };

  const handleUpdateEditedItemTotalTTC = (productId: string, newTotalTTC: number) => {
    if (!canChangeOrderPrice) return;
    setEditedOrderItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const safeTotalTTC = Math.max(0, newTotalTTC);
        const prodRef = products.find((p) => p.id === item.productId);
        const safeQty = Math.max(1, item.quantity);
        const unitPieceTTC = safeTotalTTC / safeQty;
        const grossLine = getOrderItemGrossLineTTC(item, prodRef);

        let discountPercent = 0;
        if (grossLine > 0 && safeTotalTTC < grossLine) {
          discountPercent = Number((((grossLine - safeTotalTTC) / grossLine) * 100).toFixed(2));
        }

        const unitPriceHT = Number((unitPieceTTC / (1 + item.vatRate / 100)).toFixed(3));
        const totalHT = Number((safeTotalTTC / (1 + item.vatRate / 100)).toFixed(3));
        const rawDiff = discountPercent > 0 ? Math.max(0, Number((grossLine - safeTotalTTC).toFixed(3))) : 0;
        const discountAmount = rawDiff > 0.005 ? rawDiff : 0;

        return {
          ...item,
          unitPriceHT,
          discountPercent,
          discountAmount,
          totalHT,
          totalTTC: safeTotalTTC,
        };
      })
    );
  };

  const handleUpdateEditedItemDiscount = (productId: string, discount: number) => {
    if (!canApplyOrderDiscount) return;
    setEditedOrderItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const safeDiscount = Math.max(0, Math.min(100, discount));
        const prodRef = findProductForOrderItem(products, item);
        const saleUnit = getItemSaleUnit(item, prodRef);
        const displayQty = saleUnit === 'CARTON' ? getItemDisplayQty(item, prodRef) : item.quantity;

        const baseCatalogDisplayTTC = getOrderItemCatalogDisplayTTC(item, prodRef);

        const unitDisplayTTC = Number((baseCatalogDisplayTTC * (1 - safeDiscount / 100)).toFixed(3));
        const totalTTC = Number((unitDisplayTTC * displayQty).toFixed(3));
        const totalHT = Number((totalTTC / (1 + item.vatRate / 100)).toFixed(3));
        const unitPriceHT = Number(((totalTTC / Math.max(1, item.quantity)) / (1 + item.vatRate / 100)).toFixed(3));
        const rawDiff = safeDiscount > 0 ? Math.max(0, Number((baseCatalogDisplayTTC * displayQty - totalTTC).toFixed(3))) : 0;
        const discountAmount = rawDiff > 0.005 ? rawDiff : 0;

        return {
          ...item,
          discountPercent: safeDiscount,
          discountAmount,
          unitPriceHT,
          totalHT,
          totalTTC,
        };
      })
    );
  };

  const handleUpdateEditedItemQty = (productId: string, newDisplayQty: number) => {
    if (newDisplayQty <= 0) {
      setEditStockError(null);
      handleRemoveEditedItem(productId);
      return;
    }
    const maxAllowed = getEditMaxAllowedQty(productId);
    const prodRef = products.find((p) => p.id === productId);
    const currentItem = editedOrderItems.find((i) => i.productId === productId);
    const saleUnit = currentItem ? getItemSaleUnit(currentItem, prodRef) : 'PIECE';
    const ppc = saleUnit === 'CARTON' ? getPiecesPerCarton(prodRef, currentItem) : 1;

    if (maxAllowed <= 0) {
      setEditStockError(`Stock épuisé pour "${prodRef?.name || 'Article'}". Stock négatif interdit.`);
      return;
    }

    let safeDisplayQty = Math.floor(newDisplayQty);
    if (saleUnit === 'CARTON') {
      const maxCartons = Math.floor(maxAllowed / ppc);
      if (maxCartons <= 0) {
        setEditStockError(
          `Stock insuffisant : "${prodRef?.name || 'Article'}" limité à ${maxAllowed} pcs (< 1 carton de ${ppc} pcs).`
        );
        return;
      }
      if (safeDisplayQty > maxCartons) {
        safeDisplayQty = maxCartons;
        setEditStockError(
          `Stock négatif interdit : "${prodRef?.name || 'Article'}" limité à ${maxCartons} carton(s) (${maxCartons * ppc} pcs).`
        );
      } else {
        setEditStockError(null);
      }
    } else if (safeDisplayQty > maxAllowed) {
      safeDisplayQty = maxAllowed;
      setEditStockError(
        `Stock négatif interdit : "${prodRef?.name || 'Article'}" limité à ${maxAllowed} ${prodRef?.unit || ''}.`
      );
    } else {
      setEditStockError(null);
    }

    const safePieces = saleUnit === 'CARTON' ? safeDisplayQty * ppc : safeDisplayQty;

    setEditedOrderItems((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const prevDisplayQty = saleUnit === 'CARTON' ? getItemDisplayQty(item, prodRef) : item.quantity;
        const currentUnitDisplayTTC = Number((item.totalTTC / Math.max(1, prevDisplayQty)).toFixed(3));
        const totalTTC = Number((currentUnitDisplayTTC * safeDisplayQty).toFixed(3));
        const totalHT = Number((totalTTC / (1 + item.vatRate / 100)).toFixed(3));
        const unitPriceHT = Number(((totalTTC / Math.max(1, safePieces)) / (1 + item.vatRate / 100)).toFixed(3));
        const hasLineDiscount = (item.discountPercent || 0) > 0 || (item.discountAmount || 0) > 0.005;
        const baseCatalogDisplayTTC = getOrderItemCatalogDisplayTTC(item, prodRef);
        const rawDiff = hasLineDiscount ? Math.max(0, Number((baseCatalogDisplayTTC * safeDisplayQty - totalTTC).toFixed(3))) : 0;
        const discountAmount = rawDiff > 0.005 ? rawDiff : 0;
        return {
          ...item,
          quantity: safePieces,
          packCount: saleUnit === 'CARTON' ? safeDisplayQty : undefined,
          unitPriceHT,
          totalHT,
          totalTTC,
          discountAmount,
        };
      })
    );
  };

  const handleRemoveEditedItem = (productId: string) => {
    setEditStockError(null);
    setEditedOrderItems((prev) => prev.filter((i) => i.productId !== productId));
  };

  const handleSaveEditedOrder = () => {
    if (!selectedOrder || !canEditOrder || editedOrderItems.length === 0) return;
    if (editStockViolations.length > 0) {
      setEditStockError('Stock insuffisant pour un ou plusieurs articles. Réduisez les quantités avant d’enregistrer.');
      return;
    }
    const clientObj = clients.find((c) => c.id === editedOrderClientId) || clients.find((c) => c.id === selectedOrder.clientId);
    const clientName = clientObj ? (clientObj.company ? `${clientObj.name} (${clientObj.company})` : clientObj.name) : selectedOrder.clientName;
    const clientPhone = clientObj?.phone || selectedOrder.clientPhone;

    const resolvedEditedDate =
      isSuperAdmin && editedOrderDate
        ? getLocalDateInputValue(selectedOrder.date) === editedOrderDate
          ? selectedOrder.date
          : resolveDateInputToIso(editedOrderDate)
        : selectedOrder.date;

    const updated: Order = {
      ...selectedOrder,
      date: resolvedEditedDate,
      clientId: editedOrderClientId || selectedOrder.clientId,
      clientName,
      clientPhone,
      items: editedOrderItems,
      totalBrutTTC: editedTotalBrutTTC,
      totalBrutHT: editedTotalBrutHT,
      discountAmount: editedTotalDiscount,
      globalDiscountAmount: editedOrderGlobalDiscount,
      notes: editedOrderNotes,
      totalHT: editedTotalHT,
      totalVAT: editedTotalVAT,
      totalTTC: editedTotalTTC,
    };

    const ok = updateOrder(updated);
    if (!ok) {
      setEditStockError('Stock insuffisant dans ce dépôt : modification refusée pour éviter un stock négatif.');
      return;
    }
    setSelectedOrder(updated);
    setIsEditingOrder(false);
    setEditStockError(null);
  };

  const handleSubmitOrder = () => {
    if (!canCreateOrder || cartItems.length === 0) return;

    // Strict stock validation before calling createOrder
    if (cartStockViolations.length > 0) {
      const firstBad = cartStockViolations[0];
      const prodRef = products.find((p) => p.id === firstBad.productId);
      const avail = prodRef ? getProductStockInDepot(prodRef, targetOrderDepotId) : 0;
      setOrderStockError(
        `Stock insuffisant pour "${firstBad.productName}" : disponible ${avail}, demandé ${firstBad.quantity}. Stock négatif interdit.`
      );
      return;
    }

    const client = clients.find((c) => c.id === selectedClientId) || clients[0];
    if (!client) return;

    const targetDepot = depots.find((d) => d.id === targetOrderDepotId) || activeDepot;

    const newOrder = createOrder({
      date: isSuperAdmin ? resolveDateInputToIso(orderDate) : undefined,
      clientId: client.id,
      clientName: client.company ? `${client.name} (${client.company})` : client.name,
      clientPhone: client.phone,
      items: cartItems,
      totalBrutTTC,
      totalBrutHT,
      discountAmount: totalDiscount,
      globalDiscountAmount: orderGlobalDiscount,
      totalHT,
      totalVAT,
      totalTTC,
      deductStock: true, // Déduction stricte et automatique du stock sur commande
      depotId: targetDepot.id,
      depotName: targetDepot.name,
      depotOrderPrefix: targetDepot.orderPrefix,
      notes: orderNotes,
    });

    if (!newOrder) {
      setOrderStockError('Validation refusée : stock disponible insuffisant dans ce dépôt (stock négatif interdit).');
      return;
    }

    setIsCatalogFullscreen(false);
    setIsCartOnlyView(false);
    setShowCartOptions(false);
    setIsCreatingOrder(false);
    setCartItems([]);
    setOrderNotes('');
    setOrderGlobalDiscount(0);
    setOrderStockError(null);
    setSelectedOrder(newOrder);
  };

  const handleConvertToInvoice = (order: Order) => {
    if (!canConvertOrder) return;
    const inv = convertOrderToInvoice(order.id);
    if (inv) {
      setSelectedOrder(null);
      setActiveTab('invoices');
    }
  };

  const getStatusBadge = (status: OrderStatus) => {
    switch (status) {
      case 'DRAFT':
        return <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">Brouillon</span>;
      case 'CONFIRMED':
        return <span className="text-[10px] px-2 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-800 flex items-center gap-1"><CheckCircle2 size={10} /> Validée</span>;
      case 'PREPARING':
        return <span className="text-[10px] px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800 flex items-center gap-1"><Clock size={10} /> En Préparation</span>;
      case 'DELIVERED':
        return <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 flex items-center gap-1"><Truck size={10} /> Livrée</span>;
      case 'INVOICED':
        return <span className="text-[10px] px-2 py-0.5 rounded bg-purple-950 text-purple-300 border border-purple-800 flex items-center gap-1"><FileCheck size={10} /> Facturée</span>;
      case 'CANCELLED':
        return <span className="text-[10px] px-2 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-800 flex items-center gap-1"><XCircle size={10} /> Annulée</span>;
      default:
        return null;
    }
  };

  return (
    <div
      className={
        isListExpanded
          ? 'fixed inset-0 z-40 flex flex-col min-h-0 bg-slate-950 text-slate-100'
          : 'flex-1 flex flex-col min-h-0 bg-slate-950 text-slate-100'
      }
    >
      {/* Expanded Full-Screen Header */}
      {isListExpanded && (
        <div className="flex items-center justify-between px-3 py-2 bg-slate-900 border-b border-amber-500/40 shrink-0 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center shrink-0">
              <ShoppingCart size={15} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black text-white uppercase tracking-wider truncate flex items-center gap-1.5">
                <span>Liste Agrandie des Commandes</span>
                <span className="px-1.5 py-0.2 rounded bg-amber-500 text-slate-950 font-mono text-[10px] font-black">
                  {filteredOrders.length}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {dateScope === 'TODAY'
                  ? 'Commandes du jour'
                  : dateScope === 'DATE'
                  ? `Le ${formatLocalDateInputLabel(selectedListDate)}`
                  : 'Historique complet'}{' '}
                · {!isSuperAdmin ? activeDepot.name : (config.companyName || 'Ste Zitouni Frères')}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setIsListExpanded(false);
              setShowFiltersPanel(true);
            }}
            className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 rounded-lg flex items-center gap-1.5 text-xs font-bold shrink-0 cursor-pointer transition-colors"
            title="Revenir à l'affichage normal"
          >
            <Minimize2 size={14} />
            <span>Réduire</span>
          </button>
        </div>
      )}

      {/* Top Action & Search Bar */}
      <div className="p-2 space-y-1.5 bg-slate-900 border-b border-slate-800 shrink-0">
        {/* Row 1: Search + always-visible display & expand arrows */}
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Recherche n° commande, client..."
              className="w-full bg-slate-950 text-slate-100 pl-8 pr-6 py-1.5 text-xs rounded-lg border border-slate-700 focus:outline-none focus:border-amber-400"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                title="Effacer la recherche"
              >
                <X size={13} />
              </button>
            )}
          </div>
          {canCreateOrder && (
            <button
              onClick={() => {
                setCartItems([]);
                setOrderNotes('');
                setProductSearch('');
                setSelectedCategory('ALL');
                setOrderStockError(null);
                setIsCatalogFullscreen(false);
                setIsCartOnlyView(false);
                setShowCartOptions(false);
                setIsCreatingOrder(true);
              }}
              className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg flex items-center gap-1 text-xs font-bold shrink-0 shadow-sm transition-colors cursor-pointer"
            >
              <Plus size={14} />
              <span className="hidden sm:inline">Créer Commande</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setListViewMode((prev) => (prev === 'cards' ? 'compact' : 'cards'))}
            className={`px-2 py-1.5 rounded-lg border flex items-center gap-1 text-xs font-bold shrink-0 transition-colors cursor-pointer ${
              listViewMode === 'compact'
                ? 'bg-sky-500/20 text-sky-300 border-sky-500/50'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
            }`}
            title={
              listViewMode === 'compact'
                ? 'Passer à la vue cartes détaillées'
                : 'Passer à la vue liste compacte (plus de commandes visibles)'
            }
          >
            {listViewMode === 'compact' ? <LayoutGrid size={14} /> : <List size={14} />}
            <span className="hidden md:inline">{listViewMode === 'compact' ? 'Cartes' : 'Liste'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowFiltersPanel((prev) => !prev)}
            className="px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg flex items-center gap-1 text-xs font-bold shrink-0 transition-colors cursor-pointer"
            title={showFiltersPanel ? 'Masquer les filtres pour agrandir la liste' : 'Afficher les filtres'}
          >
            {showFiltersPanel ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            <span className="hidden md:inline">{showFiltersPanel ? 'Masquer' : 'Filtres'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !isListExpanded;
              setIsListExpanded(next);
              setShowFiltersPanel(!next);
            }}
            className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1 text-xs font-extrabold shrink-0 transition-colors cursor-pointer shadow-sm ${
              isListExpanded
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/50'
            }`}
            title={isListExpanded ? 'Réduire la liste des commandes' : 'Agrandir la liste des commandes en plein écran'}
          >
            {isListExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span>{isListExpanded ? 'Réduire' : 'Agrandir'}</span>
          </button>
        </div>

        {showFiltersPanel ? (
          <>
            {/* Scope selector (Aujourd'hui par défaut vs Date choisie vs Tout l'historique) */}
            <div className="flex items-center justify-between gap-1.5 pt-0.5 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-xs shrink-0">
                  <button
                    onClick={() => setDateScope('TODAY')}
                    className={`px-2.5 py-1 rounded-md font-bold text-[11px] transition-all cursor-pointer ${
                      dateScope === 'TODAY'
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Aujourd&apos;hui ({todayOrders.length})
                  </button>
                  <button
                    onClick={() => setDateScope('DATE')}
                    className={`px-2.5 py-1 rounded-md font-bold text-[11px] transition-all flex items-center gap-1 cursor-pointer ${
                      dateScope === 'DATE'
                        ? 'bg-emerald-500 text-slate-950 shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Calendar size={11} />
                    <span>Date</span>
                  </button>
                  <button
                    onClick={() => setDateScope('ALL')}
                    className={`px-2.5 py-1 rounded-md font-bold text-[11px] transition-all cursor-pointer ${
                      dateScope === 'ALL'
                        ? 'bg-slate-700 text-white shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Toutes ({scopedOrders.length})
                  </button>
                </div>
                {dateScope === 'DATE' && (
                  <input
                    type="date"
                    value={selectedListDate}
                    max={todayStr}
                    onChange={(e) => {
                      if (e.target.value) setSelectedListDate(e.target.value);
                    }}
                    className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-mono text-emerald-300 focus:outline-none focus:border-amber-400"
                  />
                )}
              </div>
              <span className="text-[10px] text-slate-400 font-mono truncate">
                {dateScope === 'TODAY'
                  ? 'Commandes du jour'
                  : dateScope === 'DATE'
                  ? `Le ${formatLocalDateInputLabel(selectedListDate)}`
                  : 'Historique complet'}
              </span>
            </div>

            {/* Status filters */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-xs scrollbar-none">
              {['ALL', 'CONFIRMED', 'PREPARING', 'DELIVERED', 'INVOICED'].map((st) => (
                <button
                  key={st}
                  onClick={() => setFilterStatus(st)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                    filterStatus === st
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {st === 'ALL'
                    ? 'Tous statuts'
                    : st === 'CONFIRMED'
                    ? 'Validées'
                    : st === 'PREPARING'
                    ? 'En Préparation'
                    : st === 'DELIVERED'
                    ? 'Livrées'
                    : 'Facturées'}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="flex items-center justify-between gap-2 px-1 py-0.5 text-[10px] font-mono">
            <span className="text-slate-300 truncate">
              {dateScope === 'TODAY'
                ? 'Commandes du jour'
                : dateScope === 'DATE'
                ? `Le ${formatLocalDateInputLabel(selectedListDate)}`
                : 'Historique complet'}
              {filterStatus !== 'ALL' ? ` · ${filterStatus}` : ''}
            </span>
            <button
              type="button"
              onClick={() => setShowFiltersPanel(true)}
              className="flex items-center gap-1 text-amber-400 hover:text-amber-300 font-bold shrink-0 cursor-pointer"
              title="Afficher les filtres"
            >
              <span>{filteredOrders.length} cmd.</span>
              <ChevronDown size={13} />
            </button>
          </div>
        )}
      </div>

      {/* Orders List */}
      <div
        className={`flex-1 min-h-0 overflow-y-auto ${
          isListExpanded
            ? listViewMode === 'compact'
              ? 'p-2.5 sm:p-3 grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-1.5 content-start'
              : 'p-2.5 sm:p-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5 content-start'
            : listViewMode === 'compact'
            ? 'p-1.5 grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-1.5 content-start'
            : 'p-2 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2 content-start'
        }`}
      >
        {filteredOrders.length === 0 ? (
          <div className="col-span-full text-center py-10 px-4 bg-slate-900/60 rounded-xl border border-slate-800/80 m-2">
            <ShoppingCart size={36} className="mx-auto mb-2 opacity-30 text-slate-400" />
            <p className="text-sm font-semibold text-slate-200">
              {dateScope === 'TODAY'
                ? "Aucune commande enregistrée aujourd'hui."
                : "Aucune commande trouvée."}
            </p>
            {dateScope === 'TODAY' && scopedOrders.length > 0 ? (
              <div className="mt-2 text-xs text-slate-400">
                <p>L'historique complet ({scopedOrders.length} commandes antérieures) reste sauvegardé.</p>
                <div className="mt-3 flex justify-center gap-2">
                  <button
                    onClick={() => setDateScope('ALL')}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-semibold rounded-lg"
                  >
                    Consulter tout l'historique
                  </button>
                  {canCreateOrder && (
                    <button
                      onClick={() => {
                        setCartItems([]);
                        setOrderNotes('');
                        setProductSearch('');
                        setSelectedCategory('ALL');
                        setOrderStockError(null);
                        setIsCreatingOrder(true);
                      }}
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg"
                    >
                      + Nouvelle Commande
                    </button>
                  )}
                </div>
              </div>
            ) : canCreateOrder ? (
              <button
                onClick={() => {
                  setCartItems([]);
                  setOrderNotes('');
                  setProductSearch('');
                  setSelectedCategory('ALL');
                  setOrderStockError(null);
                  setIsCreatingOrder(true);
                }}
                className="mt-3 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg"
              >
                Créer la première commande
              </button>
            ) : null}
          </div>
        ) : (
          visibleOrders.map((ord) =>
            listViewMode === 'compact' ? (
              <div
                key={ord.id}
                onClick={() => {
                  setStatusError(null);
                  setSelectedOrder(ord);
                }}
                className="bg-slate-900 border border-slate-800 hover:border-amber-500/40 rounded-lg px-2.5 py-2 cursor-pointer transition-all flex items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono font-bold text-[11px] text-amber-400">
                      {ord.orderNumber}
                    </span>
                    {getStatusBadge(ord.status)}
                    <span className="text-xs font-bold text-white truncate">{ord.clientName}</span>
                  </div>
                  <div className="text-[10px] text-slate-400 truncate mt-0.5">
                    {formatDate(ord.date)} · {ord.items.length} art.{ord.depotName ? ` · ${ord.depotName}` : ''}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-extrabold text-white tabular-nums">
                    {formatCurrency(ord.totalTTC)}
                  </div>
                  <span className="text-[10px] text-amber-400/90 font-semibold">Détails →</span>
                </div>
              </div>
            ) : (
              <div
                key={ord.id}
                onClick={() => {
                  setStatusError(null);
                  setSelectedOrder(ord);
                }}
                className="bg-slate-900 border border-slate-800 hover:border-amber-500/40 rounded-xl p-3 cursor-pointer transition-all shadow-sm flex flex-col justify-between space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-xs text-amber-400">
                        {ord.orderNumber}
                      </span>
                      {getStatusBadge(ord.status)}
                      {ord.depotName && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-950 text-amber-300 font-mono border border-slate-800">
                          {ord.depotName}
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-bold text-white mt-1 truncate">
                      {ord.clientName}
                    </h4>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {formatDate(ord.date)} · Opérateur: {ord.operator}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-base font-extrabold text-white tabular-nums">
                      {formatCurrency(ord.totalTTC)}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {ord.items.length} {ord.items.length > 1 ? 'articles' : 'article'}
                    </div>
                  </div>
                </div>

                {/* Items preview strip */}
                <div className="pt-2 border-t border-slate-800/80 text-[11px] text-slate-400 truncate flex items-center justify-between">
                  <span className={isListExpanded ? 'whitespace-normal break-words' : 'truncate'}>
                    {ord.items.map((i) => `${formatOrderItemQtyLabel(i, true, findProductForOrderItem(products, i))} ${i.productName}`).join(', ')}
                  </span>
                  <span className="text-amber-400/90 shrink-0 ml-2 font-medium">Détails →</span>
                </div>
              </div>
            )
          )
        )}
        {filteredOrders.length > visibleOrders.length && (
          <div className="col-span-full pt-2 pb-1 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setDisplayLimit((prev) => prev + 120)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold rounded-xl border border-slate-700 cursor-pointer"
            >
              Afficher plus ({visibleOrders.length} / {filteredOrders.length})
            </button>
            <button
              type="button"
              onClick={() => setDisplayLimit(filteredOrders.length)}
              className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs font-semibold rounded-xl border border-slate-800 cursor-pointer"
            >
              Tout afficher
            </button>
          </div>
        )}
      </div>

      {/* CREATE ORDER MODAL */}
      {isCreatingOrder && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm ${
            isCartOnlyView ? 'p-0' : 'p-2'
          }`}
        >
          <div
            className={
              isCartOnlyView
                ? 'relative w-full h-[100dvh] max-h-[100dvh] bg-slate-900 overflow-hidden flex flex-col'
                : 'relative w-full max-w-xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[95vh]'
            }
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 bg-slate-800 border-b border-slate-700 shrink-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {isCartOnlyView ? (
                  <button
                    type="button"
                    onClick={() => setIsCatalogFullscreen(true)}
                    className="px-2 sm:px-2.5 py-1.5 bg-slate-900 hover:bg-slate-700 text-amber-300 border border-amber-500/40 rounded-lg flex items-center gap-1 text-xs font-bold shrink-0 cursor-pointer transition-colors"
                    title="Retourner à la liste des articles en plein écran"
                  >
                    <ArrowLeft size={14} />
                    <span>Articles</span>
                  </button>
                ) : (
                  <ShoppingCart size={17} className="text-amber-400 shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <h3 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider truncate">
                    {isCartOnlyView
                      ? `Panier (${cartItems.length} réf)`
                      : 'Nouveau Bon de Commande PDA'}
                  </h3>
                  {isCartOnlyView && (
                    <p className="text-[10px] text-slate-400 truncate">
                      {activeNewOrderClient?.company || activeNewOrderClient?.name || 'Client'} · {(depots.find((d) => d.id === targetOrderDepotId) || activeDepot)?.name}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {isCartOnlyView && (
                  <button
                    type="button"
                    onClick={() => setIsCartOnlyView(false)}
                    className="px-2 py-1 bg-slate-900 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    title="Modifier le client, le dépôt ou la date"
                  >
                    <User size={12} className="text-amber-400" />
                    <span className="hidden sm:inline">Client / Dépôt</span>
                  </button>
                )}
                <button
                  onClick={() => {
                    setIsCatalogFullscreen(false);
                    setIsCartOnlyView(false);
                    setShowCartOptions(false);
                    setIsCreatingOrder(false);
                  }}
                  className="text-slate-400 hover:text-white cursor-pointer p-1"
                  title="Fermer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
              {/* Client Selection (hidden in cart-only view) */}
              {!isCartOnlyView && (
              <>
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                    <User size={12} className="text-amber-400" />
                    <span>Client *</span>
                  </label>
                </div>
                {targetOrderDepotClientCats.length > 0 && (
                  <div className="px-2 py-1 rounded-lg bg-violet-950/50 border border-violet-500/40 text-[10px] text-violet-200 flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-violet-300">Catégories autorisées ({targetOrderDepot.name}) :</span>
                    {targetOrderDepotClientCats.map((cat) => (
                      <span key={cat} className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-100 font-bold">
                        {cat}
                      </span>
                    ))}
                  </div>
                )}
                {orderDepotClients.length === 0 ? (
                  <div className="p-2.5 bg-slate-900 border border-amber-500/30 rounded-lg text-xs">
                    <span className="text-slate-300 text-[11px]">
                      {clients.length === 0
                        ? 'Aucun client dans votre base. Ajoutez-le depuis le bouton Fiche Client en haut.'
                        : `Aucun client dans les catégories autorisées pour ${targetOrderDepot.name}`}
                    </span>
                  </div>
                ) : (
                  <ClientIconSelector
                    clients={orderDepotClients}
                    selectedClientId={selectedClientId || (orderDepotClients[0] ? orderDepotClients[0].id : '')}
                    onSelectClient={handleSelectNewOrderClient}
                  />
                )}
              </div>

              {/* Dépôt d'expédition & Date Bon de Commande */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                      <Warehouse size={12} className="text-amber-400" />
                      <span>Dépôt d'expédition</span>
                    </label>
                    <span className="text-[10px] font-mono text-amber-300 font-bold">
                      Préfixe: {(depots.find((d) => d.id === targetOrderDepotId) || activeDepot).orderPrefix}
                    </span>
                  </div>
                  {visibleDepots.length > 1 ? (
                    <select
                      value={targetOrderDepotId}
                      onChange={(e) => {
                        setSelectedOrderDepotId(e.target.value);
                        setOrderStockError(null);
                      }}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-amber-300 font-bold focus:outline-none focus:border-amber-400"
                    >
                      {visibleDepots.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.orderPrefix})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="flex items-center justify-between px-2.5 py-1.5 bg-emerald-950/60 border border-emerald-500/40 rounded-lg text-xs text-emerald-300 font-bold">
                      <span className="flex items-center gap-1.5">
                        <Lock size={12} />
                        {activeDepot.name}
                      </span>
                      <span className="font-mono text-[10px]">{activeDepot.orderPrefix}</span>
                    </div>
                  )}
                </div>

                {/* Date du Bon de Commande */}
                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                    <Calendar size={12} className="text-amber-400" />
                    <span>Date du Bon de Commande :</span>
                  </label>
                  {isSuperAdmin ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="date"
                        value={orderDate}
                        max={todayStr}
                        onChange={(e) => {
                          if (e.target.value) setOrderDate(e.target.value);
                        }}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-mono font-bold text-amber-300 focus:outline-none focus:border-amber-400"
                      />
                      {orderDate !== todayStr && (
                        <button
                          type="button"
                          onClick={() => setOrderDate(todayStr)}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-emerald-300 border border-slate-700 cursor-pointer"
                          title={`Revenir à aujourd'hui (${formatLocalDateInputLabel(todayStr)})`}
                        >
                          Aujourd&apos;hui
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-400 font-mono">
                      Aujourd&apos;hui ({formatLocalDateInputLabel(todayStr)})
                    </span>
                  )}
                </div>
              </div>
              </>
              )}

              {/* Full Catalog List (Tous les articles) + Laser Scan (hidden in cart-only view) */}
              {!isCartOnlyView && (
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                      <Package size={13} className="text-amber-400" />
                      <span>
                        Catalogue des articles ({filteredCatalogProducts.length}/{activeProducts.length})
                      </span>
                    </label>
                    {activeNewOrderPriceCategory && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/40 font-bold flex items-center gap-1">
                        <Tag size={10} />
                        Tarif: {activeNewOrderPriceCategory}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsCatalogFullscreen(true)}
                      className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer transition-colors"
                      title="Afficher le catalogue des articles en plein écran"
                    >
                      <Maximize2 size={12} />
                      <span>Plein écran</span>
                    </button>
                    {canUseScannerCamera && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenScanner((prod) => {
                            if (!isProductActive(prod)) {
                              setOrderStockError(
                                `L'article "${prod.name}" est désactivé dans sa fiche article.`
                              );
                              return;
                            }
                            if (!doesProductMatchDepotSuppliers(prod, targetOrderDepotObj)) {
                              setOrderStockError(
                                `L'article "${prod.name}" n'appartient pas aux fournisseurs associés au dépôt "${targetOrderDepotObj.name}".`
                              );
                              return;
                            }
                            handleAddToCart(prod, 1);
                          })
                        }
                        className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Scan size={13} />
                        <span>Scan Code-Barres</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Search filter */}
                <div className="relative">
                  <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Filtrer les articles (nom, code, code-barres)..."
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg pl-8 pr-8 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                  {productSearch && (
                    <button
                      type="button"
                      onClick={() => setProductSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                      title="Effacer le filtre"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {/* Category Filter Tabs */}
                {productCategories.length > 2 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
                    {productCategories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-2 py-1 rounded-md text-[10px] font-semibold whitespace-nowrap transition-colors shrink-0 ${
                          selectedCategory === cat
                            ? 'bg-amber-500 text-slate-950 font-bold'
                            : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
                        }`}
                      >
                        {cat === 'ALL' ? `Tous (${activeProducts.length})` : cat}
                      </button>
                    ))}
                  </div>
                )}

                {/* Stock Control Error Banner */}
                {(orderStockError || cartStockViolations.length > 0) && (
                  <div className="p-2.5 bg-rose-950/80 border border-rose-500/60 rounded-xl text-rose-200 text-xs flex items-center gap-2 font-semibold">
                    <AlertTriangle size={16} className="text-rose-400 shrink-0" />
                    <span>
                      {orderStockError ||
                        `Stock insuffisant dans ce dépôt pour ${cartStockViolations.length} article(s). Le stock négatif n'est pas permis.`}
                    </span>
                  </div>
                )}

                {/* Catalogue des articles en forme d'icônes */}
                <ProductIconGrid
                  products={filteredCatalogProducts}
                  cartItems={cartItems}
                  priceCategory={activeNewOrderPriceCategory}
                  getAvailableStock={(p) => getProductStockInDepot(p, targetOrderDepotId)}
                  onAddProduct={handleAddToCart}
                  onUpdateQty={handleUpdateItemQty}
                  emptyMessage="Aucun article trouvé pour ce filtre."
                  maxHeightClass="max-h-72"
                  inCartSuffix="ajouté"
                />
              </div>
              )}

              {/* Stock error banner when in cart-only view */}
              {isCartOnlyView && (orderStockError || cartStockViolations.length > 0) && (
                <div className="p-2.5 bg-rose-950/80 border border-rose-500/60 rounded-xl text-rose-200 text-xs flex items-center gap-2 font-semibold">
                  <AlertTriangle size={15} className="text-rose-400 shrink-0" />
                  <span>
                    {orderStockError ||
                      `Stock insuffisant dans ce dépôt pour ${cartStockViolations.length} article(s). Le stock négatif n'est pas permis.`}
                  </span>
                </div>
              )}

              {/* Cart Items List */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-300 flex items-center justify-between gap-2">
                  <span>Lignes de commande ({cartItems.length} réf)</span>
                  <div className="flex items-center gap-2">
                    {isCartOnlyView && (
                      <button
                        type="button"
                        onClick={() => setIsCatalogFullscreen(true)}
                        className="text-[11px] text-amber-400 hover:text-amber-300 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Plus size={12} />
                        <span>Ajouter article</span>
                      </button>
                    )}
                    {cartItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCartItems([]);
                          setOrderStockError(null);
                        }}
                        className="text-[10px] text-rose-400 hover:underline cursor-pointer"
                      >
                        Vider panier
                      </button>
                    )}
                  </div>
                </div>

                {cartItems.length === 0 ? (
                  <div className="p-6 bg-slate-950/60 rounded-xl border border-dashed border-slate-800 text-center text-slate-400 text-xs space-y-2">
                    <p>Panier vide. Ajoutez des articles pour créer la commande.</p>
                    {isCartOnlyView && (
                      <button
                        type="button"
                        onClick={() => setIsCatalogFullscreen(true)}
                        className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus size={13} />
                        <span>Choisir des articles</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className={`space-y-1.5 ${isCartOnlyView ? '' : 'max-h-60 overflow-y-auto pr-1'}`}>
                    {cartItems.map((item) => {
                      const prodRef = findProductForOrderItem(products, item);
                      const availInDepot = prodRef ? getProductStockInDepot(prodRef, targetOrderDepotId) : 0;
                      const isStockShortage = !prodRef || availInDepot <= 0 || availInDepot < item.quantity;
                      const canColisage = hasProductColisage(prodRef) || (item.piecesPerCarton || 0) > 1;
                      const ppc = canColisage ? getPiecesPerCarton(prodRef, item) : 1;
                      const saleUnit = getItemSaleUnit(item, prodRef);
                      const displayQty = getItemDisplayQty(item, prodRef);
                      const maxCartons = canColisage ? Math.floor(availInDepot / ppc) : availInDepot;
                      const maxDisplayQty = saleUnit === 'CARTON' ? maxCartons : availInDepot;
                      const unitDisplayTTC = Number((item.totalTTC / Math.max(1, displayQty)).toFixed(3));

                      return (
                        <div
                          key={item.productId}
                          className={`p-2.5 bg-slate-950 rounded-xl border text-xs space-y-1.5 ${
                            isStockShortage ? 'border-rose-500/70' : 'border-slate-800'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <div className="font-semibold text-white truncate">
                                  {item.productName}
                                </div>
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono">
                                Réf: {item.productCode} · PU: {formatCurrency(item.unitPriceHT)} HT ·{' '}
                                <span className={availInDepot <= 0 ? 'text-rose-400 font-bold' : 'text-emerald-400 font-bold'}>
                                  Dispo: {getStockDisplayParts(availInDepot, prodRef).inlineText}
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(item.productId)}
                              className="text-slate-500 hover:text-rose-400 p-1"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>

                          {/* Choix Pièce / Carton */}
                          {canColisage && (
                            <div className="flex items-center justify-between gap-2 bg-slate-900/90 px-2 py-1 rounded-lg border border-slate-800">
                              <span className="text-[10px] text-sky-300 font-semibold">
                                Unité de vente :
                              </span>
                              <div className="flex bg-slate-950 p-0.5 rounded-md border border-slate-700">
                                <button
                                  type="button"
                                  onClick={() => handleChangeItemSaleUnit(item.productId, 'PIECE')}
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                                    saleUnit === 'PIECE'
                                      ? 'bg-amber-500 text-slate-950'
                                      : 'text-slate-400 hover:text-white'
                                  }`}
                                >
                                  Pièce
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleChangeItemSaleUnit(item.productId, 'CARTON')}
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                                    saleUnit === 'CARTON'
                                      ? 'bg-sky-500 text-slate-950'
                                      : 'text-slate-400 hover:text-white'
                                  }`}
                                >
                                  Carton
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Error if stock insufficient (negative stock forbidden) */}
                          {isStockShortage && (
                            <div className="flex items-center gap-1 text-[10px] text-rose-300 bg-rose-950/70 p-1.5 rounded border border-rose-700 font-semibold">
                              <AlertTriangle size={12} className="text-rose-400 shrink-0" />
                              <span>
                                Stock négatif interdit : disponible {availInDepot} dans ce dépôt (demandé {item.quantity}).
                              </span>
                            </div>
                          )}

                          {/* Quantity & P.U. TTC & Discount & Line Total row */}
                          <div className="flex items-center justify-between pt-1 border-t border-slate-800/80 gap-2 flex-wrap">
                            {/* Quantity selector */}
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-slate-400">
                                {saleUnit === 'CARTON' ? 'Cartons:' : 'Qté (pcs):'}
                              </span>
                              <div className="flex items-center border border-slate-700 rounded-lg overflow-hidden bg-slate-900">
                                <button
                                  type="button"
                                  onClick={() => handleUpdateItemQty(item.productId, displayQty - 1)}
                                  className="w-6 h-6 flex items-center justify-center text-slate-300 hover:bg-slate-800 font-bold"
                                >
                                  -
                                </button>
                                <input
                                  type="number"
                                  min={1}
                                  max={Math.max(1, maxDisplayQty)}
                                  value={displayQty}
                                  onChange={(e) => {
                                    const val = parseInt(e.target.value, 10);
                                    if (!Number.isNaN(val)) {
                                      handleUpdateItemQty(item.productId, val);
                                    }
                                  }}
                                  className="w-10 bg-transparent text-center font-mono font-bold text-white text-xs focus:outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={displayQty >= maxDisplayQty}
                                  onClick={() => handleUpdateItemQty(item.productId, displayQty + 1)}
                                  className="w-6 h-6 flex items-center justify-center text-slate-300 hover:bg-slate-800 font-bold disabled:opacity-30 disabled:cursor-not-allowed"
                                >
                                  +
                                </button>
                              </div>
                            </div>

                            {/* P.U. TTC Editable */}
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-slate-400 flex items-center gap-0.5">
                                {!canChangeOrderPrice && <Lock size={9} className="text-rose-400" />}
                                {saleUnit === 'CARTON' ? 'P.U. Ctn TTC:' : 'P.U. TTC:'}
                              </span>
                              <input
                                type="number"
                                step="0.001"
                                min={0}
                                value={unitDisplayTTC}
                                disabled={!canChangeOrderPrice}
                                readOnly={!canChangeOrderPrice}
                                title={!canChangeOrderPrice ? 'Modification du prix bloquée par vos autorisations' : undefined}
                                onChange={(e) =>
                                  handleUpdateItemUnitPriceTTC(item.productId, parseFloat(e.target.value) || 0)
                                }
                                className={`w-16 rounded px-1 py-0.5 text-center text-xs font-mono font-bold focus:outline-none ${
                                  canChangeOrderPrice
                                    ? 'bg-slate-900 border border-amber-500/60 text-white'
                                    : 'bg-slate-900/50 border border-slate-800 text-slate-400 cursor-not-allowed'
                                }`}
                              />
                            </div>

                            {/* Discount selector (Auto/manual) */}
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-slate-400 flex items-center gap-0.5">
                                {!canApplyOrderDiscount && <Lock size={9} className="text-rose-400" />}
                                Remise:
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step="0.1"
                                value={item.discountPercent}
                                disabled={!canApplyOrderDiscount}
                                readOnly={!canApplyOrderDiscount}
                                title={!canApplyOrderDiscount ? 'Remise bloquée par vos autorisations' : undefined}
                                onChange={(e) =>
                                  handleUpdateDiscount(item.productId, parseFloat(e.target.value) || 0)
                                }
                                className={`w-12 rounded px-1 py-0.5 text-center text-xs font-mono ${
                                  !canApplyOrderDiscount
                                    ? 'bg-slate-900/50 border border-slate-800 text-slate-500 cursor-not-allowed'
                                    : item.discountPercent > 0
                                    ? 'bg-slate-900 border border-emerald-600 text-emerald-300 font-bold'
                                    : 'bg-slate-900 border border-slate-700 text-slate-300'
                                }`}
                              />
                              <span className="text-[10px] text-slate-400">%</span>
                            </div>

                            {/* Line Total */}
                            <div className="text-right ml-auto">
                              <div className="font-bold font-mono text-amber-300 text-xs">
                                {formatCurrency(item.totalTTC)}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Notes, Stock info & Financial Summary (hidden by default in cart-only view to show strictly order lines) */}
              {(!isCartOnlyView || showCartOptions) && (
                <>
                  {/* Order Notes */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                      Instructions de livraison / Remarques
                    </label>
                    <input
                      type="text"
                      value={orderNotes}
                      onChange={(e) => setOrderNotes(e.target.value)}
                      placeholder="Ex: Retrait magasin 16h, Livraison quai B..."
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  {/* Contrôle & Déduction Automatique du Stock */}
                  {!isCartOnlyView && (
                    <div className="p-3 bg-emerald-950/30 rounded-xl border border-emerald-700/50 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                          <ShieldCheck size={15} className="text-emerald-400 shrink-0" />
                          <span>Contrôle de stock strict actif</span>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300">
                          Déstockage automatique
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-tight">
                        Le stock négatif est interdit. Les quantités commandées sont immédiatement déduites du dépôt lors de la validation.
                      </p>
                    </div>
                  )}

                  {/* Order Financial Summary Box */}
                  <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-xs space-y-2">
                    {/* Remise Globale Input */}
                    <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                      <span className="text-slate-300 flex items-center gap-1 font-semibold">
                        {!canApplyOrderDiscount ? (
                          <Lock size={12} className="text-rose-400" />
                        ) : (
                          <Tag size={13} className="text-emerald-400" />
                        )}
                        <span>Remise commerciale globale (DT) :</span>
                      </span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          step="0.050"
                          min={0}
                          value={orderGlobalDiscount || ''}
                          disabled={!canApplyOrderDiscount}
                          readOnly={!canApplyOrderDiscount}
                          placeholder="0.000"
                          title={!canApplyOrderDiscount ? 'Remise bloquée par vos autorisations' : undefined}
                          onChange={(e) => {
                            if (!canApplyOrderDiscount) return;
                            setOrderGlobalDiscount(Math.max(0, parseFloat(e.target.value) || 0));
                          }}
                          className={`w-24 rounded px-2 py-1 text-right text-xs font-mono font-bold focus:outline-none ${
                            canApplyOrderDiscount
                              ? 'bg-slate-900 border border-emerald-500/50 text-emerald-400 focus:border-emerald-400'
                              : 'bg-slate-900/50 border border-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        />
                        <span className="text-[10px] text-slate-400 font-mono">DT</span>
                      </div>
                    </div>

                    <div className="flex justify-between text-slate-400">
                      <span>Total Brut TTC :</span>
                      <span className="font-mono text-slate-300">{formatCurrency(totalBrutTTC)}</span>
                    </div>

                    {totalDiscount > 0 ? (
                      <div className="flex justify-between text-emerald-400 font-bold bg-emerald-950/40 px-2 py-1 rounded border border-emerald-800/60">
                        <span className="flex items-center gap-1">
                          <Percent size={12} />
                          <span>Total Remise Déduite :</span>
                        </span>
                        <span className="font-mono text-emerald-300">- {formatCurrency(totalDiscount)}</span>
                      </div>
                    ) : (
                      <div className="flex justify-between text-slate-500 text-[11px]">
                        <span>Remise déduite :</span>
                        <span className="font-mono">0.000 DT</span>
                      </div>
                    )}

                    <div className="flex justify-between text-slate-400 pt-1 border-t border-slate-800/80">
                      <span>Total Net HT :</span>
                      <span className="font-mono text-slate-200">{formatCurrency(totalHT)}</span>
                    </div>
                    <div className="flex justify-between text-slate-400">
                      <span>TVA estimée ({config.taxRateDefault}%) :</span>
                      <span className="font-mono text-slate-200">{formatCurrency(totalVAT)}</span>
                    </div>
                    <div className="flex justify-between text-white font-bold text-sm pt-2 border-t border-slate-800">
                      <span className="text-amber-300">Net TTC à Payer :</span>
                      <span className="font-mono text-amber-400 text-base">{formatCurrency(totalTTC)}</span>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="px-3 sm:px-4 py-2.5 bg-slate-800 border-t border-slate-700 flex items-center justify-between gap-2 shrink-0 flex-wrap">
              {isCartOnlyView ? (
                <div className="flex items-center gap-2 min-w-0">
                  <div className="leading-tight">
                    <div className="text-[10px] text-slate-400 font-mono">
                      HT: {formatCurrency(totalHT)}
                      {totalDiscount > 0 && (
                        <span className="text-emerald-400 ml-1.5">-{formatCurrency(totalDiscount)}</span>
                      )}
                    </div>
                    <div className="text-sm sm:text-base font-black font-mono text-amber-400">
                      {formatCurrency(totalTTC)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCartOptions((v) => !v)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer shrink-0 ${
                      showCartOptions || orderGlobalDiscount > 0 || orderNotes
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white'
                    }`}
                    title="Afficher/masquer la remise globale et les remarques"
                  >
                    {showCartOptions ? 'Masquer options' : 'Remise / Notes'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setIsCatalogFullscreen(false);
                    setIsCartOnlyView(false);
                    setShowCartOptions(false);
                    setIsCreatingOrder(false);
                  }}
                  className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-slate-300 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Annuler
                </button>
              )}
              <div className="flex items-center gap-1.5 ml-auto shrink-0">
                {isCartOnlyView && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsCatalogFullscreen(false);
                      setIsCartOnlyView(false);
                      setShowCartOptions(false);
                      setIsCreatingOrder(false);
                    }}
                    className="px-3 py-2 bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Annuler
                  </button>
                )}
                <button
                  type="button"
                  disabled={cartItems.length === 0 || cartStockViolations.length > 0}
                  onClick={handleSubmitOrder}
                  className="px-4 sm:px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg transition-colors disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1.5 shadow-md shadow-amber-500/20 cursor-pointer"
                >
                  <CheckCircle2 size={15} />
                  <span>{isCartOnlyView ? 'Valider Commande' : 'Valider et Sortir du Stock'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FULLSCREEN PRODUCT CATALOG OVERLAY (Auto-opens after client selection) */}
      {isCreatingOrder && isCatalogFullscreen && (() => {
        const fsDepot = depots.find((d) => d.id === targetOrderDepotId) || activeDepot;
        const fsTotalPieces = cartItems.reduce((sum, it) => sum + (it.quantity || 0), 0);
        const fsOverlay = (
          <div className="fixed inset-0 z-[65] w-full h-[100dvh] max-h-[100dvh] bg-slate-950 flex flex-col overflow-hidden">
            {/* Compact Header */}
            <div className="flex items-center justify-between gap-2 px-2.5 sm:px-4 py-2 bg-gradient-to-r from-slate-900 to-slate-800 border-b border-slate-700 shrink-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsCatalogFullscreen(false);
                    setShowCartOptions(false);
                    setIsCartOnlyView(true);
                  }}
                  className="px-2 sm:px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 rounded-lg flex items-center gap-1 text-xs font-bold shrink-0 cursor-pointer transition-colors"
                  title="Ouvrir le panier (lignes de commande uniquement)"
                >
                  <ArrowLeft size={14} />
                  <span>Panier</span>
                </button>
                <div className="min-w-0 flex-1">
                  <div className="text-xs sm:text-sm font-black text-white truncate flex items-center gap-1.5">
                    <span className="truncate">
                      {activeNewOrderClient?.company || activeNewOrderClient?.name || 'Sélection articles'}
                    </span>
                    {activeNewOrderPriceCategory && (
                      <span className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-300 text-[9px] font-black shrink-0">
                        <Tag size={9} />
                        {activeNewOrderPriceCategory}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate flex items-center gap-1.5">
                    <span>{fsDepot?.name}</span>
                    <span>·</span>
                    <span>{filteredCatalogProducts.length}/{activeProducts.length} articles</span>
                    {activeNewOrderPriceCategory && (
                      <span className="sm:hidden text-sky-300 font-bold">· {activeNewOrderPriceCategory}</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {canUseScannerCamera && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenScanner((prod) => {
                        if (!isProductActive(prod)) {
                          setOrderStockError(
                            `L'article "${prod.name}" est désactivé dans sa fiche article.`
                          );
                          return;
                        }
                        if (!doesProductMatchDepotSuppliers(prod, targetOrderDepotObj)) {
                          setOrderStockError(
                            `L'article "${prod.name}" n'appartient pas aux fournisseurs associés au dépôt "${targetOrderDepotObj.name}".`
                          );
                          return;
                        }
                        handleAddToCart(prod, 1);
                      })
                    }
                    className="p-1.5 sm:px-2.5 sm:py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer shadow-sm"
                    title="Scanner un code-barres"
                  >
                    <Scan size={14} />
                    <span className="hidden sm:inline">Scanner</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setIsCatalogFullscreen(false);
                    setShowCartOptions(false);
                    setIsCartOnlyView(true);
                  }}
                  className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-700 cursor-pointer"
                  title="Ouvrir le panier (lignes de commande uniquement)"
                >
                  <Minimize2 size={15} />
                </button>
              </div>
            </div>

            {/* Search & Categories Strip */}
            <div className="px-2.5 sm:px-4 py-2 bg-slate-900 border-b border-slate-800 space-y-2 shrink-0">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Rechercher un article (nom, code, code-barres)..."
                  className="w-full bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-xl pl-9 pr-9 py-2 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none"
                />
                {productSearch && (
                  <button
                    type="button"
                    onClick={() => setProductSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    title="Effacer la recherche"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              {productCategories.length > 2 && (
                <div className="flex items-center gap-1.5 overflow-x-auto flex-nowrap whitespace-nowrap pb-0.5 scrollbar-none">
                  {productCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                        selectedCategory === cat
                          ? 'bg-amber-500 text-slate-950 shadow-sm'
                          : 'bg-slate-950 text-slate-300 border border-slate-800 hover:text-white'
                      }`}
                    >
                      {cat === 'ALL' ? `Tous (${activeProducts.length})` : cat}
                    </button>
                  ))}
                </div>
              )}

              {(orderStockError || cartStockViolations.length > 0) && (
                <div className="p-2 bg-rose-950/80 border border-rose-500/60 rounded-xl text-rose-200 text-xs flex items-center gap-2 font-semibold">
                  <AlertTriangle size={15} className="text-rose-400 shrink-0" />
                  <span className="truncate">
                    {orderStockError ||
                      `Stock insuffisant dans ce dépôt pour ${cartStockViolations.length} article(s).`}
                  </span>
                </div>
              )}
            </div>

            {/* Fullscreen Scrollable Articles Grid */}
            <div className="flex-1 min-h-0 overflow-y-auto px-2.5 sm:px-4 pb-3">
              <ProductIconGrid
                products={filteredCatalogProducts}
                cartItems={cartItems}
                priceCategory={activeNewOrderPriceCategory}
                getAvailableStock={(p) => getProductStockInDepot(p, targetOrderDepotId)}
                onAddProduct={handleAddToCart}
                onUpdateQty={handleUpdateItemQty}
                emptyMessage="Aucun article trouvé pour ce filtre."
                maxHeightClass="max-h-none"
                gridColsClass="grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 content-start"
                inCartSuffix="ajouté"
              />
            </div>

            {/* Sticky Bottom Bar */}
            <div className="px-3 sm:px-4 py-2 bg-slate-900 border-t border-slate-700 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className="text-[10px] text-slate-400 font-semibold truncate">
                  {cartItems.length} réf · {fsTotalPieces} pcs
                </div>
                <div className="text-sm sm:text-base font-black font-mono text-amber-400 leading-tight">
                  {formatCurrency(totalTTC)}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsCatalogFullscreen(false);
                    setShowCartOptions(false);
                    setIsCartOnlyView(true);
                  }}
                  className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded-xl border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <ShoppingCart size={14} className="text-amber-400" />
                  <span>Voir Panier ({cartItems.length})</span>
                </button>
                <button
                  type="button"
                  disabled={cartItems.length === 0 || cartStockViolations.length > 0}
                  onClick={handleSubmitOrder}
                  className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black rounded-xl transition-colors disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1 shadow-md cursor-pointer"
                >
                  <CheckCircle2 size={14} />
                  <span className="hidden sm:inline">Valider Commande</span>
                  <span className="sm:hidden">Valider</span>
                </button>
              </div>
            </div>
          </div>
        );
        return typeof document !== 'undefined' ? createPortal(fsOverlay, document.body) : fsOverlay;
      })()}

      {/* ORDER DETAILS & MODIFICATION MODAL */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 bg-black/85 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[95vh]">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 bg-slate-800 border-b border-slate-700">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-amber-400">
                  {selectedOrder.orderNumber}
                </span>
                {getStatusBadge(selectedOrder.status)}
                {isEditingOrder && (
                  <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-400 border border-amber-500/40 font-bold animate-pulse">
                    Mode Modification
                  </span>
                )}
              </div>
              <button
                onClick={() => {
                  setSelectedOrder(null);
                  setIsEditingOrder(false);
                }}
                className="text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            {/* Content: View Mode vs Edit Mode */}
            {!isEditingOrder ? (
              /* VIEW MODE */
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {/* Client header card */}
                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex justify-between items-start gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-white">
                        {selectedOrder.clientName}
                      </h3>
                    </div>
                    <div className="text-xs text-slate-400">
                      {formatDate(selectedOrder.date)} · Opérateur: {selectedOrder.operator}
                    </div>
                    {selectedOrder.clientPhone && (
                      <div className="text-xs text-slate-300 font-mono flex items-center gap-1">
                        <Phone size={11} className="text-amber-400" />
                        <span>Tél: {selectedOrder.clientPhone}</span>
                      </div>
                    )}
                    {(() => {
                      const clObj = clients.find((c) => c.id === selectedOrder.clientId);
                      return (
                        <>
                          {clObj?.matriculeFiscal && (
                            <div className="text-[11px] text-amber-300 font-mono font-semibold">
                              MF : {clObj.matriculeFiscal}
                            </div>
                          )}
                          {clObj?.priceCategory && (
                            <div className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/40 font-bold mt-0.5">
                              <Tag size={10} />
                              <span>Catégorie Tarif : {clObj.priceCategory}</span>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                  <div className="text-right shrink-0">
                    {(() => {
                      const effOrderDisc = getEffectiveDocumentDiscount(selectedOrder);
                      return effOrderDisc > 0.005 ? (
                        <>
                          <div className="text-[11px] text-slate-400 line-through">
                            Brut: {formatCurrency(selectedOrder.totalBrutTTC || (selectedOrder.totalTTC + effOrderDisc))}
                          </div>
                          <div className="text-[11px] font-bold text-emerald-400">
                            Remise: -{formatCurrency(effOrderDisc)}
                          </div>
                        </>
                      ) : null;
                    })()}
                    <div className="text-lg font-black text-amber-400 font-mono">
                      {formatCurrency(selectedOrder.totalTTC)}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Dont TVA: {formatCurrency(selectedOrder.totalVAT)}
                    </div>
                  </div>
                </div>

                {selectedOrder.notes && (
                  <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800 text-xs text-slate-300">
                    <strong>Notes:</strong> {selectedOrder.notes}
                  </div>
                )}

                {/* Status Selector */}
                {(canChangeOrderStatus || canCancelOrder) && (
                  <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800">
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                      Changer le statut de la commande :
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {(['CONFIRMED', 'PREPARING', 'DELIVERED', 'CANCELLED'] as OrderStatus[])
                        .filter((st) => {
                          if (st === 'CANCELLED') {
                            return canCancelOrder || selectedOrder.status === 'CANCELLED';
                          }
                          return canChangeOrderStatus;
                        })
                        .map((st) => {
                          const isCancelledToggleLocked =
                            (st === 'CANCELLED' && !canCancelOrder) ||
                            (selectedOrder.status === 'CANCELLED' && st !== 'CANCELLED' && !canCancelOrder);
                          return (
                            <button
                              key={st}
                              disabled={isCancelledToggleLocked}
                              onClick={() => {
                                if (isCancelledToggleLocked) return;
                                const ok = updateOrderStatus(selectedOrder.id, st);
                                if (!ok) {
                                  setStatusError('Stock insuffisant pour réactiver cette commande annulée (stock négatif interdit).');
                                  return;
                                }
                                setStatusError(null);
                                setSelectedOrder({ ...selectedOrder, status: st });
                              }}
                              className={`px-2.5 py-1 text-xs rounded-lg font-medium transition-colors ${
                                selectedOrder.status === st
                                  ? st === 'CANCELLED'
                                    ? 'bg-rose-600 text-white font-bold'
                                    : 'bg-amber-500 text-slate-950 font-bold'
                                  : isCancelledToggleLocked
                                  ? 'bg-slate-900 text-slate-500 border border-slate-800 cursor-not-allowed opacity-60'
                                  : st === 'CANCELLED'
                                  ? 'bg-rose-950/70 text-rose-300 border border-rose-800/60 hover:bg-rose-900/70 cursor-pointer'
                                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer'
                              }`}
                            >
                              {st === 'CONFIRMED'
                                ? 'Validée'
                                : st === 'PREPARING'
                                ? 'En Préparation'
                                : st === 'DELIVERED'
                                ? 'Livrée'
                                : 'Annulée'}
                            </button>
                          );
                        })}
                    </div>
                    {statusError && (
                      <div className="mt-2 p-2 bg-rose-950/70 border border-rose-700 rounded-lg text-[11px] text-rose-300 font-semibold">
                        {statusError}
                      </div>
                    )}
                  </div>
                )}

                {/* Items Table */}
                <div>
                  <div className="text-xs font-bold text-slate-300 mb-2 flex items-center justify-between">
                    <span>Détail des Articles ({selectedOrder.items.length})</span>
                    {canEditOrder && selectedOrder.status !== 'INVOICED' && selectedOrder.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        onClick={handleStartEditOrder}
                        className="text-[11px] text-amber-400 hover:underline font-semibold flex items-center gap-1"
                      >
                        <Edit3 size={11} />
                        <span>Modifier ces articles</span>
                      </button>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {selectedOrder.items.map((item, idx) => {
                      const prodRef = findProductForOrderItem(products, item);
                      const displayQty = getItemDisplayQty(item, prodRef);
                      const unitDisplayTTC = item.totalTTC / Math.max(1, displayQty);
                      const isCarton = getItemSaleUnit(item, prodRef) === 'CARTON';
                      return (
                        <div
                          key={idx}
                          className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-between text-xs"
                        >
                          <div>
                            <div className="font-semibold text-white">{item.productName}</div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              {formatOrderItemQtyLabel(item, false, prodRef)} × {formatCurrency(unitDisplayTTC)} TTC{isCarton ? '/ctn' : ''}
                              {item.discountPercent > 0 && (
                                <span className="text-emerald-400 font-bold"> (Remise -{item.discountPercent}%)</span>
                              )}
                              {(item.discountAmount || 0) > 0.005 && (
                                <span className="text-emerald-400 text-[9px] block">
                                  Économie: -{formatCurrency(item.discountAmount || 0)}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="text-right font-mono font-bold text-slate-200">
                            {formatCurrency(item.totalTTC)} <span className="text-[9px] font-normal text-slate-400">TTC</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Financial Summary Card */}
                {(() => {
                  const docTax = getResolvedDocumentTaxBreakdown(
                    selectedOrder,
                    config.taxRateDefault || 19,
                    products
                  );
                  const remise = getEffectiveDocumentDiscount(selectedOrder);
                  const brutTTC = remise > 0.005 ? (selectedOrder.totalBrutTTC || selectedOrder.totalTTC + remise) : selectedOrder.totalTTC;
                  return (
                    <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-xs space-y-1.5">
                      <div className="flex justify-between text-slate-400">
                        <span>Total Brut TTC :</span>
                        <span className="font-mono text-slate-300">{formatCurrency(brutTTC)}</span>
                      </div>
                      {remise > 0.005 ? (
                        <div className="flex justify-between text-emerald-400 font-bold bg-emerald-950/40 px-2 py-1 rounded border border-emerald-800/60">
                          <span className="flex items-center gap-1">
                            <Percent size={12} />
                            <span>Total Remise Déduite :</span>
                          </span>
                          <span className="font-mono text-emerald-300">- {formatCurrency(remise)}</span>
                        </div>
                      ) : (
                        <div className="flex justify-between text-slate-500 text-[11px]">
                          <span>Remise déduite :</span>
                          <span className="font-mono">0.000 DT</span>
                        </div>
                      )}
                      <div className="flex justify-between text-slate-400 pt-1 border-t border-slate-800/80">
                        <span>Total Net HT :</span>
                        <span className="font-mono text-slate-200">{formatCurrency(docTax.totalHT)}</span>
                      </div>
                      <div className="flex justify-between text-slate-400">
                        <span>{docTax.vatLabel} :</span>
                        <span className="font-mono text-slate-200">{formatCurrency(docTax.totalVAT)}</span>
                      </div>
                      <div className="flex justify-between text-white font-bold text-sm pt-2 border-t border-slate-800">
                        <span className="text-amber-300">Net TTC à Payer :</span>
                        <span className="font-mono text-amber-400 text-base">{formatCurrency(selectedOrder.totalTTC)}</span>
                      </div>
                    </div>
                  );
                })()}

                {/* Barcode display for order slip */}
                <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 flex flex-col items-center">
                  <BarcodeDisplay code={selectedOrder.orderNumber} height={36} showText={true} />
                </div>
              </div>
            ) : (
              /* EDIT MODE */
              <div className="flex-1 overflow-y-auto p-3 space-y-3">
                {/* Warning / info banner */}
                <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-300 text-xs flex items-center gap-2">
                  <AlertTriangle size={16} className="text-amber-400 shrink-0" />
                  <span>
                    Vous modifiez la commande. Les prix unitaires TTC, remises et quantités sont ajustables et les stocks seront mis à jour automatiquement.
                  </span>
                </div>

                {/* Client selector in edit mode */}
                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                      <User size={12} className="text-amber-400" />
                      <span>Client de la commande</span>
                    </label>
                  </div>
                  {editOrderDepotClientCats.length > 0 && (
                    <div className="px-2 py-1 rounded-lg bg-violet-950/50 border border-violet-500/40 text-[10px] text-violet-200 flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-violet-300">Catégories autorisées ({editOrderDepot.name}) :</span>
                      {editOrderDepotClientCats.map((cat) => (
                        <span key={cat} className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-100 font-bold">
                          {cat}
                        </span>
                      ))}
                    </div>
                  )}
                  <ClientIconSelector
                    clients={editOrderDepotClients}
                    selectedClientId={editedOrderClientId}
                    onSelectClient={handleSelectEditedOrderClient}
                  />

                  {isSuperAdmin && (
                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
                      <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                        <Calendar size={12} className="text-amber-400" />
                        <span>Date de la commande :</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="date"
                          value={editedOrderDate}
                          max={todayStr}
                          onChange={(e) => {
                            if (e.target.value) setEditedOrderDate(e.target.value);
                          }}
                          className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-mono font-bold text-amber-300 focus:outline-none focus:border-amber-400"
                        />
                        {editedOrderDate !== todayStr && (
                          <button
                            type="button"
                            onClick={() => setEditedOrderDate(todayStr)}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-emerald-300 border border-slate-700 cursor-pointer"
                          >
                            Aujourd&apos;hui
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Add product to existing order - Full Catalog List */}
                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                        <Package size={13} className="text-amber-400" />
                        <span>
                          Catalogue des articles ({filteredEditCatalogProducts.length}/{editActiveProducts.length})
                        </span>
                      </label>
                      {activeEditOrderPriceCategory && (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/40 font-bold flex items-center gap-1">
                          <Tag size={10} />
                          Tarif: {activeEditOrderPriceCategory}
                        </span>
                      )}
                    </div>
                    {canUseScannerCamera && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenScanner((prod) => {
                            if (!isProductActive(prod)) {
                              setEditStockError(
                                `L'article "${prod.name}" est désactivé dans sa fiche article.`
                              );
                              return;
                            }
                            if (!doesProductMatchDepotSuppliers(prod, editOrderDepotObj)) {
                              setEditStockError(
                                `L'article "${prod.name}" n'appartient pas aux fournisseurs associés au dépôt "${editOrderDepotObj.name}".`
                              );
                              return;
                            }
                            handleAddProductToEditedOrder(prod, 1);
                          })
                        }
                        className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg flex items-center gap-1 shrink-0"
                      >
                        <Scan size={13} />
                        <span>Scan Code-Barres</span>
                      </button>
                    )}
                  </div>

                  <div className="relative">
                    <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={editProductSearch}
                      onChange={(e) => setEditProductSearch(e.target.value)}
                      placeholder="Filtrer les articles (nom, code, code-barres)..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg pl-8 pr-8 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                    {editProductSearch && (
                      <button
                        type="button"
                        onClick={() => setEditProductSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>

                  {editProductCategories.length > 2 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
                      {editProductCategories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setEditSelectedCategory(cat)}
                          className={`px-2 py-1 rounded-md text-[10px] font-semibold whitespace-nowrap transition-colors shrink-0 ${
                            editSelectedCategory === cat
                              ? 'bg-amber-500 text-slate-950 font-bold'
                              : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
                          }`}
                        >
                          {cat === 'ALL' ? `Tous (${editActiveProducts.length})` : cat}
                        </button>
                      ))}
                    </div>
                  )}

                  {(editStockError || editStockViolations.length > 0) && (
                    <div className="p-2.5 bg-rose-950/80 border border-rose-500/60 rounded-xl text-rose-200 text-xs flex items-center gap-2 font-semibold">
                      <AlertTriangle size={16} className="text-rose-400 shrink-0" />
                      <span>
                        {editStockError ||
                          `Stock insuffisant dans ce dépôt pour ${editStockViolations.length} article(s). Stock négatif interdit.`}
                      </span>
                    </div>
                  )}

                  <ProductIconGrid
                    products={filteredEditCatalogProducts}
                    cartItems={editedOrderItems}
                    priceCategory={activeEditOrderPriceCategory}
                    getAvailableStock={(p) => getProductStockInDepot(p, selectedOrder?.depotId || targetOrderDepotId)}
                    getMaxAllowedQty={(p) => getEditMaxAllowedQty(p.id)}
                    onAddProduct={handleAddProductToEditedOrder}
                    onUpdateQty={handleUpdateEditedItemQty}
                    emptyMessage="Aucun article trouvé pour ce filtre."
                    maxHeightClass="max-h-60"
                    inCartSuffix="dans commande"
                  />
                </div>

                {/* Editable Articles List */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-300">
                    Articles commandés ({editedOrderItems.length})
                  </div>
                  {editedOrderItems.length === 0 ? (
                    <div className="p-4 bg-slate-950/60 rounded-xl border border-dashed border-slate-800 text-center text-slate-500 text-xs">
                      Aucun article dans cette commande.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                      {editedOrderItems.map((item) => {
                        const prodRef = findProductForOrderItem(products, item);
                        const canColisage = hasProductColisage(prodRef) || (item.piecesPerCarton || 0) > 1;
                        const ppc = canColisage ? getPiecesPerCarton(prodRef, item) : 1;
                        const saleUnit = getItemSaleUnit(item, prodRef);
                        const displayQty = getItemDisplayQty(item, prodRef);
                        const unitTTC = Number((item.totalTTC / Math.max(1, displayQty)).toFixed(3));
                        const maxAllowed = getEditMaxAllowedQty(item.productId);
                        const maxDisplayQty = saleUnit === 'CARTON' ? Math.floor(maxAllowed / ppc) : maxAllowed;
                        return (
                          <div
                            key={item.productId}
                            className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 text-xs space-y-1.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <div className="font-semibold text-white truncate">
                                    {item.productName}
                                  </div>
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono">
                                  Réf: {item.productCode} · TVA: {item.vatRate}% · Max: {maxDisplayQty} {saleUnit === 'CARTON' ? 'ctn' : 'pcs'}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveEditedItem(item.productId)}
                                className="text-slate-500 hover:text-rose-400 p-1"
                                title="Supprimer cet article"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>

                            {canColisage && (
                              <div className="flex items-center justify-between gap-2 bg-slate-900/90 px-2 py-1 rounded-lg border border-slate-800">
                                <span className="text-[10px] text-sky-300 font-semibold">
                                  Unité de vente :
                                </span>
                                <div className="flex bg-slate-950 p-0.5 rounded-md border border-slate-700">
                                  <button
                                    type="button"
                                    onClick={() => handleChangeEditedItemSaleUnit(item.productId, 'PIECE')}
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                                      saleUnit === 'PIECE'
                                        ? 'bg-amber-500 text-slate-950'
                                        : 'text-slate-400 hover:text-white'
                                    }`}
                                  >
                                    Pièce
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleChangeEditedItemSaleUnit(item.productId, 'CARTON')}
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                                      saleUnit === 'CARTON'
                                        ? 'bg-sky-500 text-slate-950'
                                        : 'text-slate-400 hover:text-white'
                                    }`}
                                  >
                                    Carton
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* Quantity, Unit TTC, Discount & Total TTC */}
                            <div className="flex items-center justify-between pt-1 border-t border-slate-800/80 gap-2 flex-wrap">
                              {/* Quantity controls */}
                              <div className="flex items-center gap-1">
                                <span className="text-[10px] text-slate-400">
                                  {saleUnit === 'CARTON' ? 'Cartons:' : 'Qté:'}
                                </span>
                                <div className="flex items-center border border-slate-700 rounded-lg overflow-hidden bg-slate-900">
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateEditedItemQty(item.productId, displayQty - 1)}
                                    className="w-6 h-6 flex items-center justify-center text-slate-300 hover:bg-slate-800 font-bold"
                                  >
                                    -
                                  </button>
                                  <input
                                    type="number"
                                    min={1}
                                    max={Math.max(1, maxDisplayQty)}
                                    value={displayQty}
                                    onChange={(e) => {
                                      const val = parseInt(e.target.value, 10);
                                      if (!Number.isNaN(val)) {
                                        handleUpdateEditedItemQty(item.productId, val);
                                      }
                                    }}
                                    className="w-10 bg-transparent text-center font-mono font-bold text-white text-xs focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    disabled={displayQty >= maxDisplayQty}
                                    onClick={() => handleUpdateEditedItemQty(item.productId, displayQty + 1)}
                                    className="w-6 h-6 flex items-center justify-center text-slate-300 hover:bg-slate-800 font-bold disabled:opacity-30 disabled:cursor-not-allowed"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>

                              {/* Unit TTC Editable */}
                              <div className="flex items-center gap-1">
                                <span className="text-[10px] text-slate-400 flex items-center gap-0.5">
                                  {!canChangeOrderPrice && <Lock size={9} className="text-rose-400" />}
                                  {saleUnit === 'CARTON' ? 'P.U. Ctn TTC:' : 'P.U. TTC:'}
                                </span>
                                <input
                                  type="number"
                                  step="0.001"
                                  min={0}
                                  value={unitTTC}
                                  disabled={!canChangeOrderPrice}
                                  readOnly={!canChangeOrderPrice}
                                  title={!canChangeOrderPrice ? 'Modification du prix bloquée par vos autorisations' : undefined}
                                  onChange={(e) =>
                                    handleUpdateEditedItemUnitPriceTTC(item.productId, parseFloat(e.target.value) || 0)
                                  }
                                  className={`w-16 rounded px-1 py-0.5 text-center text-xs font-mono font-bold focus:outline-none ${
                                    canChangeOrderPrice
                                      ? 'bg-slate-900 border border-amber-500/60 text-white'
                                      : 'bg-slate-900/50 border border-slate-800 text-slate-400 cursor-not-allowed'
                                  }`}
                                />
                              </div>

                              {/* Discount % */}
                              <div className="flex items-center gap-1">
                                <span className="text-[10px] text-slate-400 flex items-center gap-0.5">
                                  {!canApplyOrderDiscount && <Lock size={9} className="text-rose-400" />}
                                  Remise:
                                </span>
                                <input
                                  type="number"
                                  step="1"
                                  min={0}
                                  max={100}
                                  value={item.discountPercent || 0}
                                  disabled={!canApplyOrderDiscount}
                                  readOnly={!canApplyOrderDiscount}
                                  title={!canApplyOrderDiscount ? 'Remise bloquée par vos autorisations' : undefined}
                                  onChange={(e) =>
                                    handleUpdateEditedItemDiscount(item.productId, parseFloat(e.target.value) || 0)
                                  }
                                  className={`w-12 rounded px-1 py-0.5 text-center text-xs font-mono focus:outline-none ${
                                    canApplyOrderDiscount
                                      ? 'bg-slate-900 border border-slate-700 text-white'
                                      : 'bg-slate-900/50 border border-slate-800 text-slate-500 cursor-not-allowed'
                                  }`}
                                />
                                <span className="text-[10px] text-slate-400">%</span>
                              </div>

                              {/* Line Total TTC */}
                              <div className="flex items-center gap-1">
                                <span className="text-[10px] text-slate-400 flex items-center gap-0.5">
                                  {!canChangeOrderPrice && <Lock size={9} className="text-rose-400" />}
                                  Total:
                                </span>
                                <input
                                  type="number"
                                  step="0.001"
                                  min={0}
                                  value={item.totalTTC}
                                  disabled={!canChangeOrderPrice}
                                  readOnly={!canChangeOrderPrice}
                                  title={!canChangeOrderPrice ? 'Modification du prix bloquée par vos autorisations' : undefined}
                                  onChange={(e) =>
                                    handleUpdateEditedItemTotalTTC(item.productId, parseFloat(e.target.value) || 0)
                                  }
                                  className={`w-20 rounded px-1 py-0.5 text-center text-xs font-mono font-bold focus:outline-none ${
                                    canChangeOrderPrice
                                      ? 'bg-slate-900 border border-emerald-500/60 text-emerald-400'
                                      : 'bg-slate-900/50 border border-slate-800 text-slate-400 cursor-not-allowed'
                                  }`}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Editable Order Notes */}
                <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800">
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Notes ou instructions de livraison :
                  </label>
                  <textarea
                    rows={2}
                    value={editedOrderNotes}
                    onChange={(e) => setEditedOrderNotes(e.target.value)}
                    placeholder="Instructions particulières..."
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-xs text-white focus:outline-none focus:border-amber-400 resize-none"
                  />
                </div>

                {/* Edited Totals Summary */}
                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2 text-xs">
                  {/* Remise Globale Edit */}
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                    <span className="text-slate-300 flex items-center gap-1 font-semibold">
                      {!canApplyOrderDiscount ? (
                        <Lock size={12} className="text-rose-400" />
                      ) : (
                        <Tag size={13} className="text-emerald-400" />
                      )}
                      <span>Remise commerciale globale (DT) :</span>
                    </span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        step="0.050"
                        min={0}
                        value={editedOrderGlobalDiscount || ''}
                        disabled={!canApplyOrderDiscount}
                        readOnly={!canApplyOrderDiscount}
                        placeholder="0.000"
                        title={!canApplyOrderDiscount ? 'Remise bloquée par vos autorisations' : undefined}
                        onChange={(e) => {
                          if (!canApplyOrderDiscount) return;
                          setEditedOrderGlobalDiscount(Math.max(0, parseFloat(e.target.value) || 0));
                        }}
                        className={`w-24 rounded px-2 py-1 text-right text-xs font-mono font-bold focus:outline-none ${
                          canApplyOrderDiscount
                            ? 'bg-slate-900 border border-emerald-500/50 text-emerald-400 focus:border-emerald-400'
                            : 'bg-slate-900/50 border border-slate-800 text-slate-500 cursor-not-allowed'
                        }`}
                      />
                      <span className="text-[10px] text-slate-400 font-mono">DT</span>
                    </div>
                  </div>

                  <div className="flex justify-between text-slate-400">
                    <span>Total Brut TTC recalculé :</span>
                    <span className="font-mono text-slate-300">{formatCurrency(editedTotalBrutTTC)}</span>
                  </div>

                  {editedTotalDiscount > 0 ? (
                    <div className="flex justify-between text-emerald-400 font-bold bg-emerald-950/40 px-2 py-1 rounded border border-emerald-800/60">
                      <span className="flex items-center gap-1">
                        <Percent size={12} />
                        <span>Total Remise Déduite :</span>
                      </span>
                      <span className="font-mono text-emerald-300">- {formatCurrency(editedTotalDiscount)}</span>
                    </div>
                  ) : (
                    <div className="flex justify-between text-slate-500 text-[11px]">
                      <span>Remise déduite :</span>
                      <span className="font-mono">0.000 DT</span>
                    </div>
                  )}

                  <div className="flex justify-between text-slate-400 pt-1 border-t border-slate-800/80">
                    <span>Total Net HT recalculé :</span>
                    <span className="font-mono text-slate-200">{formatCurrency(editedTotalHT)}</span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>TVA recalculée :</span>
                    <span className="font-mono text-slate-200">{formatCurrency(editedTotalVAT)}</span>
                  </div>
                  <div className="flex justify-between text-white font-bold text-sm pt-2 border-t border-slate-800">
                    <span className="text-amber-300">Total Net TTC :</span>
                    <span className="font-mono text-amber-400 text-base">{formatCurrency(editedTotalTTC)}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Actions Footer */}
            <div className="px-4 py-3 bg-slate-800 border-t border-slate-700 flex flex-wrap items-center justify-between gap-2">
              {!isEditingOrder ? (
                <>
                  <div className="flex items-center gap-2">
                    {canPrintOrder && (
                      <button
                        onClick={() => onOpenPrintReceipt({ type: 'ORDER', item: selectedOrder })}
                        className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold rounded-lg flex items-center gap-1.5"
                      >
                        <Printer size={14} />
                        <span>Imprimer Reçu</span>
                      </button>
                    )}

                    {canEditOrder && selectedOrder.status !== 'INVOICED' && selectedOrder.status !== 'CANCELLED' && (
                      <button
                        onClick={handleStartEditOrder}
                        className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1.5 shadow-md shadow-amber-500/20 transition-colors"
                      >
                        <Edit3 size={14} />
                        <span>Modifier Commande</span>
                      </button>
                    )}
                  </div>

                  {selectedOrder.status !== 'INVOICED' ? (
                    selectedOrder.status !== 'CANCELLED' && canConvertOrder ? (
                      <button
                        onClick={() => handleConvertToInvoice(selectedOrder)}
                        className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors shadow-md shadow-emerald-600/20"
                      >
                        <Receipt size={14} />
                        <span>Convertir en Facture</span>
                        <ArrowRight size={14} />
                      </button>
                    ) : null
                  ) : (
                    <div className="text-xs text-purple-400 font-semibold flex items-center gap-1">
                      <FileCheck size={14} />
                      <span>Facture déjà émise</span>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleCancelEditOrder}
                    className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-slate-300 text-xs font-semibold rounded-lg"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    disabled={editedOrderItems.length === 0 || editStockViolations.length > 0}
                    onClick={handleSaveEditedOrder}
                    className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg flex items-center gap-1.5 shadow-md shadow-amber-500/20 disabled:opacity-40 disabled:pointer-events-none"
                  >
                    <Save size={15} />
                    <span>Enregistrer la Commande Modifiée</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
