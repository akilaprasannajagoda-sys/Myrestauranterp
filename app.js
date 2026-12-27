// ==========================================================================
// RESTAURANT ERP - ENTERPRISE ZERO-LAG HIGH-SPEED RESTAURANT PLATFORM
// 5-YEAR PRODUCTION HARDENED ARCHITECTURE (OFFLINE-FIRST HYBRID BOOT)
// 🛡️ RE-AUTHENTICATION & PERMISSION-DENIED SECURE AUTO-RECOVERY ENGINE
// 📡 OFFLINE LOCAL LAN AUTO-PRINT KOT/BOT INTEGRATED
// 🚀 MOBILE APK IN-APP GITHUB AUTO-UPDATE SYNC ENGINE
// 💰 FIREBASE DATA DOWNLOAD COST OPTIMIZED (ON-DEMAND QUERYING & BOUNDED STREAMS)
// 📄 INTEGRATED ENTERPRISE PDF & EXCEL REPORTING DISPATCHER
// ==========================================================================

// 🛡️ 1. OFFLINE STANDALONE FIREBASE BUNDLE IMPORT (NO CDN DEPENDENCY)
import { 
  initializeApp, 
  deleteApp,
  getAuth, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  onAuthStateChanged, 
  signOut,
  getDatabase, 
  ref, 
  set, 
  get, 
  push, 
  update, 
  remove, 
  onValue,
  query,
  orderByChild,
  startAt,
  endAt,
  limitToLast,
  equalTo,
  runTransaction
} from './vendor/firebase.bundle.js';

// --- IMPORT CUSTOM ERP MODULES ---
import { 
  erpState, currentTenant, currentTenantInfo, currentUserRole, activeBillId, lastReadyOrderCount, activeSupplierLedgerId, sharedOfflineDB,
  setCurrentTenant, setCurrentTenantInfo, setCurrentUserRole, setActiveBillId, setLastReadyOrderCount
} from './state.js';

import { 
  showLiveToast, toggleNotificationPanel, clearAllNotifications, manualPurgeSystemMemory, sendInvoiceViaWhatsApp, triggerAudioAlert, getLocalDateString, verifyPin, generateReportPDF, isSameTable 
} from './utils.js';

import * as PettyCash from './pettycash.js';
import * as KDS from './kds.js';
import * as Tables from './tables.js';
import * as Inventory from './inventory.js';
import * as Menu from './menu.js';
import * as Suppliers from './suppliers.js';
import * as Customers from './customers.js';
import * as Payroll from './payroll.js';
import * as Reports from './reports.js';
import * as POS from './pos.js';
import * as PrinterDriver from './printer.js';

// --- FIREBASE CONFIGURATION ---
const firebaseConfig = {
  apiKey: "AIzaSyDIXe44rRz2FdUkJovTGi7HBOQiOZW4KYo",
  authDomain: "class-50456.firebaseapp.com",
  databaseURL: "https://class-50456-default-rtdb.firebaseio.com",
  projectId: "class-50456",
  storageBucket: "class-50456.firebasestorage.app",
  messagingSenderId: "688050476782",
  appId: "1:688050476782:web:4fc0d0bac04afdfb3e05ff",
  measurementId: "G-TV0MS5WM2G"
};

const appInstance = initializeApp(firebaseConfig);
export const authInstance = getAuth(appInstance);
window.authInstance = authInstance;

// 🧹 Remove any legacy plaintext password stored on disk
try { localStorage.removeItem("terminal_auth_password"); } catch (e) {}

const dbInstance = getDatabase(appInstance);
const dbRef = (path) => ref(dbInstance, path);

// 🛡️ MEMORY LEAK UNSUBSCRIBE TRACKER & STREAM STATE
let activeFirebaseUnsubscribers = [];
let activeStreamsTenantId = null;
let pendingTerminalCreds = null;
let isBackgroundAuthRunning = false;
let bgAuthFailedNeedsManualLogin = false;
let bgAuthCooldownUntil = 0;

export function clearAllFirebaseStreams() {
  activeFirebaseUnsubscribers.forEach(unsub => {
    try {
      if (typeof unsub === 'function') unsub();
    } catch (e) {}
  });
  activeFirebaseUnsubscribers = [];
  activeStreamsTenantId = null;
}
window.clearAllFirebaseStreams = clearAllFirebaseStreams;

// 🛡️ PRE-LOAD LOCAL CACHED DATA ON STARTUP (INCLUDING PROFILE, TABLES, RAW ITEMS)
try {
  const cachedDishes = localStorage.getItem("cached_erp_dishes");
  const cachedCats = localStorage.getItem("cached_erp_dishCategories");
  const cachedEmps = localStorage.getItem("cached_erp_employees");
  const cachedSettings = localStorage.getItem("cached_erp_settings");
  const cachedCustomers = localStorage.getItem("cached_erp_customers");
  const cachedProfile = localStorage.getItem("cached_erp_profile");
  const cachedTables = localStorage.getItem("cached_erp_tables");
  const cachedAreas = localStorage.getItem("cached_erp_areas");
  const cachedRawItems = localStorage.getItem("cached_erp_rawItems");
  const cachedActiveBills = localStorage.getItem("cached_erp_activeBills");
  
  if (cachedDishes) erpState.dishes = JSON.parse(cachedDishes);
  if (cachedCats) erpState.dishCategories = JSON.parse(cachedCats);
  if (cachedEmps) erpState.employees = JSON.parse(cachedEmps);
  if (cachedSettings) erpState.settings = JSON.parse(cachedSettings);
  if (cachedCustomers) erpState.customers = JSON.parse(cachedCustomers);
  if (cachedProfile) setCurrentTenantInfo(JSON.parse(cachedProfile));
  if (cachedTables) erpState.tables = JSON.parse(cachedTables);
  if (cachedAreas) erpState.areas = JSON.parse(cachedAreas);
  if (cachedRawItems) erpState.rawItems = JSON.parse(cachedRawItems);
  if (cachedActiveBills) erpState.activeBills = JSON.parse(cachedActiveBills);
} catch (e) {}

let currentStaffPermissions = null;

// 🌐 REAL FIREBASE CONNECTION & SERVER CLOCK ENGINE (IMMUNE TO ROUTER-WITHOUT-INTERNET)
let isFirebaseConnected = false;
let serverTimeOffsetMs = 0;
let lastRealPingOkMs = 0;
let mainPcHeartbeatTimer = null;
let isSyncingAllQueues = false;

window._settledOfflineBillKeys = new Set();

export function getServerNowMs() {
  return Date.now() + serverTimeOffsetMs;
}
window.getServerNowMs = getServerNowMs;

export function isMainCounterPC() {
  return !!(window.electronAPI && window.electronAPI.printSilent && localStorage.getItem("is_main_counter_pc") === "true");
}
window.isMainCounterPC = isMainCounterPC;

export function isRealCloudReady() {
  return !!(navigator.onLine && isFirebaseConnected && authInstance.currentUser);
}
window.isRealCloudReady = isRealCloudReady;

// 🖥️ 1-Click Main Counter PC Role Selection
export function promptMainPcRoleIfUnset() {
  if (window.electronAPI && window.electronAPI.printSilent) {
    if (localStorage.getItem("is_main_counter_pc") === null) {
      document.getElementById("mainPcRoleSelectModal")?.classList.remove("hidden");
    }
  }
}

export function selectThisPcRole(isMain) {
  localStorage.setItem("is_main_counter_pc", isMain ? "true" : "false");
  document.getElementById("mainPcRoleSelectModal")?.classList.add("hidden");
  syncMainPcRoleSettingsUI();
  if (isMain) {
    startMainPcHeartbeatLoop();
    showLiveToast("🖨️ Main Counter PC Set", "මෙම PC එක ප්‍රධාන Counter Print Server ලෙස සැකසිණි.", "success", "fa-print");
  } else {
    showLiveToast("💻 Owner / View Laptop Set", "මෙම Laptop එක Reports බලන Client එකක් ලෙස සැකසිණි.", "info", "fa-laptop");
  }
}
window.selectThisPcRole = selectThisPcRole;

export function toggleMainCounterPcRole(checked) {
  localStorage.setItem("is_main_counter_pc", checked ? "true" : "false");
  syncMainPcRoleSettingsUI();
  if (checked) {
    startMainPcHeartbeatLoop();
    showLiveToast("🖨️ Main PC Enabled", "මෙම PC එක ප්‍රධාන Counter Print Server ලෙස සක්‍රීය විය.", "success", "fa-print");
  } else {
    if (mainPcHeartbeatTimer) { clearInterval(mainPcHeartbeatTimer); mainPcHeartbeatTimer = null; }
    showLiveToast("💻 View Mode Only", "Waiter KOT Print කිරීම මෙම PC එකෙන් නවත්වන ලදී.", "info", "fa-laptop");
  }
}
window.toggleMainCounterPcRole = toggleMainCounterPcRole;

function syncMainPcRoleSettingsUI() {
  const cb = document.getElementById("setIsMainCounterPc");
  const tag = document.getElementById("mainPcRoleStatusTag");
  const val = localStorage.getItem("is_main_counter_pc");
  if (cb) cb.checked = (val === "true");
  if (tag) {
    if (val === "true") {
      tag.innerText = "MAIN PC ACTIVE";
      tag.className = "text-[9px] bg-emerald-600 text-white font-extrabold px-2 py-0.5 rounded uppercase";
    } else if (val === "false") {
      tag.innerText = "VIEW LAPTOP";
      tag.className = "text-[9px] bg-blue-100 text-blue-800 font-extrabold px-2 py-0.5 rounded uppercase";
    } else {
      tag.innerText = "UNSET";
      tag.className = "text-[9px] bg-gray-200 text-gray-700 font-extrabold px-2 py-0.5 rounded uppercase";
    }
  }
}

// 📡 LIVE INTERNET / SIGNAL / PACKAGE HEADER BADGE CONTROLLER
export function updateHeaderCloudStatusBadge() {
  const badge = document.getElementById("headerCloudStatusBadge");
  const dot = document.getElementById("headerCloudStatusDot");
  const text = document.getElementById("headerCloudStatusText");
  if (!badge || !dot || !text) return;

  if (!navigator.onLine) {
    badge.className = "flex items-center gap-1.5 text-[10px] bg-red-100 text-red-800 border border-red-300 px-2.5 py-1 rounded-full font-black animate-pulse";
    dot.className = "w-2 h-2 rounded-full bg-red-600";
    text.innerText = "Offline (Local Mode)";
  } else if (!isFirebaseConnected) {
    badge.className = "flex items-center gap-1.5 text-[10px] bg-amber-100 text-amber-900 border border-amber-400 px-2.5 py-1 rounded-full font-black animate-pulse";
    dot.className = "w-2 h-2 rounded-full bg-amber-500";
    text.innerText = "No Internet / Signal / Package Over";
  } else if (!authInstance.currentUser) {
    badge.className = "flex items-center gap-1.5 text-[10px] bg-orange-100 text-orange-900 border border-orange-300 px-2.5 py-1 rounded-full font-black";
    dot.className = "w-2 h-2 rounded-full bg-orange-500";
    text.innerText = "Cloud Login Needed";
  } else {
    badge.className = "flex items-center gap-1.5 text-[10px] bg-green-50 text-green-700 border border-green-200 px-2.5 py-1 rounded-full font-bold";
    dot.className = "w-2 h-2 rounded-full bg-green-500 animate-pulse";
    text.innerText = "Cloud Connected";
  }
}
window.updateHeaderCloudStatusBadge = updateHeaderCloudStatusBadge;

// 📦 UPDATE PENDING SYNC COUNT BADGE (READS HARD DISK VAULT + DEXIE)
export async function updatePendingSyncBadgeUI() {
  let pendingInvoices = [];
  if (currentTenant && window.electronAPI && window.electronAPI.vaultGetInvoices) {
    try {
      pendingInvoices = await window.electronAPI.vaultGetInvoices(currentTenant);
    } catch (e) {}
  } else if (sharedOfflineDB) {
    try {
      pendingInvoices = await sharedOfflineDB.offlineInvoices.where("synced").equals(0).toArray();
    } catch (e) {}
  }

  const count = pendingInvoices.length;
  const headerPill = document.getElementById("headerPendingSyncBadge");
  const headerText = document.getElementById("headerPendingSyncText");
  const tabBadge = document.getElementById("repTabPendingCount");

  if (count > 0) {
    if (headerPill) headerPill.classList.remove("hidden");
    if (headerText) headerText.innerText = `${count} Pending Sync`;
    if (tabBadge) {
      tabBadge.innerText = count;
      tabBadge.classList.remove("hidden");
    }
  } else {
    if (headerPill) headerPill.classList.add("hidden");
    if (tabBadge) tabBadge.classList.add("hidden");
  }
}
window.updatePendingSyncBadgeUI = updatePendingSyncBadgeUI;

export function openPendingOfflineBillsView() {
  switchView("reports");
  Reports.switchReportTab("pendingOffline");
}
window.openPendingOfflineBillsView = openPendingOfflineBillsView;

function withCloudTimeout(promise, ms = 5000) {
  return Promise.race([
    promise,
    new Promise((_, rej) => setTimeout(() => rej(new Error("Cloud Sync Timeout")), ms))
  ]);
}

export function markCloudConnectedTrue() {
  if (!isFirebaseConnected) {
    isFirebaseConnected = true;
    updateHeaderCloudStatusBadge();
  }
}
window.markCloudConnectedTrue = markCloudConnectedTrue;

// 🔍 Check if ANY unsynced data exists in Local DB / Hard Disk Vault
export async function hasPendingLocalDbData() {
  if (!currentTenant) return false;
  try {
    if (window.electronAPI && window.electronAPI.vaultGetInvoices) {
      const invs = await window.electronAPI.vaultGetInvoices(currentTenant);
      const settled = await window.electronAPI.vaultGetSettledBills(currentTenant);
      const dirty = await window.electronAPI.vaultGetDirtyBills(currentTenant);
      const petty = window.electronAPI.vaultGetPetty ? await window.electronAPI.vaultGetPetty(currentTenant) : [];
      const att = window.electronAPI.vaultGetAttendance ? await window.electronAPI.vaultGetAttendance(currentTenant) : [];
      if ((invs && invs.length > 0) || (settled && settled.length > 0) || (dirty && dirty.length > 0) || (petty && petty.length > 0) || (att && att.length > 0)) {
        return true;
      }
    }
    if (sharedOfflineDB) {
      const cInv = await sharedOfflineDB.offlineInvoices.where("synced").equals(0).count();
      const cPetty = await sharedOfflineDB.offlinePettyCash.where("synced").equals(0).count();
      const cAtt = await sharedOfflineDB.offlineAttendance.where("synced").equals(0).count();
      if (cInv > 0 || cPetty > 0 || cAtt > 0) return true;
    }
  } catch (e) {}
  return false;
}
window.hasPendingLocalDbData = hasPendingLocalDbData;

// 🔄 MASTER SYNC COORDINATOR (forceAttempt = true bypasses stale badge state)
export async function syncAllOfflineQueuesSafely(forceAttempt = false) {
  if (isSyncingAllQueues) return;
  if (!navigator.onLine || !currentTenant) return;
  if (!isFirebaseConnected && !forceAttempt) return;
  
  if (!authInstance.currentUser) {
    await triggerBackgroundTerminalAuth();
    if (!authInstance.currentUser) return;
  }
  
  isSyncingAllQueues = true;
  try {
    // 1. First load settled bill locks & clear settled bills on Firebase
    if (window.electronAPI && window.electronAPI.vaultGetSettledBills) {
      const settledList = await window.electronAPI.vaultGetSettledBills(currentTenant);
      for (const s of settledList) {
        window._settledOfflineBillKeys.add(s.billKey);
        try {
          await withCloudTimeout(remove(ref(dbInstance, `tenants/${currentTenant}/activeBills/${s.billKey}`)), 5000);
          for (const tblNumStr of (s.releasedTableNos || [])) {
            const digits = String(tblNumStr || '').replace(/\D/g, '');
            const tNum = digits ? parseInt(digits, 10) : null;
            const matchedTable = Object.entries(erpState.tables || {}).find(([, t]) => {
              const td = String(t.tableNo || '').replace(/\D/g, '');
              return td && parseInt(td, 10) === tNum;
            });
            if (matchedTable) {
              await withCloudTimeout(update(ref(dbInstance, `tenants/${currentTenant}/tables/${matchedTable[0]}`), {
                status: "Available",
                mergedInto: null,
                mergedWith: null
              }), 5000);
            }
          }
          await window.electronAPI.vaultClearSettledBill({ tenantId: currentTenant, billKey: s.billKey });
        } catch (e) {}
      }
    }
    
    // 2. Upload any offline-modified open bills on Main PC (prevent overwrite!)
    if (window.electronAPI && window.electronAPI.vaultGetDirtyBills) {
      const dirtyList = await window.electronAPI.vaultGetDirtyBills(currentTenant);
      for (const d of dirtyList) {
        if (window._settledOfflineBillKeys.has(d.billKey)) {
          await window.electronAPI.vaultClearDirtyBill({ tenantId: currentTenant, billKey: d.billKey });
          continue;
        }
        try {
          await withCloudTimeout(set(ref(dbInstance, `tenants/${currentTenant}/activeBills/${d.billKey}`), d.billData), 5000);
          if (d.tableNo) {
            const matchedTable = Object.entries(erpState.tables || {}).find(([, t]) => String(t.tableNo) === String(d.tableNo));
            if (matchedTable) {
              await withCloudTimeout(update(ref(dbInstance, `tenants/${currentTenant}/tables/${matchedTable[0]}`), { status: "Occupied" }), 5000);
            }
          }
          await window.electronAPI.vaultClearDirtyBill({ tenantId: currentTenant, billKey: d.billKey });
        } catch (e) {}
      }
    }
    
    // 3. Sync Pending Invoices, Petty Cash & Attendance
    if (POS && POS.syncOfflineInvoicesToCloud) {
      const invRes = await POS.syncOfflineInvoicesToCloud();
      if (invRes && invRes.synced > 0) {
        isFirebaseConnected = true;
        updateHeaderCloudStatusBadge();
      }
    }
    if (PettyCash && PettyCash.syncOfflinePettyCashToCloud) {
      await PettyCash.syncOfflinePettyCashToCloud();
    }
    if (Payroll && Payroll.syncOfflineAttendanceToCloud) {
      await Payroll.syncOfflineAttendanceToCloud();
    }
    
    await updatePendingSyncBadgeUI();
  } finally {
    isSyncingAllQueues = false;
  }
}
window.syncAllOfflineQueuesSafely = syncAllOfflineQueuesSafely;

