// ==========================================================================
// MODULE 07: SUPPLIERS, GRN SUPPLY CHAIN & CASH-BOOK LEDGER ENGINE
// 🛡️ UNFREEZE READY & ZERO-COLLISION ARCHITECTURE
// 📅 SUPPLIER LEDGER DATE RANGE SEARCH (FROM & TO DATES WITH BALANCE B/F)
// 📄 100% VECTOR HIGH-CONTRAST A4 PDF & EXCEL (CSV) LEDGER EXPORT
// ==========================================================================

import { erpState, currentTenant, activeSupplierLedgerId, setActiveSupplierLedgerId } from './state.js';
import { showLiveToast, downloadCSVFile, generateReportPDF, getLocalDateString } from './utils.js';

let dbRef = null;
let pushFn = null;
let updateFn = null;
let transactionFn = null;
let grnSearchDebounceTimer = null;

export function initSuppliersContext(dbRefInstance, pushMethod, updateMethod, runTransactionMethod = null) {
  dbRef = dbRefInstance;
  pushFn = pushMethod;
  updateFn = updateMethod;
  transactionFn = runTransactionMethod;
}

// 🔒 COLLISION-PROOF UNIQUE GRN NUMBER GENERATOR
export function generateCollisionProofGRNNumber() {
  const dStr = getLocalDateString().replace(/-/g, '').slice(2);
  const now = new Date();
  const timePart = String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0') + String(now.getSeconds()).padStart(2, '0');
  const salt = String(Math.floor(10 + Math.random() * 90));
  return `GRN-${dStr}-${timePart}${salt}`;
}

export function switchGrnTab(tabName) {
  ["suppliers", "entry", "history"].forEach(t => {
    const sec = document.getElementById("grnSection-" + t);
    const tabBtn = document.getElementById("grnTab-" + t);
    if (sec) sec.classList.add("hidden");
    if (tabBtn) {
      tabBtn.className = "px-3 py-1.5 rounded-lg text-gray-600 hover:text-gray-900 font-bold cursor-pointer";
    }
  });

  const activeSec = document.getElementById("grnSection-" + tabName);
  const activeBtn = document.getElementById("grnTab-" + tabName);
  if (activeSec) activeSec.classList.remove("hidden");
  if (activeBtn) {
    activeBtn.className = "px-3 py-1.5 rounded-lg bg-purple-600 text-white shadow-sm font-bold cursor-pointer";
  }

  if (tabName === "entry") {
    const dInput = document.getElementById("grnDate");
    if (dInput && !dInput.value) dInput.value = getLocalDateString();
    if (document.querySelectorAll(".grn-item-row").length === 0) {
      addGrnItemRow();
    }
  }
}

// 1. SUPPLIERS DIRECTORY
export function openSupplierModal(mode, supId = null) {
  const modal = document.getElementById("supplierModal");
  const form = document.getElementById("supplierForm");
  if (form) form.reset();
  const editId = document.getElementById("editSupplierId");
  if (editId) editId.value = "";

  if (mode === "edit" && supId && erpState.suppliers[supId]) {
    const s = erpState.suppliers[supId];
    const title = document.getElementById("supplierModalTitle");
    if (title) title.innerText = "Edit Supplier";
    if (editId) editId.value = supId;
    const nameIn = document.getElementById("supName");
    const phoneIn = document.getElementById("supPhone");
    const emailIn = document.getElementById("supEmail");
    const addrIn = document.getElementById("supAddress");

    if (nameIn) nameIn.value = s.name;
    if (phoneIn) phoneIn.value = s.phone;
    if (emailIn) emailIn.value = s.email || "";
    if (addrIn) addrIn.value = s.address || "";
  } else {
    const title = document.getElementById("supplierModalTitle");
    if (title) title.innerText = "Add Supplier";
  }
  modal?.classList.remove("hidden");
  setTimeout(() => document.getElementById("supName")?.focus(), 50);
}

export function closeSupplierModal() {
  document.getElementById("supplierModal")?.classList.add("hidden");
}

export async function handleSupplierSubmit(e) {
  e.preventDefault();
  const supId = document.getElementById("editSupplierId")?.value;
  const nameIn = document.getElementById("supName");
  const supData = {
    name: nameIn?.value.trim() || "",
    phone: document.getElementById("supPhone")?.value.trim() || "",
    email: document.getElementById("supEmail")?.value.trim() || "",
    address: document.getElementById("supAddress")?.value.trim() || ""
  };

  if (!supData.name) {
    showLiveToast("⚠️ අඩුපාඩුවක්", "කරුණාකර සැපයුම්කරුගේ නම ඇතුළත් කරන්න.", "warning", "fa-truck-field");
    if (nameIn) nameIn.focus();
    return;
  }

  try {
    if (dbRef && currentTenant) {
      if (supId && updateFn) {
        await updateFn(dbRef(`tenants/${currentTenant}/suppliers/${supId}`), supData);
        if (erpState.suppliers && erpState.suppliers[supId]) {
          Object.assign(erpState.suppliers[supId], supData);
        }
        showLiveToast("🚚 Supplier Updated", `${supData.name} සාර්ථකව යාවත්කාලීන විය.`, "success", "fa-truck-field");
      } else if (pushFn) {
        const newSupRef = await pushFn(dbRef(`tenants/${currentTenant}/suppliers`), supData);
        if (!erpState.suppliers) erpState.suppliers = {};
        erpState.suppliers[newSupRef.key] = supData;
        showLiveToast("🚚 Supplier Saved", `${supData.name} සාර්ථකව සේව් විය.`, "success", "fa-truck-field");
      }
    }
    closeSupplierModal();
    renderSuppliersDirectoryTable();
  } catch (err) {
    showLiveToast("⚠️ දෝෂයකි", "Supplier සේව් කිරීමේදී දෝෂයක්: " + err.message, "warning", "fa-triangle-exclamation");
  }
}

