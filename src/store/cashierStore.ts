import { create } from 'zustand';
import { invoicesApi, offersApi, ordersApi, settingsApi } from '@/api';
import { useOrderSyncStore } from '@/store/orderSyncStore';
import type {
  CashierOrder,
  CashierOrderItem,
  CashierPaymentMethod,
  Coupon,
  Discount,
  Invoice,
  Payment,
  PaymentBreakdownEntry,
  ShiftStatus,
  TaxRule,
} from '@/types/cashier';
import { useToastStore } from '@/store/toastStore';
import { useTenantStore } from '@/store/tenantStore';
import { formatProperAddress } from '@/utils';

export interface RestaurantInfo {
  name: string;
  branchName: string;
  address: string;
  phone: string;
  email: string;
  gstNumber?: string;
  tagline: string;
}

export const defaultRestaurantInfo: RestaurantInfo = {
  name: 'Yogi Restaurant',
  branchName: 'Main Branch',
  address: 'Station Road, Near Sardar Patel Ashram, Bardoli, Gujarat 394601, India',
  phone: '+91 98251 23456',
  email: 'contact@yogirestaurant.com',
  gstNumber: '',
  tagline: 'Authentic Dining & Smart Kitchen',
};

// ---- Currency formatter (INR) ----
export const formatINR = (amount: number): string =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);

export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export interface BillTotals {
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  additionalCharges: number;
  grandTotal: number;
}

interface CashierState {
  orders: CashierOrder[];
  payments: Payment[];
  invoices: Invoice[];
  coupons: Coupon[];
  taxes: TaxRule[];
  restaurantInfo: RestaurantInfo;

  // Shift status
  shiftStatus: ShiftStatus;

  // Current bill / selected order
  currentBill: CashierOrder | null;
  selectedOrderId: string | null;
  draftBills: CashierOrder[];

  // Discount & payment state
  discount: Discount | null;
  couponCodeInput: string;
  percentageDiscount: string;
  fixedDiscount: string;
  additionalCharges: number;
  paymentMethod: CashierPaymentMethod;
  cashReceived: string;
  splitPayments: PaymentBreakdownEntry[];
  paymentSuccess: {
    orderNumber: string;
    invoiceNumber: string;
    paidAmount: number;
    paymentMethod: CashierPaymentMethod;
    date: string;
  } | null;

  // Actions
  fetchData: () => Promise<void>;
  fetchSettings: () => Promise<void>;
  toggleShift: () => void;
  setSelectedOrder: (id: string | null) => void;
  createNewBill: (orderType?: CashierOrder['orderType'], tableNumber?: string, customerName?: string, tableId?: string) => void;
  openOrSwitchTableDraft: (tableId: string, tableLabel: string) => void;
  updateBillInfo: (data: { orderType?: CashierOrder['orderType']; tableId?: string; tableNumber?: string; customerName?: string; customerPhone?: string }) => void;
  addBillItem: (item: CashierOrderItem) => void;
  removeBillItem: (itemId: string) => void;
  updateQuantity: (itemId: string, delta: number) => void;
  updateItemCustomization: (itemId: string, addons: string[], specialInstructions?: string) => void;
  applyDiscount: (discount: Discount) => void;
  applyCoupon: (code: string) => { ok: boolean; error?: string };
  applyPercentageDiscount: (value: string) => void;
  applyFixedDiscount: (value: string) => void;
  removeDiscount: () => void;
  calculateTotals: () => BillTotals;
  setAdditionalCharges: (value: number) => void;
  setPaymentMethod: (method: CashierPaymentMethod) => void;
  setCashReceived: (value: string) => void;
  addPayment: (entry: PaymentBreakdownEntry) => void;
  removePayment: (index: number) => void;
  completePayment: () => { ok: boolean; error?: string };
  sendOrderToKitchen: () => Promise<{ ok: boolean; error?: string }>;
  refundPayment: (paymentId: string, refundAmount: number, reason: string) => void;
  createInvoice: () => Invoice | null;
  clearCurrentBill: () => void;
  resetPaymentState: () => void;
  saveCurrentAsDraft: () => { ok: boolean; error?: string };
  loadDraftBill: (draftId: string) => void;
  deleteDraftBill: (draftId: string) => void;
  deleteOrder: (orderId: string) => Promise<{ ok: boolean; error?: string }>;
}