// ⚡ 15-SECOND SELF-HEALING HEARTBEAT FROM MAIN COUNTER PC ONLY
export function startMainPcHeartbeatLoop() {
  if (mainPcHeartbeatTimer) {
    clearInterval(mainPcHeartbeatTimer);
    mainPcHeartbeatTimer = null;
  }
  if (!isMainCounterPC()) return;
  
  const pingNow = async () => {
    if (!currentTenant || !navigator.onLine || !authInstance.currentUser) {
      updateHeaderCloudStatusBadge();
      return;
    }
    try {
      const timeoutP = new Promise((_, rej) => setTimeout(() => rej(new Error("Ping Timeout")), 5000));
      await Promise.race([
        update(ref(dbInstance, `tenants/${currentTenant}/systemStatus`), {
          pcOnline: true,
          pcLastPing: getServerNowMs(),
          pcLastPingIso: new Date().toISOString()
        }),
        timeoutP
      ]);
      const wasOffline = !isFirebaseConnected;
      isFirebaseConnected = true;
      lastRealPingOkMs = Date.now();
      updateHeaderCloudStatusBadge();
      if (wasOffline) {
        syncAllOfflineQueuesSafely(true);
      }
    } catch (e) {
      const errMsg = String(e?.code || e?.message || e || "").toLowerCase();
      if (errMsg.includes("permission_denied") || errMsg.includes("permission denied")) {
        console.warn("Main PC heartbeat permission warning:", errMsg);
        updateHeaderCloudStatusBadge();
        return;
      }
      isFirebaseConnected = false;
      updateHeaderCloudStatusBadge();
    }
  };
  
  pingNow();
  mainPcHeartbeatTimer = setInterval(pingNow, 15000);
}

// Listen to Firebase Live Connection & Server Clock Offset
onValue(ref(dbInstance, '.info/serverTimeOffset'), (snap) => {
  serverTimeOffsetMs = snap.val() || 0;
});

async function promoteOfflinePinSessionToCloud() {
  if (!currentTenant || sessionStorage.getItem("erp_offline_pin_session") !== "true") return;
  if (!navigator.onLine || !isFirebaseConnected) return;
  
  if (typeof authInstance.authStateReady === 'function') {
    await authInstance.authStateReady();
  }
  if (!authInstance.currentUser) {
    await triggerBackgroundTerminalAuth();
  }
  if (authInstance.currentUser) {
    sessionStorage.setItem("erp_manual_login_active", "true");
    sessionStorage.removeItem("erp_offline_pin_session");
    
    const sideUser = document.getElementById("sideUserName");
    const staffName = localStorage.getItem("current_cashier_name") || "Staff";
    if (sideUser) sideUser.innerText = `${staffName} (Cloud)`;
    
    updateHeaderCloudStatusBadge();
    if (activeStreamsTenantId !== currentTenant) {
      initializeRealtimeDataStreams(currentTenant);
    }
    startMainPcHeartbeatLoop();
    await syncAllOfflineQueuesSafely(true);
    showLiveToast("🌐 Cloud Mode Active", "Internet ලැබුණු බැවින් පද්ධතිය ස්වයංක්‍රීයව Cloud වෙත මාරු විය!", "success", "fa-cloud-arrow-up");
  }
}

onValue(ref(dbInstance, '.info/connected'), async (snap) => {
  isFirebaseConnected = !!snap.val();
  updateHeaderCloudStatusBadge();
  if (isFirebaseConnected && currentTenant) {
    await promoteOfflinePinSessionToCloud();
    await syncAllOfflineQueuesSafely();
    if (isMainCounterPC()) {
      startMainPcHeartbeatLoop();
    }
  }
});

window.addEventListener("offline", updateHeaderCloudStatusBadge);
setInterval(updateHeaderCloudStatusBadge, 5000);

// 🖨️ AUTO-DETECT WINDOWS PRINTERS INTO SETTINGS
export async function loadInstalledPrintersToUI() {
  const datalist = document.getElementById("installedPrintersList");
  if (!datalist) return;

  try {
    if (window.electronAPI && window.electronAPI.getPrinters) {
      const printers = await window.electronAPI.getPrinters();
      if (printers && Array.isArray(printers)) {
        datalist.innerHTML = "";
        printers.forEach(p => {
          const option = document.createElement("option");
          option.value = p.name;
          option.innerText = `${p.name} ${p.isDefault ? '(Default Printer)' : ''}`;
          datalist.appendChild(option);
        });
      }
    }
  } catch (err) {
    console.warn("Printers fetch bypass:", err.message);
  }
}
window.loadInstalledPrintersToUI = loadInstalledPrintersToUI;

// --- TERMINAL PAIRING SECURITY ENGINE ---
function updateDeviceTerminalBadgeUI() {
  const badgeText = document.getElementById("deviceTerminalText");
  const badgeContainer = document.getElementById("deviceTerminalBadge");
  const pairedTenant = localStorage.getItem("pairedHotelTenantId");
  const pairedHotelName = localStorage.getItem("pairedHotelName");

  if (pairedTenant && pairedHotelName) {
    if (badgeText) badgeText.innerText = `🔒 Paired Terminal: ${pairedHotelName}`;
    if (badgeContainer) badgeContainer.className = "mt-3 p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800 flex items-center justify-center gap-1.5";
  } else {
    if (badgeText) badgeText.innerText = `Device: Standard Web Client (Unpaired)`;
    if (badgeContainer) badgeContainer.className = "mt-3 p-2 rounded-xl bg-gray-100 border border-gray-200 text-[11px] font-bold text-gray-600 flex items-center justify-center gap-1.5";
  }
}

// 🔒 SECONDARY AUTH ENGINE (WRITES VIA AUTHENTICATED OWNER SESSION + SELF-HEALING VERIFY)
async function createStaffAuthAccount(email, password, role, staffName, tenantId, permissions = null) {
  const tempAppName = "SecondaryAuthApp_" + Date.now() + "_" + Math.random().toString(36).substring(7);
  const tempApp = initializeApp(firebaseConfig, tempAppName);
  const tempAuth = getAuth(tempApp);
  
  try {
    let subUser = null;
    try {
      const cred = await createUserWithEmailAndPassword(tempAuth, email, password);
      subUser = cred.user;
    } catch (authErr) {
      if (authErr.code === "auth/email-already-in-use") {
        const existCred = await signInWithEmailAndPassword(tempAuth, email, password);
        subUser = existCred.user;
      } else {
        throw authErr;
      }
    }
    
    await signOut(tempAuth);
    
    await set(ref(dbInstance, `users/${subUser.uid}`), {
      email: email,
      tenantId: tenantId,
      ownerName: staffName,
      role: role,
      permissions: permissions || null,
      createdAt: new Date().toISOString()
    });
    
    const verifySnap = await get(ref(dbInstance, `users/${subUser.uid}`));
    if (!verifySnap.exists()) {
      throw new Error("Database users node write verification failed!");
    }
    
    return subUser.uid;
  } catch (err) {
    const wrapped = new Error(err.message || "Failed to create staff login");
    wrapped.code = err.code || "";
    throw wrapped;
  } finally {
    try { await deleteApp(tempApp); } catch (e) {}
  }
}

// --- OFFLINE LOCAL DATABASE SETUP ---
let localDB = sharedOfflineDB;

// --- INITIALIZE ALL MODULES ---
PettyCash.initPettyCashContext(dbRef, push, remove);
KDS.initKdsContext(dbRef, update);
Tables.initTablesContext(dbRef, push, update, remove, set, switchView, POS.renderBillTabsBar, POS.syncActiveBillToFormUI);
Inventory.initInventoryContext(dbRef, push, update, remove, runTransaction);
Menu.initMenuContext(dbRef, push, update, remove, POS.renderPOSDishesGrid);
Suppliers.initSuppliersContext(dbRef, push, update, runTransaction);
Customers.initCustomersContext(dbRef, push, update, remove, runTransaction);
Payroll.initPayrollContext(dbRef, push, update, remove, createStaffAuthAccount, { query, orderByChild, startAt, endAt, limitToLast, equalTo, get });
Reports.initReportsContext(dbRef, push, update, POS.printThermalReceipt, { query, orderByChild, startAt, endAt, limitToLast, equalTo, get }, runTransaction);
POS.initPosContext(dbRef, push, update, remove, set, localDB, runTransaction);

updateDeviceTerminalBadgeUI();
loadInstalledPrintersToUI();

document.querySelectorAll("form").forEach(f => {
  f.addEventListener("submit", (e) => e.preventDefault());
});

function renderAuthAlert(msgText, isError = true) {
  const box = document.getElementById("alertBox");
  if (!box) return;
  box.innerText = msgText;
  box.className = `p-3 mb-4 rounded-xl text-xs font-semibold text-white ${isError ? 'bg-red-500' : 'bg-green-600'}`;
  box.classList.remove("hidden");
}

// 🛡️ SWITCH AUTH MODE
export function switchAuthMode(mode) {
  const cloudTab = document.getElementById("authTabOnlineBtn");
  const offlineTab = document.getElementById("authTabOfflineBtn");
  const cloudForm = document.getElementById("loginForm");
  const offlineForm = document.getElementById("offlinePinForm");

  if (mode === "offline") {
    cloudTab?.classList.remove("bg-blue-600", "text-white", "shadow-sm");
    cloudTab?.classList.add("text-gray-600");
    offlineTab?.classList.add("bg-amber-500", "text-white", "shadow-sm");
    offlineTab?.classList.remove("text-gray-600");

    cloudForm?.classList.add("hidden");
    offlineForm?.classList.remove("hidden");
    setTimeout(() => document.getElementById("offlinePinInput")?.focus(), 50);
  } else {
    offlineTab?.classList.remove("bg-amber-500", "text-white", "shadow-sm");
    offlineTab?.classList.add("text-gray-600");
    cloudTab?.classList.add("bg-blue-600", "text-white", "shadow-sm");
    cloudTab?.classList.remove("text-gray-600");

    offlineForm?.classList.add("hidden");
    cloudForm?.classList.remove("hidden");
    setTimeout(() => document.getElementById("loginEmail")?.focus(), 50);
  }
}
window.switchAuthMode = switchAuthMode;