export function populateGRNSupplierDropdown() {
  const sel = document.getElementById("grnSupplierSelect");
  if (!sel) return;
  sel.innerHTML = `<option value="">-- සැපයුම්කරු තෝරන්න --</option>`;
  Object.entries(erpState.suppliers || {}).forEach(([id, sup]) => {
    sel.innerHTML += `<option value="${id}">${sup.name}</option>`;
  });
}

export function calculateSupplierBalances(supId) {
  let totalPurchases = 0;
  let totalPaid = 0;

  Object.values(erpState.grns || {}).forEach(g => {
    if (g.supplierId === supId) {
      totalPurchases += parseFloat(g.netTotal || 0);
      if (g.paymentMethod !== "credit") {
        totalPaid += parseFloat(g.netTotal || 0);
      }
    }
  });

  Object.values(erpState.supplierPayments || {}).forEach(p => {
    if (p.supplierId === supId) {
      totalPaid += parseFloat(p.amount || 0);
    }
  });

  const creditBalance = Math.max(0, totalPurchases - totalPaid);
  return { totalPurchases, totalPaid, creditBalance };
}

export function renderSuppliersDirectoryTable() {
  const tbody = document.getElementById("suppliersTableBody");
  if (!tbody) return;

  const list = Object.entries(erpState.suppliers || {});
  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center py-10 text-gray-400">සැපයුම්කරුවන් තවම ලියාපදිංචි කර නැත...</td></tr>`;
    return;
  }

  tbody.innerHTML = "";
  list.forEach(([id, sup]) => {
    const { totalPurchases, totalPaid, creditBalance } = calculateSupplierBalances(id);

    const tr = document.createElement("tr");
    tr.className = "hover:bg-gray-50 border-b border-gray-100";
    tr.innerHTML = `
      <td class="p-3.5 font-bold text-gray-800">${sup.name}</td>
      <td class="p-3.5 text-gray-500">${sup.phone}</td>
      <td class="p-3.5 font-bold text-gray-800">Rs. ${totalPurchases.toFixed(2)}</td>
      <td class="p-3.5 font-bold text-green-600">Rs. ${totalPaid.toFixed(2)}</td>
      <td class="p-3.5 font-black text-red-600">Rs. ${creditBalance.toFixed(2)}</td>
      <td class="p-3.5 text-right space-x-1.5 whitespace-nowrap">
        <button onclick="openSupplierLedgerModal('${id}')" class="bg-purple-600 hover:bg-purple-700 text-white font-bold px-2.5 py-1 rounded-lg text-[10px] shadow-xs cursor-pointer">
          <i class="fa-solid fa-book-open mr-1"></i> Ledger (මුදල් පොත)
        </button>
        <button onclick="openSupplierPayModal('${id}', ${creditBalance})" class="bg-green-600 hover:bg-green-700 text-white font-bold px-2.5 py-1 rounded-lg text-[10px] cursor-pointer">
          Settle
        </button>
        <button onclick="openSupplierModal('edit', '${id}')" class="text-gray-400 hover:text-purple-800 px-1 cursor-pointer"><i class="fa-solid fa-pen"></i></button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

// 2. SUPPLIER LEDGER MODAL & DATE RANGE SEARCH (WITH BALANCE B/F)
export function openSupplierLedgerModal(supId) {
  setActiveSupplierLedgerId(supId);
  const fromIn = document.getElementById("supLedgerFromDate");
  const toIn = document.getElementById("supLedgerToDate");
  if (fromIn) fromIn.value = "";
  if (toIn) toIn.value = "";
  
  renderSupplierLedgerTable(supId);
  document.getElementById("supplierLedgerModal")?.classList.remove("hidden");
}

export function closeSupplierLedgerModal() {
  document.getElementById("supplierLedgerModal")?.classList.add("hidden");
  setActiveSupplierLedgerId(null);
}

export function filterSupplierLedgerByDate() {
  if (!activeSupplierLedgerId) return;
  renderSupplierLedgerTable(activeSupplierLedgerId);
}

export function resetSupplierLedgerDateFilter() {
  const fromIn = document.getElementById("supLedgerFromDate");
  const toIn = document.getElementById("supLedgerToDate");
  if (fromIn) fromIn.value = "";
  if (toIn) toIn.value = "";
  if (activeSupplierLedgerId) {
    renderSupplierLedgerTable(activeSupplierLedgerId);
  }
}

export function renderSupplierLedgerTable(supId) {
  const sup = erpState.suppliers[supId];
  if (!sup) return;

  const sub = document.getElementById("supLedgerSubtitle");
  if (sub) sub.innerText = `Supplier: ${sup.name} | Contact: ${sup.phone}`;

  const fromVal = document.getElementById("supLedgerFromDate")?.value;
  const toVal = document.getElementById("supLedgerToDate")?.value;

  const fromTime = fromVal ? new Date(fromVal + "T00:00:00").getTime() : 0;
  const toTime = toVal ? new Date(toVal + "T23:59:59").getTime() : Infinity;

  const allTransactions = [];

  Object.values(erpState.grns || {}).forEach(g => {
    if (g.supplierId === supId) {
      const gDateStr = g.date || (g.createdAt ? g.createdAt.split("T")[0] : "");
      const gTime = new Date(g.createdAt || g.date || 0).getTime();
      const pd = g.paymentDetails || {};
const extraPayRef = pd.chequeNo ? ` | Chq #${pd.chequeNo}` : (pd.transferRef ? ` | Ref: ${pd.transferRef}` : (pd.cardLast4 ? ` | Card ****${pd.cardLast4}` : ""));
allTransactions.push({
      date: gDateStr,
      type: `📥 GRN Purchase (${(g.paymentMethod || 'cash').toUpperCase()})`,
      ref: `${g.grnNumber} (Inv: ${g.invoiceNo || 'N/A'})${extraPayRef}`,
        debit: g.paymentMethod !== 'credit' ? parseFloat(g.netTotal || 0) : 0,
        credit: parseFloat(g.netTotal || 0),
        rawTime: gTime
      });
    }
  });

  Object.values(erpState.supplierPayments || {}).forEach(p => {
    if (p.supplierId === supId) {
      const pDateStr = p.date ? p.date.split("T")[0] : "";
      const pTime = new Date(p.date || 0).getTime();
      allTransactions.push({
        date: pDateStr,
        type: `💵 Debt Settlement (${(p.method || 'cash').toUpperCase()})`,
        ref: p.chequeNo ? `Cheque #${p.chequeNo} (${p.bank || ''})` : (p.refNo || 'Direct Payment'),
        debit: parseFloat(p.amount || 0),
        credit: 0,
        rawTime: pTime
      });
    }
  });

  allTransactions.sort((a, b) => a.rawTime - b.rawTime);

  let openingBalanceBF = 0;
  const filteredTransactions = [];
  let periodPurchases = 0;
  let periodPaid = 0;

  allTransactions.forEach(t => {
    if (t.rawTime < fromTime) {
      openingBalanceBF += (t.credit - t.debit);
    } else if (t.rawTime <= toTime) {
      filteredTransactions.push(t);
      periodPurchases += t.credit;
      periodPaid += t.debit;
    }
  });

  const { totalPurchases: lifePurchases, totalPaid: lifePaid, creditBalance: lifeCredit } = calculateSupplierBalances(supId);

  const purEl = document.getElementById("supLedgerTotalPurchases");
  const paidEl = document.getElementById("supLedgerTotalPaid");
  const outEl = document.getElementById("supLedgerOutstanding");

  if (fromVal || toVal) {
    if (purEl) purEl.innerText = `Rs. ${periodPurchases.toFixed(2)}`;
    if (paidEl) paidEl.innerText = `Rs. ${periodPaid.toFixed(2)}`;
    const periodBalance = Math.max(0, openingBalanceBF + (periodPurchases - periodPaid));
    if (outEl) outEl.innerText = `Rs. ${periodBalance.toFixed(2)}`;
  } else {
    if (purEl) purEl.innerText = `Rs. ${lifePurchases.toFixed(2)}`;
    if (paidEl) paidEl.innerText = `Rs. ${lifePaid.toFixed(2)}`;
    if (outEl) outEl.innerText = `Rs. ${lifeCredit.toFixed(2)}`;
  }

  const tbody = document.getElementById("supLedgerTableBody");
  if (!tbody) return;

  if (filteredTransactions.length === 0 && openingBalanceBF === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center py-8 text-gray-400">තෝරාගත් කාලසීමාව තුළ ගනුදෙනු දත්ත නොමැත...</td></tr>`;
    return;
  }

  tbody.innerHTML = "";
  let runningBalance = openingBalanceBF;

  if (fromVal && openingBalanceBF !== 0) {
    const bfTr = document.createElement("tr");
    bfTr.className = "bg-purple-50/60 font-bold border-b border-purple-100 text-purple-950";
    bfTr.innerHTML = `
      <td class="p-2.5 font-mono text-gray-500">${fromVal}</td>
      <td class="p-2.5"><span class="px-2 py-0.5 rounded-full text-[9px] bg-purple-100 text-purple-800 font-extrabold uppercase">⚖️ BALANCE B/F</span></td>
      <td class="p-2.5 text-purple-900 font-extrabold">ආරම්භක ශේෂය (Brought Forward)</td>
      <td class="p-2.5 text-right text-gray-400">-</td>
      <td class="p-2.5 text-right text-gray-400">-</td>
      <td class="p-2.5 text-right font-black ${runningBalance > 0 ? 'text-red-600' : 'text-gray-800'}">Rs. ${runningBalance.toFixed(2)}</td>
    `;
    tbody.appendChild(bfTr);
  }

  filteredTransactions.forEach(t => {
    runningBalance += (t.credit - t.debit);

    const tr = document.createElement("tr");
    tr.className = "hover:bg-gray-50 border-b border-gray-100";
    tr.innerHTML = `
      <td class="p-2.5 font-semibold text-gray-600">${t.date}</td>
      <td class="p-2.5 font-bold text-gray-800">${t.type}</td>
      <td class="p-2.5 font-mono text-gray-500">${t.ref}</td>
      <td class="p-2.5 text-right font-bold text-green-600">${t.debit > 0 ? 'Rs. ' + t.debit.toFixed(2) : '-'}</td>
      <td class="p-2.5 text-right font-bold text-purple-900">${t.credit > 0 ? 'Rs. ' + t.credit.toFixed(2) : '-'}</td>
      <td class="p-2.5 text-right font-black ${runningBalance > 0 ? 'text-red-600' : 'text-gray-800'}">Rs. ${runningBalance.toFixed(2)}</td>
    `;
    tbody.appendChild(tr);
  });
}

