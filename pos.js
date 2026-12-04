// ==========================================================================
// MODULE 11: POS ENGINE (CENTRAL PRINT HUB, FIFO QUEUE & ACTIVE FOCUS GUARD)
// 5-YEAR PRODUCTION HARDENED ARCHITECTURE (HIGH-CONTRAST PURE-BLACK RECEIPT)
// 🛡️ DUAL PAPER WIDTH (80MM / 58MM) & ZERO PERMISSION-DENIED SYNC ENGINE
// 🛡️ DUAL-LAYER MULTI-DEVICE KOT/BOT DE-DUPLICATION ENGINE
// ❌ KOT / BOT ORDER & ITEM CANCELLATION (VOID) ENGINE INTEGRATED
// 🔒 DYNAMIC TABLE-ORDER CHECKOUT HIDING GUARD (METHOD 01)
// 💳 MULTI-CARD (VISA/MASTER/AMEX/FRIMI) RECONCILIATION READY
// ⚡ ZERO-RACE-CONDITION BILL RESETS & OFFLINE FLOAT ENGINE
// 🚫 100% GHOST-CUSTOMER IMMUNE PERSISTENCE ENGINE
// ==========================================================================

import { get, onValue } from './vendor/firebase.bundle.js';
import { erpState, currentTenant, currentTenantInfo, activeBillId, setActiveBillId, currentCategoryFilter, setCurrentCategoryFilter } from './state.js';
import { showLiveToast, sendInvoiceViaWhatsApp, showCustomInputModal, getLocalDateString } from './utils.js';
import { convertRecipeQtyToBaseUnit, getDishStationTarget } from './menu.js';
import { formatReceiptRawText, formatStationOrderTicket, formatCancellationTicket, sendDirectSilentPrint } from './printer.js';

let dbRef = null;
let pushFn = null;
let updateFn = null;
let removeFn = null;
let setFn = null;
let localDBInstance = null;
let transactionFn = null;

let isOfflineSyncInProgress = false;
export let currentDiscountType = "fixed";

// 🔒 TABLE ORDER TAKING MODE
export let isTableOrderMode = false;

export function updatePreBillButtonVisibility() {
  const row = document.getElementById("posKitchenPreBillRow");
  const btnPre = document.getElementById("btnPrePrintBill");
  const isEnabled = !!erpState.settings?.preBillEnabled;
  if (btnPre) {
    if (isEnabled) btnPre.classList.remove("hidden");
    else btnPre.classList.add("hidden");
  }
  if (row) {
    row.className = isEnabled ? "grid grid-cols-2 gap-1.5" : "grid grid-cols-1 gap-1.5";
  }
}

export function setTableOrderMode(val) {
  isTableOrderMode = !!val;
  updateCheckoutButtonsVisibility();
}

export function updateCheckoutButtonsVisibility() {
  const btnPay = document.getElementById("btnCheckout");
  const checkoutRow = btnPay?.parentElement;
  let noticeEl = document.getElementById("posTableOrderModeNotice");

  if (!noticeEl && checkoutRow?.parentElement) {
    noticeEl = document.createElement("div");
    noticeEl.id = "posTableOrderModeNotice";
    noticeEl.className = "hidden p-2 rounded-xl bg-amber-50 border border-amber-200 text-center text-xs text-amber-900 font-bold shadow-xs";
    noticeEl.innerHTML = `<i class="fa-solid fa-bell-concierge mr-1 text-amber-600"></i> <span>Order Taking Mode: කෑම තෝරා "Send Kitchen" ඔබන්න. (බිල Settle කිරීම Cashier කවුන්ටරයෙන් පමණි)</span>`;
    checkoutRow.parentElement.appendChild(noticeEl);
  }

  if (isTableOrderMode) {
    if (checkoutRow) checkoutRow.classList.add("hidden");
    if (noticeEl) noticeEl.classList.remove("hidden");
  } else {
    if (checkoutRow) checkoutRow.classList.remove("hidden");
    if (noticeEl) noticeEl.classList.add("hidden");
  }
}

// Sidebar Listener
setTimeout(() => {
  document.getElementById("nav-pos")?.addEventListener("click", () => {
    setTableOrderMode(false);
  });
}, 300);

// Helper: Check Firebase Auth Session
function isAuthReady() {
  return !!(window.authInstance && window.authInstance.currentUser);
}

// Dual-Screen Web BroadcastChannel Fallback
const cfdBroadcastChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel("restaurant_customer_display") : null;

// Lock timer for Customer Display
let cfdSettledHoldUntil = 0;

// 🛡️ BACKGROUND FIFO PRINT QUEUE
let printJobQueue = [];
let isProcessingPrintQueue = false;

async function processPrintJobQueue() {
  if (isProcessingPrintQueue || printJobQueue.length === 0) return;
  isProcessingPrintQueue = true;

  while (printJobQueue.length > 0) {
    const currentJob = printJobQueue.shift();
    try {
      if (typeof currentJob === "function") {
        await currentJob();
      }
    } catch (err) {
      console.error("Print queue job execution error:", err);
    }
    await new Promise(resolve => setTimeout(resolve, 300));
  }

  isProcessingPrintQueue = false;
}

export function enqueuePrintJob(jobFn) {
  printJobQueue.push(jobFn);
  processPrintJobQueue();
}

export function initPosContext(dbRefInstance, pushMethod, updateMethod, removeMethod, setMethod, localDB, runTransactionMethod = null) {
  dbRef = dbRefInstance;
  pushFn = pushMethod;
  updateFn = updateMethod;
  removeFn = removeMethod;
  setFn = setMethod;
  localDBInstance = localDB;
  transactionFn = runTransactionMethod;
}

// 🖥️ DUAL SCREEN LIVE SYNC DISPATCHER
export function syncLiveCustomerDisplay(isSettled = false, paymentData = null) {
  const nowMs = Date.now();

  if (isSettled) {
    cfdSettledHoldUntil = nowMs + 10000;
  } else if (nowMs < cfdSettledHoldUntil) {
    return;
  }

  const currentBill = getActiveBillData();
  const discIn = document.getElementById("cartDiscountInput");
  const discVal = parseFloat(discIn ? discIn.value : (currentBill.discountVal || 0)) || 0;
  const oType = document.getElementById("orderType")?.value || currentBill.orderType || "Dine-in";
  
  const redeemIn = document.getElementById("cartLoyaltyRedeemInput");
  const loyaltyRedeemed = parseFloat(redeemIn ? redeemIn.value : (currentBill.loyaltyPointsRedeemed || 0)) || 0;

  const totals = calculateOrderTotals(currentBill.cart || [], currentDiscountType, discVal, oType, loyaltyRedeemed);

  const payload = {
    hotelName: currentTenantInfo?.hotelName || "Restaurant ERP",
    footerNote: currentTenantInfo?.footerNote || "*** Thank You! Please Visit Us Again ***",
    cart: isSettled ? (paymentData?.items || currentBill.cart || []) : (currentBill.cart || []),
    subtotal: totals.subtotal,
    discountAmount: totals.discountAmount + (totals.loyaltyDiscount || 0),
    scAmount: totals.scAmount,
    vatAmount: totals.vatAmount,
    cslAmount: totals.cslAmount,
    netTotal: totals.netTotal,
    isSettled: isSettled,
    paymentMethod: paymentData ? paymentData.method : (currentBill.selectedPayMethod || "cash"),
    cashTendered: paymentData ? paymentData.cashTendered : parseFloat(document.getElementById("cashTendered")?.value || 0),
    change: paymentData ? paymentData.change : parseFloat(document.getElementById("cashChangeVal")?.innerText?.replace(/[^\d.]/g, '') || 0)
  };

  if (window.electronAPI && window.electronAPI.syncCustomerDisplay) {
    window.electronAPI.syncCustomerDisplay(payload);
  }

  if (cfdBroadcastChannel) {
    cfdBroadcastChannel.postMessage(payload);
  }
}

// 🔒 UNIQUE NUMBER GENERATORS
export function generateCollisionProofInvoiceNumber() {
  const dStr = getLocalDateString().replace(/-/g, '').slice(2);
  const now = new Date();
  const timePart = String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0') + String(now.getSeconds()).padStart(2, '0');
  const salt = String(Math.floor(10 + Math.random() * 90));
  return `INV-${dStr}-${timePart}${salt}`;
}

export function generateCollisionProofEstimateNumber() {
  const now = new Date();
  const timePart = String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0') + String(now.getSeconds()).padStart(2, '0');
  const salt = String(Math.floor(100 + Math.random() * 900));
  return `EST-${timePart}-${salt}`;
}

export function setDiscountType(type) {
  currentDiscountType = type;
  const fixBtn = document.getElementById("discTypeFixedBtn");
  const pctBtn = document.getElementById("discTypePercentBtn");

  if (type === "fixed") {
    if (fixBtn) fixBtn.className = "px-2 py-0.5 rounded text-[10px] font-bold bg-purple-600 text-white shadow-xs cursor-pointer";
    if (pctBtn) pctBtn.className = "px-2 py-0.5 rounded text-[10px] font-bold bg-gray-200 text-gray-700 cursor-pointer";
  } else {
    if (pctBtn) pctBtn.className = "px-2 py-0.5 rounded text-[10px] font-bold bg-purple-600 text-white shadow-xs cursor-pointer";
    if (fixBtn) fixBtn.className = "px-2 py-0.5 rounded text-[10px] font-bold bg-gray-200 text-gray-700 cursor-pointer";
  }

  recalculateCartTotalsUI();
}

export function getActiveBillData() {
  if (erpState.activeBills && erpState.activeBills[activeBillId]) {
    return erpState.activeBills[activeBillId];
  }
  return {
    name: "Bill #1",
    orderType: "Dine-in",
    tableNo: "",
    waiterName: "",
    customerId: "",
    customerName: "",
    customerPhone: "",
    cart: [],
    discountType: "fixed",
    discountVal: 0,
    loyaltyPointsRedeemed: 0,
    selectedPayMethod: "cash"
  };
}

export async function persistActiveBillToCloud(updatedObj) {
  if (!erpState.activeBills) erpState.activeBills = {};
  if (!erpState.activeBills[activeBillId]) {
    erpState.activeBills[activeBillId] = {
      name: "Bill #1",
      orderType: "Dine-in",
      tableNo: "",
      waiterName: "",
      cart: [],
      discountType: "fixed",
      discountVal: 0,
      selectedPayMethod: "cash"
    };
  }
  Object.assign(erpState.activeBills[activeBillId], updatedObj, {
    updatedAt: new Date().toISOString()
  });
  
  if (!currentTenant || !activeBillId || !dbRef || !updateFn) return;
  
  const isDesktopPC = !!(window.electronAPI && window.electronAPI.printSilent);
  const billSnapshot = { ...erpState.activeBills[activeBillId] };
  delete billSnapshot._isLocalDraft;
  
  if (window.isRealCloudReady && window.isRealCloudReady()) {
    try {
      const cleanPatch = { ...updatedObj, updatedAt: new Date().toISOString() };
      delete cleanPatch._isLocalDraft;
      updateFn(dbRef(`tenants/${currentTenant}/activeBills/${activeBillId}`), cleanPatch).catch(() => {});
    } catch (err) {
      console.warn("Active bill sync queued offline:", err.message);
    }
  } else if (isDesktopPC && window.electronAPI && window.electronAPI.vaultSaveDirtyBill) {
    // Main PC එක Offline වෙලාවක Open Bill එකකට කෑම දැම්මොත් Hard Disk Vault එකේ ආරක්ෂා කරයි
    window.electronAPI.vaultSaveDirtyBill({
      tenantId: currentTenant,
      billKey: activeBillId,
      billData: billSnapshot,
      tableNo: billSnapshot.tableNo || "",
      updatedAt: new Date().toISOString()
    }).catch(() => {});
  }
}

export async function addNewBillTab() {
  cfdSettledHoldUntil = 0;
  setTableOrderMode(false);
  const keys = Object.keys(erpState.activeBills || {});
  const nextNum = keys.length + 1;
  const newKey = "bill_" + Date.now();

  const newBillPayload = {
    name: `Bill #${nextNum}`,
    orderType: "Dine-in",
    tableNo: "",
    waiterName: "",
    customerId: "",
    customerName: "",
    customerPhone: "",
    cart: [],
    discountType: "fixed",
    discountVal: 0,
    loyaltyPointsRedeemed: 0,
    selectedPayMethod: "cash",
    updatedAt: new Date().toISOString()
  };

  if (!erpState.activeBills) erpState.activeBills = {};
  erpState.activeBills[newKey] = newBillPayload;
  setActiveBillId(newKey);
  renderBillTabsBar();
  syncActiveBillToFormUI();

  if (dbRef && setFn && currentTenant && navigator.onLine && isAuthReady()) {
    try {
      setFn(dbRef(`tenants/${currentTenant}/activeBills/${newKey}`), newBillPayload).catch(() => {});
    } catch (e) {}
  }
}

export function switchBillTab(key) {
  cfdSettledHoldUntil = 0;
  setTableOrderMode(false);
  setActiveBillId(key);
  renderBillTabsBar();
  syncActiveBillToFormUI();
}

function extractTableNum(val) {
  if (!val) return null;
  const digits = String(val).replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : null;
}

export async function closeBillTab(key, ev) {
  if (ev) ev.stopPropagation();
  const keys = Object.keys(erpState.activeBills || {});
  if (keys.length <= 1) {
    showLiveToast("ℹ️ Bill Tab Notice", "අවම වශයෙන් එක් Bill Tab එකක්වත් තිබිය යුතුය.", "info", "fa-circle-info");
    return;
  }
  
  const b = erpState.activeBills[key];
  if (b && b.cart && b.cart.length > 0) {
    if (!confirm(`${b.name} හි කෑම ඇණවුම් අඩංගුයි. මෙම බිල ඉවත් කිරීමට අවශ්‍යද?`)) {
      return;
    }
  }
  
  if (b && b.tableNo) {
    const allTablesToRelease = [b.tableNo, ...(b.mergedTables || [])];
    allTablesToRelease.forEach(tblNumStr => {
      const tNum = extractTableNum(tblNumStr);
      const hasOtherBillsOnTable = Object.entries(erpState.activeBills || {}).some(
        ([k, bill]) => k !== key && (extractTableNum(bill.tableNo) === tNum || (bill.mergedTables && bill.mergedTables.some(m => extractTableNum(m) === tNum))) && bill.cart && bill.cart.length > 0
      );
      if (!hasOtherBillsOnTable) {
        const matchedTable = Object.entries(erpState.tables || {}).find(([id, t]) => extractTableNum(t.tableNo) === tNum);
        if (matchedTable) {
          matchedTable[1].status = "Available";
          delete matchedTable[1].mergedInto;
          delete matchedTable[1].mergedWith;
          if (dbRef && updateFn && currentTenant && navigator.onLine && isAuthReady()) {
            updateFn(dbRef(`tenants/${currentTenant}/tables/${matchedTable[0]}`), {
              status: "Available",
              mergedInto: null,
              mergedWith: null
            }).catch(() => {});
          }
        }
      }
    });
  }
  
  delete erpState.activeBills[key];
  
  if (dbRef && removeFn && currentTenant && navigator.onLine && isAuthReady()) {
    try {
      removeFn(dbRef(`tenants/${currentTenant}/activeBills/${key}`)).catch(() => {});
    } catch (e) {}
  }
  if (activeBillId === key) {
    const remain = Object.keys(erpState.activeBills);
    setActiveBillId(remain[0]);
  }
  renderBillTabsBar();
  syncActiveBillToFormUI();
}

export function renderBillTabsBar() {
  const container = document.getElementById("billTabsList");
  if (!container) return;
  container.innerHTML = "";
  
  const allActiveBills = Object.entries(erpState.activeBills || {});
  
  allActiveBills.forEach(([key, billObj]) => {
    const isCurrent = key === activeBillId;
    const cartArr = billObj.cart || [];
    const itemCount = cartArr.reduce((total, i) => total + (parseInt(i.qty) || 0), 0);
    const hasActiveOrders = itemCount > 0;
    const isMergedBill = Array.isArray(billObj.mergedTables) && billObj.mergedTables.length > 0;
    
    const tabBtn = document.createElement("div");
    tabBtn.className = `px-2.5 py-1 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 border select-none transition ${
      isCurrent 
        ? isMergedBill ? "bg-purple-700 text-white border-purple-700 shadow-sm" : "bg-blue-600 text-white border-blue-600 shadow-sm" 
        : isMergedBill
          ? "bg-purple-50 text-purple-900 border-purple-300 hover:bg-purple-100"
          : hasActiveOrders
            ? "bg-yellow-50 text-yellow-900 border-yellow-300 hover:bg-yellow-100"
            : "bg-gray-100 text-gray-600 border-gray-200 hover:bg-gray-200"
    }`;
    tabBtn.onclick = () => switchBillTab(key);
    
    let label = billObj.tableNo ? `Table ${billObj.tableNo}` : billObj.name;
    if (isMergedBill) {
      label = `🔗 Table ${billObj.tableNo} (+${billObj.mergedTables.join(', +')})`;
    }
    
    tabBtn.innerHTML = `
      <div class="flex items-center gap-1">
        ${hasActiveOrders ? `<span class="w-2 h-2 rounded-full ${isCurrent ? 'bg-white' : isMergedBill ? 'bg-purple-600' : 'bg-yellow-500'} animate-pulse"></span>` : ''}
        <span>${label}</span>
      </div>
      <span class="text-[9px] px-1.5 py-0.2 rounded-full font-black ${isCurrent ? 'bg-black/30 text-white' : 'bg-gray-200 text-gray-800'}">${itemCount}</span>
      ${allActiveBills.length > 1 ? `<i class="fa-solid fa-xmark hover:text-red-400 text-xs ml-0.5 p-0.5 cursor-pointer" onclick="closeBillTab('${key}', event)"></i>` : ""}
    `;
    container.appendChild(tabBtn);
  });
}