const uid = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const normalizeCashierCustomer = (user: any, fallbackAddress?: string) => ({
  id: String(user?._id ?? user?.id ?? 'guest-user'),
  name: user?.firstName || user?.name ? `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || user?.name || 'Guest Customer' : 'Guest Customer',
  phone: user?.phone ?? '',
  email: user?.email ?? '',
  address: user?.address || fallbackAddress || undefined,
});

const normalizeCashierOrder = (order: any): CashierOrder => {
  const statusValue = String(order?.status ?? 'pending');
  const mapStatus = (value: string): CashierOrder['status'] => {
    if (value === 'pending') return 'new';
    if (value === 'confirmed') return 'confirmed';
    if (value === 'preparing') return 'preparing';
    if (value === 'ready') return 'ready';
    if (value === 'completed' || value === 'served') return 'completed';
    if (value === 'cancelled') return 'cancelled';
    return 'new';
  };

  const orderId = String(order?._id ?? order?.id ?? `ord-${Date.now()}`);
  const itemList = Array.isArray(order?.items) ? order.items : [];

  return {
    id: orderId,
    orderNumber: order?.orderNumber ?? `ORD-${orderId.slice(-6).toUpperCase()}`,
    tableId: order?.table?._id ?? (typeof order?.tableId === 'string' ? order.tableId : undefined),
    tableNumber: (() => {
      const rawTable = order?.table ?? order?.tableNumber;
      if (typeof rawTable === 'number' && Number.isFinite(rawTable)) {
        return rawTable > 0 && rawTable < 1000 ? rawTable : undefined;
      }
      if (typeof rawTable === 'string') {
        const trimmed = rawTable.trim();
        if (/^[a-f0-9]{16,}$/i.test(trimmed)) return undefined;
        const num = Number.parseInt(trimmed.replace(/\D/g, ''), 10);
        return Number.isFinite(num) && num > 0 && num < 1000 ? num : undefined;
      }
      if (typeof rawTable === 'object' && rawTable !== null) {
        const label = (rawTable as any).label || (rawTable as any).name || (rawTable as any).number || '';
        const num = Number.parseInt(String(label).replace(/\D/g, ''), 10);
        return Number.isFinite(num) && num > 0 && num < 1000 ? num : undefined;
      }
      return undefined;
    })(),
    deliveryAddress: order?.deliveryAddress || undefined,
    customer: normalizeCashierCustomer(order?.user, order?.deliveryAddress),
    orderType: (order?.orderType ?? 'dine-in') as CashierOrder['orderType'],
    status: mapStatus(statusValue),
    paymentStatus: (order?.paymentStatus ?? 'pending') as CashierOrder['paymentStatus'],
    items: itemList.map((entry: any, index: number) => ({
      id: String(
        entry?.menuItem?._id ??
          entry?.menuItem?.id ??
          (typeof entry?.menuItem === 'string' ? entry.menuItem : undefined) ??
          entry?._id ??
          entry?.id ??
          `${orderId}-item-${index}`
      ),
      name: entry?.name ?? entry?.menuItem?.title ?? entry?.menuItem?.name ?? 'Menu Item',
      image: entry?.image ?? entry?.menuItem?.image ?? '/images/placeholder.jpg',
      variant: entry?.variant,
      addons: Array.isArray(entry?.addons) ? entry.addons : [],
      quantity: Number(entry?.quantity ?? 1),
      unitPrice: Number(entry?.unitPrice ?? entry?.price ?? 0),
      totalPrice: Number(entry?.totalPrice ?? Number(entry?.unitPrice ?? entry?.price ?? 0) * Number(entry?.quantity ?? 1)),
      specialInstructions: entry?.specialInstructions,
    })),
    subtotal: Number(order?.subtotal ?? 0),
    discount: Number(order?.discount ?? 0),
    tax: 0,
    additionalCharges: 0,
    total: Number(order?.total ?? order?.subtotal ?? 0),
    createdAt: order?.createdAt ?? new Date().toISOString(),
    cashierName: 'Store',
  };
};

const normalizeInvoice = (invoice: any): Invoice => {
  const invoiceId = String(invoice?._id ?? invoice?.id ?? `inv-${Date.now()}`);
  const order = invoice?.order ?? {};
  const amount = Number(invoice?.amount ?? order?.total ?? 0);

  return {
    id: invoiceId,
    invoiceNumber: `INV-${invoiceId.slice(-6).toUpperCase()}`,
    orderNumber: order?.orderNumber ?? `ORD-${invoiceId.slice(-6).toUpperCase()}`,
    tableNumber: (() => {
      const rawTable = order?.table ?? order?.tableNumber ?? invoice?.tableNumber;
      if (typeof rawTable === 'number' && Number.isFinite(rawTable)) {
        return rawTable > 0 && rawTable < 1000 ? rawTable : undefined;
      }
      if (typeof rawTable === 'string') {
        const trimmed = rawTable.trim();
        if (/^[a-f0-9]{16,}$/i.test(trimmed)) return undefined;
        const num = Number.parseInt(trimmed.replace(/\D/g, ''), 10);
        return Number.isFinite(num) && num > 0 && num < 1000 ? num : undefined;
      }
      if (typeof rawTable === 'object' && rawTable !== null) {
        const label = (rawTable as any).label || (rawTable as any).name || (rawTable as any).number || '';
        const num = Number.parseInt(String(label).replace(/\D/g, ''), 10);
        return Number.isFinite(num) && num > 0 && num < 1000 ? num : undefined;
      }
      return undefined;
    })(),
    orderType: (order?.orderType ?? 'dine-in') as Invoice['orderType'],
    customer: { id: 'guest-user', name: 'Guest Customer', phone: '', email: '' },
    items: [],
    subtotal: amount,
    discount: 0,
    tax: 0,
    additionalCharges: 0,
    grandTotal: amount,
    paidAmount: Number(invoice?.paidAmount ?? amount),
    paymentMethod: (invoice?.paymentMethod ?? 'cash') as CashierPaymentMethod,
    status: invoice?.status === 'paid' ? 'paid' : invoice?.status === 'cancelled' ? 'cancelled' : 'pending',
    issuedAt: invoice?.issuedAt ?? invoice?.createdAt ?? new Date().toISOString(),
  };
};

const defaultTaxes: TaxRule[] = [];

const POS_CURRENT_BILL_KEY = 'restaurantos_pos_current_bill';
const POS_DRAFT_BILLS_KEY = 'restaurantos_pos_draft_bills';

const saveActiveBillToStorage = (bill: CashierOrder | null) => {
  try {
    if (typeof window === 'undefined') return;
    if (bill) {
      localStorage.setItem(POS_CURRENT_BILL_KEY, JSON.stringify(bill));
    } else {
      localStorage.removeItem(POS_CURRENT_BILL_KEY);
    }
  } catch {}
};

const getActiveBillFromStorage = (): CashierOrder | null => {
  try {
    if (typeof window === 'undefined') return null;
    const raw = localStorage.getItem(POS_CURRENT_BILL_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const saveDraftBillsToStorage = (drafts: CashierOrder[]) => {
  try {
    if (typeof window === 'undefined') return;
    localStorage.setItem(POS_DRAFT_BILLS_KEY, JSON.stringify(drafts));
  } catch {}
};

const getDraftBillsFromStorage = (): CashierOrder[] => {
  try {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(POS_DRAFT_BILLS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const isLocalOrderId = (id: string) => id.startsWith('pos-') || id.startsWith('draft-');
const isValidObjectId = (value?: string) => Boolean(value && /^[a-fA-F0-9]{24}$/.test(value));

const buildOrderNotes = (bill: CashierOrder) =>
  [
    bill.customer.name ? `Customer: ${bill.customer.name}` : '',
    bill.customer.phone ? `Phone: ${bill.customer.phone}` : '',
    bill.tableNumber ? `Table ${bill.tableNumber}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

const shouldPreserveAsDraft = (bill: CashierOrder | null | undefined): bill is CashierOrder =>
  Boolean(bill && bill.paymentStatus !== 'paid' && (bill.items.length > 0 || Boolean(bill.tableNumber) || Boolean(bill.tableId)));

const upsertDraftList = (drafts: CashierOrder[], bill: CashierOrder, previousId?: string): CashierOrder[] => {
  const matchIdx = drafts.findIndex((d) => d.id === bill.id || (previousId ? d.id === previousId : false));
  if (matchIdx >= 0) {
    const next = [...drafts];
    next[matchIdx] = bill;
    return next;
  }
  return [bill, ...drafts];
};

const syncDraftIfPresent = (drafts: CashierOrder[], bill: CashierOrder, previousId?: string): CashierOrder[] => {
  const hasMatch = drafts.some((d) => d.id === bill.id || (previousId ? d.id === previousId : false));
  if (!hasMatch) return drafts;
  const next = upsertDraftList(drafts, bill, previousId);
  saveDraftBillsToStorage(next);
  return next;
};

const autoSyncOrderToDatabase = async (bill: CashierOrder) => {
  if (!bill || bill.items.length === 0) return;
  if (!isLocalOrderId(bill.id)) {
    void syncBillUpdateToBackend(bill);
    return;
  }

  try {
    const res = await ordersApi.create({
      userId: 'walk-in',
      items: bill.items.map((i) => ({
        menuItem: i.id,
        quantity: i.quantity,
      })),
      orderType: bill.orderType,
      tableId: bill.tableId || (bill.tableNumber ? String(bill.tableNumber) : undefined),
      paymentStatus: 'pending',
      notes: buildOrderNotes(bill),
    });

    const created = (res.data?.data ?? res.data) as any;
    const realId = String(created?._id ?? created?.id ?? '');
    const realOrderNum = created?.orderNumber;

    if (realId && realId !== bill.id) {
      const dbBill: CashierOrder = {
        ...bill,
        id: realId,
        orderNumber: realOrderNum || bill.orderNumber,
      };

      saveActiveBillToStorage(dbBill);

      useCashierStore.setState((s) => ({
        currentBill: s.currentBill?.id === bill.id ? dbBill : s.currentBill,
        selectedOrderId: s.selectedOrderId === bill.id ? realId : s.selectedOrderId,
        orders: s.orders.map((o) => (o.id === bill.id ? dbBill : o)),
        draftBills: syncDraftIfPresent(s.draftBills, dbBill, bill.id),
      }));

      useOrderSyncStore.getState().notifyOrderChange({
        type: 'create',
        orderId: realId,
        status: 'new',
        at: new Date().toISOString(),
      });
    }
  } catch {}
};

const syncBillUpdateToBackend = async (bill: CashierOrder) => {
  if (!bill || isLocalOrderId(bill.id)) return;
  try {
    await ordersApi.update(bill.id, {
      items: bill.items.map((i) => ({ menuItem: i.id, quantity: i.quantity })),
      ...(isValidObjectId(bill.tableId) ? { tableId: bill.tableId } : {}),
      orderType: bill.orderType,
      paymentStatus: bill.paymentStatus,
      notes: buildOrderNotes(bill),
    });
  } catch {}
};

const getFirstNonEmptyString = (...vals: (string | undefined | null)[]): string => {
  for (const v of vals) {
    if (v && typeof v === 'string' && v.trim().length > 0) {
      return v.trim();
    }
  }
  return '';
};

const buildRestaurantInfo = (
  restaurant: ReturnType<typeof useTenantStore.getState>['currentRestaurant'],
  branch: ReturnType<typeof useTenantStore.getState>['currentBranch'],
  settings: Partial<RestaurantInfo> = {},
): RestaurantInfo => ({
  name: getFirstNonEmptyString(restaurant?.name, settings.name, defaultRestaurantInfo.name),
  branchName: getFirstNonEmptyString(branch?.name, settings.branchName, defaultRestaurantInfo.branchName),
  address: formatProperAddress([branch, restaurant, settings], defaultRestaurantInfo.address),
  phone: getFirstNonEmptyString(branch?.phone, restaurant?.phone, settings.phone, defaultRestaurantInfo.phone),
  email: getFirstNonEmptyString(branch?.email, restaurant?.email, settings.email, defaultRestaurantInfo.email),
  gstNumber: getFirstNonEmptyString(restaurant?.gstNumber, settings.gstNumber, defaultRestaurantInfo.gstNumber),
  tagline: getFirstNonEmptyString(restaurant?.tagline, settings.tagline, defaultRestaurantInfo.tagline),
});

const hydrateCashierData = async () => {
  try {
    const [ordersResponse, invoicesResponse, couponResponse, settingsResponse] = await Promise.all([
      ordersApi.getAll({ page: 1, limit: 100 }).catch(() => ({ data: { data: [] } })),
      invoicesApi.getAll({ page: 1, limit: 100 }).catch(() => ({ data: { data: [] } })),
      offersApi.getCoupons().catch(() => ({ data: { data: [] } })),
      settingsApi.get().catch(() => ({ data: { data: defaultRestaurantInfo } })),
    ]);

    const orderList = Array.isArray(ordersResponse?.data?.data) ? ordersResponse.data.data : [];
    const invoiceList = Array.isArray(invoicesResponse?.data?.data) ? invoicesResponse.data.data : [];
    const couponList = Array.isArray(couponResponse?.data?.data) ? couponResponse.data.data : [];
    const tenantState = useTenantStore.getState();
    const activeBranch = tenantState.currentBranch;
    const activeRestaurant = tenantState.currentRestaurant;
    const rawSettings = settingsResponse?.data?.data ?? {};

    const restaurantInfo = buildRestaurantInfo(activeRestaurant, activeBranch, {
      ...rawSettings,
      address: rawSettings.address,
    });

    const dynamicTaxes: TaxRule[] = [];

    const storedActiveBill = getActiveBillFromStorage();
    const fetchedOrders = orderList.map(normalizeCashierOrder);
    
    let mergedOrders = [...fetchedOrders];
    let resolvedCurrentBill: CashierOrder | null = null;

    if (storedActiveBill) {
      const existingInDb = fetchedOrders.find(
        (o) => o.id === storedActiveBill.id || (storedActiveBill.orderNumber && o.orderNumber === storedActiveBill.orderNumber)
      );
      if (existingInDb) {
        resolvedCurrentBill = existingInDb.items.length >= storedActiveBill.items.length ? existingInDb : { ...existingInDb, ...storedActiveBill };
      } else if (isLocalOrderId(storedActiveBill.id)) {
        mergedOrders = [storedActiveBill, ...mergedOrders];
        resolvedCurrentBill = storedActiveBill;
      } else {
        saveActiveBillToStorage(null);
      }
    }

    useCashierStore.setState((prev) => ({
      restaurantInfo,
      orders: mergedOrders,
      invoices: invoiceList.map(normalizeInvoice),
      payments: invoiceList.map((invoice: any) => ({
        id: String(invoice?._id ?? invoice?.id ?? `pay-${Date.now()}`),
        paymentNumber: `PAY-${String(invoice?._id ?? invoice?.id ?? '000').slice(-6).toUpperCase()}`,
        orderNumber: invoice?.order?.orderNumber ?? `ORD-${String(invoice?._id ?? invoice?.id ?? '000').slice(-6).toUpperCase()}`,
        invoiceId: String(invoice?._id ?? invoice?.id ?? ''),
        orderId: String(invoice?.order?._id ?? invoice?.order ?? ''),
        customerName: 'Guest Customer',
        amount: Number(invoice?.amount ?? 0),
        originalAmount: Number(invoice?.amount ?? 0),
        paymentMethod: (invoice?.paymentMethod ?? 'cash') as CashierPaymentMethod,
        status: invoice?.status === 'paid' ? 'paid' : invoice?.status === 'cancelled' ? 'failed' : 'pending',
        transactionId: invoice?.transactionId ?? `TXN-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        date: invoice?.issuedAt ?? invoice?.createdAt ?? new Date().toISOString(),
        cashier: restaurantInfo.name,
        breakdown: [{ method: (invoice?.paymentMethod ?? 'cash') as CashierPaymentMethod, amount: Number(invoice?.amount ?? 0) }],
      })),
      coupons: couponList.map((coupon: any) => ({
        id: String(coupon?._id ?? coupon?.id ?? coupon?.code ?? uid('cpn')),
        code: coupon?.code ?? 'UNKNOWN',
        description: coupon?.title ?? coupon?.description ?? 'Coupon',
        discountType: coupon?.discountType ?? 'percentage',
        discountValue: Number(coupon?.discountValue ?? 0),
        minOrderAmount: Number(coupon?.minOrderAmount ?? 0),
        maxDiscount: coupon?.maxDiscount ? Number(coupon.maxDiscount) : undefined,
        validFrom: coupon?.validFrom ?? new Date().toISOString(),
        validUntil: coupon?.validUntil ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        usageLimit: Number(coupon?.usageLimit ?? 100),
        usedCount: Number(coupon?.usedCount ?? 0),
        isActive: coupon?.isActive ?? true,
      })),
      taxes: dynamicTaxes,
      currentBill: prev.currentBill ?? resolvedCurrentBill,
      selectedOrderId: prev.selectedOrderId ?? resolvedCurrentBill?.id ?? null,
    }));
  } catch {
    const storedActiveBill = getActiveBillFromStorage();
    const tenantState = useTenantStore.getState();
    const activeBranch = tenantState.currentBranch;
    const activeRestaurant = tenantState.currentRestaurant;
    const fallbackInfo = buildRestaurantInfo(activeRestaurant, activeBranch);
    useCashierStore.setState((prev) => ({
      restaurantInfo: fallbackInfo,
      orders: storedActiveBill ? [storedActiveBill] : [],
      payments: [],
      invoices: [],
      coupons: [],
      taxes: defaultTaxes,
      currentBill: prev.currentBill ?? storedActiveBill,
      selectedOrderId: prev.selectedOrderId ?? storedActiveBill?.id ?? null,
    }));
  }
};

export const useCashierStore = create<CashierState>((set, get) => ({
  orders: [],
  payments: [],
  invoices: [],
  coupons: [],
  taxes: defaultTaxes,
  restaurantInfo: defaultRestaurantInfo,

  shiftStatus: 'active',

  currentBill: null,
  selectedOrderId: null,
  draftBills: getDraftBillsFromStorage(),

  discount: null,
  couponCodeInput: '',
  percentageDiscount: '',
  fixedDiscount: '',
  additionalCharges: 0,
  paymentMethod: 'cash',
  cashReceived: '',
splitPayments: [],
  paymentSuccess: null,

  fetchData: async () => {
    await hydrateCashierData();
  },

  fetchSettings: async () => {
    try {
      const settingsResponse = await settingsApi.get().catch(() => ({ data: { data: {} } }));
      const rawSettings = (settingsResponse?.data?.data ?? {}) as Record<string, any>;
      const tenantState = useTenantStore.getState();
      const activeBranch = tenantState.currentBranch;
      const activeRestaurant = tenantState.currentRestaurant;
      const restaurantInfo = buildRestaurantInfo(activeRestaurant, activeBranch, {
        ...rawSettings,
        address: rawSettings.address,
      });
      set({ restaurantInfo });
    } catch {}
  },

  toggleShift: () => {
    set((s) => {
      const next: ShiftStatus =
        s.shiftStatus === 'active' ? 'break' : s.shiftStatus === 'break' ? 'closed' : 'active';
      useToastStore
        .getState()
        .showToast(`Shift ${next}`, next === 'active' ? 'success' : 'info');
      return { shiftStatus: next };
    });
  },

  createNewBill: (orderType = 'dine-in', tableNumber?: string, customerName?: string, tableId?: string) => {
    const newId = uid('pos');
    const orderNumber = `POS-${Math.floor(1000 + Math.random() * 9000)}`;
    const parsedTable = tableNumber ? Number(String(tableNumber).replace(/\D/g, '')) || undefined : undefined;
    const newBill: CashierOrder = {
      id: newId,
      orderNumber,
      tableId: tableId || undefined,
      tableNumber: parsedTable,
      customer: {
        id: 'walk-in',
        name: customerName?.trim() || 'Walk-in Customer',
        phone: '',
        email: '',
      },
      orderType,
      status: 'new',
      paymentStatus: 'pending',
      items: [],
      subtotal: 0,
      discount: 0,
      tax: 0,
      additionalCharges: 0,
      total: 0,
      createdAt: new Date().toISOString(),
      cashierName: get().restaurantInfo.name || 'Store Cashier',
    };

    const prev = get().currentBill;
    let nextDrafts = [...get().draftBills];
    if (shouldPreserveAsDraft(prev)) {
      nextDrafts = upsertDraftList(nextDrafts, prev);
    }
    nextDrafts = upsertDraftList(nextDrafts, newBill);
    saveDraftBillsToStorage(nextDrafts);
    saveActiveBillToStorage(newBill);

    set((s) => ({
      orders: [newBill, ...s.orders.filter((o) => o.id !== newId)],
      draftBills: nextDrafts,
      selectedOrderId: newId,
      currentBill: newBill,
      discount: null,
      couponCodeInput: '',
      percentageDiscount: '',
      fixedDiscount: '',
      additionalCharges: 0,
      paymentMethod: 'cash',
      cashReceived: '',
      splitPayments: [],
      paymentSuccess: null,
    }));

    useToastStore.getState().showToast(
      parsedTable ? `Opened Table ${parsedTable} (#${orderNumber})` : `Created Bill #${orderNumber}`,
      'info'
    );
  },

  openOrSwitchTableDraft: (tableId: string, tableLabel: string) => {
    const parsed = Number.parseInt(String(tableLabel).replace(/\D/g, ''), 10);
    const parsedNum = Number.isFinite(parsed) && parsed > 0 && parsed < 1000 ? parsed : undefined;

    const current = get().currentBill;
    const allCandidates = [
      ...(shouldPreserveAsDraft(current) ? [current] : []),
      ...get().draftBills,
    ];

    const existing = allCandidates.find(
      (b) =>
        b.paymentStatus !== 'paid' &&
        ((tableId && b.tableId === tableId) || (parsedNum !== undefined && b.tableNumber === parsedNum))
    );

    if (existing) {
      if (current?.id === existing.id) {
        useToastStore.getState().showToast(`Table ${parsedNum ?? tableLabel} is already open`, 'info');
        return;
      }
      const ensuredDrafts = upsertDraftList(get().draftBills, existing);
      saveDraftBillsToStorage(ensuredDrafts);
      set({ draftBills: ensuredDrafts });
      get().loadDraftBill(existing.id);
      return;
    }

    get().createNewBill('dine-in', parsedNum ? String(parsedNum) : tableLabel, undefined, tableId);
  },

  updateBillInfo: (data) => {
    const bill = get().currentBill;
    if (!bill) return;

    const targetTableId = data.tableId !== undefined ? data.tableId || undefined : bill.tableId;
    const parsedTargetNum =
      data.tableNumber !== undefined ? Number(data.tableNumber) || undefined : bill.tableNumber;

    if (data.tableId !== undefined || data.tableNumber !== undefined) {
      const activeOthers = [
        ...get().draftBills,
        ...get().orders,
      ].filter(
        (other) =>
          other.id !== bill.id &&
          other.paymentStatus !== 'paid' &&
          other.status !== 'completed' &&
          other.status !== 'cancelled'
      );

      const conflict = activeOthers.find(
        (other) =>
          (targetTableId && other.tableId === targetTableId) ||
          (parsedTargetNum !== undefined && other.tableNumber === parsedTargetNum)
      );

      if (conflict) {
        useToastStore
          .getState()
          .showToast(`Table ${parsedTargetNum ?? ''} already has an active bill (#${conflict.orderNumber})`, 'error');
        return;
      }
    }

    const updatedCustomer = {
      ...bill.customer,
      ...(data.customerName !== undefined ? { name: data.customerName } : {}),
      ...(data.customerPhone !== undefined ? { phone: data.customerPhone } : {}),
    };

    const updatedBill: CashierOrder = {
      ...bill,
      orderType: data.orderType ?? bill.orderType,
      tableId: targetTableId,
      tableNumber: parsedTargetNum,
      customer: updatedCustomer,
    };

    saveActiveBillToStorage(updatedBill);

    set((s) => ({
      currentBill: updatedBill,
      orders: s.orders.map((o) => (o.id === bill.id ? updatedBill : o)),
      draftBills: syncDraftIfPresent(s.draftBills, updatedBill),
    }));

    void syncBillUpdateToBackend(updatedBill);
  },

  setSelectedOrder: (id) => {
    const order = id ? get().orders.find((o) => o.id === id) ?? null : null;
    const prev = get().currentBill;
    let nextDrafts = [...get().draftBills];

    if (shouldPreserveAsDraft(prev) && prev.id !== id) {
      nextDrafts = upsertDraftList(nextDrafts, prev);
    }
    if (order && order.paymentStatus !== 'paid') {
      nextDrafts = upsertDraftList(nextDrafts, order);
    }

    saveDraftBillsToStorage(nextDrafts);
    saveActiveBillToStorage(order);
    set({
      draftBills: nextDrafts,
      selectedOrderId: id,
      currentBill: order,
      discount: null,
      couponCodeInput: '',
      percentageDiscount: '',
      fixedDiscount: '',
      additionalCharges: order?.additionalCharges ?? 0,
      paymentMethod: 'cash',
      cashReceived: '',
      splitPayments: [],
      paymentSuccess: null,
    });
  },

  addBillItem: (item) => {
    let bill = get().currentBill;
    if (!bill) {
      get().createNewBill();
      bill = get().currentBill;
    }
    if (!bill) return;

    const exists = bill.items.find((i) => i.id === item.id && i.variant === item.variant);
    const items = exists
      ? bill.items.map((i) =>
          i.id === item.id && i.variant === item.variant
            ? {
                ...i,
                quantity: i.quantity + item.quantity,
                totalPrice: (i.quantity + item.quantity) * i.unitPrice,
              }
            : i
        )
      : [...bill.items, item];

    const subtotal = items.reduce((sum, it) => sum + it.totalPrice, 0);
    const updatedBill: CashierOrder = {
      ...bill,
      items,
      subtotal,
      total: subtotal,
    };

    const nextDrafts = upsertDraftList(get().draftBills, updatedBill);
    saveDraftBillsToStorage(nextDrafts);
    saveActiveBillToStorage(updatedBill);

    set((s) => ({
      currentBill: updatedBill,
      draftBills: nextDrafts,
      orders: s.orders.some((o) => o.id === bill!.id)
        ? s.orders.map((o) => (o.id === bill!.id ? updatedBill : o))
        : [updatedBill, ...s.orders],
    }));

    void autoSyncOrderToDatabase(updatedBill);
    useToastStore.getState().showToast(`Added ${item.name} to bill`, 'success');
  },

  removeBillItem: (itemId) => {
    const bill = get().currentBill;
    if (!bill) return;
    const items = bill.items.filter((i) => i.id !== itemId);
    const subtotal = items.reduce((sum, it) => sum + it.totalPrice, 0);
    const updatedBill: CashierOrder = {
      ...bill,
      items,
      subtotal,
      total: subtotal,
    };
    saveActiveBillToStorage(updatedBill);
    set((s) => ({
      currentBill: updatedBill,
      orders: s.orders.map((o) => (o.id === bill.id ? updatedBill : o)),
      draftBills: syncDraftIfPresent(s.draftBills, updatedBill),
    }));
    void syncBillUpdateToBackend(updatedBill);
  },

  updateQuantity: (itemId, delta) => {
    const bill = get().currentBill;
    if (!bill) return;
    const items = bill.items
      .map((i) => {
        if (i.id !== itemId) return i;
        const qty = i.quantity + delta;
        if (qty <= 0) return null;
        return { ...i, quantity: qty, totalPrice: qty * i.unitPrice };
      })
      .filter((i): i is CashierOrderItem => i !== null);

    const subtotal = items.reduce((sum, it) => sum + it.totalPrice, 0);
    const updatedBill: CashierOrder = {
      ...bill,
      items,
      subtotal,
      total: subtotal,
    };
    saveActiveBillToStorage(updatedBill);
    set((s) => ({
      currentBill: updatedBill,
      orders: s.orders.map((o) => (o.id === bill.id ? updatedBill : o)),
      draftBills: syncDraftIfPresent(s.draftBills, updatedBill),
    }));
    void syncBillUpdateToBackend(updatedBill);
  },

  updateItemCustomization: (itemId, addons, specialInstructions) => {
    const bill = get().currentBill;
    if (!bill) return;
    const items = bill.items.map((i) => {
      if (i.id !== itemId) return i;
      return { ...i, addons, specialInstructions };
    });
    const updatedBill: CashierOrder = {
      ...bill,
      items,
    };
    saveActiveBillToStorage(updatedBill);
    set((s) => ({
      currentBill: updatedBill,
      orders: s.orders.map((o) => (o.id === bill.id ? updatedBill : o)),
      draftBills: syncDraftIfPresent(s.draftBills, updatedBill),
    }));
    void syncBillUpdateToBackend(updatedBill);
  },

  applyDiscount: (discount) => {
    const totals = get().calculateTotals();
    if (discount.amount > totals.subtotal) {
      useToastStore.getState().showToast('Discount cannot exceed subtotal', 'error');
      return;
    }
    set({ discount });
    useToastStore.getState().showToast(`Discount applied: ${discount.name}`, 'success');
  },

  applyCoupon: (code) => {
    const coupon = get().coupons.find((c) => c.code.toLowerCase() === code.trim().toLowerCase());
    const totals = get().calculateTotals();
    if (!coupon) {
      useToastStore.getState().showToast('Invalid coupon code', 'error');
      return { ok: false, error: 'Invalid coupon' };
    }
    if (!coupon.isActive) {
      useToastStore.getState().showToast('Coupon is not active', 'error');
      return { ok: false, error: 'Coupon is not active' };
    }
    const now = Date.now();
    if (now < new Date(coupon.validFrom).getTime() || now > new Date(coupon.validUntil).getTime()) {
      useToastStore.getState().showToast('Coupon has expired', 'error');
      return { ok: false, error: 'Expired coupon' };
    }
    if (coupon.usedCount >= coupon.usageLimit) {
      useToastStore.getState().showToast('Coupon usage limit reached', 'error');
      return { ok: false, error: 'Coupon usage limit reached' };
    }
    if (totals.subtotal < coupon.minOrderAmount) {
      useToastStore.getState().showToast(`Minimum order ₹${coupon.minOrderAmount} required`, 'error');
      return { ok: false, error: `Min order ₹${coupon.minOrderAmount}` };
    }
    let amount = coupon.discountType === 'percentage'
      ? (totals.subtotal * coupon.discountValue) / 100
      : coupon.discountValue;
    if (coupon.maxDiscount) amount = Math.min(amount, coupon.maxDiscount);
    amount = round2(Math.min(amount, totals.subtotal));
    set({
      discount: { id: uid('disc'), name: coupon.code, type: 'coupon', amount, couponCode: coupon.code },
      couponCodeInput: coupon.code,
    });
    useToastStore.getState().showToast(`Coupon ${coupon.code} applied`, 'success');
    return { ok: true };
  },

  applyPercentageDiscount: (value) => {
    const num = parseFloat(value);
    const totals = get().calculateTotals();
    if (Number.isNaN(num)) {
      set({ percentageDiscount: value, discount: null });
      return;
    }
    if (num < 0) {
      useToastStore.getState().showToast('Discount cannot be negative', 'error');
      return;
    }
    if (num > 100) {
      useToastStore.getState().showToast('Percentage cannot exceed 100%', 'error');
      return;
    }
    const amount = round2((totals.subtotal * num) / 100);
    set({
      percentageDiscount: value,
      fixedDiscount: '',
      couponCodeInput: '',
      discount: num > 0 ? { id: uid('disc'), name: `${num}% Discount`, type: 'percentage', amount } : null,
    });
  },

  applyFixedDiscount: (value) => {
    const num = parseFloat(value);
    const totals = get().calculateTotals();
    if (Number.isNaN(num)) {
      set({ fixedDiscount: value, discount: null });
      return;
    }
    if (num < 0) {
      useToastStore.getState().showToast('Discount cannot be negative', 'error');
      return;
    }
    if (num > totals.subtotal) {
      useToastStore.getState().showToast('Discount cannot exceed subtotal', 'error');
      return;
    }
    set({
      fixedDiscount: value,
      percentageDiscount: '',
      couponCodeInput: '',
      discount:
        num > 0 ? { id: uid('disc'), name: 'Fixed Discount', type: 'fixed', amount: round2(num) } : null,
    });
  },

  removeDiscount: () =>
    set({
      discount: null,
      couponCodeInput: '',
      percentageDiscount: '',
      fixedDiscount: '',
    }),

  calculateTotals: () => {
    const state = get();
    const bill = state.currentBill;
    const subtotal = round2(
      bill ? bill.items.reduce((s, i) => s + i.quantity * i.unitPrice, 0) : 0
    );
    const discountAmount = round2(state.discount?.amount ?? 0);
    const taxable = Math.max(0, subtotal - discountAmount);
    const taxAmount = 0;
    const additionalCharges = round2(state.additionalCharges ?? 0);
    const grandTotal = round2(taxable + additionalCharges);
    return { subtotal, discountAmount, taxAmount, additionalCharges, grandTotal };
  },

  setAdditionalCharges: (value) => {
    const num = Number.isFinite(value) ? Math.max(0, value) : 0;
    set({ additionalCharges: round2(num) });
  },

  setPaymentMethod: (method) => {
    set({ paymentMethod: method, splitPayments: [] });
  },

  setCashReceived: (value) => set({ cashReceived: value }),

  addPayment: (entry) => {
    const totals = get().calculateTotals();
    const current = get().splitPayments.reduce((s, p) => s + p.amount, 0);
    if (current + entry.amount > totals.grandTotal + 0.01) {
      useToastStore.getState().showToast('Total paid cannot exceed bill amount', 'error');
      return;
    }
    set({ splitPayments: [...get().splitPayments, entry] });
  },

  removePayment: (index) => {
    const list = [...get().splitPayments];
    if (index >= 0 && index < list.length) list.splice(index, 1);
    set({ splitPayments: list });
  },

  completePayment: () => {
    const state = get();
    const bill = state.currentBill;
    if (!bill) {
      useToastStore.getState().showToast('No bill selected', 'error');
      return { ok: false, error: 'No bill selected' };
    }
    const totals = state.calculateTotals();
    if (bill.items.length === 0) {
      useToastStore.getState().showToast('Bill has no items', 'error');
      return { ok: false, error: 'Bill has no items' };
    }
    if (totals.grandTotal <= 0) {
      useToastStore.getState().showToast('Bill amount must be positive', 'error');
      return { ok: false, error: 'Invalid bill amount' };
    }

    // Split mode
    if (state.splitPayments.length > 0) {
      const paid = round2(state.splitPayments.reduce((s, p) => s + p.amount, 0));
      if (Math.abs(paid - totals.grandTotal) > 0.01) {
        useToastStore.getState().showToast('Split payments must equal the bill amount', 'error');
        return { ok: false, error: 'Split payments must equal the bill amount' };
      }
    } else {
      // Single method
      const amount = round2(totals.grandTotal);
      if (state.paymentMethod === 'cash') {
        const rawInput = state.cashReceived.trim();
        let received = parseFloat(rawInput);
        if (!rawInput || Number.isNaN(received) || received <= 0) {
          received = amount;
          set({ cashReceived: amount.toString() });
        } else if (received < amount - 0.01) {
          useToastStore.getState().showToast(
            `Insufficient payment! Received ₹${received.toFixed(2)}, required ₹${amount.toFixed(2)}`,
            'error'
          );
          return { ok: false, error: 'Insufficient payment amount' };
        }
      }
    }

    // Build payment record
    const invoice = get().createInvoice();
    const breakdown: PaymentBreakdownEntry[] =
      state.splitPayments.length > 0
        ? state.splitPayments
        : [{ method: state.paymentMethod, amount: totals.grandTotal }];
    const txnId = `TXN-${Math.floor(100000 + Math.random() * 900000)}`;
    const payment: Payment = {
      id: uid('pay'),
      paymentNumber: `PAY-${Math.floor(3000 + Math.random() * 1000)}`,
      orderNumber: bill.orderNumber,
      invoiceNumber: invoice?.invoiceNumber,
      customerName: bill.customer.name,
      amount: totals.grandTotal,
      originalAmount: totals.grandTotal,
      paymentMethod:
        state.splitPayments.length > 1 ? state.splitPayments[0].method : state.paymentMethod,
      status: 'paid',
      transactionId: txnId,
      date: new Date().toISOString(),
      cashier: state.restaurantInfo.name || 'Store Cashier',
      breakdown,
    };

    // Async backend persistence for invoice and payment status
    if (isLocalOrderId(bill.id)) {
      ordersApi.create({
        userId: 'walk-in',
        items: bill.items.map((i) => ({
          menuItem: i.id,
          quantity: i.quantity,
        })),
        orderType: bill.orderType,
        tableId: bill.tableId || (bill.tableNumber ? String(bill.tableNumber) : undefined),
        paymentStatus: 'paid',
        notes: buildOrderNotes(bill),
      }).then((res) => {
        const created = (res.data?.data ?? res.data) as any;
        const realId = created?._id ?? created?.id;
        if (realId) {
          invoicesApi.create({ orderId: realId, paymentMethod: payment.paymentMethod })
            .then((invRes) => {
              const invId = (invRes.data?.data as any)?._id || invRes.data?.data?.id;
              if (invId) {
                return invoicesApi.updateStatus(invId, { status: 'paid', transactionId: txnId });
              }
              return undefined;
            })
            .then(() => {
              useOrderSyncStore.getState().notifyResourceChange({ type: 'create', resource: 'invoice', at: new Date().toISOString() });
            })
            .catch(() => {});
          ordersApi.updateStatus(realId, 'completed').catch(() => {});
        }
      }).catch(() => {});
    } else {
      invoicesApi.create({ orderId: bill.id, paymentMethod: payment.paymentMethod })
        .then((res) => {
          const invId = (res.data?.data as any)?._id || res.data?.data?.id;
          if (invId) {
            return invoicesApi.updateStatus(invId, { status: 'paid', transactionId: txnId });
          }
          return undefined;
        })
        .then(() => {
          useOrderSyncStore.getState().notifyResourceChange({ type: 'create', resource: 'invoice', at: new Date().toISOString() });
        })
        .catch(() => {});

      ordersApi.updateStatus(bill.id, 'completed').catch(() => {});
    }

    const remainingDrafts = get().draftBills.filter((d) => d.id !== bill.id);
    saveDraftBillsToStorage(remainingDrafts);
    saveActiveBillToStorage(null);

    set((s) => ({
      payments: [payment, ...s.payments],
      draftBills: remainingDrafts,
      currentBill: null,
      selectedOrderId: null,
      orders: s.orders.map((o) =>
        o.id === bill.id ? { ...o, paymentStatus: 'paid', status: 'completed' } : o
      ),
      paymentSuccess: {
        orderNumber: bill.orderNumber,
        invoiceNumber: invoice?.invoiceNumber ?? '',
        paidAmount: totals.grandTotal,
        paymentMethod: payment.paymentMethod,
        date: new Date().toISOString(),
      },
    }));
    useOrderSyncStore.getState().notifyResourceChange({
      type: 'update',
      resource: 'payment',
      at: new Date().toISOString(),
    });
    useToastStore.getState().showToast('Payment completed and invoice recorded', 'success');
    return { ok: true };
  },

  sendOrderToKitchen: async () => {
    const state = get();
    const bill = state.currentBill;
    if (!bill || bill.items.length === 0) {
      useToastStore.getState().showToast('Add items to the bill first before sending to kitchen', 'error');
      return { ok: false, error: 'No items on bill' };
    }

    try {
      if (!isLocalOrderId(bill.id)) {
        await ordersApi.update(bill.id, {
          items: bill.items.map((i) => ({ menuItem: i.id, quantity: i.quantity })),
          ...(isValidObjectId(bill.tableId) ? { tableId: bill.tableId } : {}),
          orderType: bill.orderType,
          paymentStatus: bill.paymentStatus,
          notes: buildOrderNotes(bill),
        });

        const nextDrafts = upsertDraftList(get().draftBills, bill);
        saveDraftBillsToStorage(nextDrafts);
        saveActiveBillToStorage(bill);
        set((s) => ({
          draftBills: nextDrafts,
          orders: s.orders.map((o) => (o.id === bill.id ? bill : o)),
        }));

        useOrderSyncStore.getState().notifyOrderChange({
          type: 'update',
          orderId: bill.id,
          status: bill.status,
          at: new Date().toISOString(),
        });

        useToastStore.getState().showToast(`Updated Kitchen Order #${bill.orderNumber} with new items!`, 'success');
        return { ok: true };
      }

      const response = await ordersApi.create({
        userId: 'walk-in',
        items: bill.items.map((i) => ({
          menuItem: i.id,
          quantity: i.quantity,
        })),
        orderType: bill.orderType,
        tableId: bill.tableId || (bill.tableNumber ? String(bill.tableNumber) : undefined),
        paymentStatus: 'pending',
        notes: buildOrderNotes(bill),
      });

      const created = (response.data?.data ?? response.data) as any;
      const realId = String(created?._id ?? created?.id ?? bill.id);
      const realOrderNum = created?.orderNumber ?? bill.orderNumber;

      const updatedBill: CashierOrder = {
        ...bill,
        id: realId,
        orderNumber: realOrderNum,
        status: 'new',
      };

      const nextDrafts = upsertDraftList(get().draftBills, updatedBill, bill.id);
      saveDraftBillsToStorage(nextDrafts);
      saveActiveBillToStorage(updatedBill);

      set((s) => ({
        currentBill: updatedBill,
        selectedOrderId: realId,
        draftBills: nextDrafts,
        orders: s.orders.some((o) => o.id === bill.id)
          ? s.orders.map((o) => (o.id === bill.id ? updatedBill : o))
          : [updatedBill, ...s.orders],
      }));

      useOrderSyncStore.getState().notifyOrderChange({
        type: 'create',
        orderId: realId,
        status: 'new',
        at: new Date().toISOString(),
      });

      useToastStore.getState().showToast(`Order #${realOrderNum} sent to Kitchen & saved to Database!`, 'success');
      return { ok: true };
    } catch {
      useToastStore.getState().showToast('Sent to kitchen locally', 'info');
      return { ok: true };
    }
  },

  refundPayment: (paymentId, refundAmount, reason) => {
    const payment = get().payments.find((p) => p.id === paymentId);
    if (!payment) {
      useToastStore.getState().showToast('Payment not found', 'error');
      return;
    }
    if (refundAmount <= 0) {
      useToastStore.getState().showToast('Refund amount must be positive', 'error');
      return;
    }
    if (refundAmount > payment.amount) {
      useToastStore.getState().showToast('Refund cannot exceed the paid amount', 'error');
      return;
    }
    const isFull = refundAmount >= payment.amount - 0.01;

    // Async backend update
    if (payment.invoiceNumber) {
      const inv = get().invoices.find((i) => i.invoiceNumber === payment.invoiceNumber);
      if (inv) {
        invoicesApi.updateStatus(inv.id, { status: isFull ? 'refunded' : 'partially_paid' }).catch(() => {});
      }
    }

    set((s) => ({
      payments: s.payments.map((p) =>
        p.id === paymentId
          ? {
              ...p,
              status: isFull ? 'refunded' : 'partially_refunded',
              refundAmount: round2(refundAmount),
              refundReason: reason,
              amount: isFull ? 0 : round2(p.amount - refundAmount),
            }
          : p
      ),
      invoices: s.invoices.map((inv) =>
        inv.invoiceNumber === payment.invoiceNumber
          ? { ...inv, status: isFull ? 'refunded' : 'partially_paid' }
          : inv
      ),
    }));
    useOrderSyncStore.getState().notifyResourceChange({
      type: 'update',
      resource: 'payment',
      at: new Date().toISOString(),
    });
    useToastStore
      .getState()
      .showToast(isFull ? 'Full refund processed' : 'Partial refund processed', 'success');
  },

  createInvoice: () => {
    const state = get();
    const bill = state.currentBill;
    if (!bill) return null;
    const totals = state.calculateTotals();
    const invoice: Invoice = {
      id: uid('inv'),
      invoiceNumber: `INV-${Math.floor(1100 + Math.random() * 900)}`,
      orderNumber: bill.orderNumber,
      tableNumber: bill.tableNumber,
      orderType: bill.orderType,
      deliveryAddress: bill.deliveryAddress,
      customer: { ...bill.customer },
      items: bill.items.map((i) => ({ ...i })),
      subtotal: totals.subtotal,
      discount: totals.discountAmount,
      tax: 0,
      additionalCharges: totals.additionalCharges,
      grandTotal: totals.grandTotal,
      paidAmount: totals.grandTotal,
      paymentMethod:
        state.splitPayments.length > 1 ? state.splitPayments[0].method : state.paymentMethod,
      status: 'paid',
      issuedAt: new Date().toISOString(),
    };
    set((s) => ({ invoices: [invoice, ...s.invoices] }));
    return invoice;
  },

  clearCurrentBill: () => {
    const prev = get().currentBill;
    const nextDrafts = prev ? get().draftBills.filter((d) => d.id !== prev.id) : get().draftBills;
    saveDraftBillsToStorage(nextDrafts);
    saveActiveBillToStorage(null);
    set({
      draftBills: nextDrafts,
      currentBill: null,
      selectedOrderId: null,
      discount: null,
      couponCodeInput: '',
      percentageDiscount: '',
      fixedDiscount: '',
      additionalCharges: 0,
      paymentMethod: 'cash',
      cashReceived: '',
      splitPayments: [],
      paymentSuccess: null,
    });
  },

  resetPaymentState: () =>
    set({
      paymentMethod: 'cash',
      cashReceived: '',
      splitPayments: [],
      paymentSuccess: null,
    }),

  saveCurrentAsDraft: () => {
    const current = get().currentBill;
    if (!current || (current.items.length === 0 && !current.tableNumber && !current.tableId)) {
      useToastStore.getState().showToast('Add items or assign a table before saving draft', 'error');
      return { ok: false, error: 'Empty bill' };
    }

    const nextDrafts = upsertDraftList(get().draftBills, current);
    saveDraftBillsToStorage(nextDrafts);
    saveActiveBillToStorage(null);

    set({
      draftBills: nextDrafts,
      currentBill: null,
      selectedOrderId: null,
      discount: null,
      couponCodeInput: '',
      percentageDiscount: '',
      fixedDiscount: '',
      additionalCharges: 0,
      paymentMethod: 'cash',
      cashReceived: '',
      splitPayments: [],
      paymentSuccess: null,
    });

    const label = current.tableNumber ? `Table ${current.tableNumber}` : current.orderNumber;
    useToastStore.getState().showToast(`Saved ${label} to Running Drafts`, 'success');
    return { ok: true };
  },

  loadDraftBill: (draftId: string) => {
    const drafts = get().draftBills;
    const target = drafts.find((d) => d.id === draftId);
    if (!target) return;

    const current = get().currentBill;
    let nextDrafts = [...drafts];
    if (shouldPreserveAsDraft(current) && current.id !== draftId) {
      nextDrafts = upsertDraftList(nextDrafts, current);
    }

    saveDraftBillsToStorage(nextDrafts);
    saveActiveBillToStorage(target);

    set({
      draftBills: nextDrafts,
      currentBill: target,
      selectedOrderId: target.id,
      discount: null,
      couponCodeInput: '',
      percentageDiscount: '',
      fixedDiscount: '',
      additionalCharges: target.additionalCharges ?? 0,
      paymentMethod: 'cash',
      cashReceived: '',
      splitPayments: [],
      paymentSuccess: null,
    });

    const label = target.tableNumber ? `Table ${target.tableNumber}` : target.orderNumber;
    useToastStore.getState().showToast(`Switched to ${label}`, 'info');
  },

  deleteDraftBill: (draftId: string) => {
    const current = get().currentBill;
    const nextDrafts = get().draftBills.filter((d) => d.id !== draftId);
    saveDraftBillsToStorage(nextDrafts);

    if (current?.id === draftId) {
      const fallback = nextDrafts[0] ?? null;
      saveActiveBillToStorage(fallback);
      set({
        draftBills: nextDrafts,
        currentBill: fallback,
        selectedOrderId: fallback?.id ?? null,
      });
    } else {
      set({ draftBills: nextDrafts });
    }
    useToastStore.getState().showToast('Draft bill closed', 'info');
  },

  deleteOrder: async (orderId: string) => {
    if (!orderId) return { ok: false, error: 'Missing order ID' };

    if (!isLocalOrderId(orderId)) {
      try {
        await ordersApi.delete(orderId);
      } catch (err: any) {
        const msg = err?.response?.data?.message || 'Failed to delete order';
        useToastStore.getState().showToast(msg, 'error');
        return { ok: false, error: msg };
      }
    }

    const nextDrafts = get().draftBills.filter((d) => d.id !== orderId);
    saveDraftBillsToStorage(nextDrafts);

    const isCurrent = get().currentBill?.id === orderId;
    if (isCurrent) {
      saveActiveBillToStorage(null);
    }

    set((s) => ({
      orders: s.orders.filter((o) => o.id !== orderId),
      draftBills: nextDrafts,
      currentBill: isCurrent ? null : s.currentBill,
      selectedOrderId: s.selectedOrderId === orderId ? null : s.selectedOrderId,
    }));

    useOrderSyncStore.getState().notifyOrderChange({
      type: 'delete',
      orderId,
      status: 'cancelled',
      at: new Date().toISOString(),
    });
    useToastStore.getState().showToast('Bill deleted successfully', 'success');
    return { ok: true };
  },
}));

export const refreshActiveOrdersOnly = async () => {
  try {
    const ordersResponse = await ordersApi.getAll({ page: 1, limit: 100 }).catch(() => ({ data: { data: [] } }));
    const orderList = Array.isArray(ordersResponse?.data?.data) ? ordersResponse.data.data : [];
    const fetchedOrders = orderList.map(normalizeCashierOrder);

    useCashierStore.setState((prev) => {
      let merged = [...fetchedOrders];
      if (prev.currentBill && isLocalOrderId(prev.currentBill.id)) {
        if (!merged.some((o) => o.id === prev.currentBill!.id)) {
          merged = [prev.currentBill, ...merged];
        }
      }
      return { orders: merged };
    });
  } catch {}
};

void hydrateCashierData();

useOrderSyncStore.subscribe((state) => {
  if (!state.lastEvent) return;
  void refreshActiveOrdersOnly();
  void useCashierStore.getState().fetchSettings();
});

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === 'restaurantos-order-sync') {
      void hydrateCashierData();
    }
  });

  useTenantStore.subscribe((tenantState) => {
    const activeBranch = tenantState.currentBranch;
    const activeRestaurant = tenantState.currentRestaurant;
    if (activeBranch || activeRestaurant) {
      useCashierStore.setState((prev) => ({
        restaurantInfo: buildRestaurantInfo(activeRestaurant, activeBranch, prev.restaurantInfo),
      }));
    }
  });
}

// ---- Selector helpers ----
export const selectUnpaidOrders = (state: CashierState) =>
  state.orders.filter(
    (o) => o.paymentStatus === 'unpaid' || o.paymentStatus === 'pending' || o.paymentStatus === 'partially_paid'
  );