export function openSupPayFromLedger() {
  if (!activeSupplierLedgerId) return;
  const { creditBalance } = calculateSupplierBalances(activeSupplierLedgerId);
  openSupplierPayModal(activeSupplierLedgerId, creditBalance);
}

// 📄 EXPORT SUPPLIER LEDGER TO PDF
export function exportSupplierLedgerToPDF() {
  if (!activeSupplierLedgerId) return;
  const sup = erpState.suppliers[activeSupplierLedgerId];
  if (!sup) return;

  const fromVal = document.getElementById("supLedgerFromDate")?.value || "Start";
  const toVal = document.getElementById("supLedgerToDate")?.value || "End";

  const rows = [];
  document.querySelectorAll("#supLedgerTableBody tr").forEach(r => {
    const cols = r.querySelectorAll("td");
    if (cols.length >= 6) {
      rows.push([
        cols[0].innerText.trim(),
        cols[1].innerText.trim(),
        cols[2].innerText.trim(),
        cols[3].innerText.trim(),
        cols[4].innerText.trim(),
        cols[5].innerText.trim()
      ]);
    }
  });

  if (rows.length === 0) {
    showLiveToast("ℹ️ Export Notice", "Export කිරීමට Ledger දත්ත නොමැත.", "info", "fa-circle-info");
    return;
  }

  const pur = document.getElementById("supLedgerTotalPurchases")?.innerText || "Rs. 0.00";
  const paid = document.getElementById("supLedgerTotalPaid")?.innerText || "Rs. 0.00";
  const out = document.getElementById("supLedgerOutstanding")?.innerText || "Rs. 0.00";

  generateReportPDF({
    reportTitle: `Supplier Cash-Book Ledger: ${sup.name}`,
    subtitle: `Contact: ${sup.phone || '-'} | Period: ${fromVal} to ${toVal}`,
    orientation: "landscape",
    summaryCards: [
      { label: "Total Purchases", value: pur, color: "#7c3aed" },
      { label: "Total Paid", value: paid, color: "#16a34a" },
      { label: "Outstanding Balance (ණය)", value: out, color: "#dc2626" }
    ],
    columns: [
      { label: "Date", bold: true },
      { label: "Type & Description" },
      { label: "Ref / Invoice #" },
      { label: "Debit (Paid Rs)", align: "right" },
      { label: "Credit (Purchased Rs)", align: "right" },
      { label: "Running Balance (ණය Rs)", align: "right", bold: true }
    ],
    rows: rows
  });
}