// 🛡️ SYNC BILL TO FORM UI (100% GHOST CUSTOMER RESET FIXED)
export function syncActiveBillToFormUI() {
  const currentBill = getActiveBillData();
  const oType = document.getElementById("orderType");
  const oTab = document.getElementById("orderTable");
  const bTitle = document.getElementById("currentBillTitle");
  const bSub = document.getElementById("currentBillSubtitle");
  const discIn = document.getElementById("cartDiscountInput");

  const activeEl = document.activeElement;

  if (oType && activeEl !== oType) oType.value = currentBill.orderType || "Dine-in";
  if (oTab && activeEl !== oTab) oTab.value = currentBill.tableNo || "";
  if (discIn && activeEl !== discIn) discIn.value = currentBill.discountVal || "";

  setDiscountType(currentBill.discountType || "fixed");
  
  const label = currentBill.tableNo ? `Table ${currentBill.tableNo}` : currentBill.name;
  if (bTitle) bTitle.innerHTML = `<i class="fa-solid fa-receipt text-blue-600"></i> ${label}`;
  if (bSub) bSub.innerText = `${currentBill.orderType} (Table: ${currentBill.tableNo || 'N/A'}${currentBill.waiterName ? ' | ' + currentBill.waiterName : ''})`;

  // 🛡️ Clean Customer CRM Linking (No stale text retention)
  const badgeContainer = document.getElementById("posSelectedCustomerBadge");
  const nameLabel = document.getElementById("posSelectedCustomerName");
  const pointsBadge = document.getElementById("posSelectedCustomerPoints");
  const hiddenId = document.getElementById("posAttachedCustomerId");
  const redeemBox = document.getElementById("posLoyaltyRedeemBox");
  const redeemInput = document.getElementById("cartLoyaltyRedeemInput");

  if (currentBill.customerId && erpState.customers && erpState.customers[currentBill.customerId]) {
    const cust = erpState.customers[currentBill.customerId];
    if (hiddenId) hiddenId.value = currentBill.customerId;
    if (nameLabel) nameLabel.innerText = `${cust.name} (${cust.phone})`;
    if (pointsBadge) pointsBadge.innerText = `⭐ ${cust.loyaltyPoints || 0} Points Available`;
    if (badgeContainer) badgeContainer.classList.remove("hidden");
    if (redeemBox) redeemBox.classList.remove("hidden");
    if (redeemInput && activeEl !== redeemInput) {
      redeemInput.value = currentBill.loyaltyPointsRedeemed || "";
      redeemInput.max = cust.loyaltyPoints || 0;
    }
  } else {
    // 🛡️ WIPE EVERYTHING COMPLETELY
    if (badgeContainer) badgeContainer.classList.add("hidden");
    if (redeemBox) redeemBox.classList.add("hidden");
    if (hiddenId) hiddenId.value = "";
    if (nameLabel) nameLabel.innerText = "";
    if (pointsBadge) pointsBadge.innerText = "";
    if (redeemInput && activeEl !== redeemInput) redeemInput.value = "";
  }

  selectPayMethod(currentBill.selectedPayMethod || "cash", false);
  renderCartItemsUI();
  syncLiveCustomerDisplay();
  updateCheckoutButtonsVisibility();
}

export async function updateCurrentBillSettings() {
  const orderType = document.getElementById("orderType")?.value || "Dine-in";
  const tableNo = document.getElementById("orderTable")?.value.trim() || "";
  
  let matchedWaiter = "";
  if (tableNo) {
    const tObj = Object.values(erpState.tables || {}).find(t => t.tableNo === tableNo);
    if (tObj && tObj.assignedWaiter) {
      matchedWaiter = tObj.assignedWaiter;
    }
  }
  
  const bTitle = document.getElementById("currentBillTitle");
  const bSub = document.getElementById("currentBillSubtitle");
  const label = tableNo ? `Table ${tableNo}` : (getActiveBillData().name || "Bill #1");
  if (bTitle) bTitle.innerHTML = `<i class="fa-solid fa-receipt text-blue-600"></i> ${label}`;
  if (bSub) bSub.innerText = `${orderType} (Table: ${tableNo || 'N/A'}${matchedWaiter ? ' | ' + matchedWaiter : ''})`;
  
  await persistActiveBillToCloud({
    orderType: orderType,
    tableNo: tableNo,
    waiterName: matchedWaiter
  });
  
  if (tableNo) {
    const matchedTable = Object.entries(erpState.tables || {}).find(([id, t]) => t.tableNo === tableNo);
    if (matchedTable) {
      matchedTable[1].status = "Occupied";
      if (dbRef && updateFn && currentTenant && navigator.onLine && isAuthReady()) {
        updateFn(dbRef(`tenants/${currentTenant}/tables/${matchedTable[0]}`), { status: "Occupied" }).catch(() => {});
      }
    }
  }
  
  renderBillTabsBar();
  recalculateCartTotalsUI();
}

export function onPosSearchInput() {
  renderPOSDishesGrid();
}

export function filterPosByCategory(categoryName) {
  setCurrentCategoryFilter(categoryName);
  renderDishCategoriesFilterUI();
  renderPOSDishesGrid();
}

const POS_COLOR_PALETTE = [
  { solidBg: "#2563eb", softBg: "#eff6ff", border: "#93c5fd", text: "#1e3a8a", badgeBg: "#dbeafe", badgeText: "#1d4ed8" }, // Blue
  { solidBg: "#d97706", softBg: "#fffbeb", border: "#fcd34d", text: "#78350f", badgeBg: "#fef3c7", badgeText: "#b45309" }, // Amber
  { solidBg: "#059669", softBg: "#ecfdf5", border: "#6ee7b7", text: "#064e3b", badgeBg: "#d1fae5", badgeText: "#047857" }, // Emerald
  { solidBg: "#7c3aed", softBg: "#f5f3ff", border: "#c4b5fd", text: "#4c1d95", badgeBg: "#ede9fe", badgeText: "#6d28d9" }, // Purple
  { solidBg: "#e11d48", softBg: "#fff1f2", border: "#fda4af", text: "#881337", badgeBg: "#ffe4e6", badgeText: "#be123c" }, // Rose
  { solidBg: "#0d9488", softBg: "#f0fdfa", border: "#5eead4", text: "#134e4a", badgeBg: "#ccfbf1", badgeText: "#0f766e" }, // Teal
  { solidBg: "#4f46e5", softBg: "#eef2ff", border: "#a5b4fc", text: "#312e81", badgeBg: "#e0e7ff", badgeText: "#4338ca" }, // Indigo
  { solidBg: "#ea580c", softBg: "#fff7ed", border: "#fdba74", text: "#7c2d12", badgeBg: "#ffedd5", badgeText: "#c2410c" } // Orange
];

function getCategoryColorTheme(categoryName) {
  const cleanName = (categoryName || "").toLowerCase().trim();
  const cats = Object.values(erpState.dishCategories || {});
  const idx = cats.findIndex(c => (c.name || "").toLowerCase().trim() === cleanName);
  if (idx >= 0) {
    return POS_COLOR_PALETTE[idx % POS_COLOR_PALETTE.length];
  }
  let hash = 0;
  for (let i = 0; i < cleanName.length; i++) {
    hash = cleanName.charCodeAt(i) + ((hash << 5) - hash);
  }
  return POS_COLOR_PALETTE[Math.abs(hash) % POS_COLOR_PALETTE.length];
}

export function renderDishCategoriesFilterUI() {
  const container = document.getElementById("categoryFilters");
  if (!container) return;
  container.innerHTML = "";
  
const isAllActive = currentCategoryFilter === "ALL";
const allButton = document.createElement("button");
allButton.className = "rounded-2xl whitespace-nowrap font-black transition cursor-pointer active:scale-95";
allButton.style.cssText = isAllActive ?
  "padding: 12px 20px; font-size: 15px; background-color: #0f172a; color: #ffffff; border: 2px solid #0f172a; box-shadow: 0 4px 10px rgba(0,0,0,0.2);" :
  "padding: 12px 20px; font-size: 15px; background-color: #ffffff; color: #1e293b; border: 2px solid #cbd5e1;";
allButton.innerText = "All Items";
allButton.onclick = () => filterPosByCategory("ALL");
container.appendChild(allButton);

Object.entries(erpState.dishCategories || {}).forEach(([id, cat]) => {
  const theme = getCategoryColorTheme(cat.name);
  const isActive = currentCategoryFilter === cat.name;
  const b = document.createElement("button");
  b.className = "rounded-2xl whitespace-nowrap font-black transition cursor-pointer active:scale-95";
  b.style.cssText = isActive ?
    `padding: 12px 20px; font-size: 15px; background-color: ${theme.solidBg}; color: #ffffff; border: 2px solid #0f172a; box-shadow: 0 4px 10px rgba(0,0,0,0.2);` :
    `padding: 12px 20px; font-size: 15px; background-color: ${theme.badgeBg}; color: ${theme.text}; border: 2px solid ${theme.border};`;
  b.innerText = cat.name;
  b.onclick = () => filterPosByCategory(cat.name);
  container.appendChild(b);
});
}

export function checkDishStockAvailability(dish) {
  if (erpState.settings?.inventoryMode === "issue") {
    return { isAvailable: true, portionsLeft: 999, outMaterialName: "" };
  }

  if (!dish.ingredients || !Array.isArray(dish.ingredients) || dish.ingredients.length === 0) {
    return { isAvailable: true, portionsLeft: 999, outMaterialName: "" };
  }

  let minPortions = 999999;
  let outMaterial = "";

  for (const ing of dish.ingredients) {
    const raw = erpState.rawItems[ing.rawId];
    if (!raw) continue;

    const availableStock = parseFloat(raw.stock || 0);
    const convertedPerPortion = convertRecipeQtyToBaseUnit(raw.unit, ing.qty, ing.unit);

    if (convertedPerPortion > 0) {
      const portions = Math.floor(availableStock / convertedPerPortion);
      if (portions < minPortions) {
        minPortions = portions;
        outMaterial = raw.name;
      }
    }
  }

  return {
    isAvailable: minPortions > 0,
    portionsLeft: minPortions === 999999 ? 999 : minPortions,
    outMaterialName: outMaterial
  };
}

