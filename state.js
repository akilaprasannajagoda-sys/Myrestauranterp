// ==========================================================================
// MODULE 01: GLOBAL ERP STATE & DATA STORE (PERSISTENT SETTINGS SUPPORTED)
// ==========================================================================

export let currentTenant = null;
export let currentTenantInfo = null;
export let currentUserRole = "owner"; // Available: owner, cashier, cook, waiter

export const erpState = {
  dishes: {},
  dishCategories: {},
  rawItems: {},
  rawCategories: {},
  tables: {},
  areas: {},
  suppliers: {},
  supplierPayments: {},
  grns: {},
  invoices: {},
  kitchenOrders: {},
  customerCredits: {},
  customers: {}, // 👤 Registered Customers & Loyalty CRM Store
  activeBills: {},
  pettyCash: {},
  employees: {},
  attendance: {},
  salaryAdvances: {},
  dayEndReports: {},
  dailySummaries: {},
  storeIssues: {},
  wastageLogs: {},
  settings: {
    scEnabled: false,
    scRate: 10,
    vatEnabled: false,
    vatRate: 18,
    cslEnabled: false,
    cslRate: 2.5,
    shiftHours: 8.0,
    paperWidth: "80mm", // 🛡️ Default Thermal Paper Width
  billSettleMode: "direct", // "direct" (1-Step) හෝ "two_step" (Guest Bill -> Settle Payment)
  inventoryMode: "recipe", // "recipe" (Auto-deduct by Recipe) හෝ "issue" (Daily Store Issue)
    loyaltyEnabled: true,
    loyaltyRate: 100, // Rs. 100 spent = 1 Loyalty Point
    silentPrintEnabled: true,
    printers: {
      p1: { name: "Main Cashier 1", device: "POS-80", bill: true, kot: false },
      p2: { name: "Hot Kitchen KOT", device: "POS80-Kitchen", bill: false, kot: true },
      p3: { name: "Juice & Bar KOT", device: "POS80-Bar", bill: false, kot: true },
      p4: { name: "Cashier 2 / Accounts", device: "POS80-Accounts", bill: false, kot: false }
    }
  }
};

export let activeBillId = "bill_default";
export let currentCategoryFilter = "ALL";
export let currentAreaFilter = "ALL";
export let lastReadyOrderCount = null;
export let activeSupplierLedgerId = null;

// Attendance Kiosk Camera State
export let kioskCameraStream = null;
export let todayLiveScans = [];

// 🛡️ CENTRAL SINGLE OFFLINE DATABASE INSTANCE (PREVENTS DB LOCK CONFLICTS)
export let sharedOfflineDB = null;
if (typeof Dexie !== 'undefined') {
  sharedOfflineDB = new Dexie("RestaurantERP_OfflineDB");
  sharedOfflineDB.version(1).stores({
    offlineInvoices: '++id, invoiceNumber, createdAt, synced',
    offlinePettyCash: '++id, timestamp, synced',
    offlineAttendance: '++id, date, synced'
  });
}

// Safe State Mutators
export function setCurrentTenant(val) {
  currentTenant = val;
}

export function setCurrentTenantInfo(val) {
  currentTenantInfo = val;
}

export function setCurrentUserRole(val) {
  currentUserRole = val;
}

export function setActiveBillId(val) {
  activeBillId = val;
}

export function setCurrentCategoryFilter(val) {
  currentCategoryFilter = val;
}

export function setCurrentAreaFilter(val) {
  currentAreaFilter = val;
}

export function setLastReadyOrderCount(val) {
  lastReadyOrderCount = val;
}

export function setActiveSupplierLedgerId(val) {
  activeSupplierLedgerId = val;
}

export function setKioskCameraStream(val) {
  kioskCameraStream = val;
}

export function setInventoryModeSetting(mode) {
  if (!erpState.settings) erpState.settings = {};
  erpState.settings.inventoryMode = (mode === "issue") ? "issue" : "recipe";
}