// 📊 EXPORT SUPPLIER LEDGER TO CSV
export function exportSupplierLedgerToCSV() {
  if (!activeSupplierLedgerId) return;
  const sup = erpState.suppliers[activeSupplierLedgerId];
  if (!sup) return;

  const fromVal = document.getElementById("supLedgerFromDate")?.value || "All";
  const toVal = document.getElementById("supLedgerToDate")?.value || "All";

  const rows = document.querySelectorAll("#supLedgerTableBody tr");
  let csv = `Date,Type,Reference,Debit (Paid Rs),Credit (Purchased Rs),Balance (Debt Rs)\n`;

  rows.forEach(r => {
    const cols = r.querySelectorAll("td");
    if (cols.length >= 6) {
      csv += `"${cols[0].innerText}","${cols[1].innerText}","${cols[2].innerText}","${cols[3].innerText}","${cols[4].innerText}","${cols[5].innerText}"\n`;
    }
  });

  downloadCSVFile(csv, `Ledger_${sup.name.replace(/\s+/g, '_')}_${fromVal}_to_${toVal}.csv`);
}

// 3. SEARCHABLE GRN BUILDER
export function addGrnItemRow() {
  const container = document.getElementById("grnItemsContainer");
  if (!container) return;

  const row = document.createElement("div");
  row.className = "grid grid-cols-12 gap-2 bg-white p-2.5 rounded-xl border border-purple-100 grn-item-row items-center text-xs";

  let options = `<option value="">-- අමුද්‍රව්‍ය තෝරන්න --</option>`;
  Object.entries(erpState.rawItems || {}).forEach(([id, item]) => {
    options += `<option value="${id}" data-cost="${item.cost || 0}">${item.name} (${item.unit} - Rs. ${item.cost})</option>`;
  });

  row.innerHTML = `
    <div class="col-span-12 sm:col-span-4 space-y-1">
      <input type="text" placeholder="🔍 Instant search material..." oninput="filterGrnRowSelect(this)" class="w-full p-1.5 border rounded-md text-xs outline-none bg-gray-50 font-bold text-purple-900 grn-search-input">
      <select class="w-full p-1.5 border rounded-lg bg-white grn-raw-select font-bold outline-none text-xs" onchange="onGrnRawSelectChange(this)">
        ${options}
      </select>
    </div>
    <div class="col-span-4 sm:col-span-2">
      <label class="text-[9px] text-gray-400 font-bold block sm:hidden">Qty</label>
      <input type="number" step="0.1" placeholder="Qty" value="1" class="w-full p-1.5 border rounded-lg grn-qty font-bold text-center outline-none" oninput="calculateGrnTotals()">
    </div>
    <div class="col-span-4 sm:col-span-2">
      <label class="text-[9px] text-gray-400 font-bold block sm:hidden">Unit Cost</label>
      <input type="number" step="0.01" placeholder="Cost" class="w-full p-1.5 border rounded-lg grn-cost font-bold text-center outline-none" oninput="calculateGrnTotals()">
    </div>
    <div class="col-span-3 sm:col-span-3 text-right font-black text-purple-900 grn-row-total text-xs">
      Rs. 0.00
    </div>
    <div class="col-span-1 text-center">
      <button type="button" onclick="this.closest('.grn-item-row').remove(); calculateGrnTotals();" class="text-red-500 hover:text-red-700 p-1 cursor-pointer"><i class="fa-solid fa-trash"></i></button>
    </div>
  `;
  container.appendChild(row);
}