// ⚡ SILENT BACKGROUND RE-AUTHENTICATION (OFFLINE PIN -> AUTO CLOUD AUTH)
async function triggerBackgroundTerminalAuth() {
  if (!navigator.onLine || isBackgroundAuthRunning) return false;
  if (bgAuthFailedNeedsManualLogin || Date.now() < bgAuthCooldownUntil) {
    updateHeaderCloudStatusBadge();
    return false;
  }
  
  isBackgroundAuthRunning = true;
  try {
    // 1. Wait for Firebase IndexedDB session restoration first (Works on Desktop & Mobile without password)
    if (typeof authInstance.authStateReady === 'function') {
      await authInstance.authStateReady();
    }
    if (authInstance.currentUser) {
      updateHeaderCloudStatusBadge();
      return true;
    }
    
    // 2. Fallback: Decrypt OS-protected credentials in Electron
    if (window.electronAPI && window.electronAPI.getTerminalCreds) {
      const creds = await window.electronAPI.getTerminalCreds();
      const targetTenant = currentTenant || localStorage.getItem("pairedHotelTenantId");
      if (creds && creds.email && creds.password && (!creds.tenantId || !targetTenant || creds.tenantId === targetTenant)) {
        await signInWithEmailAndPassword(authInstance, creds.email, creds.password);
        updateHeaderCloudStatusBadge();
        return true;
      }
    }
  } catch (err) {
    console.warn("Silent background auth pass:", err.message);
    if (
      err.code === "auth/invalid-credential" ||
      err.code === "auth/wrong-password" ||
      err.code === "auth/user-not-found" ||
      err.code === "auth/user-disabled"
    ) {
      bgAuthFailedNeedsManualLogin = true;
      if (window.electronAPI && window.electronAPI.clearTerminalCreds) {
        window.electronAPI.clearTerminalCreds().catch(() => {});
      }
      showLiveToast("🔐 Cloud Re-Login Required", "Cloud Password වෙනස් වී ඇති බැවින් Auto-Sync සඳහා Cloud Login මඟින් නැවත ලොග් වන්න.", "warning", "fa-lock");
    } else if (err.code === "auth/too-many-requests") {
      bgAuthCooldownUntil = Date.now() + (15 * 60 * 1000);
    }
  } finally {
    isBackgroundAuthRunning = false;
    updateHeaderCloudStatusBadge();
  }
  return false;
}
window.triggerBackgroundTerminalAuth = triggerBackgroundTerminalAuth;
// ⚡ OFFLINE PIN LOGIN HANDLER (PRESERVES HARD DISK SNAPSHOT & AUTO-SYNC SESSION)
export async function handleOfflinePinSubmit(ev) {
    if (ev) ev.preventDefault();
    if (navigator.onLine && isFirebaseConnected) {
      renderAuthAlert("🌐 Internet සම්බන්ධතාවය ඇති බැවින් කරුණාකර 'Cloud Login' භාවිතා කර ලොග් වන්න.", true);
      switchAuthMode("online");
      return;
    }
    
    const pinIn = document.getElementById("offlinePinInput");
    const pin = pinIn?.value.trim() || "";
    
    if (!pin) {
      renderAuthAlert("කරුණාකර ඔබගේ 4-Digit PIN අංකය ඇතුළත් කරන්න.", true);
      pinIn?.focus();
      return;
    }
    
    const pairedTenant = localStorage.getItem("pairedHotelTenantId");
    const pairedHotelName = localStorage.getItem("pairedHotelName") || "Restaurant ERP";
    
    if (!pairedTenant) {
      renderAuthAlert("මෙම පරිගණකය හෝටලයක් සමඟ Pair කර නොමැත. කරුණාකර පළමුව Internet ඇතිව Cloud Login එකෙන් Owner ලෙස ලොග් වන්න.", true);
      return;
    }
    
    // Restore full Hard Disk snapshot + Dirty Bills + Settled Locks if PC restarted offline
    if (window.electronAPI && window.electronAPI.vaultGetSnapshot) {
      try {
        const snap = await window.electronAPI.vaultGetSnapshot(pairedTenant);
        if (snap) {
          if (snap.profile) setCurrentTenantInfo(snap.profile);
          if (snap.dishes) erpState.dishes = snap.dishes;
          if (snap.dishCategories) erpState.dishCategories = snap.dishCategories;
          if (snap.employees) erpState.employees = snap.employees;
          if (snap.settings) erpState.settings = snap.settings;
          if (snap.customers) erpState.customers = snap.customers;
          if (snap.tables) erpState.tables = snap.tables;
          if (snap.areas) erpState.areas = snap.areas;
          if (snap.rawItems) erpState.rawItems = snap.rawItems;
          if (snap.activeBills) erpState.activeBills = snap.activeBills;
          if (snap.dayEndReports) erpState.dayEndReports = snap.dayEndReports;
        }

      if (!erpState.activeBills) erpState.activeBills = {};
      if (!erpState.tables) erpState.tables = {};

      // 1. Apply Settled Bill Locks & release those tables locally
      const settledList = window.electronAPI.vaultGetSettledBills
        ? await window.electronAPI.vaultGetSettledBills(pairedTenant)
        : [];
      settledList.forEach(s => {
        window._settledOfflineBillKeys.add(s.billKey);
        if (erpState.activeBills[s.billKey]) {
          delete erpState.activeBills[s.billKey];
        }
        (s.releasedTableNos || []).forEach(tblNumStr => {
          const tDigits = String(tblNumStr || '').replace(/\D/g, '');
          const tNum = tDigits ? parseInt(tDigits, 10) : null;
          const matchedTbl = Object.values(erpState.tables).find(t => {
            const d = String(t.tableNo || '').replace(/\D/g, '');
            return d && parseInt(d, 10) === tNum;
          });
          if (matchedTbl) {
            matchedTbl.status = "Available";
            delete matchedTbl.mergedInto;
            delete matchedTbl.mergedWith;
          }
        });
      });

      // 2. Restore Unsynced Offline Open Tables / Guest Bills (Dirty Bills)
      const dirtyList = window.electronAPI.vaultGetDirtyBills
        ? await window.electronAPI.vaultGetDirtyBills(pairedTenant)
        : [];
      dirtyList.forEach(d => {
        if (!d || !d.billKey || window._settledOfflineBillKeys.has(d.billKey)) return;
        if (d.billData) {
          erpState.activeBills[d.billKey] = d.billData;
          if (d.tableNo) {
            const tDigits = String(d.tableNo).replace(/\D/g, '');
            const tNum = tDigits ? parseInt(tDigits, 10) : null;
            const matchedTbl = Object.values(erpState.tables).find(t => {
              const td = String(t.tableNo || '').replace(/\D/g, '');
              return (td && parseInt(td, 10) === tNum) || String(t.tableNo) === String(d.tableNo);
            });
            if (matchedTbl && (d.billData.cart?.length > 0 || d.billData.guestBillPrinted)) {
              matchedTbl.status = "Occupied";
            }
          }
        }
      });

      // 3. Replay Pending Offline Invoices' Stock & Loyalty in RAM so offline restart stays 100% accurate
      const pendingInvs = window.electronAPI.vaultGetInvoices
        ? await window.electronAPI.vaultGetInvoices(pairedTenant)
        : [];
      pendingInvs.forEach(item => {
        const inv = item.invoiceData || item;
        if (inv && inv.invoiceNumber) {
          if (!erpState.invoices) erpState.invoices = {};
          erpState.invoices[`inv_${inv.invoiceNumber}`] = inv;
        }
        if (inv?.status !== "Voided") {
          const syncedRawIds = Array.isArray(item.syncedRawIds) ? item.syncedRawIds : [];
          Object.entries(item.stockDeductions || {}).forEach(([rawId, qty]) => {
            if (!syncedRawIds.includes(rawId) && erpState.rawItems?.[rawId]) {
              erpState.rawItems[rawId].stock = Math.max(0, parseFloat(((parseFloat(erpState.rawItems[rawId].stock || 0)) - qty).toFixed(3)));
            }
          });
          if (item.customerUpdate && !item.customerSynced && erpState.customers?.[item.customerUpdate.customerId]) {
            const cu = item.customerUpdate;
            const c = erpState.customers[cu.customerId];
            c.loyaltyPoints = Math.max(0, Math.round((parseFloat(c.loyaltyPoints || 0) - (cu.loyaltyRedeemed || 0) + (cu.earnedLoyaltyPoints || 0)) * 100) / 100);
            c.totalSpend = Math.round((parseFloat(c.totalSpend || 0) + parseFloat(cu.netTotal || 0)) * 100) / 100;
            c.totalVisits = parseInt(c.totalVisits || 0) + 1;
          }
        }
      });

      // 4. Restore Pending Offline Petty Cash & Attendance into RAM
      if (window.electronAPI.vaultGetPetty) {
        const offPetty = await window.electronAPI.vaultGetPetty(pairedTenant);
        if (offPetty.length > 0) {
          if (!erpState.pettyCash) erpState.pettyCash = {};
          offPetty.forEach(p => { if (p.id && p.record) erpState.pettyCash[p.id] = p.record; });
        }
      }
      if (window.electronAPI.vaultGetAttendance) {
        const offAtt = await window.electronAPI.vaultGetAttendance(pairedTenant);
        if (offAtt.length > 0) {
          if (!erpState.attendance) erpState.attendance = {};
          offAtt.forEach(a => {
            if (a.action === "update" && a.targetAttKey && erpState.attendance[a.targetAttKey]) {
              Object.assign(erpState.attendance[a.targetAttKey], a.updateData);
            } else if (a.id && a.record) {
              erpState.attendance[a.id] = a.record;
            }
          });
        }
      }

      // Ensure activeBillId points to a valid restored bill tab
      const restoredKeys = Object.keys(erpState.activeBills);
      if (restoredKeys.length === 0) {
        const initKey = "bill_" + Date.now();
        erpState.activeBills[initKey] = {
          name: "Bill #1", orderType: "Dine-in", tableNo: "", waiterName: "",
          cart: [], selectedPayMethod: "cash", guestBillPrinted: false, pendingInvoiceNumber: "",
          updatedAt: new Date().toISOString()
        };
        setActiveBillId(initKey);
      } else if (!erpState.activeBills[activeBillId]) {
        setActiveBillId(restoredKeys[0]);
      }
    } catch (e) {}
  }
  
  let employeesList = Object.values(erpState.employees || {});
  if (employeesList.length === 0) {
    try {
      const cached = localStorage.getItem("cached_erp_employees");
      if (cached) employeesList = Object.values(JSON.parse(cached));
    } catch (e) {}
  }
  
  let matchedEmp = null;
  for (const e of employeesList) {
    if (await verifyPin(pin, e.password)) {
      matchedEmp = e;
      break;
    }
  }
  
  if (employeesList.length === 0) {
  renderAuthAlert("සේවකයින් තවම ලියාපදිංචි කර නැත. කරුණාකර Cloud Login මඟින් Owner ලෙස ඇතුළු වී Staff PIN සාදන්න.", true);
  if (pinIn) {
    pinIn.value = "";
    pinIn.focus();
  }
  return;
}

if (matchedEmp) {
  sessionStorage.setItem("erp_manual_login_active", "true");
  sessionStorage.setItem("erp_offline_pin_session", "true");
  const role = matchedEmp.systemRole || matchedEmp.role?.toLowerCase() || "cashier";
  const perms = matchedEmp.permissions || null;
  const staffName = matchedEmp.name || "Staff";
    
    setCurrentTenant(pairedTenant);
    setCurrentUserRole(role);
    localStorage.setItem("current_cashier_name", staffName);
    
    document.getElementById("authScreen")?.classList.add("hidden");
    document.getElementById("mainApp")?.classList.remove("hidden");
    
    const sideUser = document.getElementById("sideUserName");
    const sideTen = document.getElementById("sideTenantId");
    const sideHotel = document.getElementById("sideHotelName");
    if (sideUser) sideUser.innerText = `${staffName} (PIN)`;
    if (sideTen) sideTen.innerText = pairedTenant;
    if (sideHotel) sideHotel.innerText = currentTenantInfo?.hotelName || pairedHotelName;
    
    applyRoleBasedUI(role, perms);
    POS.renderDishCategoriesFilterUI();
    POS.renderPOSDishesGrid();
    Tables.renderAreaFiltersUI();
    Tables.renderTablesFloorGrid();
   POS.renderBillTabsBar();
POS.syncActiveBillToFormUI();
syncSettingsUI();

startLiveClockWidget();
    resetInactivityTimer();
    loadInstalledPrintersToUI();
    promptMainPcRoleIfUnset();
    updateHeaderCloudStatusBadge();
    updatePendingSyncBadgeUI();
    
    if (typeof authInstance.authStateReady === 'function') {
      await authInstance.authStateReady();
    }

    if (authInstance.currentUser && currentTenant) {
      if (navigator.onLine) {
        await syncAllOfflineQueuesSafely(true);
      }
      if (activeStreamsTenantId !== currentTenant) {
        initializeRealtimeDataStreams(currentTenant);
      }
      startMainPcHeartbeatLoop();
      updatePendingSyncBadgeUI();
    } else if (navigator.onLine) {
      // Background login triggers onAuthStateChanged which handles sync & streams once
      await triggerBackgroundTerminalAuth();
    }

    showLiveToast("⚡ Counter Ready", `${staffName} ලෙස කවුන්ටරය සාර්ථකව විවෘත විය.`, "success", "fa-bolt");
  } else {
    renderAuthAlert("❌ වැරදි PIN අංකයකි! නැවත උත්සාහ කරන්න.", true);
    if (pinIn) {
      pinIn.value = "";
      pinIn.focus();
    }
  }
}
window.handleOfflinePinSubmit = handleOfflinePinSubmit;

// 🛡️ LOGIN SUBMIT HANDLER (DIRECT FINALIZE + TIMEOUT PROTECTED)
export async function handleLoginSubmit(ev) {
  if (ev) ev.preventDefault();
  const emailVal = document.getElementById("loginEmail")?.value.trim() || "";
  const passVal = document.getElementById("loginPassword")?.value || "";
  const submitBtn = document.getElementById("loginBtn");
  
  if (!emailVal || !passVal) {
    renderAuthAlert("කරුණාකර Email සහ Password ඇතුළත් කරන්න.");
    return;
  }
  
  try {
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Authenticating...`;
    }
    sessionStorage.setItem("erp_manual_login_active", "true");
    sessionStorage.removeItem("erp_offline_pin_session");
    bgAuthFailedNeedsManualLogin = false;
    bgAuthCooldownUntil = 0;
    pendingTerminalCreds = { email: emailVal, password: passVal };
    
    const userCred = await withCloudTimeout(
      signInWithEmailAndPassword(authInstance, emailVal, passVal),
      12000
    );
    
    if (userCred.user) {
      localStorage.setItem("terminal_auth_email", emailVal);
      localStorage.removeItem("terminal_auth_password");
      await finalizeCloudUserLogin(userCred.user);
    }
  } catch (err) {
    pendingTerminalCreds = null;
    sessionStorage.removeItem("erp_manual_login_active");
    let errDesc = "Login දෝෂයකි: Email හෝ Password වැරදිය.";
    if (err.code === "auth/invalid-credential" || err.code === "auth/user-not-found" || err.code === "auth/wrong-password") {
      errDesc = "Email ලිපිනය හෝ Password අංකය වැරදිය. කරුණාකර නැවත පරීක්ෂා කරන්න.";
    } else if (err.code === "auth/network-request-failed" || !navigator.onLine) {
      errDesc = "Internet සම්බන්ධතාවය නොමැත! කරුණාකර 'Offline PIN' Tab එක භාවිත කරන්න.";
      switchAuthMode("offline");
    } else if (err.message) {
      errDesc = "Login දෝෂයකි: " + err.message;
    }
    renderAuthAlert(errDesc, true);
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<span>Login වන්න</span> <i class="fa-solid fa-arrow-right"></i>`;
    }
  }
}
window.handleLoginSubmit = handleLoginSubmit;

document.getElementById("loginForm")?.addEventListener("submit", handleLoginSubmit);
document.getElementById("offlinePinForm")?.addEventListener("submit", handleOfflinePinSubmit);
document.getElementById("pettyCashForm")?.addEventListener("submit", (e) => { e.preventDefault(); PettyCash.handlePettyCashSubmit(e); });
document.getElementById("addAreaForm")?.addEventListener("submit", (e) => { e.preventDefault(); Tables.handleAddAreaSubmit(e); });
document.getElementById("tableForm")?.addEventListener("submit", (e) => { e.preventDefault(); Tables.handleTableSubmit(e); });
document.getElementById("addRawCategoryForm")?.addEventListener("submit", (e) => { e.preventDefault(); Inventory.handleAddRawCategorySubmit(e); });
document.getElementById("rawItemForm")?.addEventListener("submit", (e) => { e.preventDefault(); Inventory.handleRawItemSubmit(e); });
document.getElementById("storeIssueForm")?.addEventListener("submit", (e) => { e.preventDefault(); Inventory.handleStoreIssueSubmit(e); });
document.getElementById("wastageForm")?.addEventListener("submit", (e) => { e.preventDefault(); Inventory.handleWastageSubmit(e); });
document.getElementById("addCategoryForm")?.addEventListener("submit", (e) => { e.preventDefault(); Menu.handleAddCategorySubmit(e); });
document.getElementById("dishForm")?.addEventListener("submit", (e) => { e.preventDefault(); Menu.handleDishSubmit(e); });
document.getElementById("supplierForm")?.addEventListener("submit", (e) => { e.preventDefault(); Suppliers.handleSupplierSubmit(e); });
document.getElementById("supplierPayForm")?.addEventListener("submit", (e) => { e.preventDefault(); Suppliers.handleSupplierPaySubmit(e); });
document.getElementById("grnEntryForm")?.addEventListener("submit", (e) => { e.preventDefault(); Suppliers.handleGrnSubmit(e); });
document.getElementById("customerForm")?.addEventListener("submit", (e) => { e.preventDefault(); Customers.handleCustomerSubmit(e); });
document.getElementById("employeeForm")?.addEventListener("submit", (e) => { e.preventDefault(); Payroll.handleEmployeeSubmit(e); });
document.getElementById("salaryAdvanceForm")?.addEventListener("submit", (e) => { e.preventDefault(); Payroll.handleSalaryAdvanceSubmit(e); });
document.getElementById("staffLoginForm")?.addEventListener("submit", (e) => { e.preventDefault(); Payroll.handleStaffLoginSubmit(e); });
document.getElementById("mergeTableForm")?.addEventListener("submit", (e) => { e.preventDefault(); Tables.handleMergeTables(e); });
document.getElementById("shiftFloatForm")?.addEventListener("submit", (e) => { e.preventDefault(); POS.handleShiftFloatSubmit(e); });
document.getElementById("shiftHandoverForm")?.addEventListener("submit", (e) => { e.preventDefault(); Reports.handleShiftHandoverSubmit(e); });

// 🖼️ DYNAMIC RESTAURANT LOGO UPLOAD HELPERS
window.handleRestaurantLogoUpload = function(event) {
  const file = event.target.files[0];
  if (!file) return;
  
  if (file.size > 700 * 1024) {
    showLiveToast("⚠️ File Too Large", "Logo එකේ ප්‍රමාණය 700KB ට වඩා අඩු විය යුතුය.", "warning", "fa-image");
    event.target.value = "";
    return;
  }
  
  const reader = new FileReader();
  reader.onload = function(e) {
    const base64Data = e.target.result;
    document.getElementById("profLogoBase64").value = base64Data;
    
    const previewImg = document.getElementById("profLogoPreviewImg");
    const placeholder = document.getElementById("profLogoPlaceholderIcon");
    if (previewImg && placeholder) {
      previewImg.src = base64Data;
      previewImg.classList.remove("hidden");
      placeholder.classList.add("hidden");
    }
  };
  reader.readAsDataURL(file);
};

window.removeRestaurantLogo = function() {
  document.getElementById("profLogoBase64").value = "";
  const input = document.getElementById("profLogoFileInput");
  if (input) input.value = "";
  const previewImg = document.getElementById("profLogoPreviewImg");
  const placeholder = document.getElementById("profLogoPlaceholderIcon");
  if (previewImg && placeholder) {
    previewImg.src = "";
    previewImg.classList.add("hidden");
    placeholder.classList.remove("hidden");
  }
};

// HOTEL PROFILE FORM (WITH RESTAURANT LOGO PER TENANT)
document.getElementById("hotelProfileForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!dbRef || !currentTenant) return;
  
const logoInputEl = document.getElementById("profLogoBase64");
const profData = {
  hotelName: document.getElementById("profHotelName")?.value.trim() || "My Restaurant",
  phone: document.getElementById("profPhone")?.value.trim() || "",
  address: document.getElementById("profAddress")?.value.trim() || "",
  taxNo: document.getElementById("profTaxNo")?.value.trim() || "",
  footerNote: document.getElementById("profFooterNote")?.value.trim() || "~~~Thank You~~~",
  logo: logoInputEl !== null ? logoInputEl.value : (currentTenantInfo?.logo || ""),
  updatedAt: new Date().toISOString()
};
  
  try {
    await update(ref(dbInstance, `tenants/${currentTenant}/profile`), profData);
    setCurrentTenantInfo(Object.assign(currentTenantInfo || {}, profData));
    localStorage.setItem("pairedHotelName", profData.hotelName);
    updateDeviceTerminalBadgeUI();
    showLiveToast("🏢 Profile Updated", "හෝටලයේ විස්තර හා Logo එක සාර්ථකව යාවත්කාලීන විය.", "success", "fa-hotel");
  } catch (err) {
    showLiveToast("⚠️ Profile Error", "Profile යාවත්කාලීන කිරීමේදී දෝෂයක්: " + err.message, "warning", "fa-triangle-exclamation");
  }
});

