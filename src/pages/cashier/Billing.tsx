import { useState, useEffect } from 'react';
import { Card, EmptyState, Button, Input } from '@/components/ui';
import { PageHeader, TenantSelector } from '@/components/common';
import {
  BillItem,
  InvoiceView,
  OrderList,
  PaymentSuccess,
  ReceiptView,
  SplitPayment,
} from '@/components/cashier';
import { useCashierStore } from '@/store';
import { useTenantStore } from '@/store/tenantStore';
import { menuApi, categoriesApi, tablesApi } from '@/api';
import type { MenuItem } from '@/types';
import {
  FiPlus,
  FiShoppingBag,
  FiList,
  FiSearch,
  FiMinus,
  FiTrash2,
  FiMoreVertical,
  FiCheckCircle,
} from 'react-icons/fi';

function getCategoryIcon(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('pizza')) return '🍕';
  if (lower.includes('burger')) return '🍔';
  if (lower.includes('beverage') || lower.includes('drink') || lower.includes('shake') || lower.includes('juice')) return '🥤';
  if (lower.includes('coffee') || lower.includes('tea')) return '☕';
  if (lower.includes('dessert') || lower.includes('cake') || lower.includes('ice cream')) return '🍰';
  if (lower.includes('noodle') || lower.includes('pasta') || lower.includes('ramen')) return '🍜';
  if (lower.includes('salad')) return '🥗';
  if (lower.includes('taco') || lower.includes('mexican')) return '🌮';
  return '🍽️';
}