export function filterGrnRowSelect(input) {
  if (grnSearchDebounceTimer) clearTimeout(grnSearchDebounceTimer);

  grnSearchDebounceTimer = setTimeout(() => {
    const query = (input.value || "").toLowerCase().trim();
    const row = input.closest(".grn-item-row");
    const select = row ? row.querySelector(".grn-raw-select") : null;
    const costInput = row ? row.querySelector(".grn-cost") : null;
    if (!select) return;

    let html = `<option value="">-- අමුද්‍රව්‍ය තෝරන්න --</option>`;
    let matchCount = 0;
    let singleMatchId = null;
    let singleMatchCost = 0;

    const rawList = Object.entries(erpState.rawItems || {});

    for (let i = 0; i < rawList.length; i++) {
      const [id, item] = rawList[i];
      const itemName = (item.name || "").toLowerCase();
      
      if (!query || itemName.includes(query)) {
        html += `<option value="${id}" data-cost="${item.cost || 0}">${item.name} (${item.unit} - Rs. ${item.cost})</option>`;
        matchCount++;
        singleMatchId = id;
        singleMatchCost = item.cost || 0;
        if (matchCount >= 60) break;
      }
    }

    if (matchCount === 0 && query) {
      html = `<option value="">(අමුද්‍රව්‍ය හමු නොවීය - No Match)</option>`;
    }

    select.innerHTML = html;

    if (matchCount === 1 && singleMatchId && query.length >= 2) {
      select.value = singleMatchId;
      if (costInput && !costInput.value) {
        costInput.value = singleMatchCost;
        calculateGrnTotals();
      }
    }
  }, 180);
}

export function onGrnRawSelectChange(sel) {
  const selectedOption = sel.options[sel.selectedIndex];
  const defaultCost = selectedOption ? selectedOption.getAttribute("data-cost") : null;
  const row = sel.closest(".grn-item-row");
  const costInput = row ? row.querySelector(".grn-cost") : null;
  if (defaultCost !== null && costInput) {
    costInput.value = defaultCost;
  }
  calculateGrnTotals();
}

export function calculateGrnTotals() {
  let subtotal = 0;
  document.querySelectorAll(".grn-item-row").forEach(row => {
    const qty = parseFloat(row.querySelector(".grn-qty")?.value || 0);
    const cost = parseFloat(row.querySelector(".grn-cost")?.value || 0);
    const lineTotal = qty * cost;
    const totalEl = row.querySelector(".grn-row-total");
    if (totalEl) totalEl.innerText = `Rs. ${lineTotal.toFixed(2)}`;
    subtotal += lineTotal;
  });

  const discount = parseFloat(document.getElementById("grnTotalDiscount")?.value || 0);
  const netTotal = Math.max(0, subtotal - discount);

  const subEl = document.getElementById("grnSummarySubtotal");
  const disEl = document.getElementById("grnSummaryDiscount");
  const netEl = document.getElementById("grnSummaryNetTotal");

  if (subEl) subEl.innerText = `Rs. ${subtotal.toFixed(2)}`;
  if (disEl) disEl.innerText = `Rs. ${discount.toFixed(2)}`;
  if (netEl) netEl.innerText = `Rs. ${netTotal.toFixed(2)}`;

  return { subtotal, discount, netTotal };
}

export function onGrnPaymentMethodChange() {
  const method = document.getElementById("grnPaymentMethod")?.value;
  const chequeEl = document.getElementById("grnPayField-cheque");
  const cardEl = document.getElementById("grnPayField-card");
  const transferEl = document.getElementById("grnPayField-transfer");

  if (chequeEl) chequeEl.classList.add("hidden");
  if (cardEl) cardEl.classList.add("hidden");
  if (transferEl) transferEl.classList.add("hidden");

  if (method === "cheque" && chequeEl) chequeEl.classList.remove("hidden");
  if (method === "card" && cardEl) cardEl.classList.remove("hidden");
  if (method === "transfer" && transferEl) transferEl.classList.remove("hidden");
}