// PRINTER ROUTING FORM
document.getElementById("printerRoutingForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!dbRef || !currentTenant) return;
  
  const isSilent = document.getElementById("silentPrintEnabled")?.checked ?? true;
  const paperWidth = document.getElementById("setPaperWidth")?.value || "80mm";
  
  const printersData = {
    p1: { name: document.getElementById("p1_name")?.value.trim() || "Main Cashier 1", device: document.getElementById("p1_device")?.value.trim() ?? "", bill: document.getElementById("p1_bill")?.checked || false, kot: document.getElementById("p1_kot")?.checked || false },
    p2: { name: document.getElementById("p2_name")?.value.trim() || "Hot Kitchen KOT", device: document.getElementById("p2_device")?.value.trim() ?? "", bill: document.getElementById("p2_bill")?.checked || false, kot: document.getElementById("p2_kot")?.checked || false },
    p3: { name: document.getElementById("p3_name")?.value.trim() || "Juice & Bar BOT", device: document.getElementById("p3_device")?.value.trim() ?? "", bill: document.getElementById("p3_bill")?.checked || false, kot: document.getElementById("p3_kot")?.checked || false },
    p4: { name: document.getElementById("p4_name")?.value.trim() || "Cashier 2 / Accounts", device: document.getElementById("p4_device")?.value.trim() ?? "", bill: document.getElementById("p4_bill")?.checked || false, kot: document.getElementById("p4_kot")?.checked || false },
    p5: { name: document.getElementById("p5_name")?.value.trim() || "Accounts Payslip Printer", device: document.getElementById("p5_device")?.value.trim() ?? "", bill: false, kot: false, payslip: document.getElementById("p5_payslip")?.checked ?? true }
  };
  
  if (!erpState.settings) erpState.settings = {};
  erpState.settings.silentPrintEnabled = isSilent;
  erpState.settings.paperWidth = paperWidth;
  erpState.settings.printers = printersData;
  
  try {
    localStorage.setItem("cached_erp_settings", JSON.stringify(erpState.settings));
  } catch (cacheErr) {}
  if (window.electronAPI && window.electronAPI.vaultSaveSnapshot) {
    window.electronAPI.vaultSaveSnapshot({ tenantId: currentTenant, nodeKey: "settings", data: erpState.settings }).catch(() => {});
  }
  
  try {
    if (navigator.onLine && authInstance.currentUser) {
      await withCloudTimeout(
        update(ref(dbInstance, `tenants/${currentTenant}/settings`), {
          silentPrintEnabled: isSilent,
          paperWidth: paperWidth,
          printers: printersData
        }),
        6000
      );
      showLiveToast("🖨️ Printers Updated", "Printers සහ කඩදාසි සැකසුම් සාර්ථකව යාවත්කාලීන විය.", "success", "fa-print");
    } else {
      showLiveToast("🖨️ Saved Locally", "Internet නොමැති නිසා Printer සැකසුම් මෙම පරිගණකයේ සේව් විය.", "warning", "fa-print");
    }
  } catch (err) {
    showLiveToast("⚠️ Printers Error", "Printers සැකසීමේදී දෝෂයක්: " + err.message, "warning", "fa-triangle-exclamation");
  }
});

// TAX & INVENTORY SETTINGS FORM
document.getElementById("taxSettingsForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!dbRef || !currentTenant) return;

  const inventoryMode = document.querySelector('input[name="setInventoryMode"]:checked')?.value || "recipe";
const billSettleMode = document.querySelector('input[name="setBillSettleMode"]:checked')?.value || "direct";
const paperWidth = document.getElementById("setPaperWidth")?.value || "80mm";

const settingsData = {
    inventoryMode: inventoryMode,
    billSettleMode: billSettleMode,
    paperWidth: paperWidth,
    preBillEnabled: document.getElementById("setPreBillEnabled")?.checked || false,
  scEnabled: document.getElementById("setScEnabled")?.checked || false,
  scRate: parseFloat(document.getElementById("setScRate")?.value || 10),
  vatEnabled: document.getElementById("setVatEnabled")?.checked || false,
  vatRate: parseFloat(document.getElementById("setVatRate")?.value || 18),
  cslEnabled: document.getElementById("setCslEnabled")?.checked || false,
  cslRate: parseFloat(document.getElementById("setCslRate")?.value || 2.5),
  loyaltyRate: parseFloat(document.getElementById("setLoyaltyRate")?.value || 100),
  loyaltyPointValue: parseFloat(document.getElementById("setLoyaltyPointValue")?.value || 1.0),
  shiftHours: parseFloat(document.getElementById("setShiftHours")?.value || 8.0)
};

try {
  await update(ref(dbInstance, `tenants/${currentTenant}/settings`), settingsData);
  erpState.settings = Object.assign(erpState.settings || {}, settingsData);
  try {
    localStorage.setItem("cached_erp_settings", JSON.stringify(erpState.settings));
  } catch (e) {}
  POS.recalculateCartTotalsUI();
if (window.updatePreBillButtonVisibility) window.updatePreBillButtonVisibility();
if (POS.updateCheckoutButtonsVisibility) POS.updateCheckoutButtonsVisibility();
    showLiveToast("⚙️ Settings Saved", `Settings සාර්ථකව ස්ථිරව යාවත්කාලීන විය.`, "success", "fa-sliders");
  } catch (err) {
    showLiveToast("⚠️ Settings Error", "Settings සේව් කිරීමේදී දෝෂයක්: " + err.message, "warning", "fa-triangle-exclamation");
  }
});

// 100% COMPLETE DATABASE BACKUP
export async function downloadFullDatabaseBackup() {
  if (!dbRef || !currentTenant) return;

  try {
    showLiveToast("💾 Preparing Backup", "සම්පූර්ණ දත්ත ගොනුව සූදානම් වෙමින් පවතී...", "info", "fa-spinner fa-spin");
    
    const snap = await get(ref(dbInstance, `tenants/${currentTenant}`));
    let fullTenantData = snap.exists() ? snap.val() : JSON.parse(JSON.stringify(erpState));

    if (localDB) {
      try {
        const offlineInvoices = await localDB.offlineInvoices.toArray();
        if (offlineInvoices.length > 0) {
          if (!fullTenantData.offlineBackupPending) fullTenantData.offlineBackupPending = [];
          fullTenantData.offlineBackupPending = offlineInvoices;
        }
      } catch (dexErr) {}
    }

    const backupPayload = {
      tenantId: currentTenant,
      hotelName: currentTenantInfo?.hotelName || "Hotel",
      exportedAt: new Date().toISOString(),
      systemVersion: "Enterprise SME v2.5",
      databaseType: "Full Cloud & Offline Snapshot",
      data: fullTenantData
    };

    const jsonStr = JSON.stringify(backupPayload, null, 2);
    const blob = new Blob([jsonStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const hName = (currentTenantInfo?.hotelName || "Hotel").replace(/\s+/g, '_');
    const dStr = getLocalDateString();
    
    a.href = url;
    a.download = `RestaurantERP_Backup_${hName}_${dStr}.json`;
    a.click();
    URL.revokeObjectURL(url);

    showLiveToast("✅ Backup Downloaded", "100% ක් සම්පූර්ණ Backup ගොනුව සාර්ථකව Download විය.", "success", "fa-cloud-arrow-down");
  } catch (err) {
    showLiveToast("⚠️ Backup Error", "Backup සකස් කිරීමේදී දෝෂයක්: " + err.message, "warning", "fa-triangle-exclamation");
  }
}
window.downloadFullDatabaseBackup = downloadFullDatabaseBackup;

// 1-CLICK COMPLETE DATABASE RESTORE
export async function handleRestoreBackupFile(event) {
  const file = event.target.files[0];
  if (!file || !dbRef || !currentTenant) return;

  const confirmMsg = `⚠️ අනතුරු ඇඟවීමයි!\n\nඔබ තෝරාගත් Backup ගොනුවෙන් පද්ධතිය Restore කිරීමට අවශ්‍යද?`;
  if (!confirm(confirmMsg)) {
    event.target.value = "";
    return;
  }

  try {
    showLiveToast("🔄 Restoring Database", "දත්ත පද්ධතියට Restore වෙමින් පවතී...", "info", "fa-spinner fa-spin");
    
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const backupObj = JSON.parse(e.target.result);
        const dataToRestore = backupObj.data || backupObj;

        if (!dataToRestore || typeof dataToRestore !== "object") {
          throw new Error("අවලංගු Backup ගොනුවකි (Invalid JSON Format).");
        }

        const safeData = { ...dataToRestore };
        delete safeData.subscription;

        await update(ref(dbInstance, `tenants/${currentTenant}`), safeData);

        showLiveToast("🎉 Restore Completed", "දත්ත සාර්ථකව පද්ධතියට Restore විය. පිටුව Refresh වේ.", "success", "fa-circle-check");
        setTimeout(() => window.location.reload(), 1500);
      } catch (parseErr) {
        showLiveToast("⚠️ Restore Error", "Restore දෝෂයකි: " + parseErr.message, "warning", "fa-triangle-exclamation");
      }
    };
    reader.readAsText(file);
  } catch (err) {
    showLiveToast("⚠️ Restore Error", "Restore Error: " + err.message, "warning", "fa-triangle-exclamation");
  } finally {
    event.target.value = "";
  }
}
window.handleRestoreBackupFile = handleRestoreBackupFile;

// 🛡️ INACTIVITY AUTO PIN-LOCK ENGINE
let inactivityTimer = null;
function resetInactivityTimer() {
  if (inactivityTimer) clearTimeout(inactivityTimer);
  if (currentUserRole === 'cook') return;

  inactivityTimer = setTimeout(() => {
    if ((authInstance.currentUser || currentTenant) && currentTenant) {
      const isKitchenActive = document.getElementById("viewKitchen") && !document.getElementById("viewKitchen").classList.contains("hidden");
      const isFaceScanActive = document.getElementById("viewFaceScan") && !document.getElementById("viewFaceScan").classList.contains("hidden");

      if (isKitchenActive || isFaceScanActive) return;

      const lockScreen = document.getElementById("inactivityLockScreen");
      if (lockScreen) {
        lockScreen.classList.remove("hidden");
        const pinIn = document.getElementById("unlockScreenPinInput");
        if (pinIn) {
          pinIn.value = "";
          setTimeout(() => {
            pinIn.focus();
            pinIn.select();
          }, 100);
        }
      }
    }
  }, 240000);
}

['mousedown', 'mousemove', 'keydown', 'touchstart', 'scroll'].forEach(evt => {
  window.addEventListener(evt, resetInactivityTimer, { passive: true });
});

window.submitCounterUnlock = async function() {
  const pinIn = document.getElementById("unlockScreenPinInput");
  const pin = pinIn?.value.trim();
  if (!pin) return;

  let employeesList = Object.values(erpState.employees || {});
  if (employeesList.length === 0) {
    try {
      const cached = localStorage.getItem("cached_erp_employees");
      if (cached) employeesList = Object.values(JSON.parse(cached));
    } catch(e) {}
  }

  let isMatchedEmployee = false;
  for (const e of employeesList) {
    if (await verifyPin(pin, e.password)) {
      isMatchedEmployee = true;
      break;
    }
  }

  const isInitialSetupUnlock = employeesList.length === 0 && pin === "1234";

  if (isMatchedEmployee || isInitialSetupUnlock) {
    document.getElementById("inactivityLockScreen")?.classList.add("hidden");
    resetInactivityTimer();
    showLiveToast("🔓 Terminal Unlocked", "කවුන්ටරය සාර්ථකව Unlock කරන ලදී.", "success", "fa-unlock");
    
    setTimeout(() => {
      const posInput = document.getElementById("posSearchInput");
      if (posInput && !posInput.closest(".hidden")) {
        posInput.focus();
      }
    }, 60);
  } else {
    showLiveToast("⚠️ අගුළු ඇරීමේ දෝෂයක්", "❌ වැරදි PIN අංකයකි! නැවත උත්සාහ කරන්න.", "warning", "fa-lock");
    if (pinIn) {
      pinIn.value = "";
      pinIn.focus();
    }
  }
};

// ==========================================================================
// 2. ROLE & ACCESS PERMISSIONS ENFORCEMENT ENGINE (STRICT RBAC + BYPASS GUARD)
// ==========================================================================
const ROLE_PRESET_PERMISSIONS = {
  cashier: { pos: true, tables: true, kitchen: true, menu: false, inventory: false, suppliersGrn: false, customers: true, pettyCash: true, dayEnd: true, shiftHandover: true, faceScan: true, employees: false, reports: false, settings: false },
  cook: { pos: false, tables: false, kitchen: true, menu: false, inventory: false, suppliersGrn: false, customers: false, pettyCash: false, dayEnd: false, shiftHandover: false, faceScan: true, employees: false, reports: false, settings: false },
  waiter: { pos: true, tables: true, kitchen: false, menu: false, inventory: false, suppliersGrn: false, customers: false, pettyCash: false, dayEnd: false, shiftHandover: false, faceScan: true, employees: false, reports: false, settings: false },
  manager: { pos: true, tables: true, kitchen: true, menu: true, inventory: true, suppliersGrn: true, customers: true, pettyCash: true, dayEnd: true, shiftHandover: true, faceScan: true, employees: false, reports: true, settings: false }
};

export function hasModulePermission(modKey) {
  const feats = erpState.subscription?.features || {};
  if (feats[modKey] === false) return false;
  if (currentUserRole === "owner" || currentUserRole === "superAdmin" || currentUserRole === "superadmin") {
    return true;
  }
  if (currentStaffPermissions && typeof currentStaffPermissions === "object") {
    return currentStaffPermissions[modKey] === true;
  }
  const preset = ROLE_PRESET_PERMISSIONS[currentUserRole];
  if (preset) return preset[modKey] === true;
  return false;
}
window.hasModulePermission = hasModulePermission;

export function applyRoleBasedUI(role = "owner", permissions = null) {
  setCurrentUserRole(role);
  const roleBadge = document.getElementById("sideUserRole");
  
  const navMap = {
    pos: document.getElementById("nav-pos"),
    tables: document.getElementById("nav-tables"),
    kitchen: document.getElementById("nav-kitchen"),
    menu: document.getElementById("nav-menu"),
    inventory: document.getElementById("nav-inventory"),
    suppliersGrn: document.getElementById("nav-suppliersGrn"),
    customers: document.getElementById("nav-customers"),
    pettyCash: document.getElementById("nav-pettyCash"),
    dayEnd: document.getElementById("nav-dayEnd"),
    shiftHandover: document.getElementById("nav-shiftHandover"),
    faceScan: document.getElementById("nav-faceScan"),
    employees: document.getElementById("nav-employees"),
    reports: document.getElementById("nav-reports"),
    settings: document.getElementById("nav-settings")
  };
  
  if (role === "owner" || role === "superAdmin" || role === "superadmin") {
    currentStaffPermissions = null;
    Object.values(navMap).forEach(btn => btn?.classList.remove("hidden"));
    const feats = erpState.subscription?.features || {};
    Object.entries(navMap).forEach(([fKey, el]) => {
      if (feats[fKey] === false && el) el.classList.add("hidden");
    });
    if (roleBadge) roleBadge.innerText = "Owner Admin";
    return;
  }
  
  // Normalize permissions for BOTH custom and preset roles (prevents console/direct bypass)
  if (permissions && typeof permissions === "object" && Object.keys(permissions).length > 0) {
    currentStaffPermissions = { ...permissions };
  } else {
    currentStaffPermissions = { ...(ROLE_PRESET_PERMISSIONS[role] || ROLE_PRESET_PERMISSIONS.cashier) };
  }
  
  let firstAllowedView = null;
  const modalOnlyKeys = ["shiftHandover", "dayEnd"];
  const feats = erpState.subscription?.features || {};
  
  Object.entries(navMap).forEach(([modKey, btn]) => {
    const isAllowed = currentStaffPermissions[modKey] === true && feats[modKey] !== false;
    if (btn) {
      if (isAllowed) {
        btn.classList.remove("hidden");
        if (!firstAllowedView && !modalOnlyKeys.includes(modKey) && availableViews.includes(modKey)) {
          firstAllowedView = modKey;
        }
      } else {
        btn.classList.add("hidden");
      }
    }
  });
  
  const roleLabels = { cashier: "Cashier", cook: "Kitchen Cook", waiter: "Waiter", manager: "Manager" };
  if (roleBadge) roleBadge.innerText = roleLabels[role] || (role ? role.toUpperCase() : "STAFF");
  
  if (role === "waiter" && firstAllowedView === "pos" && currentStaffPermissions.tables) {
    switchView("tables");
  } else if (firstAllowedView) {
    switchView(firstAllowedView);
  } else {
    switchView("pos");
  }
}

let activeLoginProcessingUid = null;
let activeLoginProcessingPromise = null;