export function renderPOSDishesGrid() {
  const container = document.getElementById("posGrid");
  const searchInput = document.getElementById("posSearchInput");
  const searchQuery = (searchInput?.value || "").toLowerCase().trim();
  if (!container) return;
  container.innerHTML = "";

  let dishesObj = erpState.dishes || {};
  if (Object.keys(dishesObj).length === 0) {
    try {
      const cached = localStorage.getItem("cached_erp_dishes");
      if (cached) {
        dishesObj = JSON.parse(cached);
        erpState.dishes = dishesObj;
      }
    } catch (e) {}
  }

  const dishesList = Object.entries(dishesObj).filter(([id, dish]) => {
    const matchesCategory = searchQuery 
      ? true 
      : (currentCategoryFilter === "ALL" || (dish.category || "").toLowerCase().trim() === currentCategoryFilter.toLowerCase().trim());

    const dishName = (dish.name || "").toLowerCase();
    const dishCategory = (dish.category || "").toLowerCase();
    const matchesQuery = !searchQuery || dishName.includes(searchQuery) || dishCategory.includes(searchQuery);

    return matchesCategory && matchesQuery;
  });

  if (dishesList.length === 0) {
    container.innerHTML = `<div class="col-span-full py-12 text-center text-xs text-gray-400 bg-white rounded-2xl border border-gray-200">කෑම වර්ග හමු නොවුණි... (Menu එකට කෑම ඇතුළත් කරන්න)</div>`;
    return;
  }

  dishesList.forEach(([dishId, dish]) => {
    const stockInfo = checkDishStockAvailability(dish);
    const isOut = !stockInfo.isAvailable;
    const isLow = stockInfo.isAvailable && stockInfo.portionsLeft <= 3 && stockInfo.portionsLeft > 0;
    const station = getDishStationTarget(dishId);
    const isBar = station === "bar";

const theme = getCategoryColorTheme(dish.category);
const cardElem = document.createElement("div");
cardElem.className = `p-2 rounded-xl transition select-none flex flex-col justify-between ${
      isOut 
        ? "bg-gray-100 border-2 border-red-200 opacity-60 cursor-not-allowed" 
        : "shadow-2xs cursor-pointer active:scale-95"
    }`;

if (!isOut) {
  cardElem.style.cssText = `background-color: ${theme.softBg}; border: 1.5px solid ${theme.border}; border-left: 4px solid ${theme.solidBg};`;
}

cardElem.onclick = () => {
  if (isOut) {
    showLiveToast("🚫 Out of Stock", `${dish.name} සඳහා අවශ්‍ය ${stockInfo.outMaterialName} තොග අවසන් වී ඇත!`, "warning", "fa-ban");
    return;
  }
  addDishToActiveCart(dishId, dish);
};

cardElem.innerHTML = `
      <div>
        <div class="flex justify-between items-center gap-1">
          <span style="${isOut ? '' : `background-color: ${theme.badgeBg}; color: ${theme.badgeText};`}" class="text-[8.5px] font-black px-1.5 py-0.2 rounded uppercase truncate">
            ${isBar ? '🍹 ' + (dish.category || 'Bar') : (dish.category || 'Kitchen')}
          </span>
          ${
            isOut 
              ? `<span class="text-[8px] bg-red-500 text-white font-black px-1 py-0.2 rounded uppercase animate-pulse shrink-0">Out</span>`
              : isLow 
                ? `<span class="text-[8px] bg-yellow-100 text-yellow-800 font-bold px-1 py-0.2 rounded uppercase shrink-0">${stockInfo.portionsLeft} Left</span>`
                : ''
           }
        </div>
        <h4 class="font-bold text-[11px] text-gray-900 mt-1 line-clamp-2 leading-tight">${dish.name}</h4>
      </div>
      <div class="mt-1.5 flex items-center justify-between">
        <span style="${isOut ? '' : `color: ${theme.solidBg};`}" class="font-black text-[11px]">Rs. ${parseFloat(dish.price).toFixed(2)}</span>
        <div style="${isOut ? '' : `background-color: ${theme.solidBg}; color: #ffffff;`}" class="w-5 h-5 rounded-md ${isOut ? 'bg-gray-300 text-gray-500' : ''} flex items-center justify-center text-[10px]">
          <i class="fa-solid ${isOut ? 'fa-ban' : 'fa-plus'}"></i>
        </div>
      </div>
    `;
    container.appendChild(cardElem);
  });
}

export async function addDishToActiveCart(dishId, dish) {
  cfdSettledHoldUntil = 0;
  const currentBill = getActiveBillData();
  const cartList = currentBill.cart ? [...currentBill.cart] : [];
  const foundItem = cartList.find(i => i.dishId === dishId);

  if (foundItem) {
    foundItem.qty = (parseInt(foundItem.qty) || 0) + 1;
    foundItem.sentQty = parseInt(foundItem.sentQty) || 0;
  } else {
    cartList.push({
      dishId: dishId,
      name: dish.name,
      price: parseFloat(dish.price),
      qty: 1,
      sentQty: 0,
      note: ""
    });
  }

currentBill.cart = cartList;
renderCartItemsUI();
recalculateCartTotalsUI();
renderBillTabsBar();

const isDesktopPC = !!(window.electronAPI && window.electronAPI.printSilent);
if (isDesktopPC) {
  persistActiveBillToCloud({ cart: cartList });
  if (currentBill.tableNo && dbRef && updateFn && currentTenant && window.isRealCloudReady && window.isRealCloudReady()) {
    const matchedTable = Object.entries(erpState.tables || {}).find(([id, t]) => t.tableNo === currentBill.tableNo);
    if (matchedTable) {
      updateFn(dbRef(`tenants/${currentTenant}/tables/${matchedTable[0]}`), { status: "Occupied" }).catch(() => {});
    }
  }
}

syncLiveCustomerDisplay();
}

// 🛡️ KDS (KITCHEN DISPLAY) REALTIME CANCELLATION SYNC HELPER
export async function markKDSItemAsCancelled(tableNo, dishId, dishName, cancelQty, reason) {
  if (!dbRef || !updateFn || !currentTenant) return;

  const cleanTargetNo = String(tableNo || "").replace(/\D/g, "");
  const activeKitchenOrders = Object.entries(erpState.kitchenOrders || {});

  for (const [orderId, order] of activeKitchenOrders) {
    const cleanOrderNo = String(order.tableNo || "").replace(/\D/g, "");
    const isTableMatch = (cleanTargetNo && cleanOrderNo === cleanTargetNo) || (String(order.tableNo || '').trim().toLowerCase() === String(tableNo || '').trim().toLowerCase());

    if (order.status === "Cooking" && isTableMatch && Array.isArray(order.items)) {
      let itemModified = false;
      const updatedItems = order.items.map(item => {
        if ((item.dishId === dishId || item.name === dishName) && !item.isCancelled && !itemModified) {
          itemModified = true;
          return {
            ...item,
            isCancelled: true,
            cancelReason: reason,
            cancelledQty: cancelQty
          };
        }
        return item;
      });

      if (itemModified) {
        try {
          await updateFn(dbRef(`tenants/${currentTenant}/kitchenOrders/${orderId}`), {
            items: updatedItems
          });
          if (erpState.kitchenOrders[orderId]) {
            erpState.kitchenOrders[orderId].items = updatedItems;
          }
        } catch (e) {
          console.warn("KDS Cancel sync error:", e.message);
        }
        break;
      }
    }
  }
}

// 🛡️ REPAIRED: SMART CHANGE CART QTY (INTERCEPTS SENT ITEMS FOR VOID / CANCELLATION)
export async function changeCartQty(dishId, stepDelta) {
  cfdSettledHoldUntil = 0;
  const currentBill = getActiveBillData();
  let cartList = currentBill.cart ? [...currentBill.cart] : [];
  const targetItem = cartList.find(i => i.dishId === dishId);
  if (!targetItem) return;

  const currentQty = parseInt(targetItem.qty) || 0;
  const sentQty = parseInt(targetItem.sentQty) || 0;
  const unsentQty = Math.max(0, currentQty - sentQty);

  // ❌ අවස්ථාව 1: කුස්සියට/බාර් එකට දැනටමත් යවා ඇති කෑමක් අවලංගු කිරීම (Cancellation Workflow)
  if (stepDelta < 0 && unsentQty === 0 && sentQty > 0) {
    const cancelQty = Math.min(sentQty, Math.abs(stepDelta));

    // Client කෑම අවලංගු කිරීමට හේතුව විමසීම
    const reason = await showCustomInputModal(
      `Cancel KOT/BOT: ${targetItem.name}`,
      "උදා: Guest changed mind / Order delayed",
      "",
      `Table ${currentBill.tableNo || 'N/A'} සඳහා යැවූ කෑම අවලංගු කිරීමට හේතුව ඇතුළත් කරන්න`,
      "fa-ban"
    );

    if (!reason || !reason.trim()) {
      showLiveToast("ℹ️ Cancellation Aborted", "හේතුවක් ඇතුළත් නොකළ බැවින් අවලංගු කිරීම නැවතුණි.", "info", "fa-circle-info");
      return;
    }

    const cancelReason = reason.trim();
    const station = getDishStationTarget(dishId);

    // 1. KDS (Kitchen Display) එකේ අදාළ Item එක Cancelled ලෙස ලකුණු කිරීම
    await markKDSItemAsCancelled(currentBill.tableNo, targetItem.dishId, targetItem.name, cancelQty, cancelReason);

    // 2. Kitchen හෝ Bar Printer එක වෙත CANCEL SLIP එකක් යැවීම
    const cancelPayload = {
      tableNo: currentBill.tableNo || "N/A",
      orderType: currentBill.orderType || "Dine-in",
      waiterName: currentBill.waiterName || "",
      timestamp: new Date().toISOString(),
      items: [{
        dishId: targetItem.dishId,
        name: targetItem.name,
        qty: cancelQty,
        reason: cancelReason,
        station: station
      }]
    };

    enqueuePrintJob(async () => {
      const pr = erpState.settings?.printers || {};
      const targetPrinter = station === "bar" 
        ? (pr.p3?.device || pr.p1?.device || "").trim() 
        : (pr.p2?.device || pr.p1?.device || "").trim();

      const htmlSlip = formatCancellationTicket(cancelPayload, station === "bar" ? "BOT" : "KOT");
      await sendDirectSilentPrint(targetPrinter, htmlSlip);
    });

    // 3. Cart එකේ Qty සහ sentQty අඩු කිරීම
    const newQty = currentQty - cancelQty;
    const newSentQty = sentQty - cancelQty;

    if (newQty <= 0) {
      cartList = cartList.filter(i => i.dishId !== dishId);
    } else {
      targetItem.qty = newQty;
      targetItem.sentQty = Math.max(0, newSentQty);
    }

    showLiveToast("❌ Order Cancelled", `${targetItem.name} x${cancelQty} අවලංගු කර කුස්සියට/බාර් එකට දැනුම් දෙන ලදී.`, "warning", "fa-ban");

  } else if (stepDelta < 0 && unsentQty > 0) {
    // 🛡️ අවස්ථාව 2: තවම කුස්සියට නොයැවූ කොටසක් අඩු කිරීම (සාමාන්‍ය අඩු කිරීම)
    const newQty = currentQty - 1;
    if (newQty <= 0) {
      cartList = cartList.filter(i => i.dishId !== dishId);
    } else {
      targetItem.qty = newQty;
      targetItem.sentQty = Math.min(sentQty, newQty);
    }
} else if (stepDelta > 0) {
  // 🛡️ අවස්ථාව 3: Qty එක වැඩි කිරීම
  targetItem.qty = currentQty + stepDelta;
}

currentBill.cart = cartList;
renderCartItemsUI();
recalculateCartTotalsUI();
renderBillTabsBar();

const isDesktopPC = !!(window.electronAPI && window.electronAPI.printSilent);
const wasSentItemVoided = (stepDelta < 0 && unsentQty === 0 && sentQty > 0);
if (isDesktopPC || wasSentItemVoided) {
  persistActiveBillToCloud({ cart: cartList });
}
syncLiveCustomerDisplay();
}

export async function updateCartItemNote(dishId) {
  const currentBill = getActiveBillData();
  const cartList = currentBill.cart ? [...currentBill.cart] : [];
  const targetItem = cartList.find(i => i.dishId === dishId);
  if (!targetItem) return;

  const newNote = await showCustomInputModal(
    `Order Note: ${targetItem.name}`,
    "උදා: Less Spicy, No Ice, Extra Gravy",
    targetItem.note || "",
    "කුස්සියට යැවිය යුතු සටහන ඇතුළත් කරන්න",
    "fa-note-sticky"
  );

  if (newNote !== null) {
    targetItem.note = newNote.trim();
    await persistActiveBillToCloud({ cart: cartList });
    renderCartItemsUI();
    syncLiveCustomerDisplay();
  }
}

// 🛡️ REPAIRED: CLEAR CURRENT CART (PROMPTS AND CANCELS SENT ITEMS AUTOMATICALLY)
export async function clearCurrentCart() {
  const currentBill = getActiveBillData();
  const cartList = currentBill.cart || [];
  if (cartList.length === 0) return;

  const hasSentItems = cartList.some(i => (parseInt(i.sentQty) || 0) > 0);

  if (hasSentItems) {
    const confirmMsg = "මෙම බිලේ කුස්සියට/බාර් එකට යැවූ කෑම (Sent KOT/BOT) අඩංගුයි. සියල්ල අවලංගු කිරීමට (Cancel KOT/BOT) අවශ්‍යද?";
    if (!confirm(confirmMsg)) return;

    const reason = await showCustomInputModal(
      "Cancel Entire Order",
      "උදා: Guest Left / Table Cancelled",
      "",
      "මුළු ඇණවුමම අවලංගු කිරීමට හේතුව ඇතුළත් කරන්න",
      "fa-ban"
    );

    if (!reason || !reason.trim()) {
      showLiveToast("ℹ️ Action Cancelled", "හේතුවක් ඇතුළත් නොකළ බැවින් ක්‍රියාවලිය නැවතුණි.", "info", "fa-circle-info");
      return;
    }

    const cancelReason = reason.trim();
    const kitchenCancelItems = [];
    const barCancelItems = [];

    for (const item of cartList) {
      const sentQ = parseInt(item.sentQty) || 0;
      if (sentQ > 0) {
        const station = getDishStationTarget(item.dishId);
        await markKDSItemAsCancelled(currentBill.tableNo, item.dishId, item.name, sentQ, cancelReason);
        const pItem = { dishId: item.dishId, name: item.name, qty: sentQ, reason: cancelReason, station };
        if (station === "bar") barCancelItems.push(pItem);
        else kitchenCancelItems.push(pItem);
      }
    }

    // Print Void Slips to respective stations
    enqueuePrintJob(async () => {
      const pr = erpState.settings?.printers || {};
      const kitchenPrinter = (pr.p2?.device || pr.p1?.device || "").trim();
      const barPrinter = (pr.p3?.device || pr.p1?.device || "").trim();

      if (kitchenCancelItems.length > 0) {
        const htmlSlip = formatCancellationTicket({
          tableNo: currentBill.tableNo || "N/A",
          orderType: currentBill.orderType || "Dine-in",
          waiterName: currentBill.waiterName || "",
          timestamp: new Date().toISOString(),
          items: kitchenCancelItems
        }, "KOT");
        await sendDirectSilentPrint(kitchenPrinter, htmlSlip);
      }

      if (barCancelItems.length > 0) {
        const htmlSlip = formatCancellationTicket({
          tableNo: currentBill.tableNo || "N/A",
          orderType: currentBill.orderType || "Dine-in",
          waiterName: currentBill.waiterName || "",
          timestamp: new Date().toISOString(),
          items: barCancelItems
        }, "BOT");
        await sendDirectSilentPrint(barPrinter, htmlSlip);
      }
    });

    showLiveToast("❌ Order Cancelled", "සියලුම කෑම අවලංගු කර කුස්සියට හා බාර් එකට දැනුම් දෙන ලදී.", "warning", "fa-ban");
  } else {
    if (!confirm("Cart එක හිස් කිරීමට අවශ්‍යද?")) return;
  }

  currentBill.cart = [];
  currentBill.discountVal = 0;
  currentBill.loyaltyPointsRedeemed = 0;

  renderCartItemsUI();
  recalculateCartTotalsUI();
  renderBillTabsBar();

  await persistActiveBillToCloud({ cart: [], discountVal: 0, loyaltyPointsRedeemed: 0 });
  const discIn = document.getElementById("cartDiscountInput");
  const redeemIn = document.getElementById("cartLoyaltyRedeemInput");
  if (discIn) discIn.value = "";
  if (redeemIn) redeemIn.value = "";
  syncLiveCustomerDisplay();
}

export function renderCartItemsUI() {
  const currentBill = getActiveBillData();
  const cartList = currentBill.cart || [];
  const container = document.getElementById("cartItems");
  const btnKOT = document.getElementById("btnSendKitchen");
  const btnPrintKOT = document.getElementById("btnPrintKOT");
  const btnPrePrint = document.getElementById("btnPrePrintBill");
  const btnPay = document.getElementById("btnCheckout");
  const btnWACheckout = document.getElementById("btnWhatsAppCheckout");
  if (!container) return;

  let hasUnsentDelta = false;

  if (cartList.length === 0) {
    container.innerHTML = `<p class="text-center text-gray-400 py-3 text-[11px]">Cart එක හිස්ය. කෑම වර්ගයක් තෝරන්න.</p>`;
    if (btnKOT) btnKOT.disabled = true;
    if (btnPrintKOT) btnPrintKOT.disabled = true;
    if (btnPrePrint) btnPrePrint.disabled = true;
    if (btnPay) btnPay.disabled = true;
    if (btnWACheckout) btnWACheckout.disabled = true;
  } else {
    container.innerHTML = "";
    cartList.forEach(item => {
      const q = parseInt(item.qty) || 0;
      const sent = parseInt(item.sentQty) || 0;
      const diff = q - sent;

      if (diff > 0) hasUnsentDelta = true;

      const station = getDishStationTarget(item.dishId);
      const isBar = station === "bar";

      const rowElem = document.createElement("div");
      rowElem.className = "p-2 rounded-xl bg-gray-50 border border-gray-200 space-y-1";
rowElem.innerHTML = `
        <div class="flex items-center justify-between gap-1.5">
          <div class="truncate flex-1 min-w-0 pr-1">
            <p class="font-extrabold text-gray-900 truncate text-xs">${item.name}</p>
            <div class="flex items-center gap-1 text-[10px] mt-0.5">
              <span class="text-gray-500 font-semibold">Rs. ${item.price.toFixed(2)}</span>
              <span class="text-[8.5px] px-1 rounded font-extrabold ${isBar ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}">${isBar ? 'BOT' : 'KOT'}</span>
              ${sent > 0 ? `<span class="text-green-700 bg-green-100 px-1 rounded font-bold">Sent: ${sent}</span>` : ''}
              ${diff > 0 ? `<span class="text-yellow-800 bg-yellow-100 px-1 rounded font-bold animate-pulse">+${diff}</span>` : ''}
            </div>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button onclick="changeCartQty('${item.dishId}', -1)" title="${sent >= q ? 'Cancel Sent Item' : 'Decrease Qty'}" class="w-7 h-7 rounded-lg bg-white border-2 border-gray-300 ${sent >= q ? 'text-red-600 border-red-300 font-black' : 'text-gray-800'} flex items-center justify-center font-black text-sm cursor-pointer active:scale-95">-</button>
            <span class="font-black text-sm w-5 text-center">${q}</span>
            <button onclick="changeCartQty('${item.dishId}', 1)" class="w-7 h-7 rounded-lg bg-white border-2 border-gray-300 text-gray-800 flex items-center justify-center font-black text-sm cursor-pointer active:scale-95">+</button>
          </div>
          <div class="font-black text-gray-900 text-xs text-right w-16 shrink-0">
            Rs. ${(item.price * q).toFixed(2)}
          </div>
        </div>
        <div class="flex items-center justify-between text-[10px] text-gray-500 pt-1 border-t border-gray-200">
          <span class="italic text-purple-700 font-semibold truncate flex-1 pr-2">${item.note ? '📝 ' + item.note : 'No notes'}</span>
          <button onclick="updateCartItemNote('${item.dishId}')" class="bg-blue-50 text-blue-700 border border-blue-200 px-2 py-1 rounded-lg font-bold hover:bg-blue-100 cursor-pointer active:scale-95">
            <i class="fa-solid fa-pen-to-square"></i> Note
          </button>
        </div>
      `;
      container.appendChild(rowElem);
    });

    if (btnKOT) btnKOT.disabled = !hasUnsentDelta;
if (btnPrintKOT) btnPrintKOT.disabled = false;
if (btnPrePrint) btnPrePrint.disabled = false;
if (btnPay) btnPay.disabled = false;
if (btnWACheckout) btnWACheckout.disabled = false;
}

recalculateCartTotalsUI();
updateCheckoutButtonsVisibility();
updatePreBillButtonVisibility();
}

export function calculateOrderTotals(cartList = [], discType = "fixed", discValue = 0, orderType = "Dine-in", loyaltyPointsRedeemed = 0) {
  const subtotal = cartList.reduce((sum, i) => sum + (i.price * (parseInt(i.qty) || 0)), 0);
  
  let discountAmount = 0;
  if (discType === "percent") {
    discountAmount = subtotal * (parseFloat(discValue || 0) / 100);
  } else {
    discountAmount = parseFloat(discValue || 0);
  }
  discountAmount = Math.min(subtotal, Math.max(0, discountAmount));

  const pointRupeeValue = parseFloat(erpState.settings?.loyaltyPointValue || 1.0);
  const requestedLoyaltyRupees = parseFloat(loyaltyPointsRedeemed || 0) * pointRupeeValue;

  const loyaltyDiscount = Math.min(Math.max(0, subtotal - discountAmount), requestedLoyaltyRupees);
  const taxableAmount = Math.max(0, subtotal - discountAmount - loyaltyDiscount);

  let scAmount = 0;
  let vatAmount = 0;
  let cslAmount = 0;

  if (erpState.settings?.scEnabled && orderType === "Dine-in") {
    scAmount = taxableAmount * (parseFloat(erpState.settings.scRate || 0) / 100);
  }
  if (erpState.settings?.vatEnabled) {
    vatAmount = taxableAmount * (parseFloat(erpState.settings.vatRate || 0) / 100);
  }
  if (erpState.settings?.cslEnabled) {
    cslAmount = taxableAmount * (parseFloat(erpState.settings.cslRate || 0) / 100);
  }

  const netTotal = Math.round((taxableAmount + scAmount + vatAmount + cslAmount) * 100) / 100;
  return { subtotal, discountAmount, loyaltyDiscount, pointRupeeValue, scAmount, vatAmount, cslAmount, netTotal };
}

export function recalculateCartTotalsUI() {
  const currentBill = getActiveBillData();
  const discIn = document.getElementById("cartDiscountInput");
  const discVal = parseFloat(discIn ? discIn.value : (currentBill.discountVal || 0)) || 0;
  const oType = document.getElementById("orderType")?.value || currentBill.orderType || "Dine-in";
  
  const redeemIn = document.getElementById("cartLoyaltyRedeemInput");
  let loyaltyRedeemed = parseFloat(redeemIn ? redeemIn.value : (currentBill.loyaltyPointsRedeemed || 0)) || 0;

  const attachedCustId = document.getElementById("posAttachedCustomerId")?.value || currentBill.customerId;
  if (attachedCustId && erpState.customers?.[attachedCustId]) {
    const maxAvailable = parseFloat(erpState.customers[attachedCustId].loyaltyPoints || 0);
    if (loyaltyRedeemed > maxAvailable) {
      loyaltyRedeemed = maxAvailable;
      if (redeemIn && document.activeElement !== redeemIn) {
        redeemIn.value = maxAvailable > 0 ? maxAvailable : "";
      }
    }
  }

  const prevDisc = parseFloat(currentBill.discountVal || 0);
  const prevRedeem = parseFloat(currentBill.loyaltyPointsRedeemed || 0);
  if (Math.abs(prevDisc - discVal) > 0.001 || currentBill.discountType !== currentDiscountType || Math.abs(prevRedeem - loyaltyRedeemed) > 0.001) {
    persistActiveBillToCloud({
      discountVal: discVal,
      discountType: currentDiscountType,
      loyaltyPointsRedeemed: loyaltyRedeemed
    });
  }

  const { subtotal, discountAmount, loyaltyDiscount, pointRupeeValue, scAmount, vatAmount, cslAmount, netTotal } = calculateOrderTotals(
    currentBill.cart || [],
    currentDiscountType,
    discVal,
    oType,
    loyaltyRedeemed
  );

  const subEl = document.getElementById("cartSubtotal");
  const totEl = document.getElementById("cartTotal");
  const discDisp = document.getElementById("cartDiscountDisplayVal");
  const discRow = document.getElementById("cartDiscountRow");
  const discTotVal = document.getElementById("cartDiscountTotalVal");

  if (subEl) subEl.innerText = `Rs. ${subtotal.toFixed(2)}`;
  if (totEl) totEl.innerText = `Rs. ${netTotal.toFixed(2)}`;
  if (discDisp) discDisp.innerText = `-Rs. ${discountAmount.toFixed(2)}`;

  if (discountAmount > 0 && discRow) {
    discRow.classList.remove("hidden");
    if (discTotVal) discTotVal.innerText = `-Rs. ${discountAmount.toFixed(2)}`;
  } else if (discRow) {
    discRow.classList.add("hidden");
  }

  const loyaltyRow = document.getElementById("cartLoyaltyRow");
  const loyaltyTotVal = document.getElementById("cartLoyaltyTotalVal");
  const loyaltyDiscSpan = document.getElementById("cartLoyaltyDiscountVal");
  if (loyaltyDiscount > 0) {
    if (loyaltyRow) loyaltyRow.classList.remove("hidden");
    if (loyaltyTotVal) loyaltyTotVal.innerText = `-Rs. ${loyaltyDiscount.toFixed(2)} (${loyaltyRedeemed} Pts)`;
    if (loyaltyDiscSpan) loyaltyDiscSpan.innerText = `-Rs. ${loyaltyDiscount.toFixed(2)}`;
  } else {
    if (loyaltyRow) loyaltyRow.classList.add("hidden");
    if (loyaltyDiscSpan) loyaltyDiscSpan.innerText = `-Rs. 0.00`;
  }

  const scRow = document.getElementById("cartServiceChargeRow");
  if (erpState.settings?.scEnabled && oType === "Dine-in" && scRow) {
    scRow.classList.remove("hidden");
    const lbl = document.getElementById("cartServiceChargeLabel");
    const val = document.getElementById("cartServiceChargeVal");
    if (lbl) lbl.innerText = `Service Charge (${erpState.settings.scRate}%):`;
    if (val) val.innerText = `Rs. ${scAmount.toFixed(2)}`;
  } else if (scRow) {
    scRow.classList.add("hidden");
  }

  const vatRow = document.getElementById("cartVatRow");
  if (erpState.settings?.vatEnabled && vatRow) {
    vatRow.classList.remove("hidden");
    const lbl = document.getElementById("cartVatLabel");
    const val = document.getElementById("cartVatVal");
    if (lbl) lbl.innerText = `VAT (${erpState.settings.vatRate}%):`;
    if (val) val.innerText = `Rs. ${vatAmount.toFixed(2)}`;
  } else if (vatRow) {
    vatRow.classList.add("hidden");
  }

  const cslRow = document.getElementById("cartCslRow");
  if (erpState.settings?.cslEnabled && cslRow) {
    cslRow.classList.remove("hidden");
    const lbl = document.getElementById("cartCslLabel");
    const val = document.getElementById("cartCslVal");
    if (lbl) lbl.innerText = `SSCL (${erpState.settings.cslRate}%):`;
    if (val) val.innerText = `Rs. ${cslAmount.toFixed(2)}`;
  } else if (cslRow) {
    cslRow.classList.add("hidden");
  }

  calculateCashChange();
  calculateSplitPaymentBalance();
  syncLiveCustomerDisplay();
  updateCheckoutButtonsVisibility();
}

export function selectPayMethod(method, syncCloud = true) {
  if (syncCloud) {
    persistActiveBillToCloud({ selectedPayMethod: method });
  }

  ["cash", "card", "transfer", "split", "credit"].forEach(m => {
    const tab = document.getElementById(`payTab-${m}`);
    const field = document.getElementById(`payFields-${m}`);
if (tab) {
  if (m === method) {
    tab.className = "pay-method-tab py-2 rounded-lg border-2 border-blue-600 bg-blue-50 text-blue-700 font-extrabold text-[10px] flex flex-col items-center cursor-pointer active:scale-95";
  } else {
    tab.className = "pay-method-tab py-2 rounded-lg border-2 border-gray-200 bg-gray-50 text-gray-600 font-extrabold text-[10px] flex flex-col items-center cursor-pointer active:scale-95";
  }
}
    if (field) {
      if (m === method) field.classList.remove("hidden");
      else field.classList.add("hidden");
    }
  });

  const activeEl = document.activeElement;
  if (method === "credit") {
    const currentBill = getActiveBillData();
    const custId = document.getElementById("posAttachedCustomerId")?.value || currentBill.customerId;
    if (custId && erpState.customers?.[custId]) {
      const cust = erpState.customers[custId];
      const nameIn = document.getElementById("creditCustomerName");
      const phoneIn = document.getElementById("creditCustomerPhone");
      if (nameIn && activeEl !== nameIn && !nameIn.value) nameIn.value = cust.name;
      if (phoneIn && activeEl !== phoneIn && !phoneIn.value) phoneIn.value = cust.phone;
    }
  }

  if (method === "split") {
    calculateSplitPaymentBalance();
  }
}

export function setQuickCashAmount(amt) {
  const currentBill = getActiveBillData();
  const discIn = document.getElementById("cartDiscountInput");
  const discVal = parseFloat(discIn ? discIn.value : 0) || 0;
  const oType = document.getElementById("orderType")?.value || "Dine-in";
  const redeemIn = document.getElementById("cartLoyaltyRedeemInput");
  const loyaltyRedeemed = parseFloat(redeemIn ? redeemIn.value : 0) || 0;

  const { netTotal } = calculateOrderTotals(currentBill.cart || [], currentDiscountType, discVal, oType, loyaltyRedeemed);

  const cashIn = document.getElementById("cashTendered");
  if (!cashIn) return;

  if (amt === "exact") {
    cashIn.value = netTotal.toFixed(2);
  } else {
    cashIn.value = amt;
  }

  calculateCashChange();
}

export function calculateCashChange() {
  const currentBill = getActiveBillData();
  const discIn = document.getElementById("cartDiscountInput");
  const discVal = parseFloat(discIn ? discIn.value : 0) || 0;
  const oType = document.getElementById("orderType")?.value || "Dine-in";
  const redeemIn = document.getElementById("cartLoyaltyRedeemInput");
  const loyaltyRedeemed = parseFloat(redeemIn ? redeemIn.value : 0) || 0;

  const { netTotal } = calculateOrderTotals(currentBill.cart || [], currentDiscountType, discVal, oType, loyaltyRedeemed);
  
  const tendered = parseFloat(document.getElementById("cashTendered")?.value || 0);
  const change = Math.max(0, tendered - netTotal);
  const changeEl = document.getElementById("cashChangeVal");
  if (changeEl) changeEl.innerText = `Rs. ${change.toFixed(2)}`;
}

export function calculateSplitPaymentBalance() {
  const currentBill = getActiveBillData();
  const discIn = document.getElementById("cartDiscountInput");
  const discVal = parseFloat(discIn ? discIn.value : 0) || 0;
  const oType = document.getElementById("orderType")?.value || "Dine-in";
  const redeemIn = document.getElementById("cartLoyaltyRedeemInput");
  const loyaltyRedeemed = parseFloat(redeemIn ? redeemIn.value : 0) || 0;

  const { netTotal } = calculateOrderTotals(currentBill.cart || [], currentDiscountType, discVal, oType, loyaltyRedeemed);

  const splitCash = parseFloat(document.getElementById("splitPayCash")?.value || 0);
  const splitCard = parseFloat(document.getElementById("splitPayCard")?.value || 0);
  const totalPaid = splitCash + splitCard;
  const remaining = Math.max(0, netTotal - totalPaid);

  const remEl = document.getElementById("splitPayRemainingVal");
  if (remEl) {
    remEl.innerText = `Rs. ${remaining.toFixed(2)}`;
    remEl.className = remaining === 0 ? "font-black text-green-600" : "font-black text-red-600";
  }
}

// 🖨️ KOT & BOT SLIP DISPATCHER
async function dispatchStationPrintSlip(targetPrinter, payload, ticketType) {
  const modalContainer = document.getElementById("kotPrintModal");
  if (!modalContainer) return;

  const tableEl = document.getElementById("kotPrintTable");
  const typeEl = document.getElementById("kotPrintType");
  const timeEl = document.getElementById("kotPrintTime");
  const itemsContainer = document.getElementById("kotPrintItems");
  const titleHeader = document.getElementById("kotPrintModalHeaderTitle");

  if (titleHeader) {
    titleHeader.innerText = ticketType === "BOT" ? "*** BAR ORDER TICKET (BOT) ***" : "*** KITCHEN ORDER TICKET (KOT) ***";
  }
  const staffEl = document.getElementById("kotPrintStaff");
const activeStaff = payload.cashierName || payload.waiterName || localStorage.getItem("current_cashier_name") || "Staff";

if (tableEl) tableEl.innerText = `TABLE: ${payload.tableNo || 'N/A'}`;
if (typeEl) typeEl.innerText = `TYPE: ${(payload.orderType || 'DINE-IN').toUpperCase()}`;
if (timeEl) timeEl.innerText = new Date(payload.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
if (staffEl) staffEl.innerText = `SERVER: ${activeStaff}`;

if (itemsContainer) {
    itemsContainer.innerHTML = payload.items.map(i => `
      <div style="border-bottom: 1.5px dashed #000000; padding: 3px 0; margin-bottom: 2px; width: 100%; color: #000000;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; width: 100%;">
          <span style="flex: 1; font-weight: 800; font-size: inherit; line-height: 1.25; color: #000000; word-break: break-word;">
            ${i.name}${i.isAddOn ? ' <span style="font-size: 0.8em; border: 1.5px solid #000000; padding: 0 2px; font-weight: 900;">ADD-ON</span>' : ''}
          </span>
          <span style="flex-shrink: 0; font-weight: 900; font-size: 1.15em; text-align: right; padding-left: 4px; color: #000000; white-space: nowrap;">
            [ x${i.qty} ]
          </span>
        </div>
        ${i.note ? `<div style="font-size: 0.85em; font-weight: 900; background: #eee; padding: 1px 3px; margin-top: 2px; border-left: 3px solid #000000; color: #000000;">>> NOTE: ${i.note}</div>` : ''}
      </div>
    `).join("");
  }

  const rawText = formatStationOrderTicket(payload, ticketType);
return await sendDirectSilentPrint(targetPrinter, rawText, "kotPrintModal");
}

// 🖨️ SMART STATION ORDER SENDER
export async function sendOrderToKitchen(forceReprintAll = false) {
  const currentBill = getActiveBillData();
  const cartList = currentBill.cart ? [...currentBill.cart] : [];
  if (cartList.length === 0) return;
  
  const deltaKitchenItems = [];
  const deltaBarItems = [];
  const updatedCart = [];
  
  cartList.forEach(item => {
    const totalQty = parseInt(item.qty) || 0;
    const sentQty = parseInt(item.sentQty) || 0;
    const diff = totalQty - sentQty;
    
    const station = getDishStationTarget(item.dishId);
    
    if (diff > 0) {
      const orderItemPayload = {
        dishId: item.dishId,
        name: item.name,
        qty: diff,
        note: item.note || "",
        isAddOn: sentQty > 0,
        station: station
      };
      
      if (station === "bar") {
        deltaBarItems.push(orderItemPayload);
      } else {
        deltaKitchenItems.push(orderItemPayload);
      }
    }
    
    updatedCart.push({
      ...item,
      qty: totalQty,
      sentQty: totalQty
    });
  });
  
  const totalDeltaCount = deltaKitchenItems.length + deltaBarItems.length;
  
  let kitchenItemsToPrint = [];
  let barItemsToPrint = [];
  
  if (forceReprintAll === true) {
    kitchenItemsToPrint = cartList.filter(i => getDishStationTarget(i.dishId) === "kitchen");
    barItemsToPrint = cartList.filter(i => getDishStationTarget(i.dishId) === "bar");
  } else {
    if (totalDeltaCount === 0) {
      showLiveToast("⚠️ Order Info", "කුස්සියට හෝ බාර් එකට යැවීමට අලුත් ඇණවුම් නොමැත.", "info", "fa-circle-info");
      return;
    }
    kitchenItemsToPrint = deltaKitchenItems;
    barItemsToPrint = deltaBarItems;
  }
  
  // 🛡️ Reject ONLY newly added unsent items on failure (keeps earlier sent items safe!)
  function revertOnlyUnsentItems(bill) {
    if (!bill || !Array.isArray(bill.cart)) return;
    const kept = [];
    bill.cart.forEach(it => {
      const sent = parseInt(it.sentQty) || 0;
      if (sent > 0) kept.push({ ...it, qty: sent });
    });
    bill.cart = kept;
    renderCartItemsUI();
    recalculateCartTotalsUI();
    renderBillTabsBar();
  }

  const isDesktopPrinterHost = !!(window.electronAPI && window.electronAPI.printSilent);
  const btnKOT = document.getElementById("btnSendKitchen");

  try {
    const activeStaffName = currentBill.waiterName || localStorage.getItem("current_cashier_name") || "Staff";

    // ======================================================================
    // 📱 MOBILE / WAITER APK PATH: STRICT MAIN PC INTERNET + 6s PRINT ACK
    // ======================================================================
    if (!isDesktopPrinterHost && !forceReprintAll && totalDeltaCount > 0) {
      if (!(window.isRealCloudReady && window.isRealCloudReady()) || !dbRef || !pushFn || !currentTenant) {
        revertOnlyUnsentItems(currentBill);
        showLiveToast("❌ Internet සම්බන්ධතාවය නැත", "ඔබගේ Device එකේ හෝ Cloud සම්බන්ධතාවය පරීක්ෂා කර නැවත Order එක දමන්න.", "warning", "fa-wifi");
        return;
      }

      // 1. Fresh Heartbeat Check (Using Firebase Server Clock — immune to wrong phone clocks!)
      let sysStatus = erpState.systemStatus || {};
      try {
        const sSnap = await Promise.race([
          get(dbRef(`tenants/${currentTenant}/systemStatus`)),
          new Promise((_, rej) => setTimeout(() => rej(new Error("Status Timeout")), 3000))
        ]);
        if (sSnap && sSnap.exists()) sysStatus = sSnap.val();
      } catch (e) {}

      const serverNow = window.getServerNowMs ? window.getServerNowMs() : Date.now();
      const pingAgeMs = serverNow - parseFloat(sysStatus.pcLastPing || 0);

      if (!sysStatus.pcOnline || pingAgeMs > 35000) {
        revertOnlyUnsentItems(currentBill);
        showLiveToast(
          "❌ Main PC එකට Internet නැත!",
          "ප්‍රධාන PC එකට Internet නොමැත (හෝ PC එක Off කර ඇත). කරුණාකර Main PC එකට Hotspot / Internet සම්බන්ධ කර නැවත Order එක දමන්න.",
          "warning",
          "fa-triangle-exclamation"
        );
        return;
      }

      // 2. Push PendingPrint KOT & Wait up to 6.5 Seconds for Main PC Print Confirmation!
      const allNewItems = [...deltaKitchenItems, ...deltaBarItems];
      const pendingKotPayload = {
        billKey: activeBillId,
        orderType: currentBill.orderType || "Dine-in",
        tableNo: currentBill.tableNo || "N/A",
        waiterName: activeStaffName,
        cashierName: activeStaffName,
        items: allNewItems,
        timestamp: new Date().toISOString(),
        createdAtServerMs: serverNow,
        status: "PendingPrint",
        isPrinted: false,
        printError: ""
      };

      if (btnKOT) {
        btnKOT.disabled = true;
        btnKOT.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Printing on PC...`;
      }

      let kotRef = null;
      try {
        kotRef = await Promise.race([
          pushFn(dbRef(`tenants/${currentTenant}/kitchenOrders`), pendingKotPayload),
          new Promise((_, rej) => setTimeout(() => rej(new Error("Upload Timeout")), 4000))
        ]);
      } catch (pushErr) {
        revertOnlyUnsentItems(currentBill);
        if (btnKOT) btnKOT.innerHTML = `<i class="fa-solid fa-bell-concierge"></i> Send Kitchen`;
        showLiveToast("❌ Main PC එකට යැවීම අසාර්ථකයි", "Internet සම්බන්ධතාවය දුර්වලයි. නැවත උත්සාහ කරන්න.", "warning", "fa-wifi");
        return;
      }

      const ackResult = await new Promise((resolve) => {
        let finished = false;
        let unsubAck = null;

        const timer = setTimeout(() => {
          if (!finished) {
            finished = true;
            if (unsubAck) try { unsubAck(); } catch (e) {}
            resolve({ ok: false, reason: "timeout" });
          }
        }, 6500);

        unsubAck = onValue(dbRef(`tenants/${currentTenant}/kitchenOrders/${kotRef.key}`), (snap) => {
          const val = snap.val();
          if (!val || finished) return;
          if (val.isPrinted === true) {
            finished = true;
            clearTimeout(timer);
            if (unsubAck) try { unsubAck(); } catch (e) {}
            resolve({ ok: true });
          } else if (val.printError) {
            finished = true;
            clearTimeout(timer);
            if (unsubAck) try { unsubAck(); } catch (e) {}
            resolve({ ok: false, reason: "printer", error: val.printError });
          }
        });
      });

      if (btnKOT) btnKOT.innerHTML = `<i class="fa-solid fa-bell-concierge"></i> Send Kitchen`;

      if (!ackResult.ok) {
        // Abort KOT on Firebase so it NEVER prints late!
        if (kotRef && kotRef.key && updateFn) {
          updateFn(dbRef(`tenants/${currentTenant}/kitchenOrders/${kotRef.key}`), { status: "Aborted" }).catch(() => {});
        }
        revertOnlyUnsentItems(currentBill);
        if (ackResult.reason === "printer") {
          showLiveToast("🖨️ Main PC Printer දෝෂයකි", `Main PC එකේ Printer එක ක්‍රියාත්මක නැත (${ackResult.error}). Printer පරීක්ෂා කර නැවත Order එක දමන්න.`, "warning", "fa-print");
        } else {
          showLiveToast("❌ Main PC එකට Internet නැත!", "Main PC එකෙන් KOT/BOT Print වීම තහවුරු වුණේ නැත. Main PC එකට Internet / Hotspot සම්බන්ධ කර නැවත Order එක දමන්න.", "warning", "fa-triangle-exclamation");
        }
        return;
      }

      // 3. Print Confirmed! Now safely merge newly sent items into latest activeBill on Firebase!
      let targetBillKey = activeBillId;
      let latestBill = null;
      try {
        const bSnap = await get(dbRef(`tenants/${currentTenant}/activeBills/${targetBillKey}`));
        if (bSnap.exists()) latestBill = bSnap.val();
      } catch (e) {}

      let finalMergedCart = updatedCart;
      if (latestBill && Array.isArray(latestBill.cart)) {
        const merged = [...latestBill.cart];
        allNewItems.forEach(newIt => {
          const found = merged.find(m => m.dishId === newIt.dishId);
          if (found) {
            found.qty = (parseInt(found.qty) || 0) + (parseInt(newIt.qty) || 0);
            found.sentQty = (parseInt(found.sentQty) || 0) + (parseInt(newIt.qty) || 0);
            if (newIt.note) found.note = newIt.note;
          } else {
            const orig = updatedCart.find(u => u.dishId === newIt.dishId);
            merged.push({
              dishId: newIt.dishId,
              name: newIt.name,
              price: orig ? orig.price : (erpState.dishes?.[newIt.dishId]?.price || 0),
              qty: parseInt(newIt.qty) || 1,
              sentQty: parseInt(newIt.qty) || 1,
              note: newIt.note || ""
            });
          }
        });
        finalMergedCart = merged;
      }

      delete currentBill._isLocalDraft;
      currentBill.cart = finalMergedCart;

      const billToSave = { ...currentBill };
      delete billToSave._isLocalDraft;
      await setFn(dbRef(`tenants/${currentTenant}/activeBills/${targetBillKey}`), {
        ...billToSave,
        cart: finalMergedCart,
        updatedAt: new Date().toISOString()
      });

      if (currentBill.tableNo && updateFn) {
        const matchedTable = Object.entries(erpState.tables || {}).find(([, t]) => t.tableNo === currentBill.tableNo);
        if (matchedTable) {
          matchedTable[1].status = "Occupied";
          await updateFn(dbRef(`tenants/${currentTenant}/tables/${matchedTable[0]}`), { status: "Occupied" });
        }
      }

      renderCartItemsUI();
      renderBillTabsBar();
      showLiveToast("🔥 Order Printed & Saved!", "KOT/BOT සාර්ථකව Main PC එකෙන් Print වී Table එකට Save විය.", "kitchen", "fa-check");
      return;
    }

    // ======================================================================
    // 🖥️ MAIN PC (CASHIER) PATH: WORKS 100% EVEN OFFLINE ON LOCAL PRINTERS
    // ======================================================================
    if (totalDeltaCount > 0) {
      const allNewItems = [...deltaKitchenItems, ...deltaBarItems];
      const kotTicket = {
        billKey: activeBillId,
        orderType: currentBill.orderType || "Dine-in",
        tableNo: currentBill.tableNo || "N/A",
        waiterName: activeStaffName,
        cashierName: activeStaffName,
        items: allNewItems,
        timestamp: new Date().toISOString(),
        status: "Cooking",
        isPrinted: true
      };

      currentBill.cart = updatedCart;
      renderCartItemsUI();

      if (window.isRealCloudReady && window.isRealCloudReady() && dbRef && currentTenant) {
        if (pushFn) {
          pushFn(dbRef(`tenants/${currentTenant}/kitchenOrders`), kotTicket).catch(() => {});
        }
        if (currentBill.tableNo && updateFn) {
          const matchedTable = Object.entries(erpState.tables || {}).find(([, t]) => t.tableNo === currentBill.tableNo);
          if (matchedTable) {
            matchedTable[1].status = "Occupied";
            updateFn(dbRef(`tenants/${currentTenant}/tables/${matchedTable[0]}`), { status: "Occupied" }).catch(() => {});
          }
        }
      } else if (currentBill.tableNo) {
        const matchedTable = Object.entries(erpState.tables || {}).find(([, t]) => t.tableNo === currentBill.tableNo);
        if (matchedTable) matchedTable[1].status = "Occupied";
      }

      persistActiveBillToCloud({ cart: updatedCart });
    }

    if (!isDesktopPrinterHost && !forceReprintAll) {
      showLiveToast("🔥 Order Sent", "ඇණවුම සාර්ථකව කුස්සියට සහ බාර් එකට යවන ලදී.", "kitchen", "fa-fire-burner");
      return;
    }

    // 🖥️ DESKTOP LOCAL SILENT PRINT QUEUE
    enqueuePrintJob(async () => {
      const pr = erpState.settings?.printers || {};
      const kitchenPrinter = (pr.p2?.device || pr.p1?.device || "").trim();
      const barPrinter = (pr.p3?.device || pr.p1?.device || "").trim();
      const isSinglePrinterSetup = (!barPrinter || !kitchenPrinter || barPrinter.toLowerCase() === kitchenPrinter.toLowerCase());

      let printedSummary = [];
      const currentStaffForSlip = currentBill.waiterName || localStorage.getItem("current_cashier_name") || "Staff";

      if (kitchenItemsToPrint.length > 0) {
        const kitchenPayload = {
          tableNo: currentBill.tableNo || "N/A",
          orderType: currentBill.orderType || "Dine-in",
          waiterName: currentStaffForSlip,
          cashierName: currentStaffForSlip,
          items: kitchenItemsToPrint,
          timestamp: new Date().toISOString()
        };
        await dispatchStationPrintSlip(kitchenPrinter, kitchenPayload, "KOT");
        printedSummary.push(`KOT (Kitchen: ${kitchenItemsToPrint.length})`);
        if (isSinglePrinterSetup && barItemsToPrint.length > 0) {
          await new Promise(resolve => setTimeout(resolve, 500));
        }
      }

      if (barItemsToPrint.length > 0) {
        const barPayload = {
          tableNo: currentBill.tableNo || "N/A",
          orderType: currentBill.orderType || "Dine-in",
          waiterName: currentStaffForSlip,
          cashierName: currentStaffForSlip,
          items: barItemsToPrint,
          timestamp: new Date().toISOString()
        };
        await dispatchStationPrintSlip(barPrinter, barPayload, "BOT");
        printedSummary.push(`BOT (Bar: ${barItemsToPrint.length})`);
      }

      if (printedSummary.length > 0) {
        showLiveToast("🖨️ Orders Printed", `${printedSummary.join(" & ")} සාර්ථකව මුද්‍රණය විය!`, "kitchen", "fa-print");
      }
    });
    
  } catch (err) {
    if (btnKOT) btnKOT.innerHTML = `<i class="fa-solid fa-bell-concierge"></i> Send Kitchen`;
    showLiveToast("⚠️ දෝෂයකි", "KOT/BOT මුද්‍රණයේදී දෝෂයක්: " + err.message, "warning", "fa-print");
  }
}