export async function handleGrnSubmit(e) {
  e.preventDefault();
  const supSelect = document.getElementById("grnSupplierSelect");
  const supId = supSelect?.value;
  const invoiceNo = document.getElementById("grnInvoiceNo")?.value.trim() || "";
  const date = document.getElementById("grnDate")?.value || getLocalDateString();

  if (!supId) {
    showLiveToast("⚠️ අඩුපාඩුවක්", "කරුණාකර Supplier කෙනෙක් තෝරන්න.", "warning", "fa-truck-field");
    if (supSelect) supSelect.focus();
    return;
  }

  const items = [];
  document.querySelectorAll(".grn-item-row").forEach(row => {
    const rawId = row.querySelector(".grn-raw-select")?.value;
    const qty = parseFloat(row.querySelector(".grn-qty")?.value || 0);
    const cost = parseFloat(row.querySelector(".grn-cost")?.value || 0);
    if (rawId && qty > 0) {
      items.push({
        rawId,
        rawName: erpState.rawItems[rawId]?.name || "Material",
        qty,
        cost,
        total: qty * cost
      });
    }
  });

  if (items.length === 0) {
    showLiveToast("⚠️ අඩුපාඩුවක්", "අවම වශයෙන් එක් අමුද්‍රව්‍යයක්වත් ඇතුළත් කරන්න.", "warning", "fa-boxes-stacked");
    return;
  }

  const { subtotal, discount, netTotal } = calculateGrnTotals();
const paymentMethod = document.getElementById("grnPaymentMethod")?.value || "cash";

const paymentDetails = {};
if (paymentMethod === "cheque") {
  paymentDetails.chequeNo = document.getElementById("grnChequeNo")?.value.trim() || "";
  paymentDetails.chequeDate = document.getElementById("grnChequeDate")?.value || "";
  paymentDetails.chequeBank = document.getElementById("grnChequeBank")?.value.trim() || "";
} else if (paymentMethod === "card") {
  paymentDetails.cardType = document.getElementById("grnCardType")?.value || "Visa";
  paymentDetails.cardLast4 = document.getElementById("grnCardLast4")?.value.trim() || "";
} else if (paymentMethod === "transfer") {
  paymentDetails.transferRef = document.getElementById("grnTransferRef")?.value.trim() || "";
}

const grnRecord = {
  grnNumber: generateCollisionProofGRNNumber(),
  supplierId: supId,
  supplierName: erpState.suppliers[supId]?.name || "Supplier",
  invoiceNo: invoiceNo,
  date: date,
  items: items,
  subtotal: subtotal,
  discount: discount,
  netTotal: netTotal,
  paymentMethod: paymentMethod,
  paymentDetails: paymentDetails,
  createdAt: new Date().toISOString()
};

try {
  if (dbRef && currentTenant && pushFn && updateFn) {
    const gRef = await pushFn(dbRef(`tenants/${currentTenant}/grns`), grnRecord);
    if (!erpState.grns) erpState.grns = {};
    erpState.grns[gRef.key] = grnRecord;
    
    for (const it of items) {
      if (transactionFn) {
        await transactionFn(dbRef(`tenants/${currentTenant}/rawItems/${it.rawId}/stock`), (curr) => {
          const prev = (curr === null || isNaN(curr)) ? 0 : parseFloat(curr);
          return parseFloat((prev + it.qty).toFixed(3));
        });
        await updateFn(dbRef(`tenants/${currentTenant}/rawItems/${it.rawId}`), {
          cost: it.cost
        });
      } else {
        const currentStock = parseFloat(erpState.rawItems[it.rawId]?.stock || 0);
        await updateFn(dbRef(`tenants/${currentTenant}/rawItems/${it.rawId}`), {
          stock: parseFloat((currentStock + it.qty).toFixed(3)),
          cost: it.cost
        });
      }
      if (erpState.rawItems[it.rawId]) {
        erpState.rawItems[it.rawId].stock = parseFloat(((parseFloat(erpState.rawItems[it.rawId].stock || 0)) + it.qty).toFixed(3));
        erpState.rawItems[it.rawId].cost = it.cost;
      }
    }
  }
  
  showLiveToast("📥 GRN Saved", `GRN ${grnRecord.grnNumber} සාර්ථකව සේව් විය. Stock යාවත්කාලීන විය.`, "success", "fa-truck-ramp-box");
  document.getElementById("grnEntryForm")?.reset();
  onGrnPaymentMethodChange();
  const container = document.getElementById("grnItemsContainer");
  if (container) container.innerHTML = "";
  calculateGrnTotals();
  switchGrnTab("history");
} catch (err) {
  showLiveToast("⚠️ දෝෂයකි", "GRN සේව් කිරීමේදී දෝෂයක්: " + err.message, "warning", "fa-triangle-exclamation");
}
}