async function finalizeCloudUserLogin(activeUser) {
  if (!activeUser) return;
  if (activeLoginProcessingUid === activeUser.uid && activeLoginProcessingPromise) {
    return activeLoginProcessingPromise;
  }
  
  activeLoginProcessingUid = activeUser.uid;
  activeLoginProcessingPromise = (async () => {
    try {
      let snap = await withCloudTimeout(get(ref(dbInstance, `users/${activeUser.uid}`)), 8000);
      let attempts = 0;
      while (!snap.exists() && attempts < 3) {
        await new Promise(r => setTimeout(r, 600));
        snap = await withCloudTimeout(get(ref(dbInstance, `users/${activeUser.uid}`)), 6000);
        attempts++;
      }
      
      if (!snap.exists()) {
        renderAuthAlert(`🚫 මෙම ගිණුම Database හි users node යටතේ ලියාපදිංචි වී නොමැත.`, true);
        await signOut(authInstance);
        return;
      }
      
      const uData = snap.val();
      const userRole = uData.role || "owner";
      let userPermissions = uData.permissions || null;
      const pairedTenant = localStorage.getItem("pairedHotelTenantId");
      const isBgOfflinePinAuth = sessionStorage.getItem("erp_offline_pin_session") === "true";
      
      if (uData.revoked === true || userRole === "revoked") {
        pendingTerminalCreds = null;
        renderAuthAlert("🚫 ඔබගේ සේවක ගිණුම Owner විසින් අවලංගු (Revoked) කර ඇත.", true);
        await signOut(authInstance);
        return;
      }
      
      if (userRole !== "owner") {
        if (!pairedTenant || pairedTenant !== uData.tenantId) {
          pendingTerminalCreds = null;
          renderAuthAlert(`🚫 Access Denied: කරුණාකර පළමුව Owner Account එකෙන් ලොග් වන්න.`, true);
          await signOut(authInstance);
          updateDeviceTerminalBadgeUI();
          return;
        }
      }
      
      if (isBgOfflinePinAuth && pairedTenant && uData.tenantId !== pairedTenant) {
        await signOut(authInstance);
        updateHeaderCloudStatusBadge();
        return;
      }
      
      if (userRole === "owner") {
        let hName = "Hotel";
        try {
          const profileSnap = await withCloudTimeout(get(ref(dbInstance, `tenants/${uData.tenantId}/profile`)), 6000);
          if (profileSnap.exists()) hName = profileSnap.val().hotelName || "Hotel";
        } catch (e) {}
        localStorage.setItem("pairedHotelTenantId", uData.tenantId);
        localStorage.setItem("pairedHotelName", hName);
        updateDeviceTerminalBadgeUI();
      }
      
      if (pendingTerminalCreds && pendingTerminalCreds.email === activeUser.email) {
        if (window.electronAPI && window.electronAPI.saveTerminalCreds) {
          window.electronAPI.saveTerminalCreds({
            email: pendingTerminalCreds.email,
            password: pendingTerminalCreds.password,
            tenantId: uData.tenantId
          }).catch(() => {});
        }
        pendingTerminalCreds = null;
      }
      
      if (currentTenant && currentTenant !== uData.tenantId) {
        clearAllFirebaseStreams();
      }
      setCurrentTenant(uData.tenantId);
      
      if (!isBgOfflinePinAuth) {
        const activeStaffName = uData.ownerName || activeUser.email.split('@')[0];
        localStorage.setItem("current_cashier_name", activeStaffName);
        
        if (userRole !== "owner" && !userPermissions) {
          try {
            const empSnap = await withCloudTimeout(get(ref(dbInstance, `tenants/${uData.tenantId}/employees`)), 6000);
            if (empSnap.exists()) {
              const allEmps = Object.values(empSnap.val());
              const matchedEmp = allEmps.find(e => e.authUid === activeUser.uid || e.loginEmail === activeUser.email);
              if (matchedEmp && matchedEmp.permissions) {
                userPermissions = matchedEmp.permissions;
              }
            }
          } catch (e) {}
        }
        
        document.getElementById("authScreen")?.classList.add("hidden");
        document.getElementById("mainApp")?.classList.remove("hidden");
        const sideUser = document.getElementById("sideUserName");
        const sideTen = document.getElementById("sideTenantId");
        if (sideUser) sideUser.innerText = uData.ownerName || activeUser.email;
        if (sideTen) sideTen.innerText = uData.tenantId;
        
        applyRoleBasedUI(userRole, userPermissions);
        startLiveClockWidget();
        resetInactivityTimer();
        loadInstalledPrintersToUI();
        promptMainPcRoleIfUnset();
      }
      
      updateHeaderCloudStatusBadge();
      await syncAllOfflineQueuesSafely(true);
      if (activeStreamsTenantId !== uData.tenantId) {
        initializeRealtimeDataStreams(uData.tenantId);
      }
      startMainPcHeartbeatLoop();
      updatePendingSyncBadgeUI();
    } catch (err) {
      pendingTerminalCreds = null;
      console.error("Auth state error:", err);
      if (!navigator.onLine && localStorage.getItem("pairedHotelTenantId")) {
        showLiveToast("⚡ Offline Mode Active", "Internet නොමැති බැවින් Local Offline දත්ත භාවිත වේ.", "info", "fa-bolt");
      } else if (sessionStorage.getItem("erp_offline_pin_session") !== "true") {
        renderAuthAlert("දත්ත ලබාගැනීමේ දෝෂයකි (හෝ Internet දුර්වලයි): " + err.message, true);
      }
    } finally {
      activeLoginProcessingUid = null;
      activeLoginProcessingPromise = null;
    }
  })();
  
  return activeLoginProcessingPromise;
}

// 🛡️ AUTH STATE LISTENER
onAuthStateChanged(authInstance, async (activeUser) => {
  const loginBtn = document.getElementById("loginBtn");
  if (loginBtn) {
    loginBtn.disabled = false;
    loginBtn.innerHTML = `<span>Login වන්න</span> <i class="fa-solid fa-arrow-right"></i>`;
  }
  
  if (activeUser) {
    if (!sessionStorage.getItem("erp_manual_login_active") && sessionStorage.getItem("erp_offline_pin_session") !== "true") {
      if (!navigator.onLine && localStorage.getItem("pairedHotelTenantId")) {
        switchAuthMode("offline");
      } else {
        switchAuthMode("online");
      }
      return;
    }
    await finalizeCloudUserLogin(activeUser);
  } else {
    // 🛡️ Never kick out an active Offline PIN cashier session if background auth fails/drops
    if (sessionStorage.getItem("erp_offline_pin_session") === "true" && currentTenant) {
      updateHeaderCloudStatusBadge();
      return;
    }
    
    setCurrentTenant(null);
    currentStaffPermissions = null;
    clearAllFirebaseStreams();
    document.getElementById("authScreen")?.classList.remove("hidden");
    document.getElementById("mainApp")?.classList.add("hidden");
    Payroll.stopKioskCameraStream();
    updateDeviceTerminalBadgeUI();
    const emailIn = document.getElementById("loginEmail");
    const passIn = document.getElementById("loginPassword");
    if (emailIn) emailIn.value = "";
    if (passIn) passIn.value = "";
    switchAuthMode("online");
  }
});

// ⏱️ EVERY 1 MINUTE (60,000ms): Recover Auth, Auto-Switch Offline PIN -> Cloud, Streams & Force Auto-Sync!
setInterval(async () => {
  if (!navigator.onLine || !currentTenant) return;
  
  if (sessionStorage.getItem("erp_offline_pin_session") === "true" && isFirebaseConnected) {
    await promoteOfflinePinSessionToCloud();
  } else if (!authInstance.currentUser) {
    await triggerBackgroundTerminalAuth();
  } else if (activeStreamsTenantId !== currentTenant) {
    initializeRealtimeDataStreams(currentTenant);
    startMainPcHeartbeatLoop();
  }
  
  const hasPending = await hasPendingLocalDbData();
  if (hasPending && authInstance.currentUser) {
    await syncAllOfflineQueuesSafely(true);
  }
}, 60000);

window.addEventListener("online", async () => {
  updateHeaderCloudStatusBadge();
  showLiveToast("🌐 Internet Connected", "සම්බන්ධතාවය යථා තත්ත්වයට පත් විය. Cloud Sync වෙමින් පවතී...", "info", "fa-wifi");
  if (sessionStorage.getItem("erp_offline_pin_session") === "true" && currentTenant) {
    await promoteOfflinePinSessionToCloud();
  } else if (!authInstance.currentUser && currentTenant) {
    await triggerBackgroundTerminalAuth();
  } else if (currentTenant) {
    if (activeStreamsTenantId !== currentTenant) {
      initializeRealtimeDataStreams(currentTenant);
    }
    startMainPcHeartbeatLoop();
    await syncAllOfflineQueuesSafely(true);
  }
});

// 🖱️ Clickable Header Cloud Badge for Mobile/Browser fallback re-login
document.getElementById("headerCloudStatusBadge")?.addEventListener("click", async () => {
  if (navigator.onLine && !authInstance.currentUser && currentTenant) {
    bgAuthFailedNeedsManualLogin = false;
    bgAuthCooldownUntil = 0;
    const ok = await triggerBackgroundTerminalAuth();
    if (!ok) {
      showLiveToast("🔐 Cloud Login Required", "Auto-Sync සඳහා Cloud Login මඟින් ලොග් වන්න.", "warning", "fa-lock");
      window.lockTerminal();
      switchAuthMode("online");
    }
  }
});

window.lockTerminal = function() {
  closeSidebarDrawer();
  sessionStorage.removeItem("erp_offline_pin_session");
  sessionStorage.removeItem("erp_manual_login_active");
  if (Payroll && Payroll.stopKioskCameraStream) {
    Payroll.stopKioskCameraStream();
  }
  document.getElementById("mainApp")?.classList.add("hidden");
  document.getElementById("authScreen")?.classList.remove("hidden");
  switchAuthMode("offline");
  showLiveToast("🔒 Terminal Locked", "කවුන්ටරය අගුළු වැටිණි. ඊළඟ Cashier හට PIN එකෙන් ඇතුළු විය හැක.", "info", "fa-lock");
};

window.logout = async function() {
  const confirmFull = confirm("⚠️ අවධානයට:\n\nඔබට මෙම පරිගණකය හෝටල් ගිණුමෙන් සම්පූර්ණයෙන්ම ඉවත් කර (Sign Out) වීමට අවශ්‍යද?\n\n(සාමාන්‍ය Cashier මාරුවකට හෝ තාවකාලිකව වැසීමට නම් 'Cancel' ඔබා Lock Terminal භාවිත කරන්න)");
  
  if (confirmFull) {
    sessionStorage.removeItem("erp_manual_login_active");
    sessionStorage.removeItem("erp_offline_pin_session");
    pendingTerminalCreds = null;
    clearAllFirebaseStreams();
    if (Payroll && Payroll.stopKioskCameraStream) {
      Payroll.stopKioskCameraStream();
    }
    
    localStorage.removeItem("pairedHotelTenantId");
    localStorage.removeItem("pairedHotelName");
    localStorage.removeItem("terminal_auth_email");
    localStorage.removeItem("terminal_auth_password");

    if (window.electronAPI && window.electronAPI.clearTerminalCreds) {
      try { await window.electronAPI.clearTerminalCreds(); } catch (e) {}
    }

    try {
      await signOut(authInstance);
    } catch (e) {}

    window.location.reload();
  }
};