// ⚡ AUTO-PRINT INCOMING ORDERS RECEIVED FROM TABLETS (ONLY ON DESIGNATED MAIN PC!)
const recentlyPrintedOrderSignatures = new Set();

export function handleIncomingCloudPrint(orderId, orderData) {
  if (!window.isMainCounterPC || !window.isMainCounterPC()) return;
  if (!orderData || !orderData.items || orderData.isPrinted === true) return;
  if (orderData.status !== "PendingPrint" && orderData.status !== "Cooking") return;

  // Reject stale PendingPrint older than 20s (Waiter already timed out)
  if (orderData.status === "PendingPrint" && orderData.createdAtServerMs && window.getServerNowMs) {
    if ((window.getServerNowMs() - orderData.createdAtServerMs) > 20000) return;
  }

  const orderSig = `${orderId}_${orderData.tableNo || 'NA'}_${orderData.timestamp || ''}`;
  if (recentlyPrintedOrderSignatures.has(orderSig)) return;
  recentlyPrintedOrderSignatures.add(orderSig);
  setTimeout(() => recentlyPrintedOrderSignatures.delete(orderSig), 60000);

  const kitchenItems = (orderData.items || []).filter(i => getDishStationTarget(i.dishId) === "kitchen");
  const barItems = (orderData.items || []).filter(i => getDishStationTarget(i.dishId) === "bar");

  enqueuePrintJob(async () => {
    const pr = erpState.settings?.printers || {};
    const kitchenPrinter = (pr.p2?.device || pr.p1?.device || "").trim();
    const barPrinter = (pr.p3?.device || pr.p1?.device || "").trim();
    const isSinglePrinterSetup = (!barPrinter || !kitchenPrinter || barPrinter.toLowerCase() === kitchenPrinter.toLowerCase());

    let printedSummary = [];
    let allPrintedOk = true;

    if (kitchenItems.length > 0) {
      const kitchenPayload = {
        tableNo: orderData.tableNo || "N/A",
        orderType: orderData.orderType || "Dine-in",
        waiterName: orderData.waiterName || "",
        cashierName: orderData.cashierName || orderData.waiterName || "",
        items: kitchenItems,
        timestamp: orderData.timestamp || new Date().toISOString()
      };
      const kOk = await dispatchStationPrintSlip(kitchenPrinter, kitchenPayload, "KOT");
      if (!kOk) allPrintedOk = false;
      else printedSummary.push(`KOT (Kitchen: ${kitchenItems.length})`);

      if (isSinglePrinterSetup && barItems.length > 0) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    if (barItems.length > 0) {
      const barPayload = {
        tableNo: orderData.tableNo || "N/A",
        orderType: orderData.orderType || "Dine-in",
        waiterName: orderData.waiterName || "",
        cashierName: orderData.cashierName || orderData.waiterName || "",
        items: barItems,
        timestamp: orderData.timestamp || new Date().toISOString()
      };
      const bOk = await dispatchStationPrintSlip(barPrinter, barPayload, "BOT");
      if (!bOk) allPrintedOk = false;
      else printedSummary.push(`BOT (Bar: ${barItems.length})`);
    }

    // 🛡️ ONLY confirm isPrinted: true AFTER actual hardware printer succeeds!
    if (dbRef && updateFn && currentTenant && isAuthReady()) {
      if (allPrintedOk) {
        orderData.isPrinted = true;
        orderData.status = "Cooking";
        await updateFn(dbRef(`tenants/${currentTenant}/kitchenOrders/${orderId}`), {
          isPrinted: true,
          status: "Cooking",
          printError: ""
        }).catch(() => {});
      } else {
        await updateFn(dbRef(`tenants/${currentTenant}/kitchenOrders/${orderId}`), {
          isPrinted: false,
          printError: "Thermal Printer Offline / Error"
        }).catch(() => {});
      }
    }

    if (allPrintedOk && printedSummary.length > 0) {
      showLiveToast("🖨️ Tablet Order Printed", `Table #${orderData.tableNo || 'N/A'} [${printedSummary.join(" & ")}] Auto-Print විය.`, "kitchen", "fa-print");
    }
  });
}

export async function printPhysicalKOTSlip(kot) {
  await sendOrderToKitchen(false);
}

export async function printPreBillEstimate() {
    if (!erpState.settings?.preBillEnabled) {
      showLiveToast("🚫 Pre-Bill Disabled", "Settings වලින් Pre-Bill පහසුකම Tick කර Save කර නැත.", "warning", "fa-lock");
      return;
    }
    const currentBill = getActiveBillData();
  const cartList = currentBill.cart || [];
  if (cartList.length === 0) return;

  const discIn = document.getElementById("cartDiscountInput");
  const discVal = parseFloat(discIn ? discIn.value : 0) || 0;
  const oType = document.getElementById("orderType")?.value || "Dine-in";
  const redeemIn = document.getElementById("cartLoyaltyRedeemInput");
  const loyaltyRedeemed = parseFloat(redeemIn ? redeemIn.value : 0) || 0;

  const { subtotal, discountAmount, loyaltyDiscount, scAmount, vatAmount, cslAmount, netTotal } = calculateOrderTotals(cartList, currentDiscountType, discVal, oType, loyaltyRedeemed);

  const activeCashierName = localStorage.getItem("current_cashier_name") || "Cashier";

const estimateData = {
  invoiceNumber: generateCollisionProofEstimateNumber(),
  orderType: oType,
  tableNo: currentBill.tableNo || "N/A",
  waiterName: currentBill.waiterName || "",
  cashierName: activeCashierName,
  customerName: currentBill.customerName || "",
  items: cartList,
  subtotal: subtotal,
  discountAmount: discountAmount + (loyaltyDiscount || 0),
  scAmount: scAmount,
  vatAmount: vatAmount,
  cslAmount: cslAmount,
  netTotal: netTotal,
  payment: { method: "PRE-BILL (UNPAID)" },
  createdAt: new Date().toISOString()
};

  await printThermalReceipt(estimateData);
  showLiveToast("📄 Pre-Bill Printed", `Table ${currentBill.tableNo || 'N/A'} සඳහා Estimate බිලක් Print කරන ලදී.`, "info", "fa-file-lines");
}

// ⚡ OPTIMISTIC ZERO-LAG INSTANT BILL PROCESSOR (100% GHOST CUSTOMER FIXED)
export async function processOrder(sendWhatsApp = false) {
  const currentBill = getActiveBillData();
  const cartList = currentBill.cart || [];
  if (cartList.length === 0) return;
  
  const discIn = document.getElementById("cartDiscountInput");
  const discVal = parseFloat(discIn ? discIn.value : 0) || 0;
  const oType = document.getElementById("orderType")?.value || currentBill.orderType || "Dine-in";
  
  const redeemIn = document.getElementById("cartLoyaltyRedeemInput");
  const loyaltyRedeemed = parseFloat(redeemIn ? redeemIn.value : (currentBill.loyaltyPointsRedeemed || 0)) || 0;

  const { subtotal, discountAmount, loyaltyDiscount, pointRupeeValue, scAmount, vatAmount, cslAmount, netTotal } = calculateOrderTotals(
    cartList,
    currentDiscountType,
    discVal,
    oType,
    loyaltyRedeemed
  );

  const payMethod = currentBill.selectedPayMethod || "cash";
  let payDetails = { method: payMethod };
  
  if (payMethod === "cash") {
    const cashIn = document.getElementById("cashTendered");
    const tendered = parseFloat(cashIn?.value || netTotal);
    if (tendered < netTotal) {
      showLiveToast("⚠️ මුදල් මදි", "දුන් මුදල (Cash) බිල්පතේ මුළු මුදලට වඩා අඩු විය නොහැක.", "warning", "fa-money-bill-wave");
      if (cashIn) {
        cashIn.focus();
        cashIn.select();
      }
      return;
    }
    payDetails.cashTendered = tendered;
    payDetails.change = Math.max(0, tendered - netTotal);
  } else if (payMethod === "card") {
    const cardType = document.getElementById("cardType")?.value || "Visa";
    const cardIn = document.getElementById("cardLast4");
    const cardLast4 = cardIn?.value.trim() || "";
    
    payDetails.cardType = cardType;
    payDetails.last4 = cardLast4;
  } else if (payMethod === "transfer") {
    const transIn = document.getElementById("transferRef");
    const refNo = transIn?.value.trim();
    if (!refNo) {
      showLiveToast("⚠️ Reference ID", "කරුණාකර Transaction ID / Reference අංකය ඇතුළත් කරන්න.", "warning", "fa-mobile-screen-button");
      if (transIn) transIn.focus();
      return;
    }
    payDetails.refNo = refNo;
  } else if (payMethod === "split") {
    const sCash = parseFloat(document.getElementById("splitPayCash")?.value || 0);
    const sCard = parseFloat(document.getElementById("splitPayCard")?.value || 0);
    const sCardType = document.getElementById("cardType")?.value || "Visa";
    if (Math.abs((sCash + sCard) - netTotal) > 0.05) {
      showLiveToast("⚠️ Split Balance", `Split Payment මුදල මුළු මුදලට (Rs. ${netTotal.toFixed(2)}) සමාන විය යුතුය.`, "warning", "fa-layer-group");
      return;
    }
    payDetails.splitCash = sCash;
    payDetails.splitCard = sCard;
    payDetails.cardType = sCardType;
  } else if (payMethod === "credit") {
    const nameIn = document.getElementById("creditCustomerName");
    const phoneIn = document.getElementById("creditCustomerPhone");
    const custName = nameIn?.value.trim() || currentBill.customerName;
    const custPhone = phoneIn?.value.trim() || currentBill.customerPhone;
    if (!custName) {
      showLiveToast("⚠️ පාරිභෝගික විස්තර", "කරුණාකර පාරිභෝගිකයාගේ නම ඇතුළත් කරන්න.", "warning", "fa-user-tag");
      if (nameIn) nameIn.focus();
      return;
    }
    payDetails.customerName = custName;
    payDetails.customerPhone = custPhone;
  }
  
  const invoiceNumber = generateCollisionProofInvoiceNumber();
  
  let assignedWaiter = currentBill.waiterName || "";
  if (!assignedWaiter && currentBill.tableNo) {
    const tObj = Object.values(erpState.tables || {}).find(t => t.tableNo === currentBill.tableNo);
    if (tObj && tObj.assignedWaiter) {
      assignedWaiter = tObj.assignedWaiter;
    }
  }

 // 🛡️ REPAIRED & BULLETPROOF: NO GHOST CUSTOMERS EVER ATTACHED
const attachedCustomerId = document.getElementById("posAttachedCustomerId")?.value || currentBill.customerId || "";
let attachedCustomerName = "";
let attachedCustomerPhone = "";

const isRegisteredCustomer = !!(attachedCustomerId && erpState.customers?.[attachedCustomerId]);
const loyaltyEarnRate = parseFloat(erpState.settings?.loyaltyEarnRate || erpState.settings?.loyaltyRate || 100);

// Registered Customer කෙනෙක් Link කර ඇත්නම් පමණක් Points ගණනය කරයි
const earnedLoyaltyPoints = isRegisteredCustomer ? Math.floor(netTotal / loyaltyEarnRate) : 0;
let customerPointsBalance = 0;

if (isRegisteredCustomer) {
  const cust = erpState.customers[attachedCustomerId];
  attachedCustomerName = cust.name || currentBill.customerName || "";
  attachedCustomerPhone = cust.phone || currentBill.customerPhone || "";
  customerPointsBalance = Math.max(0, parseFloat(cust.loyaltyPoints || 0) - loyaltyRedeemed + earnedLoyaltyPoints);
} else if (payMethod === "credit" && payDetails.customerName) {
  attachedCustomerName = payDetails.customerName;
  attachedCustomerPhone = payDetails.customerPhone || "";
}

const activeCashierName = localStorage.getItem("current_cashier_name") || "Cashier";

const invoiceData = {
    invoiceNumber: invoiceNumber,
    orderType: oType,
    tableNo: currentBill.tableNo || "N/A",
    waiterName: assignedWaiter,
    cashierName: activeCashierName,
    customerId: attachedCustomerId,
    customerName: attachedCustomerName,
    customerPhone: attachedCustomerPhone,
    items: cartList,
    subtotal: subtotal,
    discountAmount: discountAmount,
    loyaltyDiscount: loyaltyDiscount || 0,
    loyaltyPointsRedeemed: loyaltyRedeemed || 0,
    loyaltyPointValue: pointRupeeValue || 1.0,
    loyaltyPointsEarned: earnedLoyaltyPoints || 0,
    loyaltyPointsBalance: isRegisteredCustomer ? customerPointsBalance : null,
    scAmount: scAmount,
    vatAmount: vatAmount,
    cslAmount: cslAmount,
    netTotal: netTotal,
    payment: payDetails,
    date: getLocalDateString(),
    createdAt: new Date().toISOString()
  };

  const savedActiveBillId = activeBillId;
const releasedTablesList = currentBill.tableNo ? [currentBill.tableNo, ...(currentBill.mergedTables || [])] : [];

// Calculate recipe stock deductions now
const isRecipeMode = (erpState.settings?.inventoryMode || "recipe") === "recipe";
const stockDeductions = {};
if (isRecipeMode) {
  for (const item of cartList) {
    const dish = erpState.dishes[item.dishId];
    if (dish && dish.ingredients && Array.isArray(dish.ingredients)) {
      for (const ing of dish.ingredients) {
        const rawItem = erpState.rawItems[ing.rawId];
        if (rawItem) {
          const convertedQtyPerPortion = convertRecipeQtyToBaseUnit(rawItem.unit, ing.qty, ing.unit);
          const totalDeduct = convertedQtyPerPortion * (parseInt(item.qty) || 1);
          stockDeductions[ing.rawId] = (stockDeductions[ing.rawId] || 0) + totalDeduct;
        }
      }
    }
  }
}

const vaultPayload = {
  tenantId: currentTenant,
  invoiceNumber,
  invoiceData,
  settledBillKey: savedActiveBillId,
  releasedTableNos: releasedTablesList,
  stockDeductions,
  customerUpdate: isRegisteredCustomer ? {
    customerId: attachedCustomerId,
    netTotal,
    loyaltyRedeemed,
    earnedLoyaltyPoints
  } : null,
  creditRecord: payMethod === "credit" ? {
    invoiceNumber,
    customerId: attachedCustomerId,
    customerName: payDetails.customerName,
    customerPhone: payDetails.customerPhone,
    amount: netTotal,
    status: "Unpaid",
    date: getLocalDateString(),
    createdAt: invoiceData.createdAt
  } : null,
  syncError: "",
  createdAt: invoiceData.createdAt
};

// 🛡️ STEP 1: MUST SAVE TO PERMANENT LOCAL DB BEFORE PRINTING!
let dexieLocalRowId = null;
if (window.electronAPI && window.electronAPI.vaultAddInvoice) {
  const vaultRes = await window.electronAPI.vaultAddInvoice(vaultPayload);
  if (!vaultRes || !vaultRes.success) {
    showLiveToast("🚫 Local DB Save Failed!", `බිල Hard Disk එකේ Save කිරීමට නොහැකි වූ බැවින් Print නොකරන ලදී. (${vaultRes?.error || 'Disk Error'})`, "warning", "fa-triangle-exclamation");
    return;
  }
} else if (localDBInstance) {
  try {
    dexieLocalRowId = await localDBInstance.offlineInvoices.add({ ...invoiceData, synced: 0 });
  } catch (dexErr) {
    showLiveToast("🚫 Local DB Save Failed!", "Local DB Save දෝෂය නිසා බිල Print නොකරන ලදී.", "warning", "fa-triangle-exclamation");
    return;
  }
}

// 🛡️ STEP 2: LOCAL SAVE CONFIRMED -> NOW PRINT / WHATSAPP & UPDATE LOCAL UI!
if (!window._settledOfflineBillKeys) window._settledOfflineBillKeys = new Set();
window._settledOfflineBillKeys.add(savedActiveBillId);

if (!erpState.invoices) erpState.invoices = {};
erpState.invoices[`inv_${invoiceNumber}`] = invoiceData;

// Apply stock deduction locally
Object.entries(stockDeductions).forEach(([rawId, deductQty]) => {
  if (erpState.rawItems[rawId]) {
    erpState.rawItems[rawId].stock = Math.max(0, parseFloat(((erpState.rawItems[rawId].stock || 0) - deductQty).toFixed(3)));
  }
});

// Apply customer points locally
if (isRegisteredCustomer && erpState.customers?.[attachedCustomerId]) {
  const cust = erpState.customers[attachedCustomerId];
  cust.loyaltyPoints = Math.max(0, parseFloat(cust.loyaltyPoints || 0) - loyaltyRedeemed + earnedLoyaltyPoints);
  cust.totalSpend = Math.round((parseFloat(cust.totalSpend || 0) + netTotal) * 100) / 100;
  cust.totalVisits = parseInt(cust.totalVisits || 0) + 1;
  if (window.renderCustomersTable) window.renderCustomersTable();
}

// Release tables locally
releasedTablesList.forEach(tblNumStr => {
  const tNum = extractTableNum(tblNumStr);
  const hasOtherBillsOnTable = Object.entries(erpState.activeBills || {}).some(
    ([k, b]) => k !== savedActiveBillId && (extractTableNum(b.tableNo) === tNum || (b.mergedTables && b.mergedTables.some(m => extractTableNum(m) === tNum))) && b.cart && b.cart.length > 0
  );
  if (!hasOtherBillsOnTable) {
    const matchedTable = Object.entries(erpState.tables || {}).find(([, t]) => extractTableNum(t.tableNo) === tNum);
    if (matchedTable) {
      matchedTable[1].status = "Available";
      delete matchedTable[1].mergedInto;
      delete matchedTable[1].mergedWith;
    }
  }
});

payDetails.items = cartList;
syncLiveCustomerDisplay(true, payDetails);

if (sendWhatsApp) {
  const hotelName = currentTenantInfo?.hotelName || "Restaurant ERP";
  sendInvoiceViaWhatsApp(invoiceData, hotelName);
} else {
  printThermalReceipt(invoiceData);
}

// Clear inputs immediately
const cashIn = document.getElementById("cashTendered");
const cardIn = document.getElementById("cardLast4");
const cardTypeSel = document.getElementById("cardType");
const transIn = document.getElementById("transferRef");
const splitC = document.getElementById("splitPayCash");
const splitCard = document.getElementById("splitPayCard");
const nameIn = document.getElementById("creditCustomerName");
const phoneIn = document.getElementById("creditCustomerPhone");
if (discIn) discIn.value = "";
if (redeemIn) redeemIn.value = "";
if (cashIn) cashIn.value = "";
if (cardIn) cardIn.value = "";
if (cardTypeSel) cardTypeSel.value = "Visa";
if (transIn) transIn.value = "";
if (splitC) splitC.value = "";
if (splitCard) splitCard.value = "";
if (nameIn) nameIn.value = "";
if (phoneIn) phoneIn.value = "";

const custBadge = document.getElementById("posSelectedCustomerBadge");
const custIdIn = document.getElementById("posAttachedCustomerId");
const custNameLabel = document.getElementById("posSelectedCustomerName");
const custPtsLabel = document.getElementById("posSelectedCustomerPoints");
const redeemBox = document.getElementById("posLoyaltyRedeemBox");

if (custBadge) custBadge.classList.add("hidden");
if (redeemBox) redeemBox.classList.add("hidden");
if (custIdIn) custIdIn.value = "";
if (custNameLabel) custNameLabel.innerText = "";
if (custPtsLabel) custPtsLabel.innerText = "";

delete erpState.activeBills[savedActiveBillId];

const remainingBillKeys = Object.keys(erpState.activeBills || {});
if (remainingBillKeys.length > 0) {
  setActiveBillId(remainingBillKeys[0]);
} else {
  const newTabKey = "bill_" + Date.now();
  const freshBill = {
    name: "Bill #1",
    orderType: "Dine-in",
    tableNo: "",
    waiterName: "",
    customerId: "",
    customerName: "",
    customerPhone: "",
    cart: [],
    discountType: "fixed",
    discountVal: 0,
    loyaltyPointsRedeemed: 0,
    selectedPayMethod: "cash",
    updatedAt: new Date().toISOString()
  };
  erpState.activeBills[newTabKey] = freshBill;
  setActiveBillId(newTabKey);
  if (window.isRealCloudReady && window.isRealCloudReady() && dbRef && setFn && currentTenant) {
    setFn(dbRef(`tenants/${currentTenant}/activeBills/${newTabKey}`), freshBill).catch(() => {});
  }
}

renderCartItemsUI();
renderBillTabsBar();
syncActiveBillToFormUI();
if (window.updatePendingSyncBadgeUI) window.updatePendingSyncBadgeUI();

showLiveToast("✅ Bill Settled", `Invoice #${invoiceNumber} (Rs. ${netTotal.toFixed(2)}) නිකුත් විය.`, "success", "fa-circle-check");

// 🛡️ STEP 3: TRY IMMEDIATE CLOUD SYNC WITH 4s TIMEOUT (REMOVE FROM VAULT ONLY ON CONFIRM!)
(async () => {
      try {
        if (navigator.onLine && isAuthReady() && dbRef && setFn && currentTenant) {
          const timeoutP = (ms = 4000) => new Promise((_, rej) => setTimeout(() => rej(new Error("Cloud Timeout")), ms));
          const invKey = `inv_${invoiceNumber}`;
          
          await Promise.race([
            setFn(dbRef(`tenants/${currentTenant}/invoices/${invKey}`), invoiceData),
            timeoutP(4000)
          ]);
          if (window.markCloudConnectedTrue) window.markCloudConnectedTrue();
      
      if (vaultPayload.customerUpdate && updateFn) {
        const cu = vaultPayload.customerUpdate;
        await updateFn(dbRef(`tenants/${currentTenant}/customers/${cu.customerId}`), {
          loyaltyPoints: erpState.customers[cu.customerId].loyaltyPoints,
          totalSpend: erpState.customers[cu.customerId].totalSpend,
          totalVisits: erpState.customers[cu.customerId].totalVisits,
          lastVisit: new Date().toISOString()
        }).catch(() => {});
      }
      
      if (vaultPayload.creditRecord && setFn) {
        await setFn(dbRef(`tenants/${currentTenant}/customerCredits/credit_${invoiceNumber}`), {
          invoiceId: invKey,
          ...vaultPayload.creditRecord
        }).catch(() => {});
      }
      
      if (Object.keys(stockDeductions).length > 0 && transactionFn) {
        for (const [rawId, deductQty] of Object.entries(stockDeductions)) {
          await transactionFn(dbRef(`tenants/${currentTenant}/rawItems/${rawId}/stock`), (curr) => {
            const prev = (curr === null || isNaN(curr)) ? 0 : parseFloat(curr);
            return Math.max(0, parseFloat((prev - deductQty).toFixed(3)));
          }).catch(() => {});
        }
      }
      
      if (updateFn) {
        for (const tblNumStr of releasedTablesList) {
          const tNum = extractTableNum(tblNumStr);
          const hasOtherBillsOnTable = Object.entries(erpState.activeBills || {}).some(
            ([k, b]) => k !== savedActiveBillId && (extractTableNum(b.tableNo) === tNum || (b.mergedTables && b.mergedTables.some(m => extractTableNum(m) === tNum))) && b.cart && b.cart.length > 0
          );
          if (!hasOtherBillsOnTable) {
            const matchedTable = Object.entries(erpState.tables || {}).find(([, t]) => extractTableNum(t.tableNo) === tNum);
            if (matchedTable) {
              await updateFn(dbRef(`tenants/${currentTenant}/tables/${matchedTable[0]}`), {
                status: "Available",
                mergedInto: null,
                mergedWith: null
              }).catch(() => {});
            }
          }
        }
      }
      
      if (removeFn) {
        await removeFn(dbRef(`tenants/${currentTenant}/activeBills/${savedActiveBillId}`)).catch(() => {});
      }
      
      // 🧹 Firebase confirmed! Remove from Local DB Vault so LOCAL DB badge vanishes
      if (window.electronAPI && window.electronAPI.vaultRemoveInvoice) {
        await window.electronAPI.vaultRemoveInvoice({ tenantId: currentTenant, invoiceNumber });
        await window.electronAPI.vaultClearSettledBill({ tenantId: currentTenant, billKey: savedActiveBillId });
      } else if (localDBInstance && dexieLocalRowId) {
        await localDBInstance.offlineInvoices.delete(dexieLocalRowId);
      }
      
      if (window.updatePendingSyncBadgeUI) window.updatePendingSyncBadgeUI();
      if (window.renderInvoiceReportsList) window.renderInvoiceReportsList();
    }
  } catch (bgErr) {
    if (window.electronAPI && window.electronAPI.vaultMarkInvoiceError) {
      await window.electronAPI.vaultMarkInvoiceError({
        tenantId: currentTenant,
        invoiceNumber,
        errorMsg: bgErr.message || "Internet Disconnected"
      });
    }
    if (window.updatePendingSyncBadgeUI) window.updatePendingSyncBadgeUI();
  }
})();
}

// 🖨️ THERMAL RECEIPT PRINT ENGINE (EXACT PHOTO REPLICA - DYNAMIC MULTI-RESTAURANT)
export async function printThermalReceipt(inv) {
  const pr = erpState.settings?.printers || {};
  const p1Dev = (pr.p1?.device || "").trim();
  const targetDev = p1Dev || "";
  
  // 1. Fully Dynamic Hotel Details & Tenant Logo (Per-Restaurant Aware)
  const currentHotelName = currentTenantInfo?.hotelName || "RESTAURANT ERP";
  const rHotel = document.getElementById("receiptHotel");
  const rAddr = document.getElementById("receiptAddress");
  const rPhone = document.getElementById("receiptPhone");
  const rTax = document.getElementById("receiptTaxNo");
  const rFoot = document.getElementById("receiptFooterNote");
  
  // Dynamic Logo Switcher: If tenant uploaded a logo, display it. Else show monogram initials!
  const logoImgEl = document.getElementById("receiptLogoImg");
  const fallbackMonogramEl = document.getElementById("receiptLogoFallbackMonogram");
  
  if (currentTenantInfo?.logo && logoImgEl && fallbackMonogramEl) {
    logoImgEl.src = currentTenantInfo.logo;
    logoImgEl.style.display = "block";
    fallbackMonogramEl.style.display = "none";
  } else if (fallbackMonogramEl && logoImgEl) {
    logoImgEl.style.display = "none";
    fallbackMonogramEl.style.display = "flex";
    const words = currentHotelName.trim().split(/\s+/);
    let initials = words.length >= 2 ? (words[0][0] + words[1][0]).toUpperCase() : currentHotelName.slice(0, 2).toUpperCase();
    fallbackMonogramEl.innerText = initials || "ERP";
  }
  
  if (rHotel) rHotel.innerText = currentHotelName.toUpperCase();
  
  if (rAddr) {
    const rawAddr = currentTenantInfo?.address || "Address Line";
    rAddr.innerHTML = rawAddr.replace(/,([^\s])/g, ', $1').replace(/,\s*/g, '<br>');
  }
  
  if (rPhone) rPhone.innerText = currentTenantInfo?.phone ? `Hotline: ${currentTenantInfo.phone}` : "";
  
  if (rTax) {
    if (currentTenantInfo?.taxNo) {
      rTax.innerText = `TIN/VAT: ${currentTenantInfo.taxNo}`;
      rTax.style.display = "block";
    } else {
      rTax.style.display = "none";
    }
  }
  
  if (rFoot) rFoot.innerText = currentTenantInfo?.footerNote || "~~~Thank You~~~";
  
  // 2. Meta: Date, Time, Ticket No, Table, Cashier
  const invDate = new Date(inv.createdAt || Date.now());
  const dateStr = `${invDate.getMonth() + 1}/${invDate.getDate()}/${invDate.getFullYear()}`;
  const timeStr = invDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
  
  const dEl = document.getElementById("receiptDate");
  const tmEl = document.getElementById("receiptTime");
  const oId = document.getElementById("receiptOrderId");
  const tbEl = document.getElementById("receiptTable");
  const csEl = document.getElementById("receiptCashier");
  
  if (dEl) dEl.innerText = ` ${dateStr}`;
  if (tmEl) tmEl.innerText = ` ${timeStr}`;
  
  const ticketClean = (inv.invoiceNumber || "").replace(/^INV-/, "");
  if (oId) oId.innerText = ` ${ticketClean}`;
  
  const cleanTableNo = String(inv.tableNo || "N/A").replace(/^Table-?/i, "").trim();
if (tbEl) tbEl.innerText = cleanTableNo !== "N/A" ? `Table-${cleanTableNo}` : `${inv.orderType || 'Takeaway'}`;

const currentCashier = inv.cashierName || localStorage.getItem("current_cashier_name") || "Cashier";
if (csEl) csEl.innerText = ` ${currentCashier}`;
  
  const custRow = document.getElementById("receiptCustomerRow");
  const custNameEl = document.getElementById("receiptCustomer");
  if (inv.customerName && custRow && custNameEl) {
    custNameEl.innerText = inv.customerName;
    custRow.style.display = "block";
  } else if (custRow) {
    custRow.style.display = "none";
  }
  
  // 3. Line Items: Product on line 1, and "- Qty U/Price Net Value" on line 2
  const itemsContainer = document.getElementById("receiptItems");
  if (itemsContainer) {
    itemsContainer.innerHTML = "";
    (inv.items || []).forEach(i => {
      const unitPrice = parseFloat(i.price || 0);
      const lineTotal = unitPrice * (parseInt(i.qty) || 1);
      
      const itemDiv = document.createElement("div");
      itemDiv.style.cssText = "margin-bottom: 3px; line-height: 1.25; color: #000000;";
      itemDiv.innerHTML = `
        <div style="font-weight: 500; font-size: 10.5px; word-break: break-word;">${i.name}</div>
        <div style="display: flex; justify-content: space-between; align-items: baseline; font-size: 10.5px; padding-left: 2px;">
          <span style="width: 14px; text-align: left; color: #000000;">-</span>
          <span style="width: 28px; text-align: center; font-weight: 500;">${i.qty}</span>
          <span style="width: 68px; text-align: right; font-weight: 500;">${unitPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          <span style="width: 75px; text-align: right; font-weight: 500;">${lineTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
        </div>
      `;
      itemsContainer.appendChild(itemDiv);
      
      if (i.note) {
        const noteDiv = document.createElement("div");
        noteDiv.style.cssText = "font-size: 9px; font-style: italic; padding-left: 12px; color: #000000;";
        noteDiv.innerText = `>> Note: ${i.note}`;
        itemsContainer.appendChild(noteDiv);
      }
    });
  }
  
  // 4. Financial Calculations: Taxes, Discounts & Totals
  const scAmount = parseFloat(inv.scAmount || 0);
  const vatAmount = parseFloat(inv.vatAmount || 0);
  const cslAmount = parseFloat(inv.cslAmount || 0);
  const totalDiscounts = parseFloat(inv.discountAmount || 0) + parseFloat(inv.loyaltyDiscount || 0);
  const netTotalVal = parseFloat(inv.netTotal || 0);
  
  const subRow = document.getElementById("receiptSubtotalRow");
  const subEl = document.getElementById("receiptSubtotal");
  if (subRow && subEl) {
    if (scAmount > 0 || vatAmount > 0 || cslAmount > 0 || totalDiscounts > 0) {
      subRow.style.display = "flex";
      subEl.innerText = parseFloat(inv.subtotal || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } else {
      subRow.style.display = "none";
    }
  }
  
  const discRow = document.getElementById("receiptDiscountRow");
  const discVal = document.getElementById("receiptDiscountVal");
  if (discRow && discVal) {
    if (totalDiscounts > 0) {
      discRow.style.display = "flex";
      discVal.innerText = `-${totalDiscounts.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    } else {
      discRow.style.display = "none";
    }
  }
  
  const scRow = document.getElementById("receiptScRow");
  const scLabel = document.getElementById("receiptScLabel");
  const scVal = document.getElementById("receiptScVal");
  if (scRow && scVal) {
    if (scAmount > 0) {
      scRow.style.display = "flex";
      const scRate = erpState.settings?.scRate || 10;
      if (scLabel) scLabel.innerText = `Tax %${scRate}`;
      scVal.innerText = scAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } else {
      scRow.style.display = "none";
    }
  }
  
  const vatRow = document.getElementById("receiptVatRow");
  const vatVal = document.getElementById("receiptVatVal");
  if (vatRow && vatVal) {
    if (vatAmount > 0) {
      vatRow.style.display = "flex";
      const vatRate = erpState.settings?.vatRate || 18;
      const vatLabel = document.getElementById("receiptVatLabel");
      if (vatLabel) vatLabel.innerText = `VAT %${vatRate}`;
      vatVal.innerText = vatAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } else {
      vatRow.style.display = "none";
    }
  }
  
  const cslRow = document.getElementById("receiptCslRow");
  const cslVal = document.getElementById("receiptCslVal");
  if (cslRow && cslVal) {
    if (cslAmount > 0) {
      cslRow.style.display = "flex";
      const cslRate = erpState.settings?.cslRate || 2.5;
      const cslLabel = document.getElementById("receiptCslLabel");
      if (cslLabel) cslLabel.innerText = `SSCL %${cslRate}`;
      cslVal.innerText = cslAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } else {
      cslRow.style.display = "none";
    }
  }
  
const totEl = document.getElementById("receiptTotal");
if (totEl) totEl.innerText = `Rs.${netTotalVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const p = inv.payment || { method: "cash" };
  const cashRow = document.getElementById("receiptCashTenderedRow");
  const cashLabel = document.getElementById("receiptCashLabel");
  const cashVal = document.getElementById("receiptCashTendered");
  const balRow = document.getElementById("receiptBalanceRow");
  const balVal = document.getElementById("receiptBalance");
  const payDiv = document.getElementById("receiptPayDetails");
  
  if (p.method === "cash") {
    const tendered = parseFloat(p.cashTendered || netTotalVal);
    const balance = parseFloat(p.change || 0);
    
    if (cashRow) cashRow.style.display = "flex";
    if (cashLabel) cashLabel.innerText = "Cash";
    if (cashVal) cashVal.innerText = tendered.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    
    if (balRow) balRow.style.display = "flex";
    if (balVal) balVal.innerText = balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    
    if (payDiv) payDiv.innerHTML = "";
  } else if (p.method === "card") {
    if (cashRow) cashRow.style.display = "flex";
    if (cashLabel) cashLabel.innerText = `Card (${p.cardType || 'Visa'})`;
    if (cashVal) cashVal.innerText = netTotalVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    
    if (balRow) balRow.style.display = "flex";
    if (balVal) balVal.innerText = "0.00";
    
    if (payDiv) {
      payDiv.innerHTML = p.last4 ? `<div style="text-align: right; font-size: 9px; color: #333;">Card No: **** **** **** ${p.last4}</div>` : "";
    }
  } else if (p.method === "split") {
    if (cashRow) cashRow.style.display = "flex";
    if (cashLabel) cashLabel.innerText = "Cash Paid";
    if (cashVal) cashVal.innerText = parseFloat(p.splitCash || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    
    if (balRow) balRow.style.display = "flex";
    if (balVal) balVal.innerText = `Card: ${parseFloat(p.splitCard || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    
    if (payDiv) payDiv.innerHTML = "";
  } else {
    if (cashRow) cashRow.style.display = "flex";
    if (cashLabel) cashLabel.innerText = p.method.toUpperCase();
    if (cashVal) cashVal.innerText = netTotalVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    
    if (balRow) balRow.style.display = "flex";
    if (balVal) balVal.innerText = "0.00";
    
    if (payDiv) {
      payDiv.innerHTML = p.refNo ? `<div style="text-align: right; font-size: 9px;">Ref: ${p.refNo}</div>` : "";
    }
  }
  
  if (payDiv && inv.customerId && (inv.loyaltyPointsEarned > 0 || inv.loyaltyPointsRedeemed > 0 || (inv.loyaltyPointsBalance !== undefined && inv.loyaltyPointsBalance !== null))) {
  let loyaltyHtml = `<div style="border-top: 1px dashed #000000; padding-top: 3px; margin-top: 3px;">`;
  if (inv.loyaltyPointsRedeemed > 0) {
    loyaltyHtml += `<div style="display: flex; justify-content: space-between;"><span>Points Redeemed:</span><span>-${inv.loyaltyPointsRedeemed} Pts</span></div>`;
  }
  if (inv.loyaltyPointsEarned > 0) {
    loyaltyHtml += `<div style="display: flex; justify-content: space-between;"><span>Points Earned:</span><span>+${inv.loyaltyPointsEarned} Pts</span></div>`;
  }
  if (inv.loyaltyPointsBalance !== undefined && inv.loyaltyPointsBalance !== null) {
    loyaltyHtml += `<div style="display: flex; justify-content: space-between; font-weight: 700;"><span>Total Points Balance:</span><span>${inv.loyaltyPointsBalance} Pts</span></div>`;
  }
  loyaltyHtml += `</div>`;
  payDiv.innerHTML += loyaltyHtml;
}
  
  const rawText = formatReceiptRawText(inv, "Counter");
  await sendDirectSilentPrint(targetDev, rawText, "receiptModal");
}

// 1. SPLIT BILL ENGINE
export function openSplitBillModal() {
  const currentBill = getActiveBillData();
  const cartList = currentBill.cart || [];

  if (cartList.length === 0) {
    showLiveToast("ℹ️ Empty Cart", "බෙදීමට Cart එකේ කෑම වර්ග නොමැත.", "info", "fa-circle-info");
    return;
  }

  const discIn = document.getElementById("cartDiscountInput");
  const discVal = parseFloat(discIn ? discIn.value : 0) || 0;
  const oType = document.getElementById("orderType")?.value || "Dine-in";
  const { netTotal } = calculateOrderTotals(cartList, currentDiscountType, discVal, oType);

  const sub = document.getElementById("splitBillSubtitle");
  if (sub) sub.innerText = `${currentBill.tableNo ? 'Table ' + currentBill.tableNo : currentBill.name} - Net Total: Rs. ${netTotal.toFixed(2)}`;

  calculateEqualSplitUI();
  renderSplitItemsListUI(cartList);

  document.getElementById("splitBillModal")?.classList.remove("hidden");
}

export function closeSplitBillModal() {
  document.getElementById("splitBillModal")?.classList.add("hidden");
}

export function calculateEqualSplitUI() {
  const currentBill = getActiveBillData();
  const discIn = document.getElementById("cartDiscountInput");
  const discVal = parseFloat(discIn ? discIn.value : 0) || 0;
  const oType = document.getElementById("orderType")?.value || "Dine-in";
  const { netTotal } = calculateOrderTotals(currentBill.cart || [], currentDiscountType, discVal, oType);

  const count = parseInt(document.getElementById("splitEqualCount")?.value || 2);
  const amountPerPerson = netTotal / count;

  const resEl = document.getElementById("splitEqualAmountPerPerson");
  if (resEl) resEl.innerText = `Rs. ${amountPerPerson.toFixed(2)} x ${count} Persons`;
}

export function renderSplitItemsListUI(cartList) {
  const container = document.getElementById("splitItemsListContainer");
  if (!container) return;
  container.innerHTML = "";

  cartList.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "flex items-center justify-between p-2 rounded-lg bg-white border border-gray-200";
    row.innerHTML = `
      <div class="flex items-center gap-2">
        <input type="checkbox" id="split_item_${index}" data-index="${index}" class="split-item-cb w-4 h-4 text-purple-600 rounded cursor-pointer">
        <div>
          <label for="split_item_${index}" class="font-bold text-gray-800 cursor-pointer">${item.name}</label>
          <span class="text-[10px] text-gray-400 block">Current: ${item.qty} pcs @ Rs. ${item.price.toFixed(2)}</span>
        </div>
      </div>
      <div class="flex items-center gap-1">
        <span class="text-[10px] text-gray-500 font-bold">Qty to Split:</span>
        <input type="number" min="1" max="${item.qty}" value="1" id="split_qty_${index}" class="w-14 p-1 border rounded text-center font-bold text-xs outline-none">
      </div>
    `;
    container.appendChild(row);
  });
}

export async function executeItemSplitToNewBill() {
  const currentBill = getActiveBillData();
  const currentCart = currentBill.cart ? [...currentBill.cart] : [];
  const splitItems = [];
  const remainingCart = [];

  const checkboxes = document.querySelectorAll(".split-item-cb");
  let anySelected = false;

  checkboxes.forEach(cb => {
    const idx = parseInt(cb.getAttribute("data-index"));
    const originalItem = currentCart[idx];
    if (!originalItem) return;

    if (cb.checked) {
      anySelected = true;
      const splitQty = Math.min(originalItem.qty, parseInt(document.getElementById(`split_qty_${idx}`)?.value || 1));
      const originalSent = parseInt(originalItem.sentQty) || 0;
      
      const splitSentQty = Math.min(originalSent, splitQty);
      const remainSentQty = Math.max(0, originalSent - splitSentQty);

      splitItems.push({
        ...originalItem,
        qty: splitQty,
        sentQty: splitSentQty
      });

      const remainQty = originalItem.qty - splitQty;
      if (remainQty > 0) {
        remainingCart.push({
          ...originalItem,
          qty: remainQty,
          sentQty: remainSentQty
        });
      }
    } else {
      remainingCart.push(originalItem);
    }
  });

  if (!anySelected) {
    showLiveToast("⚠️ Selection Required", "කරුණාකර වෙන් කිරීමට අවම වශයෙන් එක් කෑම වර්ගයක්වත් තෝරන්න.", "warning", "fa-list-check");
    return;
  }

  try {
    const newSplitKey = "bill_" + Date.now();
    const newBillName = currentBill.tableNo ? `Table ${currentBill.tableNo} (Split)` : `${currentBill.name} (Split)`;

    const newBillPayload = {
      name: newBillName,
      orderType: currentBill.orderType || "Dine-in",
      tableNo: currentBill.tableNo || "",
      waiterName: currentBill.waiterName || "",
      customerId: currentBill.customerId || "",
      customerName: currentBill.customerName || "",
      customerPhone: currentBill.customerPhone || "",
      cart: splitItems,
      discountType: "fixed",
      discountVal: 0,
      loyaltyPointsRedeemed: 0,
      selectedPayMethod: "cash",
      updatedAt: new Date().toISOString()
    };

    if (dbRef && setFn && currentTenant && navigator.onLine && isAuthReady()) {
      setFn(dbRef(`tenants/${currentTenant}/activeBills/${newSplitKey}`), newBillPayload).catch(() => {});
    }
    erpState.activeBills[newSplitKey] = newBillPayload;

    currentBill.cart = remainingCart;
    await persistActiveBillToCloud({
      cart: remainingCart
    });

    closeSplitBillModal();
    renderBillTabsBar();
    syncActiveBillToFormUI();

    showLiveToast("✂️ Bill Split Created", `${newBillName} නව Bill Tab එකක් ලෙස සාර්ථකව වෙන් කරන ලදී.`, "success", "fa-scissors");
  } catch (err) {
    showLiveToast("⚠️ Split Error", "Bill Split කිරීමේදී දෝෂයක්: " + err.message, "warning", "fa-triangle-exclamation");
  }
}

// 2. MORNING SHIFT OPENING CASH FLOAT ENGINE
export function openShiftFloatModal() {
  document.getElementById("shiftFloatForm")?.reset();
  const amtIn = document.getElementById("shiftOpeningFloatAmount");
  const cName = document.getElementById("shiftCashierName");
  if (amtIn) amtIn.value = "10000";
  if (cName) cName.value = "Cashier (Morning Shift)";
  document.getElementById("shiftFloatModal")?.classList.remove("hidden");
  setTimeout(() => amtIn?.focus(), 50);
}

export function closeShiftFloatModal() {
  document.getElementById("shiftFloatModal")?.classList.add("hidden");
}

export async function handleShiftFloatSubmit(e) {
  if (e) e.preventDefault();
  const amtIn = document.getElementById("shiftOpeningFloatAmount");
  const amount = parseFloat(amtIn?.value || 0);
  const cashierName = document.getElementById("shiftCashierName")?.value.trim() || "Cashier";

  if (amount <= 0) {
    showLiveToast("⚠️ මුදල වැරදිය", "Opening Float මුදල 0 ට වඩා වැඩි විය යුතුය.", "warning", "fa-vault");
    if (amtIn) {
      amtIn.focus();
      amtIn.select();
    }
    return;
  }

  const floatTransaction = {
    type: "in",
    category: "Main Cash Drawer Top-up",
    amount: amount,
    description: `🌅 Morning Shift Opening Drawer Float (${cashierName})`,
    handledBy: cashierName,
    date: getLocalDateString(),
    timestamp: new Date().toISOString()
  };

  try {
    if (navigator.onLine && dbRef && pushFn && currentTenant && isAuthReady()) {
      const pRef = await pushFn(dbRef(`tenants/${currentTenant}/pettyCash`), floatTransaction);
      if (!erpState.pettyCash) erpState.pettyCash = {};
      erpState.pettyCash[pRef.key] = floatTransaction;
    } else if (localDBInstance) {
      await localDBInstance.offlinePettyCash.add({ ...floatTransaction, synced: 0 });
      const tempKey = "offline_float_" + Date.now();
      if (!erpState.pettyCash) erpState.pettyCash = {};
      erpState.pettyCash[tempKey] = floatTransaction;
    } else {
      const tempKey = "local_float_" + Date.now();
      if (!erpState.pettyCash) erpState.pettyCash = {};
      erpState.pettyCash[tempKey] = floatTransaction;
    }
    closeShiftFloatModal();
    showLiveToast("🌅 Shift Float Recorded", `Rs. ${amount.toFixed(2)} ක ආරම්භක මුදල (Opening Float) පෙට්ටියට සාර්ථකව එකතු විය.`, "success", "fa-vault");
  } catch (err) {
    showLiveToast("⚠️ දෝෂයකි", "Shift Float සේව් කිරීමේදී දෝෂයක්: " + err.message, "warning", "fa-triangle-exclamation");
  }
}

// 🔄 HARD-DISK VAULT & OFFLINE INVOICES CLOUD SYNC (ZERO DUPLICATES, NO AUTO-DELETE)
export async function syncOfflineInvoicesToCloud() {
  if (!navigator.onLine || !dbRef || !setFn || !currentTenant) return { synced: 0, failed: 0 };
  if (!isAuthReady()) {
    console.warn("⏳ Offline sync waiting for authenticated Firebase session...");
    return { synced: 0, failed: 0, authMissing: true };
  }
  if (isOfflineSyncInProgress) return { synced: 0, failed: 0 };
  
  let syncedCount = 0;
  let failedCount = 0;
  
  try {
    isOfflineSyncInProgress = true;
    const useVault = !!(window.electronAPI && window.electronAPI.vaultGetInvoices);
    const pendingList = useVault ?
      await window.electronAPI.vaultGetInvoices(currentTenant) :
      (localDBInstance ? await localDBInstance.offlineInvoices.where("synced").equals(0).toArray() : []);
    
    if (!pendingList || pendingList.length === 0) {
      return { synced: 0, failed: 0 };
    }
    
    showLiveToast("🔄 Syncing Offline Data", `${pendingList.length} Offline බිල්පත් Cloud එකට Sync වෙමින් පවතී...`, "info", "fa-arrows-rotate");
    
    for (const item of pendingList) {
      const inv = useVault ? item.invoiceData : item;
      const invNum = inv.invoiceNumber;
      const invKey = `inv_${invNum}`;
      
      try {
        await Promise.race([
          setFn(dbRef(`tenants/${currentTenant}/invoices/${invKey}`), inv),
          new Promise((_, rej) => setTimeout(() => rej(new Error("Firebase Timeout")), 5000))
        ]);
        
        // Sync customer loyalty update (if any)
        if (useVault && item.customerUpdate && updateFn) {
          const cu = item.customerUpdate;
          const cust = erpState.customers?.[cu.customerId];
          if (cust) {
            await updateFn(dbRef(`tenants/${currentTenant}/customers/${cu.customerId}`), {
              loyaltyPoints: cust.loyaltyPoints || 0,
              totalSpend: cust.totalSpend || 0,
              totalVisits: cust.totalVisits || 1,
              lastVisit: inv.createdAt
            }).catch(() => {});
          }
        }
        
        // Sync customer credit record (deterministic key -> zero duplicate!)
        if (inv.payment && inv.payment.method === "credit" && setFn) {
          await setFn(dbRef(`tenants/${currentTenant}/customerCredits/credit_${invNum}`), {
            invoiceId: invKey,
            invoiceNumber: invNum,
            customerId: inv.customerId || "",
            customerName: inv.payment.customerName,
            customerPhone: inv.payment.customerPhone,
            amount: inv.netTotal,
            status: "Unpaid",
            date: inv.date || getLocalDateString(new Date(inv.createdAt)),
            createdAt: inv.createdAt
          }).catch(() => {});
        }
        
        // Atomic stock deduction via transaction
        if (useVault && item.stockDeductions && transactionFn) {
          for (const [rawId, deductQty] of Object.entries(item.stockDeductions)) {
            await transactionFn(dbRef(`tenants/${currentTenant}/rawItems/${rawId}/stock`), (curr) => {
              const prev = (curr === null || isNaN(curr)) ? 0 : parseFloat(curr);
              return Math.max(0, parseFloat((prev - deductQty).toFixed(3)));
            }).catch(() => {});
          }
        }
        
        // Delete activeBill & release tables on Firebase
        if (useVault && item.settledBillKey && removeFn) {
          await removeFn(dbRef(`tenants/${currentTenant}/activeBills/${item.settledBillKey}`)).catch(() => {});
        }
        if (useVault && Array.isArray(item.releasedTableNos) && updateFn) {
          for (const tblNumStr of item.releasedTableNos) {
            const tNum = extractTableNum(tblNumStr);
            const matchedTable = Object.entries(erpState.tables || {}).find(([, t]) => extractTableNum(t.tableNo) === tNum);
            if (matchedTable) {
              await updateFn(dbRef(`tenants/${currentTenant}/tables/${matchedTable[0]}`), {
                status: "Available",
                mergedInto: null,
                mergedWith: null
              }).catch(() => {});
            }
          }
        }
        
        // 🧹 Remove ONLY after Firebase confirms receipt!
        if (useVault && window.electronAPI.vaultRemoveInvoice) {
          await window.electronAPI.vaultRemoveInvoice({ tenantId: currentTenant, invoiceNumber: invNum });
          if (item.settledBillKey) {
            await window.electronAPI.vaultClearSettledBill({ tenantId: currentTenant, billKey: item.settledBillKey });
          }
        } else if (localDBInstance && item.id) {
          await localDBInstance.offlineInvoices.delete(item.id);
        }
        
        syncedCount++;
      } catch (singleInvErr) {
        failedCount++;
        console.warn(`Invoice #${invNum} sync error:`, singleInvErr.message);
        if (useVault && window.electronAPI.vaultMarkInvoiceError) {
          await window.electronAPI.vaultMarkInvoiceError({
            tenantId: currentTenant,
            invoiceNumber: invNum,
            errorMsg: singleInvErr.message || "Sync Failed"
          });
        }
      }
    }
    
    if (syncedCount > 0) {
      showLiveToast("✅ Sync Completed", `Offline බිල්පත් ${syncedCount} ක් සාර්ථකව Cloud එකට යාවත්කාලීන විය.`, "success", "fa-cloud-arrow-up");
    }
    if (window.updatePendingSyncBadgeUI) await window.updatePendingSyncBadgeUI();
    if (window.renderInvoiceReportsList) window.renderInvoiceReportsList();
    if (window.renderPendingOfflineBillsTable) window.renderPendingOfflineBillsTable();
    
    return { synced: syncedCount, failed: failedCount };
  } catch (err) {
    console.error("Auto-sync master error:", err);
    return { synced: syncedCount, failed: failedCount };
  } finally {
    isOfflineSyncInProgress = false;
  }
}
// 🔢 TOUCH ON-SCREEN NUMPAD CONTROLLER
let activeNumpadTargetId = null;

export function openTouchNumpad(inputId, title = "Enter Amount") {
  activeNumpadTargetId = inputId;
  const target = document.getElementById(inputId);
  const disp = document.getElementById("touchNumpadDisplay");
  const titleEl = document.getElementById("touchNumpadTitle");
  if (titleEl) titleEl.innerText = title;
  if (disp) disp.value = target ? target.value : "";
  document.getElementById("touchNumpadModal")?.classList.remove("hidden");
}

export function closeTouchNumpad() {
  document.getElementById("touchNumpadModal")?.classList.add("hidden");
  activeNumpadTargetId = null;
}

export function touchNumpadPress(val) {
  const disp = document.getElementById("touchNumpadDisplay");
  if (disp) disp.value += val;
}

export function touchNumpadClear() {
  const disp = document.getElementById("touchNumpadDisplay");
  if (disp) disp.value = "";
}

export function touchNumpadBackspace() {
  const disp = document.getElementById("touchNumpadDisplay");
  if (disp) disp.value = disp.value.slice(0, -1);
}

export function confirmTouchNumpad() {
  const disp = document.getElementById("touchNumpadDisplay");
  if (activeNumpadTargetId && disp) {
    const target = document.getElementById(activeNumpadTargetId);
    if (target) {
      target.value = disp.value;
      target.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }
  closeTouchNumpad();
}

window.openTouchNumpad = openTouchNumpad;
window.closeTouchNumpad = closeTouchNumpad;
window.touchNumpadPress = touchNumpadPress;
window.touchNumpadClear = touchNumpadClear;
window.touchNumpadBackspace = touchNumpadBackspace;
window.confirmTouchNumpad = confirmTouchNumpad;

// Global Window Exports
window.setTableOrderMode = setTableOrderMode;
window.updatePreBillButtonVisibility = updatePreBillButtonVisibility;
window.updateCheckoutButtonsVisibility = updateCheckoutButtonsVisibility;
window.enqueuePrintJob = enqueuePrintJob;
window.handleIncomingCloudPrint = handleIncomingCloudPrint;
window.persistActiveBillToCloud = persistActiveBillToCloud;
window.recalculateCartTotalsUI = recalculateCartTotalsUI;
window.setDiscountType = setDiscountType;
window.printPhysicalKOTSlip = printPhysicalKOTSlip;
window.printPreBillEstimate = printPreBillEstimate;
window.updateCartItemNote = updateCartItemNote;
window.setQuickCashAmount = setQuickCashAmount;
window.calculateSplitPaymentBalance = calculateSplitPaymentBalance;
window.openSplitBillModal = openSplitBillModal;
window.closeSplitBillModal = closeSplitBillModal;
window.calculateEqualSplitUI = calculateEqualSplitUI;
window.executeItemSplitToNewBill = executeItemSplitToNewBill;
window.openShiftFloatModal = openShiftFloatModal;
window.closeShiftFloatModal = closeShiftFloatModal;
window.handleShiftFloatSubmit = handleShiftFloatSubmit;
window.syncOfflineInvoicesToCloud = syncOfflineInvoicesToCloud;
window.addNewBillTab = addNewBillTab;
window.switchBillTab = switchBillTab;
window.closeBillTab = closeBillTab;
window.updateCurrentBillSettings = updateCurrentBillSettings;
window.onPosSearchInput = onPosSearchInput;
window.filterPosByCategory = filterPosByCategory;
window.changeCartQty = changeCartQty;
window.clearCurrentCart = clearCurrentCart;
window.selectPayMethod = selectPayMethod;
window.calculateCashChange = calculateCashChange;
window.sendOrderToKitchen = sendOrderToKitchen;
window.processOrder = processOrder;
window.printThermalReceipt = printThermalReceipt;
window.syncLiveCustomerDisplay = syncLiveCustomerDisplay;
window.markKDSItemAsCancelled = markKDSItemAsCancelled;
window.addEventListener("online", syncOfflineInvoicesToCloud);