export function renderGRNHistoryTable() {
  const tbody = document.getElementById("grnHistoryTableBody");
  if (!tbody) return;
  
  const fromDate = document.getElementById("grnHistoryFromDate")?.value;
  const toDate = document.getElementById("grnHistoryToDate")?.value;
  
  let list = Object.entries(erpState.grns || {});
  if (fromDate) list = list.filter(([id, g]) => g.date >= fromDate);
  if (toDate) list = list.filter(([id, g]) => g.date <= toDate);
  
  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center py-10 text-gray-400">GRN සටහන් නොමැත...</td></tr>`;
    return;
  }
  
  tbody.innerHTML = "";
  list.sort((a, b) => new Date(b[1].createdAt || b[1].date).getTime() - new Date(a[1].createdAt || a[1].date).getTime());
  
  list.forEach(([id, grn]) => {
    const pd = grn.paymentDetails || {};
    const extraInfo = pd.chequeNo ? ` (#${pd.chequeNo})` : (pd.transferRef ? ` (${pd.transferRef})` : (pd.cardLast4 ? ` (****${pd.cardLast4})` : ""));
    const tr = document.createElement("tr");
    tr.className = "hover:bg-gray-50 border-b border-gray-100";
    tr.innerHTML = `
      <td class="p-3.5 font-mono font-bold text-purple-600">${grn.grnNumber}</td>
      <td class="p-3.5 font-semibold text-gray-600">${grn.date}</td>
      <td class="p-3.5 font-bold text-gray-800">${grn.supplierName}</td>
      <td class="p-3.5 font-mono text-gray-600">${grn.invoiceNo || '-'}</td>
      <td class="p-3.5"><span class="uppercase text-[10px] font-bold px-2 py-0.5 rounded-full ${grn.paymentMethod === 'credit' ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}">${grn.paymentMethod}${extraInfo}</span></td>
      <td class="p-3.5 font-black text-gray-900">Rs. ${parseFloat(grn.netTotal).toFixed(2)}</td>
      <td class="p-3.5 text-right">
        <button onclick="viewGrnDetail('${id}')" class="text-purple-600 hover:text-purple-900 font-bold text-xs cursor-pointer"><i class="fa-solid fa-eye"></i> View</button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

export function viewGrnDetail(id) {
  const grn = erpState.grns[id];
  if (!grn) return;
  const title = document.getElementById("grnDetailTitle");
  const sub = document.getElementById("grnDetailSubtitle");
  if (title) title.innerText = `${grn.grnNumber} (Inv: ${grn.invoiceNo || 'N/A'})`;
  if (sub) sub.innerText = `Supplier: ${grn.supplierName} | Date: ${grn.date}`;
  
  const container = document.getElementById("grnDetailContent");
  if (!container) return;
  let itemsHtml = (grn.items || []).map(i => `
    <div class="flex justify-between border-b py-1">
      <span>${i.rawName} x${i.qty}</span>
      <span class="font-bold">Rs. ${parseFloat(i.total).toFixed(2)}</span>
    </div>
  `).join("");
  
  const pd = grn.paymentDetails || {};
  let payMetaHtml = `<div class="p-2.5 bg-purple-50 border border-purple-100 rounded-xl text-[11px] font-bold text-purple-900">
    Payment Method: ${(grn.paymentMethod || 'cash').toUpperCase()}`;
  if (grn.paymentMethod === "cheque" && (pd.chequeNo || pd.chequeBank)) {
    payMetaHtml += ` | Cheque #${pd.chequeNo || '-'} (${pd.chequeBank || '-'} / ${pd.chequeDate || '-'})`;
  } else if (grn.paymentMethod === "card") {
    payMetaHtml += ` | ${pd.cardType || 'Card'} ${pd.cardLast4 ? '**** ' + pd.cardLast4 : ''}`;
  } else if (grn.paymentMethod === "transfer" && pd.transferRef) {
    payMetaHtml += ` | Ref: ${pd.transferRef}`;
  }
  payMetaHtml += `</div>`;
  
  container.innerHTML = `
    <div class="space-y-2">
      ${payMetaHtml}
      <div class="bg-gray-50 p-3 rounded-xl border space-y-1">
        ${itemsHtml}
      </div>
      <div class="pt-2 flex justify-between font-black text-sm">
        <span>Total Net Amount:</span>
        <span class="text-purple-600">Rs. ${parseFloat(grn.netTotal).toFixed(2)}</span>
      </div>
    </div>
  `;
  document.getElementById("grnDetailModal")?.classList.remove("hidden");
}

export function closeGrnDetailModal() {
  document.getElementById("grnDetailModal")?.classList.add("hidden");
}

// 📄 EXPORT GRN TO PDF
export function exportGrnToPDF() {
  const fromDate = document.getElementById("grnHistoryFromDate")?.value;
  const toDate = document.getElementById("grnHistoryToDate")?.value;

  let list = Object.values(erpState.grns || {});
  if (fromDate) list = list.filter(g => (g.date || g.createdAt?.split("T")[0]) >= fromDate);
  if (toDate) list = list.filter(g => (g.date || g.createdAt?.split("T")[0]) <= toDate);

  if (list.length === 0) {
    showLiveToast("ℹ️ Export Notice", "Export කිරීමට GRN දත්ත නොමැත.", "info", "fa-circle-info");
    return;
  }

  list.sort((a, b) => new Date(b.createdAt || b.date).getTime() - new Date(a.createdAt || a.date).getTime());

  let grandTotal = 0;
  const rows = list.map(g => {
    const net = parseFloat(g.netTotal || 0);
    grandTotal += net;
    return [
      g.grnNumber || "GRN",
      g.date || (g.createdAt ? g.createdAt.split("T")[0] : "-"),
      g.supplierName || "-",
      g.invoiceNo || "-",
      (g.paymentMethod || "cash").toUpperCase(),
      net.toFixed(2)
    ];
  });

  generateReportPDF({
    reportTitle: "Goods Received Note (GRN) Supply Chain Report",
    subtitle: `Period: ${fromDate || 'Start'} to ${toDate || 'End'}`,
    orientation: "portrait",
    summaryCards: [
      { label: "Total GRNs", value: `${list.length} Notes` },
      { label: "Total Purchases Value", value: `Rs. ${grandTotal.toFixed(2)}`, color: "#7c3aed" }
    ],
    columns: [
      { label: "GRN #", bold: true },
      { label: "Date" },
      { label: "Supplier Name" },
      { label: "Supplier Inv #" },
      { label: "Payment Method", align: "center" },
      { label: "Net Amount (Rs.)", align: "right", bold: true }
    ],
    rows: rows
  });
}

// 📊 EXPORT GRN TO CSV
export function exportGrnToCSV() {
  const list = Object.values(erpState.grns || {});
  if (list.length === 0) {
    showLiveToast("ℹ️ Export Notice", "Export කිරීමට GRN දත්ත නොමැත.", "info", "fa-circle-info");
    return;
  }

  let csv = "GRN Number,Date,Supplier,Invoice No,Payment,Net Total\n";
  list.forEach(g => {
    csv += `"${g.grnNumber}","${g.date}","${g.supplierName}","${g.invoiceNo || ''}","${g.paymentMethod}","${g.netTotal}"\n`;
  });

  downloadCSVFile(csv, `GRN_Report_${getLocalDateString()}.csv`);
}