// ==========================================================================
// 5. FIREBASE BANDWIDTH-OPTIMIZED REALTIME DATA STREAMS (BUG #2 FIXED)
// ==========================================================================
function initializeRealtimeDataStreams(tenantId) {
  clearAllFirebaseStreams();
  activeStreamsTenantId = tenantId;
  const basePath = `tenants/${tenantId}`;

  // 1. Profile
const unsubProfile = onValue(ref(dbInstance, `${basePath}/profile`), (snapshot) => {
      const prof = snapshot.val() || {};
      setCurrentTenantInfo(prof);
      try { localStorage.setItem("cached_erp_profile", JSON.stringify(prof)); } catch (e) {}
      if (window.electronAPI && window.electronAPI.vaultSaveSnapshot) {
        window.electronAPI.vaultSaveSnapshot({ tenantId, nodeKey: "profile", data: prof });
      }
    const titleStr = prof.hotelName || "My Restaurant";
    
    const sideH = document.getElementById("sideHotelName");
    const recH = document.getElementById("receiptHotel");
    const zH = document.getElementById("zHotelName");
    if (sideH) sideH.innerText = titleStr;
    if (recH) recH.innerText = titleStr;
    if (zH) zH.innerText = titleStr;

    const pName = document.getElementById("profHotelName");
    const pPhone = document.getElementById("profPhone");
    const pAddr = document.getElementById("profAddress");
    const pTax = document.getElementById("profTaxNo");
    const pFoot = document.getElementById("profFooterNote");

    if (pName && document.activeElement !== pName) pName.value = prof.hotelName || "";
if (pPhone && document.activeElement !== pPhone) pPhone.value = prof.phone || "";
if (pAddr && document.activeElement !== pAddr) pAddr.value = prof.address || "";
if (pTax && document.activeElement !== pTax) pTax.value = prof.taxNo || "";
if (pFoot && document.activeElement !== pFoot) pFoot.value = prof.footerNote || "~~~Thank You~~~";

// Dynamic Logo Preview Initialization
const logoImg = document.getElementById("profLogoPreviewImg");
const logoIcon = document.getElementById("profLogoPlaceholderIcon");
const logoHidden = document.getElementById("profLogoBase64");
if (prof.logo) {
  if (logoHidden) logoHidden.value = prof.logo;
  if (logoImg && logoIcon) {
    logoImg.src = prof.logo;
    logoImg.classList.remove("hidden");
    logoIcon.classList.add("hidden");
  }
} else {
  if (logoHidden) logoHidden.value = "";
  if (logoImg && logoIcon) {
    logoImg.src = "";
    logoImg.classList.add("hidden");
    logoIcon.classList.remove("hidden");
  }
}
  });
  activeFirebaseUnsubscribers.push(unsubProfile);

  // 2. Settings
const unsubSettings = onValue(ref(dbInstance, `${basePath}/settings`), (snapshot) => {
  if (snapshot.exists()) {
    erpState.settings = Object.assign({
      shiftHours: 8.0,
      paperWidth: "80mm",
      silentPrintEnabled: true,
      inventoryMode: "recipe",
      loyaltyEnabled: true,
      loyaltyRate: 100,
      loyaltyPointValue: 1.0
    }, snapshot.val());
    
    try {
      localStorage.setItem("cached_erp_settings", JSON.stringify(erpState.settings));
    } catch (e) {}
    if (window.electronAPI && window.electronAPI.vaultSaveSnapshot) {
      window.electronAPI.vaultSaveSnapshot({ tenantId, nodeKey: "settings", data: erpState.settings });
    }
    
    syncSettingsUI();
    POS.recalculateCartTotalsUI();
  }
});
activeFirebaseUnsubscribers.push(unsubSettings);

// 3. Dish Categories
const unsubDishCat = onValue(ref(dbInstance, `${basePath}/dishCategories`), (snapshot) => {
  erpState.dishCategories = snapshot.val() || {};
  try {
    localStorage.setItem("cached_erp_dishCategories", JSON.stringify(erpState.dishCategories));
  } catch (e) {}
  if (window.electronAPI && window.electronAPI.vaultSaveSnapshot) {
    window.electronAPI.vaultSaveSnapshot({ tenantId, nodeKey: "dishCategories", data: erpState.dishCategories });
  }
  POS.renderDishCategoriesFilterUI();
  Menu.renderDishCategoryListUI();
  Menu.populateDishCategoryDropdown();
});
activeFirebaseUnsubscribers.push(unsubDishCat);

// 4. Dishes
const unsubDishes = onValue(ref(dbInstance, `${basePath}/dishes`), (snapshot) => {
  erpState.dishes = snapshot.val() || {};
  try {
    localStorage.setItem("cached_erp_dishes", JSON.stringify(erpState.dishes));
  } catch (e) {}
  if (window.electronAPI && window.electronAPI.vaultSaveSnapshot) {
    window.electronAPI.vaultSaveSnapshot({ tenantId, nodeKey: "dishes", data: erpState.dishes });
  }
  POS.renderPOSDishesGrid();
  Menu.renderMenuDishesTable();
});
activeFirebaseUnsubscribers.push(unsubDishes);

  // 5. Raw Categories
  const unsubRawCat = onValue(ref(dbInstance, `${basePath}/rawCategories`), (snapshot) => {
    erpState.rawCategories = snapshot.val() || {};
    Inventory.renderRawCategoryListUI();
    Inventory.populateRawCategoryDropdown();
  });
  activeFirebaseUnsubscribers.push(unsubRawCat);

  // 6. Raw Items
const unsubRawItems = onValue(ref(dbInstance, `${basePath}/rawItems`), (snapshot) => {
  erpState.rawItems = snapshot.val() || {};
  try { localStorage.setItem("cached_erp_rawItems", JSON.stringify(erpState.rawItems)); } catch (e) {}
  if (window.electronAPI && window.electronAPI.vaultSaveSnapshot) {
    window.electronAPI.vaultSaveSnapshot({ tenantId, nodeKey: "rawItems", data: erpState.rawItems });
  }
  Inventory.renderRawStockTable();
  POS.renderPOSDishesGrid();
});
activeFirebaseUnsubscribers.push(unsubRawItems);

// 6.1 Store Issues
const unsubStoreIssues = onValue(ref(dbInstance, `${basePath}/storeIssues`), (snapshot) => {
  erpState.storeIssues = snapshot.val() || {};
  Inventory.renderStoreIssueHistoryTable();
  if (Reports.activeReportTabName === "pnl") {
    Reports.renderPnLStatement();
  }
});
activeFirebaseUnsubscribers.push(unsubStoreIssues);

// 6.2 🗑️ Kitchen Spoilage / Wastage Logs
const unsubWastage = onValue(ref(dbInstance, `${basePath}/wastageLogs`), (snapshot) => {
  erpState.wastageLogs = snapshot.val() || {};
  if (Reports.activeReportTabName === "pnl") {
    Reports.renderPnLStatement();
  }
});
activeFirebaseUnsubscribers.push(unsubWastage);

  // 7. Floor Areas
const unsubAreas = onValue(ref(dbInstance, `${basePath}/areas`), (snapshot) => {
  erpState.areas = snapshot.val() || {};
  try { localStorage.setItem("cached_erp_areas", JSON.stringify(erpState.areas)); } catch (e) {}
  if (window.electronAPI && window.electronAPI.vaultSaveSnapshot) {
    window.electronAPI.vaultSaveSnapshot({ tenantId, nodeKey: "areas", data: erpState.areas });
  }
  Tables.renderAreaFiltersUI();
  Tables.renderAreaListModalUI();
  Tables.populateTableAreaDropdown();
});
activeFirebaseUnsubscribers.push(unsubAreas);

// 8. Tables
const unsubTables = onValue(ref(dbInstance, `${basePath}/tables`), (snapshot) => {
  erpState.tables = snapshot.val() || {};
  try { localStorage.setItem("cached_erp_tables", JSON.stringify(erpState.tables)); } catch (e) {}
  if (window.electronAPI && window.electronAPI.vaultSaveSnapshot) {
    window.electronAPI.vaultSaveSnapshot({ tenantId, nodeKey: "tables", data: erpState.tables });
  }
  Tables.renderTablesFloorGrid();
});
activeFirebaseUnsubscribers.push(unsubTables);

// 9. Kitchen Orders (Accepts both PendingPrint & Cooking, runs ONLY on designated Main PC!)
const recentKitchenQuery = query(ref(dbInstance, `${basePath}/kitchenOrders`), limitToLast(25));
const unsubKitchen = onValue(recentKitchenQuery, (snapshot) => {
      const prevOrders = erpState.kitchenOrders || {};
      erpState.kitchenOrders = snapshot.val() || {};
      KDS.renderKDSOrdersGrid();
      
      const currentOrders = erpState.kitchenOrders;
      
      if (Object.keys(currentOrders).length > Object.keys(prevOrders).length) {
        triggerAudioAlert("newOrder");
      }
      
    if (isMainCounterPC()) {
  Object.entries(currentOrders).forEach(([orderId, orderData]) => {
    if (orderData && (orderData.status === "PendingPrint" || orderData.status === "Cooking" || orderData.status === "PendingCancelPrint") && orderData.isPrinted === false) {
      POS.handleIncomingCloudPrint(orderId, orderData);
    }
  });
}
    
    Object.keys(currentOrders).forEach(k => {
      if (currentOrders[k].status === "Ready" && prevOrders[k] && prevOrders[k].status === "Cooking") {
        triggerAudioAlert("kitchen");
        showLiveToast("🛎️ Order Ready!", `Table ${currentOrders[k].tableNo} කෑම පිළියෙල කර අවසන්!`, "kitchen", "fa-bell-concierge");
      }
    });
  });
  activeFirebaseUnsubscribers.push(unsubKitchen);

  // 10. Suppliers
  const unsubSuppliers = onValue(ref(dbInstance, `${basePath}/suppliers`), (snapshot) => {
    erpState.suppliers = snapshot.val() || {};
    Suppliers.renderSuppliersDirectoryTable();
    Suppliers.populateGRNSupplierDropdown();
  });
  activeFirebaseUnsubscribers.push(unsubSuppliers);

  // 10.1 Customers
const unsubCustomers = onValue(ref(dbInstance, `${basePath}/customers`), (snapshot) => {
  erpState.customers = snapshot.val() || {};
  try {
    localStorage.setItem("cached_erp_customers", JSON.stringify(erpState.customers));
  } catch (e) {}
  if (window.electronAPI && window.electronAPI.vaultSaveSnapshot) {
    window.electronAPI.vaultSaveSnapshot({ tenantId, nodeKey: "customers", data: erpState.customers });
  }
  Customers.renderCustomersTable();
});
activeFirebaseUnsubscribers.push(unsubCustomers);

  // 11. Supplier Payments
const unsubSupPay = onValue(ref(dbInstance, `${basePath}/supplierPayments`), (snapshot) => {
  erpState.supplierPayments = snapshot.val() || {};
  Suppliers.renderSuppliersDirectoryTable();
});
activeFirebaseUnsubscribers.push(unsubSupPay);

// 12. GRNs
const unsubGrns = onValue(ref(dbInstance, `${basePath}/grns`), (snapshot) => {
  erpState.grns = snapshot.val() || {};
  Suppliers.renderGRNHistoryTable();
  Suppliers.renderSuppliersDirectoryTable();
});
activeFirebaseUnsubscribers.push(unsubGrns);

  // 13. Invoices (With Realtime Service Charge Report Support - Expanded Limit for Z-Report)
const recentInvoicesQuery = query(ref(dbInstance, `${basePath}/invoices`), limitToLast(250));
  const unsubInvoices = onValue(recentInvoicesQuery, (snapshot) => {
      const fromVal = document.getElementById("repFromDate")?.value;
      const toVal = document.getElementById("repToDate")?.value;
      
      if (!fromVal && !toVal) {
        const cloudInvoices = snapshot.val() || {};
        Object.entries(erpState.invoices || {}).forEach(([k, v]) => {
          if (v && v._isLocalPending && !cloudInvoices[k]) {
            cloudInvoices[k] = v;
          }
        });
        erpState.invoices = cloudInvoices;
      if (Reports.activeReportTabName === "pnl") {
        Reports.renderPnLStatement();
      } else if (Reports.activeReportTabName === "hourly") {
        Reports.renderHourlyVelocityReport();
      } else if (Reports.activeReportTabName === "waiters") {
        Reports.renderWaiterSalesReport();
      } else if (Reports.activeReportTabName === "items") {
        Reports.renderItemWiseSalesSummary();
      } else if (Reports.activeReportTabName === "credits") {
        Reports.renderCustomerCreditsLedger();
      } else if (Reports.activeReportTabName === "serviceCharge") {
        Reports.renderServiceChargeReport();
      } else {
        Reports.renderInvoiceReportsList();
      }
    }
  });
  activeFirebaseUnsubscribers.push(unsubInvoices);

  // 14. Customer Credits
  const unsubCredits = onValue(ref(dbInstance, `${basePath}/customerCredits`), (snapshot) => {
    erpState.customerCredits = snapshot.val() || {};
    Reports.renderCustomerCreditsLedger();
  });
  activeFirebaseUnsubscribers.push(unsubCredits);

  // 15. Petty Cash
const unsubPetty = onValue(ref(dbInstance, `${basePath}/pettyCash`), (snapshot) => {
  erpState.pettyCash = snapshot.val() || {};
  PettyCash.renderPettyCashTable();
  if (Reports.activeReportTabName === "pnl") {
    Reports.renderPnLStatement();
  }
});
activeFirebaseUnsubscribers.push(unsubPetty);

  // 16. Employees
const unsubEmployees = onValue(ref(dbInstance, `${basePath}/employees`), (snapshot) => {
      erpState.employees = snapshot.val() || {};
      try {
        localStorage.setItem("cached_erp_employees", JSON.stringify(erpState.employees));
      } catch (e) {}
      if (window.electronAPI && window.electronAPI.vaultSaveSnapshot) {
        window.electronAPI.vaultSaveSnapshot({ tenantId, nodeKey: "employees", data: erpState.employees });
      }

    Payroll.renderEmployeesTable();
    Tables.populateTableWaiterDropdown();
    Payroll.populateAttendanceEmployeeFilter();
    Payroll.populateSalaryAdvanceEmployeeDropdown();
    Payroll.renderMonthlyPayrollSheet();
    if (Reports.activeReportTabName === "waiters") {
      Reports.renderWaiterSalesReport();
    }

    if (authInstance.currentUser && currentUserRole !== "owner" && sessionStorage.getItem("erp_offline_pin_session") !== "true") {
  const currentStaffEmp = Object.values(erpState.employees).find(e => e.authUid === authInstance.currentUser.uid || e.loginEmail === authInstance.currentUser.email);
  if (currentStaffEmp && currentStaffEmp.permissions) {
    applyRoleBasedUI(currentStaffEmp.systemRole || currentUserRole, currentStaffEmp.permissions);
  }
}
  });
  activeFirebaseUnsubscribers.push(unsubEmployees);

  const streamStartDateObj = new Date();
streamStartDateObj.setDate(streamStartDateObj.getDate() - 45);
const payrollStreamStart = getLocalDateString(streamStartDateObj);

// 17. Attendance Logs (45-Day Live Stream + On-Demand Historical Query)
const recentAttQuery = query(ref(dbInstance, `${basePath}/attendance`), orderByChild("date"), startAt(payrollStreamStart));
const unsubAtt = onValue(recentAttQuery, (snapshot) => {
  const incoming = snapshot.val() || {};
  if (!erpState.attendance) erpState.attendance = {};
  Object.keys(erpState.attendance).forEach(k => {
    if ((erpState.attendance[k]?.date || "") >= payrollStreamStart) {
      delete erpState.attendance[k];
    }
  });
  Object.assign(erpState.attendance, incoming);
  Payroll.renderAttendanceLogsTable();
  Payroll.renderMonthlyPayrollSheet();
});
activeFirebaseUnsubscribers.push(unsubAtt);

// 18. Salary Advances (45-Day Live Stream + On-Demand Historical Query)
const recentAdvQuery = query(ref(dbInstance, `${basePath}/salaryAdvances`), orderByChild("date"), startAt(payrollStreamStart));
const unsubAdvances = onValue(recentAdvQuery, (snapshot) => {
  const incoming = snapshot.val() || {};
  if (!erpState.salaryAdvances) erpState.salaryAdvances = {};
  Object.keys(erpState.salaryAdvances).forEach(k => {
    if ((erpState.salaryAdvances[k]?.date || "") >= payrollStreamStart) {
      delete erpState.salaryAdvances[k];
    }
  });
  Object.assign(erpState.salaryAdvances, incoming);
  Payroll.renderMonthlyPayrollSheet();
});
activeFirebaseUnsubscribers.push(unsubAdvances);

// 18.1 Monthly Salary Adjustments (45-Day Live Stream + On-Demand Historical Query)
const recentAdjQuery = query(ref(dbInstance, `${basePath}/salaryAdjustments`), orderByChild("date"), startAt(payrollStreamStart));
const unsubAdjustments = onValue(recentAdjQuery, (snapshot) => {
  const incoming = snapshot.val() || {};
  if (!erpState.salaryAdjustments) erpState.salaryAdjustments = {};
  Object.keys(erpState.salaryAdjustments).forEach(k => {
    if ((erpState.salaryAdjustments[k]?.date || "") >= payrollStreamStart) {
      delete erpState.salaryAdjustments[k];
    }
  });
  Object.assign(erpState.salaryAdjustments, incoming);
  Payroll.renderMonthlyPayrollSheet();
});
activeFirebaseUnsubscribers.push(unsubAdjustments);

  // 18.2 🤝 Shift Handovers Stream
  const recentHandoversQuery = query(ref(dbInstance, `${basePath}/shiftHandovers`), limitToLast(30));
  const unsubHandovers = onValue(recentHandoversQuery, (snapshot) => {
    erpState.shiftHandovers = snapshot.val() || {};
  });
  activeFirebaseUnsubscribers.push(unsubHandovers);

// 19. Active Bills (Protects Offline-Settled Bills from Resurrecting!)
const unsubActiveBills = onValue(ref(dbInstance, `${basePath}/activeBills`), (snapshot) => {
  const incomingBills = snapshot.val() || {};
  
  // Remove any bill already settled locally in Hard Disk Vault
  if (window._settledOfflineBillKeys && window._settledOfflineBillKeys.size > 0) {
    window._settledOfflineBillKeys.forEach(k => {
      if (incomingBills[k]) delete incomingBills[k];
    });
  }
  
  erpState.activeBills = incomingBills;
  try { localStorage.setItem("cached_erp_activeBills", JSON.stringify(erpState.activeBills)); } catch (e) {}
  if (window.electronAPI && window.electronAPI.vaultSaveSnapshot) {
    window.electronAPI.vaultSaveSnapshot({ tenantId, nodeKey: "activeBills", data: erpState.activeBills });
  }
  
  const billKeys = Object.keys(erpState.activeBills);
  
  if (billKeys.length === 0) {
    const initialKey = "bill_" + Date.now();
    set(ref(dbInstance, `${basePath}/activeBills/${initialKey}`), {
      name: "Bill #1",
      orderType: "Dine-in",
      tableNo: "",
      waiterName: "",
      cart: [],
      selectedPayMethod: "cash",
      updatedAt: new Date().toISOString()
    });
    setActiveBillId(initialKey);
    return;
  }
  
  if (!erpState.activeBills[activeBillId]) {
    setActiveBillId(billKeys[0]);
  }
  
  POS.renderBillTabsBar();
  POS.syncActiveBillToFormUI();
});
activeFirebaseUnsubscribers.push(unsubActiveBills);

// 19.5 Live Main PC System Status Stream (Read by Waiter APKs)
const unsubSystemStatus = onValue(ref(dbInstance, `${basePath}/systemStatus`), (snapshot) => {
  erpState.systemStatus = snapshot.val() || {};
});
activeFirebaseUnsubscribers.push(unsubSystemStatus);

// 20. Heartbeat & SaaS Subscription
startMainPcHeartbeatLoop();
const sendHeartbeat = () => {
  if (currentTenant && dbRef && isFirebaseConnected && authInstance.currentUser) {
    update(ref(dbInstance, `tenants/${currentTenant}/subscription`), {
      lastHeartbeat: new Date().toISOString()
    }).catch(() => {});
  }
};
sendHeartbeat();
setInterval(sendHeartbeat, 180000);
  if (!erpState.subscription) erpState.subscription = {};

  const unsubStatus = onValue(ref(dbInstance, `${basePath}/subscription/status`), (snapshot) => {
    const status = snapshot.val() || "active";
    erpState.subscription.status = status;
    
    if (status === "suspended") {
      document.getElementById("mainApp")?.classList.add("hidden");
      document.getElementById("authScreen")?.classList.add("hidden");
      
      let lockScreen = document.getElementById("saasLockoutScreen");
      if (!lockScreen) {
        lockScreen = document.createElement("div");
        lockScreen.id = "saasLockoutScreen";
        lockScreen.className = "fixed inset-0 z-50 bg-gray-950 flex flex-col items-center justify-center p-6 text-center text-white";
        document.body.appendChild(lockScreen);
      }
      lockScreen.classList.remove("hidden");
      lockScreen.innerHTML = `
          <div class="bg-gray-900 border border-red-500/30 p-8 rounded-3xl max-w-md w-full shadow-2xl space-y-4">
            <div class="w-16 h-16 rounded-2xl bg-red-600/20 text-red-500 border border-red-500/40 flex items-center justify-center mx-auto text-3xl">
              <i class="fa-solid fa-lock"></i>
            </div>
            <h2 class="text-xl font-black text-white">Software Subscription Suspended</h2>
            <p class="text-xs text-gray-400 leading-relaxed">
              ඔබගේ හෝටලයේ මෘදුකාංග ගිණුම තාවකාලිකව අත්හිටුවා ඇත. කරුණාකර සේවා සපයන්නා අමතන්න.
            </p>
          </div>
        `;
    } else {
      const lockScreen = document.getElementById("saasLockoutScreen");
      if (lockScreen) lockScreen.classList.add("hidden");
      if (authInstance.currentUser || currentTenant) {
        document.getElementById("mainApp")?.classList.remove("hidden");
      }
    }
  });
  activeFirebaseUnsubscribers.push(unsubStatus);

  const unsubFeatures = onValue(ref(dbInstance, `${basePath}/subscription/features`), (snapshot) => {
    erpState.subscription.features = snapshot.val() || {};
    applyRoleBasedUI(currentUserRole, currentStaffPermissions);
  });
  activeFirebaseUnsubscribers.push(unsubFeatures);

  const unsubNotice = onValue(ref(dbInstance, `${basePath}/subscription/broadcastNotice`), (snapshot) => {
    const notice = snapshot.val();
    if (notice && String(notice).trim()) {
      showLiveToast("📢 Notice", String(notice).trim(), "info", "fa-bullhorn");
    }
  });
  activeFirebaseUnsubscribers.push(unsubNotice);

// 21. Day-End Reports
const recentDayEndQuery = query(ref(dbInstance, `${basePath}/dayEndReports`), limitToLast(20));
const unsubDayEnd = onValue(recentDayEndQuery, (snapshot) => {
  erpState.dayEndReports = snapshot.val() || {};
  if (window.electronAPI && window.electronAPI.vaultSaveSnapshot) {
    window.electronAPI.vaultSaveSnapshot({ tenantId, nodeKey: "dayEndReports", data: erpState.dayEndReports });
  }
});
activeFirebaseUnsubscribers.push(unsubDayEnd);
}