export default function Billing() {
  const currentBill = useCashierStore((s) => s.currentBill);
  const createNewBill = useCashierStore((s) => s.createNewBill);
  const setSelectedOrder = useCashierStore((s) => s.setSelectedOrder);
  const setPaymentMethod = useCashierStore((s) => s.setPaymentMethod);
  const setCashReceived = useCashierStore((s) => s.setCashReceived);
  const paymentMethod = useCashierStore((s) => s.paymentMethod);
  const cashReceived = useCashierStore((s) => s.cashReceived);
  const orders = useCashierStore((s) => s.orders);
  const completePayment = useCashierStore((s) => s.completePayment);
  const sendOrderToKitchen = useCashierStore((s) => s.sendOrderToKitchen);
  const clearCurrentBill = useCashierStore((s) => s.clearCurrentBill);
  const paymentSuccess = useCashierStore((s) => s.paymentSuccess);
  const invoices = useCashierStore((s) => s.invoices);
  const updateBillInfo = useCashierStore((s) => s.updateBillInfo);
  const addBillItem = useCashierStore((s) => s.addBillItem);
  const updateQuantity = useCashierStore((s) => s.updateQuantity);
  const draftBills = useCashierStore((s) => s.draftBills);
  const saveCurrentAsDraft = useCashierStore((s) => s.saveCurrentAsDraft);
  const loadDraftBill = useCashierStore((s) => s.loadDraftBill);
  const deleteDraftBill = useCashierStore((s) => s.deleteDraftBill);
  const openOrSwitchTableDraft = useCashierStore((s) => s.openOrSwitchTableDraft);
  const discount = useCashierStore((s) => s.discount);
  const additionalCharges = useCashierStore((s) => s.additionalCharges);
  const branchId = useTenantStore((s) => s.branchId);
  const restaurantId = useTenantStore((s) => s.restaurantId);

  const [activeTab, setActiveTab] = useState<'menu' | 'orders'>('menu');
  const [showSplit, setShowSplit] = useState(false);
  const [showInvoice, setShowInvoice] = useState(false);
  const [showDraftsModal, setShowDraftsModal] = useState(false);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [menuSearch, setMenuSearch] = useState('');
  const [categorySearch, setCategorySearch] = useState('');
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [tables, setTables] = useState<Array<{ id: string; label: string }>>([]);
  const [showCartMenu, setShowCartMenu] = useState(false);

  useEffect(() => {
    const handleReset = () => {
      createNewBill();
    };
    window.addEventListener('reset-pos-cart', handleReset);
    return () => window.removeEventListener('reset-pos-cart', handleReset);
  }, [createNewBill]);

  useEffect(() => {
    Promise.all([
      menuApi.getAllItems({ branchId, restaurantId }).catch(() => []),
      categoriesApi.getAllItems({ branchId, restaurantId } as any).catch(() => []),
    ]).then(([items, cRes]) => {
      const cats = (Array.isArray(cRes) ? cRes : []).map((category: any, index: number) => ({
        id: String(category?._id ?? category?.id ?? `category-${index}`),
        name: String(category?.name ?? category?.title ?? 'Category'),
      }));
      setMenuItems(
        (Array.isArray(items) ? items : []).map((it: any) => ({
          id: String(it._id ?? it.id ?? ''),
          name: it.title ?? it.name ?? 'Item',
          description: it.description ?? '',
          price: Number(it.price ?? 0),
          discountPrice: it.discountPrice ? Number(it.discountPrice) : undefined,
          categoryId: String(it.category?._id ?? it.categoryId ?? it.category ?? ''),
          categoryName: it.categoryName ?? it.category?.name ?? 'General',
          image: it.image ?? '/images/placeholder.jpg',
          images: [],
          ingredients: [],
          allergens: [],
          nutritionalInfo: { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 },
          isAvailable: it.isActive ?? true,
          isPopular: Boolean(it.isPopular),
          isRecommended: Boolean(it.isRecommended),
          preparationTime: 15,
          rating: 4.5,
          totalReviews: 10,
          tags: it.tags ?? [],
          createdAt: new Date().toISOString(),
        }))
      );
      setCategories(cats);
    });
  }, [branchId, restaurantId]);

  useEffect(() => {
    tablesApi.getAll()
      .then((res) => {
        const list = Array.isArray(res.data?.data) ? res.data.data : [];
        setTables(list.map((table: any) => ({
          id: String(table._id ?? table.id),
          label: String(table.label ?? table.number ?? 'Table'),
        })));
      })
      .catch(() => setTables([]));
  }, [branchId, restaurantId]);

  const handleSelectOrder = (id: string) => {
    setSelectedOrder(id);
    setActiveTab('menu');
    setShowSplit(false);
    setShowInvoice(false);
  };

  const handleCompletePayment = () => {
    if (paymentMethod === 'cash') {
      const raw = cashReceived.trim();
      const entered = parseFloat(raw);
      if (!raw || Number.isNaN(entered) || entered <= 0) {
        setCashReceived(totals.grandTotal.toString());
      }
    }
    completePayment();
  };

  const handleNewBill = () => {
    createNewBill();
    setActiveTab('menu');
    setShowSplit(false);
    setShowInvoice(false);
  };

  const successInvoice = paymentSuccess
    ? invoices.find((i) => i.invoiceNumber === paymentSuccess.invoiceNumber) ?? null
    : null;

  const handlePrintReceipt = () => {
    if (successInvoice) {
      setTimeout(() => {
        window.print();
      }, 100);
    }
  };

  // Item quantity map in current active bill
  const itemQtyMap = new Map<string, number>();
  if (currentBill) {
    for (const bi of currentBill.items) {
      itemQtyMap.set(bi.id, (itemQtyMap.get(bi.id) || 0) + bi.quantity);
    }
  }

  const handleQuantityChange = (item: MenuItem, delta: number) => {
    let bill = useCashierStore.getState().currentBill;
    if (!bill) {
      if (delta > 0) {
        createNewBill();
        bill = useCashierStore.getState().currentBill;
      } else {
        return;
      }
    }

    const currentQty = itemQtyMap.get(item.id) || 0;
    if (currentQty > 0) {
      updateQuantity(item.id, delta);
    } else if (delta > 0) {
      addBillItem({
        id: item.id,
        name: item.name,
        image: item.image,
        addons: [],
        quantity: 1,
        unitPrice: item.discountPrice || item.price,
        totalPrice: item.discountPrice || item.price,
      });
    }
  };

  const filteredMenuItems = menuItems.filter((item) => {
    if (selectedCat !== 'all') {
      const targetCat = categories.find((c) => c.id === selectedCat || c.name === selectedCat);
      const targetId = String(selectedCat).toLowerCase();
      const targetName = targetCat ? String(targetCat.name).toLowerCase() : targetId;

      const itemCatId = String(item.categoryId || '').toLowerCase();
      const itemCatName = String(item.categoryName || '').toLowerCase();

      const matchesId = itemCatId === targetId;
      const matchesName = itemCatName === targetName || itemCatId === targetName;
      if (!matchesId && !matchesName) return false;
    }
    if (menuSearch) {
      const q = menuSearch.toLowerCase();
      return item.name.toLowerCase().includes(q) || item.description.toLowerCase().includes(q);
    }
    return true;
  });

  const visibleCategories = categories.filter((category) =>
    category.name.toLowerCase().includes(categorySearch.trim().toLowerCase())
  );

  void discount;
  void additionalCharges;
  const totals = useCashierStore.getState().calculateTotals();

  const runningTabs =
    currentBill && !draftBills.some((d) => d.id === currentBill.id) && currentBill.paymentStatus !== 'paid'
      ? [currentBill, ...draftBills]
      : draftBills;

  const isLocalBill = (id: string) => id.startsWith('pos-') || id.startsWith('draft-');

  const isTableBusy = (table: { id: string; label: string }, excludeBillId?: string) => {
    const parsedNum = Number.parseInt(table.label.replace(/\D/g, ''), 10);
    const matchesTable = (b: {
      id: string;
      tableId?: string;
      tableNumber?: number;
      paymentStatus?: string;
      status?: string;
    }) => {
      if (excludeBillId && b.id === excludeBillId) return false;
      if (b.paymentStatus === 'paid' || b.status === 'completed' || b.status === 'cancelled') return false;
      return b.tableId === table.id || (Number.isFinite(parsedNum) && b.tableNumber === parsedNum);
    };
    return runningTabs.some(matchesTable) || orders.some(matchesTable);
  };

  const getTabLabel = (bill: typeof currentBill) => {
    if (!bill) return '';
    if (bill.tableNumber) return `Table ${bill.tableNumber}`;
    if (bill.customer?.name && bill.customer.name !== 'Walk-in Customer' && bill.customer.name !== 'Guest Customer') {
      return bill.customer.name;
    }
    return bill.orderType === 'takeaway' ? `Takeaway · ${bill.orderNumber}` : bill.orderNumber;
  };

  return (
    <div className="space-y-4">
      {/* Top Page Header & Main Controls */}
      <PageHeader
        title="POS Terminal Billing"
        description="Manage multiple running table bills, add items anytime, and settle individually"
        actions={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <TenantSelector variant="pill" />
            <Button variant="primary" onClick={handleNewBill} className="shadow-md font-bold">
              <FiPlus className="mr-1.5 h-4 w-4" /> + New POS Bill
            </Button>
            {runningTabs.length > 0 && (
              <Button
                variant="outline"
                onClick={() => setShowDraftsModal(true)}
                className="border-amber-300 bg-amber-50 text-amber-900 font-bold hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200 shadow-sm"
              >
                📑 Drafts ({runningTabs.length})
              </Button>
            )}
            {currentBill && (
              <Button variant="outline" onClick={() => clearCurrentBill()} className="text-red-500 border-red-200 hover:bg-red-50 dark:border-red-800 dark:hover:bg-red-950/30">
                <FiTrash2 className="mr-1.5 h-3.5 w-3.5" /> Discard Bill
              </Button>
            )}
          </div>
        }
      />

      {/* Multi-Table / Running Draft Tabs Workspace */}
      <Card padding="sm" className="border-amber-200/80 bg-gradient-to-r from-amber-50/70 via-white to-white dark:border-amber-900/50 dark:from-amber-950/20 dark:via-neutral-900 dark:to-neutral-900">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300">
              📑 Running Bills ({runningTabs.length})
            </span>

            {tables.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  const selected = tables.find((t) => t.id === e.target.value);
                  if (selected) {
                    openOrSwitchTableDraft(selected.id, selected.label);
                    setActiveTab('menu');
                  }
                }}
                className="rounded-xl border border-amber-300 bg-white px-2.5 py-1 text-xs font-bold text-neutral-800 shadow-xs focus:border-primary-500 focus:outline-none dark:border-amber-800 dark:bg-neutral-800 dark:text-neutral-100"
              >
                <option value="">+ Open New Table Bill...</option>
                {tables.map((table) => {
                  const isBusy = isTableBusy(table);
                  return (
                    <option key={table.id} value={table.id} disabled={isBusy}>
                      {isBusy ? `🔒 ${table.label} (Already Active)` : `+ ${table.label}`}
                    </option>
                  );
                })}
              </select>
            )}

            <button
              type="button"
              onClick={() => {
                createNewBill('takeaway');
                setActiveTab('menu');
              }}
              className="rounded-xl border border-neutral-200 bg-white px-2.5 py-1 text-xs font-bold text-neutral-700 transition hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
            >
              + Takeaway Tab
            </button>
          </div>

          <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
            Tap any running bill to switch & add more items without creating a duplicate bill
          </span>
        </div>

        <div className="mt-2.5 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {runningTabs.length === 0 ? (
            <p className="py-1 text-xs text-neutral-500 dark:text-neutral-400">
              No active table tabs yet. Select a table above or tap any dish to start a running bill.
            </p>
          ) : (
            runningTabs.map((draft) => {
              const isActive = currentBill?.id === draft.id;
              const itemCount = draft.items.reduce((sum, i) => sum + i.quantity, 0);
              const draftTotal = draft.items.reduce((sum, i) => sum + i.totalPrice, 0);
              const syncedToDb = !isLocalBill(draft.id);
              const typeIcon = draft.orderType === 'takeaway' ? '🛍️' : draft.orderType === 'delivery' ? '🚚' : '🍽️';

              return (
                <div
                  key={draft.id}
                  onClick={() => {
                    loadDraftBill(draft.id);
                    setActiveTab('menu');
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      loadDraftBill(draft.id);
                      setActiveTab('menu');
                    }
                  }}
                  className={`group flex shrink-0 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-all ${
                    isActive
                      ? 'border-primary-500 bg-primary-500 text-white shadow-md ring-2 ring-primary-500/30'
                      : 'border-neutral-200 bg-white text-neutral-800 hover:border-primary-400 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100'
                  }`}
                >
                  <span className="text-sm">{typeIcon}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-black whitespace-nowrap">{getTabLabel(draft)}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : syncedToDb
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {syncedToDb ? 'Kitchen' : 'Draft'}
                      </span>
                    </div>
                    <p
                      className={`text-[11px] font-semibold ${
                        isActive ? 'text-white/90' : 'text-neutral-500 dark:text-neutral-400'
                      }`}
                    >
                      {itemCount} {itemCount === 1 ? 'item' : 'items'} · ₹{draftTotal.toFixed(0)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteDraftBill(draft.id);
                    }}
                    className={`ml-1 rounded-md p-1 text-xs transition ${
                      isActive
                        ? 'text-white/80 hover:bg-white/20 hover:text-white'
                        : 'text-neutral-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40'
                    }`}
                    title="Close draft bill"
                    aria-label={`Close ${getTabLabel(draft)}`}
                  >
                    ✕
                  </button>
                </div>
              );
            })
          )}
        </div>
      </Card>

      {/* Main View Switcher & Top Header Category Navigation Bar */}
      <div className="space-y-3">
        {/* Navigation Mode Switcher: POS Catalog vs Kitchen Orders */}
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-neutral-200/80 p-1.5 dark:bg-neutral-800">
          <div className="flex flex-1 items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('menu')}
              className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition-all ${
                activeTab === 'menu'
                  ? 'bg-white text-neutral-900 shadow-md dark:bg-neutral-700 dark:text-white'
                  : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
              }`}
            >
              <FiShoppingBag className="h-4 w-4 text-primary-500" /> POS Menu Catalog ({menuItems.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition-all ${
                activeTab === 'orders'
                  ? 'bg-white text-neutral-900 shadow-md dark:bg-neutral-700 dark:text-white'
                  : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
              }`}
            >
              <FiList className="h-4 w-4 text-primary-500" /> Active Orders ({orders.length})
            </button>
          </div>
        </div>

        {/* TOP HEADER CATEGORY LIST BAR (Clean Horizontal Pill Bar) */}
        {activeTab === 'menu' && (
          <Card padding="sm" className="bg-white/90 dark:bg-neutral-850/90 shadow-soft">
            <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <span className="text-[11px] font-black uppercase tracking-wider text-neutral-500">
                    Browse Categories
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      value={categorySearch}
                      onChange={(event) => setCategorySearch(event.target.value)}
                      placeholder="Find category..."
                      className="w-36 rounded-xl border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-[11px] font-semibold focus:border-primary-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                    />
                    {selectedCat !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setSelectedCat('all')}
                        className="text-[11px] font-extrabold text-red-600 hover:underline dark:text-red-400"
                      >
                        Reset Filter
                      </button>
                    )}
                  </div>
                </div>

                {/* Horizontal Scrollable Category Pills */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setSelectedCat('all')}
                    className={`flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-black transition-all ${
                      selectedCat === 'all'
                        ? 'bg-primary-500 text-white shadow-md shadow-primary-500/25 ring-2 ring-primary-500/30'
                        : 'bg-neutral-100 text-neutral-700 border border-neutral-200/80 hover:bg-neutral-200 dark:bg-neutral-800 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-750'
                    }`}
                  >
                    <span className="text-sm">🍽️</span>
                    <span>All Items ({menuItems.length})</span>
                  </button>
                  {visibleCategories.map((c) => {
                    const icon = getCategoryIcon(c.name);
                    const isSelected = selectedCat === c.id;
                    const count = menuItems.filter((i: any) => String(i.category?._id ?? i.category ?? i.categoryId ?? '') === c.id).length;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedCat(c.id)}
                        className={`flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-black transition-all ${
                          isSelected
                            ? 'bg-primary-500 text-white shadow-md shadow-primary-500/25 ring-2 ring-primary-500/30'
                            : 'bg-neutral-100 text-neutral-700 border border-neutral-200/80 hover:bg-neutral-200 dark:bg-neutral-800 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-750'
                        }`}
                      >
                        <span className="text-sm">{icon}</span>
                        <span>{c.name}</span>
                        {count > 0 && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                              isSelected
                                ? 'bg-white/20 text-white'
                                : 'bg-neutral-200 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-300'
                            }`}
                          >
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="relative shrink-0 sm:w-64">
                <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  placeholder="Search item..."
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 bg-neutral-50 py-2 pl-9 pr-3 text-xs font-semibold focus:border-primary-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                />
              </div>
            </div>
          </Card>
        )}
      </div>

      {/* Main Terminal Grid & Cart Panel (Responsive for Tablet & Desktop) */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left Column: POS Item Selection & Quick Order Chips */}
        <div className="min-w-0 space-y-4 lg:col-span-7">
          {activeTab === 'orders' ? (
            <OrderList orders={orders} onSelect={handleSelectOrder} />
          ) : (
            <div className="space-y-4">
              {/* Main Dish Items Grid */}
              <div className="min-h-[360px] overflow-y-auto pr-1 sm:min-h-[420px] lg:max-h-[calc(100vh-300px)]">
                <div className="mb-3 flex items-center justify-between text-xs text-neutral-500">
                  <span>{filteredMenuItems.length} menu items</span>
                  {selectedCat !== 'all' && <button type="button" onClick={() => setSelectedCat('all')} className="font-bold text-primary-600 hover:underline">Clear category</button>}
                </div>
                {filteredMenuItems.length === 0 ? (
                  <Card className="py-16 text-center text-sm text-neutral-500">
                    <p>No dishes found for this category or search.</p>
                  </Card>
                ) : (
                  <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4">
                    {filteredMenuItems.map((item) => {
                      const qty = itemQtyMap.get(item.id) || 0;
                      const isSelected = qty > 0;

                      return (
                        <div
                          key={item.id}
                          className={`flex flex-col justify-between rounded-2xl border p-3 transition-all duration-200 ${
                            isSelected
                              ? 'border-red-500 bg-red-500/5 dark:bg-red-950/20 shadow-md ring-2 ring-red-500/30'
                              : 'border-neutral-200 bg-white hover:border-primary-400 dark:border-neutral-800 dark:bg-neutral-850 dark:hover:border-primary-600'
                          }`}
                        >
                          <div>
                            <p className="text-xs font-black uppercase tracking-wide text-neutral-900 dark:text-white line-clamp-2 min-h-[32px]">
                              {item.name}
                            </p>
                            <p className="mt-1 text-sm font-black text-primary-600 dark:text-primary-400">
                              ₹{(item.discountPrice || item.price).toFixed(2)}
                            </p>
                          </div>

                          {/* Stepper Controls on Card */}
                          <div className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800">
                            <button
                              type="button"
                              onClick={() => handleQuantityChange(item, -1)}
                              disabled={qty === 0}
                              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-neutral-700 shadow-sm transition hover:bg-neutral-200 disabled:opacity-30 dark:bg-neutral-700 dark:text-white"
                            >
                              <FiMinus className="h-3.5 w-3.5" />
                            </button>
                            <span className={`w-6 text-center text-sm font-black ${isSelected ? 'text-red-600 dark:text-red-400' : 'text-neutral-700 dark:text-neutral-300'}`}>
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleQuantityChange(item, 1)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg bg-red-500 text-white shadow-sm transition hover:bg-red-600 active:scale-95"
                            >
                              <FiPlus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: POS Cart & Payment Panel */}
        <div className="min-w-0 space-y-4 lg:sticky lg:top-4 lg:col-span-5 lg:self-start">
          {!currentBill ? (
            <Card className="flex min-h-[500px] flex-col items-center justify-center p-8 text-center">
              <EmptyState
                title="Cart is Empty"
                description="Tap any dish from the menu catalog or start a new bill to begin."
              />
              <Button className="mt-4 font-bold shadow-md" onClick={handleNewBill}>
                <FiPlus className="mr-1.5 h-4 w-4" /> Start New POS Bill
              </Button>
            </Card>
          ) : (
            <div className="space-y-4">
              {/* Cart Items Header Panel */}
              <Card padding="md" className="space-y-3 shadow-soft">
                <div className="flex items-center justify-between border-b border-neutral-100 pb-3 dark:border-neutral-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-black text-neutral-900 dark:text-white">
                      {currentBill.tableNumber ? `Table ${currentBill.tableNumber}` : 'Active Bill'}
                    </h3>
                    <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-extrabold text-red-600 dark:bg-red-950/50 dark:text-red-300">
                      {currentBill.items.reduce((s, i) => s + i.quantity, 0)} items
                    </span>
                    <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-bold text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                      #{currentBill.orderNumber}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {(currentBill.items.length > 0 || Boolean(currentBill.tableNumber)) && (
                      <button
                        type="button"
                        onClick={() => saveCurrentAsDraft()}
                        className="rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900 shadow-sm transition hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200"
                      >
                        💾 Hold Draft
                      </button>
                    )}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setShowCartMenu(!showCartMenu)}
                        className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                      >
                        <FiMoreVertical className="h-5 w-5" />
                      </button>

                      {showCartMenu && (
                        <div className="absolute right-0 top-8 z-20 w-44 rounded-xl border border-neutral-200 bg-white p-1 shadow-xl dark:border-neutral-700 dark:bg-neutral-800">
                          <button
                            type="button"
                            onClick={() => {
                              clearCurrentBill();
                              setShowCartMenu(false);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <FiTrash2 className="h-4 w-4" /> Clear All Items
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              handleNewBill();
                              setShowCartMenu(false);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-700"
                          >
                            <FiPlus className="h-4 w-4" /> Start New Bill
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Table & Customer Order Details */}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <label className="text-[10px] font-bold text-neutral-400 uppercase">Order Type</label>
                    <select
                      value={currentBill.orderType}
                      onChange={(e) => updateBillInfo({ orderType: e.target.value as any })}
                      className="w-full rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 text-xs font-bold dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                    >
                      <option value="dine-in">🍽️ Dine In</option>
                      <option value="takeaway">🛍️ Takeaway</option>
                      <option value="delivery">🚚 Delivery</option>
                    </select>
                  </div>

                  {currentBill.orderType === 'dine-in' ? (
                    <div>
                      <label className="text-[10px] font-bold text-neutral-400 uppercase">Table</label>
                      <select
                        value={currentBill.tableId ?? ''}
                        onChange={(e) => {
                          const selected = tables.find((table) => table.id === e.target.value);
                          updateBillInfo({
                            tableId: e.target.value,
                            tableNumber: selected?.label.replace(/\D/g, '') || selected?.label || '',
                          });
                        }}
                        className="w-full rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 text-xs font-bold dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                      >
                        <option value="">Select table</option>
                        {tables.map((table) => {
                          const isBusy = isTableBusy(table, currentBill.id);
                          return (
                            <option key={table.id} value={table.id} disabled={isBusy}>
                              {isBusy ? `🔒 ${table.label} (In Use)` : table.label}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="text-[10px] font-bold text-neutral-400 uppercase">Customer Name</label>
                      <Input
                        type="text"
                        placeholder="Customer name"
                        value={currentBill.customer.name}
                        onChange={(e) => updateBillInfo({ customerName: e.target.value })}
                        className="py-1 text-xs font-semibold"
                      />
                    </div>
                  )}
                </div>

                {/* Cart Line Items List */}
                <div className="max-h-60 overflow-y-auto divide-y divide-neutral-100 pr-1 dark:divide-neutral-800">
                  {currentBill.items.length === 0 ? (
                    <p className="py-6 text-center text-xs text-neutral-400">Cart is empty. Select items to add.</p>
                  ) : (
                    currentBill.items.map((item) => (
                      <BillItem key={`${item.id}-${item.variant ?? ''}`} item={item} />
                    ))
                  )}
                </div>

                {/* Cart Totals Summary */}
                <div className="border-t border-neutral-100 pt-3 dark:border-neutral-800 space-y-1.5 text-xs">
                  <div className="flex justify-between text-neutral-500">
                    <span>Total amount</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                      ₹{totals.subtotal.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between text-neutral-500">
                    <span>Discount</span>
                    <span className="font-semibold text-green-600 dark:text-green-400">
                      -₹{totals.discountAmount.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between text-neutral-500">
                    <span>Tax</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                      ₹{totals.taxAmount.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-dashed border-neutral-200 pt-2 dark:border-neutral-700">
                    <span className="text-base font-black text-neutral-900 dark:text-white">Grand Total</span>
                    <span className="text-2xl font-black text-red-600 dark:text-red-400">
                      ₹{totals.grandTotal.toFixed(0)}
                    </span>
                  </div>
                </div>
              </Card>

              {/* Discounts & Payment Selection */}
              <Card padding="md" className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-neutral-500">
                    Quick Payment Options
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowSplit(!showSplit)}
                    className="text-xs font-bold text-primary-600 hover:underline dark:text-primary-400"
                  >
                    {showSplit ? 'Single Mode' : 'Split Pay'}
                  </button>
                </div>

                {showSplit ? (
                  <SplitPayment />
                ) : (
                  <div className="grid grid-cols-1 gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('cash')}
                      className="rounded-xl p-2.5 text-center text-xs font-bold transition-all border border-primary-500 bg-primary-500/10 text-primary-600 dark:text-primary-400 ring-1 ring-primary-500"
                    >
                      💵 Cash Payment
                    </button>
                  </div>
                )}

                {paymentMethod === 'cash' && !showSplit && (
                  <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/20">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-amber-900 dark:text-amber-200 uppercase text-[10px]">
                        💵 Cash Received (₹)
                      </label>
                      {(() => {
                        const raw = cashReceived.trim();
                        const entered = parseFloat(raw);
                        if (!raw || Number.isNaN(entered)) {
                          return (
                            <span className="font-semibold text-emerald-600 dark:text-emerald-400 text-[11px]">
                              Exact Payment (₹{totals.grandTotal.toFixed(0)})
                            </span>
                          );
                        }
                        const diff = entered - totals.grandTotal;
                        if (diff < 0) {
                          return (
                            <span className="font-extrabold text-red-600 dark:text-red-400 text-[11px]">
                              Shortage: -₹{Math.abs(diff).toFixed(2)} (Amount is lower)
                            </span>
                          );
                        }
                        return (
                          <span className="font-extrabold text-emerald-600 dark:text-emerald-400 text-[11px]">
                            Change Due: ₹{diff.toFixed(2)}
                          </span>
                        );
                      })()}
                    </div>
                    <input
                      type="number"
                      step="1"
                      placeholder={`Exact: ${totals.grandTotal.toFixed(0)}`}
                      value={cashReceived}
                      onChange={(e) => setCashReceived(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-black text-neutral-900 focus:border-amber-500 focus:outline-none dark:border-amber-700 dark:bg-neutral-800 dark:text-white"
                    />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCashReceived(totals.grandTotal.toString())}
                        className="rounded-lg bg-amber-200/80 px-2 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-300 dark:bg-amber-900/60 dark:text-amber-100"
                      >
                        Exact (₹{totals.grandTotal.toFixed(0)})
                      </button>
                      {[100, 200, 500, 2000].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setCashReceived(preset.toString())}
                          className="rounded-lg bg-neutral-200/80 px-2 py-1 text-[11px] font-semibold text-neutral-800 hover:bg-neutral-300 dark:bg-neutral-700 dark:text-neutral-200"
                        >
                          ₹{preset}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Submit Order Action Buttons */}
                <div className="space-y-2 pt-2">
                  <Button
                    fullWidth
                    variant="outline"
                    size="md"
                    onClick={() => void sendOrderToKitchen()}
                    disabled={currentBill.items.length === 0}
                    className="border-primary-500 text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-950/30 font-bold"
                  >
                    {isLocalBill(currentBill.id)
                      ? '🔥 Send to Kitchen (Save Order in DB)'
                      : '🔥 Update Kitchen Order (Save Added Items)'}
                  </Button>
                  <Button
                    fullWidth
                    size="lg"
                    onClick={handleCompletePayment}
                    disabled={currentBill.items.length === 0}
                    className="font-bold shadow-md bg-red-600 hover:bg-red-700 text-white"
                  >
                    <FiCheckCircle className="mr-1.5 h-4 w-4" /> Complete Payment & Print Invoice
                  </Button>
                </div>
              </Card>
            </div>
          )}
        </div>
      </div>

      {/* Payment Success Modal */}
      {paymentSuccess && (
        <PaymentSuccess
          onViewInvoice={() => {
            setShowInvoice(true);
          }}
          onPrintReceipt={handlePrintReceipt}
          onNewBill={handleNewBill}
        />
      )}

      {/* Hidden Receipt print area */}
      {successInvoice && (
        <div id="printable-receipt" className="print-area hidden print:block">
          <ReceiptView invoice={successInvoice} />
        </div>
      )}

      {/* Invoice view modal */}
      {showInvoice && successInvoice && (
        <InvoiceView
          invoice={successInvoice}
          onClose={() => setShowInvoice(false)}
          onPrint={() => {
            window.print();
          }}
        />
      )}

      {/* Saved Draft Bills Modal */}
      {showDraftsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3 dark:border-neutral-800">
              <h3 className="text-lg font-black text-neutral-900 dark:text-white flex items-center gap-2">
                <span>📑 Running Draft Bills</span>
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  {runningTabs.length}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setShowDraftsModal(false)}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 dark:hover:bg-neutral-800"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 max-h-96 overflow-y-auto space-y-3 pr-1">
              {runningTabs.length === 0 ? (
                <p className="py-8 text-center text-xs text-neutral-500">No saved draft bills found.</p>
              ) : (
                runningTabs.map((draft) => {
                  const isActive = currentBill?.id === draft.id;
                  return (
                  <div
                    key={draft.id}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border p-3 ${
                      isActive
                        ? 'border-primary-500 bg-primary-50/40 dark:bg-primary-950/20'
                        : 'border-neutral-200 bg-neutral-50/60 dark:border-neutral-800 dark:bg-neutral-850'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-neutral-900 dark:text-white text-sm">{draft.orderNumber}</span>
                        {draft.tableNumber && (
                          <span className="rounded-md bg-neutral-200 px-1.5 py-0.5 text-[10px] font-bold text-neutral-700 dark:bg-neutral-700 dark:text-neutral-300">
                            Table {draft.tableNumber}
                          </span>
                        )}
                        {isActive && (
                          <span className="rounded-md bg-primary-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            Active
                          </span>
                        )}
                        {draft.customer.name && draft.customer.name !== 'Guest Customer' && draft.customer.name !== 'Walk-in Customer' && (
                          <span className="text-xs text-neutral-500 font-semibold">{draft.customer.name}</span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-neutral-500">
                        {draft.items.length} items · ₹{draft.items.reduce((sum, i) => sum + i.totalPrice, 0).toFixed(2)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant={isActive ? 'outline' : 'primary'}
                        onClick={() => {
                          loadDraftBill(draft.id);
                          setShowDraftsModal(false);
                        }}
                        className="font-bold text-xs"
                      >
                        {isActive ? 'Editing' : 'Open & Add Items'}
                      </Button>
                      <button
                        type="button"
                        onClick={() => deleteDraftBill(draft.id)}
                        className="rounded-lg p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                        title="Delete draft"
                      >
                        <FiTrash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  );
                })
              )}
            </div>

            <div className="mt-5 flex justify-end">
              <Button variant="outline" size="sm" onClick={() => setShowDraftsModal(false)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