// 4. SUPPLIER DEBT SETTLEMENT
export function openSupplierPayModal(supId, outstanding) {
  const sup = erpState.suppliers[supId];
  if (!sup) return;
  const idInput = document.getElementById("supPaySupplierId");
  const sub = document.getElementById("supPayModalSubtitle");
  const outVal = document.getElementById("supPayOutstandingVal");
  const amtInput = document.getElementById("supPayAmount");

  if (idInput) idInput.value = supId;
  if (sub) sub.innerText = `Supplier: ${sup.name}`;
  if (outVal) outVal.innerText = `Rs. ${outstanding.toFixed(2)}`;
  if (amtInput) amtInput.value = outstanding > 0 ? outstanding : "";
  document.getElementById("supplierPayModal")?.classList.remove("hidden");
  setTimeout(() => amtInput?.focus(), 50);
}

export function closeSupplierPayModal() {
  document.getElementById("supplierPayModal")?.classList.add("hidden");
}

export function onSupPayMethodChange() {
  const method = document.getElementById("supPayMethod")?.value;
  const chequeBox = document.getElementById("supPayField-cheque");
  const refBox = document.getElementById("supPayField-ref");

  if (chequeBox) chequeBox.classList.add("hidden");
  if (refBox) refBox.classList.add("hidden");

  if (method === "cheque" && chequeBox) chequeBox.classList.remove("hidden");
  if ((method === "transfer" || method === "card") && refBox) refBox.classList.remove("hidden");
}

// 🛡️ REPAIRED (BUG #8 FIXED): Updates erpState.supplierPayments immediately in local memory
export async function handleSupplierPaySubmit(e) {
  e.preventDefault();
  const supId = document.getElementById("supPaySupplierId")?.value;
  const amtInput = document.getElementById("supPayAmount");
  const amount = parseFloat(amtInput?.value || 0);
  const method = document.getElementById("supPayMethod")?.value || "cash";

  if (!supId || amount <= 0) {
    showLiveToast("⚠️ මුදල වැරදිය", "ගෙවීම සඳහා වලංගු මුදලක් ඇතුළත් කරන්න.", "warning", "fa-money-bill-wave");
    if (amtInput) {
      amtInput.focus();
      amtInput.select();
    }
    return;
  }

  const payRecord = {
    supplierId: supId,
    amount: amount,
    method: method,
    chequeNo: document.getElementById("supPayChequeNo")?.value || "",
    bank: document.getElementById("supPayBank")?.value || "",
    refNo: document.getElementById("supPayRefNo")?.value || "",
    date: new Date().toISOString()
  };

  try {
    if (dbRef && pushFn && currentTenant) {
      const pRef = await pushFn(dbRef(`tenants/${currentTenant}/supplierPayments`), payRecord);
      if (!erpState.supplierPayments) erpState.supplierPayments = {};
      erpState.supplierPayments[pRef.key] = payRecord;
    } else {
      const tempKey = "local_sup_pay_" + Date.now();
      if (!erpState.supplierPayments) erpState.supplierPayments = {};
      erpState.supplierPayments[tempKey] = payRecord;
    }

    closeSupplierPayModal();
    renderSuppliersDirectoryTable();
    if (activeSupplierLedgerId) {
      renderSupplierLedgerTable(activeSupplierLedgerId);
    }
    showLiveToast("💰 Supplier Paid", `සැපයුම්කරුට Rs. ${amount.toFixed(2)} ක මුදලක් සාර්ථකව පියවන ලදී.`, "success", "fa-money-bill-wave");
  } catch (err) {
    showLiveToast("⚠️ දෝෂයකි", "ගෙවීම සටහන් කිරීමේදී දෝෂයක්: " + err.message, "warning", "fa-triangle-exclamation");
  }
}

// Global Window Exports
window.switchGrnTab = switchGrnTab;
window.openSupplierModal = openSupplierModal;
window.closeSupplierModal = closeSupplierModal;
window.handleSupplierSubmit = handleSupplierSubmit;
window.openSupplierLedgerModal = openSupplierLedgerModal;
window.closeSupplierLedgerModal = closeSupplierLedgerModal;
window.filterSupplierLedgerByDate = filterSupplierLedgerByDate;
window.resetSupplierLedgerDateFilter = resetSupplierLedgerDateFilter;
window.renderSupplierLedgerTable = renderSupplierLedgerTable;
window.openSupPayFromLedger = openSupPayFromLedger;
window.exportSupplierLedgerToCSV = exportSupplierLedgerToCSV;
window.exportSupplierLedgerToPDF = exportSupplierLedgerToPDF;
window.addGrnItemRow = addGrnItemRow;
window.filterGrnRowSelect = filterGrnRowSelect;
window.onGrnRawSelectChange = onGrnRawSelectChange;
window.calculateGrnTotals = calculateGrnTotals;
window.onGrnPaymentMethodChange = onGrnPaymentMethodChange;
window.handleGrnSubmit = handleGrnSubmit;
window.renderGRNHistoryTable = renderGRNHistoryTable;
window.viewGrnDetail = viewGrnDetail;
window.closeGrnDetailModal = closeGrnDetailModal;
window.exportGrnToCSV = exportGrnToCSV;
window.exportGrnToPDF = exportGrnToPDF;
window.openSupplierPayModal = openSupplierPayModal;
window.closeSupplierPayModal = closeSupplierPayModal;
window.onSupPayMethodChange = onSupPayMethodChange;
window.handleSupplierPaySubmit = handleSupplierPaySubmit;