// 🖥️ DUAL SCREEN CUSTOMER DISPLAY TOGGLE
window.toggleCustomerDisplayWindow = async function() {
  if (window.electronAPI && window.electronAPI.openCustomerDisplay) {
    await window.electronAPI.openCustomerDisplay();
    showLiveToast("🖥️ Customer Display", "දෙවන තිරය (Customer Display) සාර්ථකව විවෘත විය.", "info", "fa-desktop");
  } else {
    const cfdWin = window.open("customer-display.html", "CustomerDisplayWindow", "width=1024,height=600,menubar=no,toolbar=no");
    if (cfdWin) {
      showLiveToast("🖥️ Display Window", "Customer Display Window එක සාර්ථකව විවෘත විය.", "info", "fa-desktop");
      setTimeout(() => POS.syncLiveCustomerDisplay(), 1000);
    }
  }
};

// NAVIGATION & VIEW SWITCHER
const availableViews = ["pos", "tables", "kitchen", "menu", "inventory", "suppliersGrn", "customers", "pettyCash", "faceScan", "employees", "reports", "settings"];

export function switchView(viewName) {
  const feats = erpState.subscription?.features || {};
  if (feats[viewName] === false) {
    showLiveToast("🚫 Access Restricted", `මෙම Feature එක ඔබගේ Package එකට අනුව අක්‍රීය කර ඇත.`, "warning", "fa-lock");
    viewName = "pos";
  }

  // Staff Permissions Guard
  if (currentUserRole !== "owner" && currentStaffPermissions && typeof currentStaffPermissions === "object") {
    if (currentStaffPermissions[viewName] === false) {
      showLiveToast("🚫 Access Denied", "මෙම අංශයට පිවිසීමට ඔබට Owner විසින් අවසර ලබා දී නොමැත.", "warning", "fa-lock");
      return;
    }
  }

  availableViews.forEach(v => {
    const el = document.getElementById("view" + v.charAt(0).toUpperCase() + v.slice(1));
    const navBtn = document.getElementById("nav-" + v);
    if (el) el.classList.add("hidden");
    if (navBtn) {
      navBtn.classList.remove("bg-blue-600", "text-white", "shadow-md");
      navBtn.classList.add("text-gray-400");
    }
  });

  const targetView = document.getElementById("view" + viewName.charAt(0).toUpperCase() + viewName.slice(1));
  const targetNav = document.getElementById("nav-" + viewName);

  if (targetView) targetView.classList.remove("hidden");
  if (targetNav) {
    targetNav.classList.remove("text-gray-400");
    targetNav.classList.add("bg-blue-600", "text-white", "shadow-md");
  }

  const titleElem = document.getElementById("viewTitle");
  const headers = {
    pos: `<i class="fa-solid fa-cash-register text-blue-600"></i> POS & Billing Engine`,
    tables: `<i class="fa-solid fa-chair text-blue-600"></i> Floor Plan & Table Management`,
    kitchen: `<i class="fa-solid fa-fire text-yellow-500"></i> Kitchen Display System (KDS)`,
    menu: `<i class="fa-solid fa-bowl-food text-yellow-400"></i> Dish & Recipe Management (BOM)`,
    inventory: `<i class="fa-solid fa-boxes-stacked text-indigo-400"></i> Raw Materials & Stock`,
    suppliersGrn: `<i class="fa-solid fa-truck-ramp-box text-purple-400"></i> Suppliers & GRN Supply Chain`,
    customers: `<i class="fa-solid fa-users text-pink-600"></i> Customer Directory & Loyalty Program (CRM)`,
    pettyCash: `<i class="fa-solid fa-wallet text-green-600"></i> Petty Cash Book (මුදල් පෙට්ටිය)`,
    faceScan: `<i class="fa-solid fa-camera text-pink-600"></i> Smart Attendance Kiosk (PIN + Photo)`,
    employees: `<i class="fa-solid fa-users-gear text-blue-600"></i> Staff, Attendance Logs & Payroll`,
    reports: `<i class="fa-solid fa-chart-line text-green-400"></i> Reports & Financial Analytics`,
    settings: `<i class="fa-solid fa-gear text-teal-400"></i> Settings & Backup`
  };
  if (titleElem && headers[viewName]) titleElem.innerHTML = headers[viewName];

  if (viewName === "faceScan") {
    Payroll.startKioskCameraStream();
  } else {
    Payroll.stopKioskCameraStream();
  }

  if (viewName === "tables") {
    setTimeout(Tables.renderTablesFloorGrid, 60);
  }

  if (viewName === "reports") {
    Reports.renderInvoiceReportsList();
  }

  if (viewName === "settings") {
  syncSettingsUI();
  loadInstalledPrintersToUI();
  if (window.electronAPI && window.electronAPI.getLocalServerInfo) {
    window.electronAPI.getLocalServerInfo().then(info => {
      const badge = document.getElementById("lanServerIpDisplay");
      if (badge) badge.innerText = info.serverUrl;
    }).catch(() => {});
  }
}

 closeSidebarDrawer();
}

export function openSidebarDrawer() {
  document.getElementById("sidebar")?.classList.add("sidebar-open");
  document.getElementById("sidebarBackdrop")?.classList.remove("hidden");
}

export function closeSidebarDrawer() {
  document.getElementById("sidebar")?.classList.remove("sidebar-open");
  document.getElementById("sidebarBackdrop")?.classList.add("hidden");
}

export function toggleSidebar() {
  const sb = document.getElementById("sidebar");
  if (!sb) return;
  if (sb.classList.contains("sidebar-open")) {
    closeSidebarDrawer();
  } else {
    openSidebarDrawer();
  }
}

document.querySelectorAll("#sidebar nav button").forEach(btn => {
  btn.addEventListener("click", () => closeSidebarDrawer());
});

window.switchView = switchView;
window.openSidebarDrawer = openSidebarDrawer;
window.closeSidebarDrawer = closeSidebarDrawer;
window.toggleSidebar = toggleSidebar;
window.toggleMobileSidebar = toggleSidebar;
function startLiveClockWidget() {
  setInterval(() => {
    const now = new Date();
    const clockTime = document.getElementById("liveClockTime");
    const clockDate = document.getElementById("liveClockDate");
    if (clockTime) clockTime.innerText = now.toLocaleTimeString();
    if (clockDate) clockDate.innerText = now.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  }, 1000);
}

// 🖨️ SYNC SETTINGS UI
function syncSettingsUI() {
  syncMainPcRoleSettingsUI();
  const setPaper = document.getElementById("setPaperWidth");
  if (setPaper) setPaper.value = erpState.settings?.paperWidth || "80mm";

  const setSc = document.getElementById("setScEnabled");
  const setScRate = document.getElementById("setScRate");
  const setVat = document.getElementById("setVatEnabled");
  const setVatRate = document.getElementById("setVatRate");
  const setCsl = document.getElementById("setCslEnabled");
  const setCslRate = document.getElementById("setCslRate");
  const setLoyalty = document.getElementById("setLoyaltyRate");
  const setLoyaltyPointVal = document.getElementById("setLoyaltyPointValue");
  const setShift = document.getElementById("setShiftHours");
  const setSilent = document.getElementById("silentPrintEnabled");

  const invMode = erpState.settings?.inventoryMode || "recipe";
const modeRec = document.getElementById("modeRecipe");
const modeIss = document.getElementById("modeIssue");
if (modeRec && modeIss) {
  if (invMode === "issue") {
    modeIss.checked = true;
    modeRec.checked = false;
  } else {
    modeRec.checked = true;
    modeIss.checked = false;
  }
}

const billMode = erpState.settings?.billSettleMode || "direct";
const bmDirect = document.getElementById("billModeDirect");
const bmTwo = document.getElementById("billModeTwoStep");
if (bmDirect && bmTwo) {
  if (billMode === "two_step") {
    bmTwo.checked = true;
    bmDirect.checked = false;
  } else {
    bmDirect.checked = true;
    bmTwo.checked = false;
  }
}
if (POS.updateCheckoutButtonsVisibility) POS.updateCheckoutButtonsVisibility();

  if (setSc) setSc.checked = erpState.settings?.scEnabled || false;
  if (setScRate) setScRate.value = erpState.settings?.scRate || 10;
  if (setVat) setVat.checked = erpState.settings?.vatEnabled || false;
  if (setVatRate) setVatRate.value = erpState.settings?.vatRate || 18;
  const setPreBill = document.getElementById("setPreBillEnabled");
if (setPreBill) setPreBill.checked = !!erpState.settings?.preBillEnabled;
if (window.updatePreBillButtonVisibility) window.updatePreBillButtonVisibility();
if (setCsl) setCsl.checked = erpState.settings?.cslEnabled || false;
if (setCslRate) setCslRate.value = erpState.settings?.cslRate || 2.5;
  if (setLoyalty) setLoyalty.value = erpState.settings?.loyaltyRate || 100;
  if (setLoyaltyPointVal) setLoyaltyPointVal.value = erpState.settings?.loyaltyPointValue ?? 1.0;
  if (setShift) setShift.value = erpState.settings?.shiftHours || 8.0;
  if (setSilent) setSilent.checked = erpState.settings?.silentPrintEnabled ?? true;

  const pr = erpState.settings?.printers || {};
  ['p1', 'p2', 'p3', 'p4', 'p5'].forEach(k => {
    const p = pr[k];
    if (p) {
      const nameIn = document.getElementById(`${k}_name`);
      const devIn = document.getElementById(`${k}_device`);
      const billCb = document.getElementById(`${k}_bill`);
      const kotCb = document.getElementById(`${k}_kot`);
      const payslipCb = document.getElementById(`${k}_payslip`);
      if (nameIn) nameIn.value = p.name || '';
      if (devIn) devIn.value = p.device || '';
      if (billCb) billCb.checked = !!p.bill;
      if (kotCb) kotCb.checked = !!p.kot;
      if (payslipCb) payslipCb.checked = !!p.payslip;
    }
  });
}

// 📡 LOCAL LAN ORDER RECEIVER LISTENER (SAVES TO POS CART, TABLE, KDS, VAULT & PRINTS)
if (window.electronAPI && window.electronAPI.onLanOrderReceived) {
  window.electronAPI.onLanOrderReceived(async (orderData) => {
    const reqId = orderData?._lanReqId;
    const sendAck = (payload) => {
      if (reqId && window.electronAPI.sendLanOrderAck) {
        window.electronAPI.sendLanOrderAck(reqId, payload);
      }
    };
    
    try {
      if (!currentTenant) {
        sendAck({ success: false, statusCode: 503, error: "Main PC is not logged into any restaurant session" });
        return;
      }
      
      if (orderData.tenantId && orderData.tenantId !== currentTenant) {
        sendAck({ success: false, statusCode: 403, error: "Tenant ID mismatch" });
        return;
      }
      
      const cleanOrderData = { ...orderData };
      delete cleanOrderData._lanReqId;
      
      // 1. Resolve target table (handles merged tables automatically via isSameTable)
let targetTableNo = cleanOrderData.tableNo ? String(cleanOrderData.tableNo).trim() : "";
if (targetTableNo) {
  const tblObj = Object.values(erpState.tables || {}).find(t => isSameTable(t.tableNo, targetTableNo));
  if (tblObj && tblObj.status === "Merged" && tblObj.mergedInto) {
    targetTableNo = tblObj.mergedInto;
  }
}

// 2. Find or create active POS Bill for this Table
if (!erpState.activeBills) erpState.activeBills = {};
let targetBillKey = null;

if (targetTableNo) {
  targetBillKey = Object.keys(erpState.activeBills).find(k => {
    const b = erpState.activeBills[k];
    if (!b || b.guestBillPrinted) return false;
    return isSameTable(b.tableNo, targetTableNo);
  });
}
      
     if (!targetBillKey) {
  // Check if an empty default bill is unused (only when no tableNo)
  targetBillKey = "bill_" + Date.now() + "_" + Math.floor(10 + Math.random() * 89);
  const tblData = targetTableNo ?
    Object.values(erpState.tables || {}).find(t => isSameTable(t.tableNo, targetTableNo)) :
    null;
        
        erpState.activeBills[targetBillKey] = {
          name: targetTableNo ? `Table ${targetTableNo}` : `Mobile #${Object.keys(erpState.activeBills).length + 1}`,
          orderType: cleanOrderData.orderType || (targetTableNo ? "Dine-in" : "Takeaway"),
          tableNo: targetTableNo,
          waiterName: cleanOrderData.waiterName || cleanOrderData.cashierName || tblData?.assignedWaiter || "",
          customerId: "",
          customerName: "",
          customerPhone: "",
          cart: [],
          discountType: "fixed",
          discountVal: 0,
          loyaltyPointsRedeemed: 0,
          selectedPayMethod: "cash",
          guestBillPrinted: false,
          pendingInvoiceNumber: "",
          updatedAt: new Date().toISOString()
        };
      }
      
      const targetBill = erpState.activeBills[targetBillKey];
      const mergedCart = Array.isArray(targetBill.cart) ? [...targetBill.cart] : [];
      const normalizedKdsItems = [];
      
      // 3. Resolve dish details & merge items safely into POS Cart
      for (const rawIt of (cleanOrderData.items || [])) {
        let dishId = rawIt.dishId || "";
        let dishObj = dishId ? erpState.dishes?.[dishId] : null;
        if (!dishObj && rawIt.name) {
          const foundDish = Object.entries(erpState.dishes || {}).find(
            ([, d]) => (d.name || "").toLowerCase().trim() === String(rawIt.name).toLowerCase().trim()
          );
          if (foundDish) {
            dishId = foundDish[0];
            dishObj = foundDish[1];
          }
        }
        
        const itemName = dishObj?.name || rawIt.name || "Menu Item";
        const itemPrice = parseFloat(rawIt.price ?? dishObj?.price ?? 0);
        const qty = Math.max(1, parseInt(rawIt.qty, 10) || 1);
        const note = rawIt.note ? String(rawIt.note).trim() : "";
        
        const existingCartItem = mergedCart.find(
          c => (dishId && c.dishId === dishId) || (!dishId && c.name === itemName)
        );
        const isAddOn = !!existingCartItem && (parseInt(existingCartItem.sentQty) || 0) > 0;
        
        if (existingCartItem) {
          existingCartItem.qty = (parseInt(existingCartItem.qty) || 0) + qty;
          existingCartItem.sentQty = (parseInt(existingCartItem.sentQty) || 0) + qty;
          if (note) {
            existingCartItem.note = existingCartItem.note && !existingCartItem.note.includes(note) ?
              `${existingCartItem.note}; ${note}` :
              (existingCartItem.note || note);
          }
        } else {
          mergedCart.push({
            dishId: dishId || `lan_item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: itemName,
            price: itemPrice,
            qty: qty,
            sentQty: qty,
            note: note
          });
        }
        
        normalizedKdsItems.push({
          dishId: dishId || "",
          name: itemName,
          qty: qty,
          note: note,
          isAddOn: isAddOn
        });
      }
      
      targetBill.cart = mergedCart;
      if (!targetBill.waiterName && (cleanOrderData.waiterName || cleanOrderData.cashierName)) {
        targetBill.waiterName = cleanOrderData.waiterName || cleanOrderData.cashierName;
      }
      targetBill.updatedAt = new Date().toISOString();
      
      // 4. Persist updated Bill to Cloud or Offline Hard-Disk Vault
      if (isRealCloudReady()) {
        set(ref(dbInstance, `tenants/${currentTenant}/activeBills/${targetBillKey}`), targetBill).catch(() => {});
      } else if (window.electronAPI.vaultSaveDirtyBill) {
        await window.electronAPI.vaultSaveDirtyBill({
          tenantId: currentTenant,
          billKey: targetBillKey,
          billData: targetBill,
          tableNo: targetTableNo,
          updatedAt: targetBill.updatedAt
        }).catch(() => {});
      }
      
      // 5. Update KDS
      const tempOrderId = "lan_" + Date.now();
      const formattedOrder = {
        ...cleanOrderData,
        tableNo: targetTableNo || "N/A",
        items: normalizedKdsItems,
        timestamp: cleanOrderData.timestamp || new Date().toISOString(),
        status: "Cooking",
        isPrinted: false
      };
      
      if (!erpState.kitchenOrders) erpState.kitchenOrders = {};
      erpState.kitchenOrders[tempOrderId] = formattedOrder;
      KDS.renderKDSOrdersGrid();
      
   // 6. Mark Table Occupied & Refresh Floor Plan / POS UI
if (targetTableNo) {
  const matchedTableEntry = Object.entries(erpState.tables || {}).find(
    ([, t]) => isSameTable(t.tableNo, targetTableNo)
  );
        if (matchedTableEntry) {
          matchedTableEntry[1].status = "Occupied";
          if (isRealCloudReady()) {
            update(ref(dbInstance, `tenants/${currentTenant}/tables/${matchedTableEntry[0]}`), { status: "Occupied" }).catch(() => {});
          }
        }
        Tables.renderTablesFloorGrid();
      }
      
      POS.renderBillTabsBar();
      if (activeBillId === targetBillKey) {
        POS.syncActiveBillToFormUI();
      }
      
      // 7. Alert & Print KOT/BOT (forced on LAN receiver PC)
      triggerAudioAlert("newOrder");
      showLiveToast(
        "📱 Mobile Order (Offline Wi-Fi)",
        `Table ${targetTableNo || 'N/A'} සඳහා ඇණවුමක් POS Bill එකට එකතු විය. KOT/BOT Print වේ...`,
        "kitchen",
        "fa-print"
      );
      
      POS.handleIncomingCloudPrint(tempOrderId, formattedOrder, true);
      sendAck({ success: true, billKey: targetBillKey });
    } catch (err) {
      console.error("LAN order handling error:", err);
      sendAck({ success: false, statusCode: 500, error: err.message });
    }
  });
}

// 🚀 MOBILE APK GITHUB UPDATE DETECTOR
const CURRENT_MOBILE_VERSION = "1.0.20";
const GITHUB_REPO_PATH = "akilaprasannajagoda-sys/Myrestauranterp";

async function checkForMobileAppUpdates() {
  if (window.electronAPI) return;

  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO_PATH}/releases/latest`, {
      headers: { 'Accept': 'application/vnd.github.v3+json' }
    });
    if (!res.ok) return;

    const releaseData = await res.json();
    const latestVersion = (releaseData.tag_name || "").replace(/^v/, "").trim();

    if (latestVersion && isNewerVersion(latestVersion, CURRENT_MOBILE_VERSION)) {
      const apkAsset = (releaseData.assets || []).find(a => a.name.endsWith('.apk'));
      const apkDownloadUrl = apkAsset ? apkAsset.browser_download_url : releaseData.html_url;

      showMobileUpdateModal(latestVersion, apkDownloadUrl, releaseData.body);
    }
  } catch (err) {
    console.log("Mobile update check bypass:", err.message);
  }
}

function isNewerVersion(latest, current) {
  const lParts = latest.split('.').map(Number);
  const cParts = current.split('.').map(Number);
  for (let i = 0; i < Math.max(lParts.length, cParts.length); i++) {
    const l = lParts[i] || 0;
    const c = cParts[i] || 0;
    if (l > c) return true;
    if (l < c) return false;
  }
  return false;
}

function showMobileUpdateModal(newVer, downloadUrl, releaseNotes) {
  if (document.getElementById("mobileUpdatePromptModal")) return;

  const modal = document.createElement("div");
  modal.id = "mobileUpdatePromptModal";
  modal.className = "fixed inset-0 z-50 bg-black bg-opacity-75 flex items-center justify-center p-4";
  modal.innerHTML = `
    <div class="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border-2 border-blue-500 text-center space-y-4">
      <div class="w-16 h-16 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center mx-auto text-3xl shadow-lg">
        <i class="fa-solid fa-cloud-arrow-down animate-pulse"></i>
      </div>
      <div>
        <span class="text-[10px] bg-blue-100 text-blue-800 font-extrabold px-2.5 py-0.5 rounded-full uppercase">Update Available</span>
        <h3 class="text-lg font-black text-gray-800 mt-1">නව Version එකක් ඇත!</h3>
        <p class="text-xs text-gray-500 mt-0.5 font-bold">Version ${newVer} (Current: v${CURRENT_MOBILE_VERSION})</p>
      </div>

      <div class="p-3 bg-gray-50 border border-gray-200 rounded-2xl text-[11px] text-gray-600 text-left">
        <p class="font-bold text-gray-800 mb-1">🔥 අලුත් විශේෂාංග:</p>
        <p class="text-gray-500">Floor Plan, Local Wi-Fi Printing සහ නව වෙනස්කම් ලබා ගැනීමට කරුණාකර App එක දැන්ම Update කරගන්න.</p>
      </div>

      <div class="space-y-2 pt-1">
        <a href="${downloadUrl}" target="_blank" onclick="document.getElementById('mobileUpdatePromptModal').remove()" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-black py-3 rounded-xl text-xs shadow-lg transition flex items-center justify-center gap-2 cursor-pointer block">
          <i class="fa-solid fa-download"></i> දැන්ම Update කරන්න (Download APK)
        </a>
        <button type="button" onclick="document.getElementById('mobileUpdatePromptModal').remove()" class="text-gray-400 hover:text-gray-600 text-[11px] font-bold block mx-auto py-1">
          පසුව කරන්න (Later)
        </button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
}

setTimeout(checkForMobileAppUpdates, 2000);

// ==========================================================================
// ALL GLOBAL WINDOW EXPORTS (WITH PDF ENGINE ATTACHED)
// ==========================================================================
window.showLiveToast = showLiveToast;
window.toggleNotificationPanel = toggleNotificationPanel;
window.clearAllNotifications = clearAllNotifications;
window.manualPurgeSystemMemory = manualPurgeSystemMemory;
window.generateReportPDF = generateReportPDF;

// Petty Cash
window.openPettyCashModal = PettyCash.openPettyCashModal;
window.closePettyCashModal = PettyCash.closePettyCashModal;
window.selectPettyEntryType = PettyCash.selectPettyEntryType;
window.setPettyPeriodPreset = PettyCash.setPettyPeriodPreset;
window.renderPettyCashTable = PettyCash.renderPettyCashTable;
window.deletePettyCash = PettyCash.deletePettyCash;
window.exportPettyCashToCSV = PettyCash.exportPettyCashToCSV;

// KDS
window.completeKitchenOrder = KDS.completeKitchenOrder;
window.toggleKDSItemPrepared = KDS.toggleKDSItemPrepared;

// Tables
window.openAreaModal = Tables.openAreaModal;
window.closeAreaModal = Tables.closeAreaModal;
window.deleteArea = Tables.deleteArea;
window.filterTableByArea = Tables.filterTableByArea;
window.openTableModal = Tables.openTableModal;
window.closeTableModal = Tables.closeTableModal;
window.deleteTable = Tables.deleteTable;
window.linkTableToPos = Tables.linkTableToPos;
window.openMergeTableModal = Tables.openMergeTableModal;
window.closeMergeTableModal = Tables.closeMergeTableModal;
window.handleMergeTables = Tables.handleMergeTables;
window.renderTablesFloorGrid = Tables.renderTablesFloorGrid;
window.handleTableClick = Tables.handleTableClick;
window.editTableByNumber = Tables.editTableByNumber;
window.setFloorPlanMode = Tables.setFloorPlanMode;

// Inventory
window.openRawCategoryModal = Inventory.openRawCategoryModal;
window.closeRawCategoryModal = Inventory.closeRawCategoryModal;
window.deleteRawCategory = Inventory.deleteRawCategory;
window.openRawItemModal = Inventory.openRawItemModal;
window.closeRawItemModal = Inventory.closeRawItemModal;
window.deleteRawItem = Inventory.deleteRawItem;
window.switchInventorySubTab = Inventory.switchInventorySubTab;
window.openStoreIssueModal = Inventory.openStoreIssueModal;
window.closeStoreIssueModal = Inventory.closeStoreIssueModal;
window.addStoreIssueItemRow = Inventory.addStoreIssueItemRow;
window.filterStoreIssueRowSelect = Inventory.filterStoreIssueRowSelect;
window.handleStoreIssueSubmit = Inventory.handleStoreIssueSubmit;
window.renderStoreIssueHistoryTable = Inventory.renderStoreIssueHistoryTable;
window.viewStoreIssueDetail = Inventory.viewStoreIssueDetail;
window.closeStoreIssueDetailModal = Inventory.closeStoreIssueDetailModal;
window.exportStoreIssuesToCSV = Inventory.exportStoreIssuesToCSV;
window.openWastageModal = Inventory.openWastageModal;
window.closeWastageModal = Inventory.closeWastageModal;
window.addWastageItemRow = Inventory.addWastageItemRow;
window.handleWastageSubmit = Inventory.handleWastageSubmit;
window.onRawSearchInput = Inventory.onRawSearchInput;

// Menu
window.openCategoryModal = Menu.openCategoryModal;
window.closeCategoryModal = Menu.closeCategoryModal;
window.deleteDishCategory = Menu.deleteDishCategory;
window.openDishModal = Menu.openDishModal;
window.closeDishModal = Menu.closeDishModal;
window.addRecipeIngredientRow = Menu.addRecipeIngredientRow;
window.onRecipeIngredientChange = Menu.onRecipeIngredientChange;
window.calculateDishCostAndMargin = Menu.calculateDishCostAndMargin;
window.deleteDish = Menu.deleteDish;
window.onMenuSearchInput = Menu.onMenuSearchInput;

// Suppliers & GRN
window.switchGrnTab = Suppliers.switchGrnTab;
window.openSupplierModal = Suppliers.openSupplierModal;
window.closeSupplierModal = Suppliers.closeSupplierModal;
window.openSupplierLedgerModal = Suppliers.openSupplierLedgerModal;
window.closeSupplierLedgerModal = Suppliers.closeSupplierLedgerModal;
window.filterSupplierLedgerByDate = Suppliers.filterSupplierLedgerByDate;
window.resetSupplierLedgerDateFilter = Suppliers.resetSupplierLedgerDateFilter;
window.renderSupplierLedgerTable = Suppliers.renderSupplierLedgerTable;
window.openSupPayFromLedger = Suppliers.openSupPayFromLedger;
window.exportSupplierLedgerToCSV = Suppliers.exportSupplierLedgerToCSV;
window.addGrnItemRow = Suppliers.addGrnItemRow;
window.filterGrnRowSelect = Suppliers.filterGrnRowSelect;
window.onGrnRawSelectChange = Suppliers.onGrnRawSelectChange;
window.calculateGrnTotals = Suppliers.calculateGrnTotals;
window.onGrnPaymentMethodChange = Suppliers.onGrnPaymentMethodChange;
window.renderGRNHistoryTable = Suppliers.renderGRNHistoryTable;
window.viewGrnDetail = Suppliers.viewGrnDetail;
window.closeGrnDetailModal = Suppliers.closeGrnDetailModal;
window.exportGrnToCSV = Suppliers.exportGrnToCSV;
window.openSupplierPayModal = Suppliers.openSupplierPayModal;
window.closeSupplierPayModal = Suppliers.closeSupplierPayModal;
window.onSupPayMethodChange = Suppliers.onSupPayMethodChange;

// Customers CRM
window.openCustomerModal = Customers.openCustomerModal;
window.closeCustomerModal = Customers.closeCustomerModal;
window.handleCustomerSubmit = Customers.handleCustomerSubmit;
window.onCustomerSearchInput = Customers.onCustomerSearchInput;
window.renderCustomersTable = Customers.renderCustomersTable;
window.deleteCustomer = Customers.deleteCustomer;
window.openLoyaltyAdjustModal = Customers.openLoyaltyAdjustModal;
window.closeLoyaltyAdjustModal = Customers.closeLoyaltyAdjustModal;
window.submitLoyaltyAdjustment = Customers.submitLoyaltyAdjustment;
window.onPosCustomerSearch = Customers.onPosCustomerSearch;
window.selectCustomerForCurrentBill = Customers.selectCustomerForCurrentBill;
window.removeCustomerFromCurrentBill = Customers.removeCustomerFromCurrentBill;
window.exportCustomersToCSV = Customers.exportCustomersToCSV;

// Payroll & Attendance Kiosk
window.applyStaffRolePreset = Payroll.applyStaffRolePreset;
window.kioskKeypadPress = Payroll.kioskKeypadPress;
window.kioskKeypadClear = Payroll.kioskKeypadClear;
window.kioskKeypadBackspace = Payroll.kioskKeypadBackspace;
window.submitKioskAttendance = Payroll.submitKioskAttendance;
window.switchEmployeeSubTab = Payroll.switchEmployeeSubTab;
window.openEmployeeModal = Payroll.openEmployeeModal;
window.closeEmployeeModal = Payroll.closeEmployeeModal;
window.handleEmployeeSubmit = Payroll.handleEmployeeSubmit;
window.deleteEmployee = Payroll.deleteEmployee;
window.openStaffLoginModal = Payroll.openStaffLoginModal;
window.closeStaffLoginModal = Payroll.closeStaffLoginModal;
window.handleStaffLoginSubmit = Payroll.handleStaffLoginSubmit;
window.setAttendancePeriodPreset = Payroll.setAttendancePeriodPreset;
window.renderAttendanceLogsTable = Payroll.renderAttendanceLogsTable;
window.deleteAttendanceRecord = Payroll.deleteAttendanceRecord;
window.exportAttendanceToCSV = Payroll.exportAttendanceToCSV;
window.openSalaryAdvanceModal = Payroll.openSalaryAdvanceModal;
window.closeSalaryAdvanceModal = Payroll.closeSalaryAdvanceModal;
window.handleSalaryAdvanceSubmit = Payroll.handleSalaryAdvanceSubmit;
window.openSalaryAdjustmentModal = Payroll.openSalaryAdjustmentModal;
window.closeSalaryAdjustmentModal = Payroll.closeSalaryAdjustmentModal;
window.handleSalaryAdjustmentSubmit = Payroll.handleSalaryAdjustmentSubmit;
window.renderMonthlyPayrollSheet = Payroll.renderMonthlyPayrollSheet;
window.printEmployeePayslip = Payroll.printEmployeePayslip;
window.printActiveThermalPayslip = Payroll.printActiveThermalPayslip;
window.closePayslipModal = Payroll.closePayslipModal;
window.exportPayrollToCSV = Payroll.exportPayrollToCSV;

// Reports (CSV & PDF)
window.switchReportTab = Reports.switchReportTab;
window.setReportPeriodPreset = Reports.setReportPeriodPreset;
window.applyReportDateFilter = Reports.applyReportDateFilter;
window.changeInvoicesPage = Reports.changeInvoicesPage;
window.reprintInvoice = Reports.reprintInvoice;
window.shareWhatsAppInvoice = Reports.shareWhatsAppInvoice;
window.settleCustomerCredit = Reports.settleCustomerCredit;
window.exportCurrentReportToCSV = Reports.exportCurrentReportToCSV;
window.exportCurrentReportToPDF = Reports.exportCurrentReportToPDF;
window.renderPnLStatement = Reports.renderPnLStatement;
window.renderHourlyVelocityReport = Reports.renderHourlyVelocityReport;
window.renderWaiterSalesReport = Reports.renderWaiterSalesReport;
window.renderServiceChargeReport = Reports.renderServiceChargeReport;
window.renderItemWiseSalesSummary = Reports.renderItemWiseSalesSummary;
window.renderCustomerCreditsLedger = Reports.renderCustomerCreditsLedger;
window.requestManagerVoidOverride = Reports.requestManagerVoidOverride;
window.closeManagerOverrideModal = Reports.closeManagerOverrideModal;
window.submitManagerOverrideAction = Reports.submitManagerOverrideAction;
window.openDayEndModal = Reports.openDayEndModal;
window.closeDayEndModal = Reports.closeDayEndModal;
window.calculateCashDenominations = Reports.calculateCashDenominations;
window.calculateDayEndVariance = Reports.calculateDayEndVariance;
window.printAndSaveZReport = Reports.printAndSaveZReport;
window.openShiftHandoverModal = Reports.openShiftHandoverModal;
window.closeShiftHandoverModal = Reports.closeShiftHandoverModal;
window.handleShiftHandoverSubmit = Reports.handleShiftHandoverSubmit;

// Day-End History (CSV & PDF)
window.setZHistoryPreset = Reports.setZHistoryPreset;
window.loadDayEndHistory = Reports.loadDayEndHistory;
window.renderDayEndHistoryTable = Reports.renderDayEndHistoryTable;
window.reprintPastZReport = Reports.reprintPastZReport;
window.exportDayEndHistoryToCSV = Reports.exportDayEndHistoryToCSV;
window.exportDayEndHistoryToPDF = Reports.exportDayEndHistoryToPDF;

// POS
window.addNewBillTab = POS.addNewBillTab;
window.switchBillTab = POS.switchBillTab;
window.closeBillTab = POS.closeBillTab;
window.updateCurrentBillSettings = POS.updateCurrentBillSettings;
window.onPosSearchInput = POS.onPosSearchInput;
window.filterPosByCategory = POS.filterPosByCategory;
window.changeCartQty = POS.changeCartQty;
window.clearCurrentCart = POS.clearCurrentCart;
window.selectPayMethod = POS.selectPayMethod;
window.calculateCashChange = POS.calculateCashChange;
window.sendOrderToKitchen = POS.sendOrderToKitchen;
window.processOrder = POS.processOrder;
window.openSplitBillModal = POS.openSplitBillModal;
window.closeSplitBillModal = POS.closeSplitBillModal;
window.calculateEqualSplitUI = POS.calculateEqualSplitUI;
window.executeItemSplitToNewBill = POS.executeItemSplitToNewBill;
window.openShiftFloatModal = POS.openShiftFloatModal;
window.closeShiftFloatModal = POS.closeShiftFloatModal;
window.handleShiftFloatSubmit = POS.handleShiftFloatSubmit;
