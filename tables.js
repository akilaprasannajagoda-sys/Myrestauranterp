// ==========================================================================
// MODULE 04: TABLE & FLOOR PLAN MANAGEMENT ENGINE (100% UNFREEZE & REAL-TIME)
// 🎨 ARCHITECTURAL RESTAURANT FLOOR PLAN ENGINE (EXACT CLIENT PHOTO REPLICA)
// 100% COMPATIBLE WITH EXISTING POS, BILLING & REALTIME FIREBASE LOGIC
// 🔴 100% REAL-TIME OCCUPIED RED HIGHLIGHT + TOUCH SCREEN & MOUSE EDIT ENGINE
// 🔒 DYNAMIC TABLE ORDER MODE ACTIVATION & ALL 36 TABLES INCLUDED
// 🛡️ REPAIRED: SAFE TABLE MERGE (NOTE CONCATENATION + GUEST BILL LOCK GUARD)
// 🛡️ REPAIRED: AREA FILTER POINTER-LOCK (NO ACCIDENTAL TAP ON DIMMED TABLES)
// ==========================================================================

import { erpState, currentTenant, currentAreaFilter, setCurrentAreaFilter, setActiveBillId } from './state.js';
import { showLiveToast, escapeHTML, normalizeTableKey, isSameTable } from './utils.js';

let dbRef = null;
let pushFn = null;
let updateFn = null;
let removeFn = null;
let setFn = null;
let switchViewFn = null;
let renderBillTabsFn = null;
let syncActiveBillFn = null;

// Floor Plan Interaction Mode: 'order' (Default: Opens POS) | 'edit' (Opens Edit Modal)
export let currentFloorPlanMode = "order";
// Floor Plan Layout Mode: 'blueprint' (Customer's Exact 36-Table Blueprint) | 'custom' (Only Custom Added Tables)
export let floorPlanViewMode = localStorage.getItem("floor_plan_view_mode") || "blueprint";

export function setFloorPlanViewMode(viewMode) {
  floorPlanViewMode = viewMode === "custom" ? "custom" : "blueprint";
  localStorage.setItem("floor_plan_view_mode", floorPlanViewMode);
  renderTablesFloorGrid();
}

export function initTablesContext(dbRefInst, pushM, updateM, removeM, setM, switchV, renderTabs, syncBill) {
  dbRef = dbRefInst;
  pushFn = pushM;
  updateFn = updateM;
  removeFn = removeM;
  setFn = setM;
  switchViewFn = switchV;
  renderBillTabsFn = renderTabs;
  syncActiveBillFn = syncBill;
}

// 🛡️ SAFE TABLE KEY HELPER ("01"/"Table 01" match, "VIP-1" stays separate)
function extractTableNum(val) {
  return normalizeTableKey(val);
}

// ==========================================================================
// 1. FLOOR AREAS MANAGEMENT
// ==========================================================================

export function openAreaModal() {
  document.getElementById("areaModal")?.classList.remove("hidden");
  setTimeout(() => document.getElementById("newAreaName")?.focus(), 50);
}

export function closeAreaModal() {
  document.getElementById("areaModal")?.classList.add("hidden");
}

export async function handleAddAreaSubmit(e) {
  e.preventDefault();
  const nameInput = document.getElementById("newAreaName");
  const areaName = nameInput?.value.trim();
  
  if (!areaName) {
    showLiveToast("⚠️ අඩුපාඩුවක්", "කරුණාකර Area නම ඇතුළත් කරන්න.", "warning", "fa-layer-group");
    if (nameInput) nameInput.focus();
    return;
  }
  
  const tempAreaId = "area_" + Date.now();
  if (!erpState.areas) erpState.areas = {};
  erpState.areas[tempAreaId] = { name: areaName };
  
  renderAreaListModalUI();
  renderAreaFiltersUI();
  populateTableAreaDropdown();
  if (nameInput) nameInput.value = "";

  try {
    if (dbRef && pushFn && currentTenant && navigator.onLine) {
      await pushFn(dbRef(`tenants/${currentTenant}/areas`), { name: areaName });
    }
    showLiveToast("🏢 Area Added", `"${areaName}" කලාපය සාර්ථකව එකතු විය.`, "success", "fa-layer-group");
  } catch (err) {
    showLiveToast("⚠️ දෝෂයකි", "Area එකතු කිරීමේදී දෝෂයක්: " + err.message, "warning", "fa-triangle-exclamation");
  }
}

export function renderAreaListModalUI() {
  const container = document.getElementById("areaListContainer");
  if (!container) return;
  container.innerHTML = "";
  
  const areaEntries = Object.entries(erpState.areas || {});
  if (areaEntries.length === 0) {
    container.innerHTML = `<p class="text-center text-gray-400 py-4 text-xs">Floor Areas කිසිවක් නැත...</p>`;
    return;
  }
  
  areaEntries.forEach(([id, area]) => {
    const row = document.createElement("div");
    row.className = "flex justify-between items-center p-2.5 rounded-xl bg-gray-50 border border-gray-200 text-xs";
    row.innerHTML = `
      <span class="font-bold text-gray-800 flex items-center gap-2">
        <i class="fa-solid fa-layer-group text-blue-600"></i> ${escapeHTML(area.name)}
      </span>
      <button onclick="deleteArea('${id}')" class="text-red-500 hover:text-red-700 p-1 transition cursor-pointer"><i class="fa-solid fa-trash"></i></button>
    `;
    container.appendChild(row);
  });
}

export async function deleteArea(id) {
  if (confirm("මෙම Floor Area එක මකා දැමීමට අවශ්‍යද?")) {
    if (erpState.areas) delete erpState.areas[id];
    renderAreaListModalUI();
    renderAreaFiltersUI();
    populateTableAreaDropdown();

    if (dbRef && removeFn && currentTenant && navigator.onLine) {
      try {
        await removeFn(dbRef(`tenants/${currentTenant}/areas/${id}`));
      } catch (e) {}
    }
    showLiveToast("🗑️ Area Removed", "කලාපය සාර්ථකව ඉවත් කරන ලදී.", "warning", "fa-trash");
  }
}

export function renderAreaFiltersUI() {
  const container = document.getElementById("tableAreaFilters");
  if (!container) return;
  container.innerHTML = "";
  
  const allBtn = document.createElement("button");
  allBtn.className = `px-3.5 py-1.5 rounded-xl whitespace-nowrap font-bold transition text-xs cursor-pointer ${
    currentAreaFilter === "ALL" ? "bg-gray-900 text-white shadow-sm" : "bg-white text-gray-600 border border-gray-200 hover:bg-gray-100"
  }`;
  allBtn.innerText = "All Areas (සියල්ල)";
  allBtn.onclick = () => filterTableByArea("ALL");
  container.appendChild(allBtn);
  
  Object.entries(erpState.areas || {}).forEach(([id, area]) => {
    const btn = document.createElement("button");
    btn.className = `px-3.5 py-1.5 rounded-xl whitespace-nowrap font-bold transition text-xs cursor-pointer ${
      currentAreaFilter === area.name ? "bg-blue-600 text-white shadow-sm" : "bg-white text-gray-600 border border-gray-200 hover:bg-gray-100"
    }`;
    btn.innerText = area.name;
    btn.onclick = () => filterTableByArea(area.name);
    container.appendChild(btn);
  });
}

export function filterTableByArea(areaName) {
  setCurrentAreaFilter(areaName);
  renderAreaFiltersUI();
  renderTablesFloorGrid();
}

export function populateTableAreaDropdown() {
  const sel = document.getElementById("tableAreaSelect");
  if (!sel) return;
  sel.innerHTML = `<option value="">Main Dining Hall</option>`;
  Object.entries(erpState.areas || {}).forEach(([id, area]) => {
    sel.innerHTML += `<option value="${area.name}">${area.name}</option>`;
  });
}

export function populateTableWaiterDropdown() {
  const sel = document.getElementById("tableWaiterSelect");
  if (!sel) return;
  sel.innerHTML = `<option value="">-- වේටර්වරයෙකු තෝරන්න (Select Waiter) --</option>`;
  Object.entries(erpState.employees || {}).forEach(([id, emp]) => {
    if (emp.role === "Waiter") {
      sel.innerHTML += `<option value="${emp.name}">${emp.name} (${emp.empId || 'EMP'})</option>`;
    }
  });
}

// ==========================================================================
// 2. TABLES MANAGEMENT & EDIT MODALS
// ==========================================================================

export function openTableModal(mode, tableId = null) {
  const modal = document.getElementById("tableModal");
  const form = document.getElementById("tableForm");
  if (form) form.reset();
  const editId = document.getElementById("editTableId");
  if (editId) editId.value = "";
  
  populateTableAreaDropdown();
  populateTableWaiterDropdown();
  
  if (mode === "edit" && tableId && erpState.tables[tableId]) {
    const t = erpState.tables[tableId];
    const title = document.getElementById("tableModalTitle");
    if (title) title.innerText = "Edit Table";
    if (editId) editId.value = tableId;
    
    const noIn = document.getElementById("tableNoInput");
    const areaSel = document.getElementById("tableAreaSelect");
    const capIn = document.getElementById("tableCapacity");
    const wSel = document.getElementById("tableWaiterSelect");
    
    if (noIn) noIn.value = t.tableNo || "";
    if (areaSel) areaSel.value = t.area || "";
    if (capIn) capIn.value = t.capacity || 4;
    if (wSel) wSel.value = t.assignedWaiter || "";
  } else {
    const title = document.getElementById("tableModalTitle");
    if (title) title.innerText = "Add New Table";
  }
  
  modal?.classList.remove("hidden");
  setTimeout(() => document.getElementById("tableNoInput")?.focus(), 50);
}

// ⚙️ FAST EDIT TABLE DIRECTLY FROM FLOOR PLAN (BY NUMBER - SAFE MATCHER)
export function editTableByNumber(numStr) {
  const foundEntry = Object.entries(erpState.tables || {}).find(([id, t]) => {
    return isSameTable(t.tableNo, numStr);
  });
  
  if (foundEntry) {
    openTableModal('edit', foundEntry[0]);
  } else {
    openTableModal('add');
    const noIn = document.getElementById("tableNoInput");
    if (noIn) noIn.value = numStr;
  }
}

export function closeTableModal() {
  document.getElementById("tableModal")?.classList.add("hidden");
}

// 🛡️ REPAIRED: Clean single-reference table creation without duplicates
export async function handleTableSubmit(e) {
  e.preventDefault();
  const editId = document.getElementById("editTableId")?.value;
  const noIn = document.getElementById("tableNoInput");
  const tableData = {
    tableNo: noIn?.value.trim() || "",
    area: document.getElementById("tableAreaSelect")?.value || "Main Dining",
    capacity: parseInt(document.getElementById("tableCapacity")?.value || 4),
    assignedWaiter: document.getElementById("tableWaiterSelect")?.value || "",
    status: editId && erpState.tables[editId] ? erpState.tables[editId].status : "Available",
    updatedAt: new Date().toISOString()
  };
  
  if (!tableData.tableNo) {
    showLiveToast("⚠️ අඩුපාඩුවක්", "කරුණාකර Table Number එක ඇතුළත් කරන්න.", "warning", "fa-chair");
    if (noIn) noIn.focus();
    return;
  }
  
  try {
    if (dbRef && currentTenant && navigator.onLine) {
      if (editId && updateFn) {
        await updateFn(dbRef(`tenants/${currentTenant}/tables/${editId}`), tableData);
        if (erpState.tables && erpState.tables[editId]) {
          Object.assign(erpState.tables[editId], tableData);
        }
      } else if (pushFn) {
        const newRef = await pushFn(dbRef(`tenants/${currentTenant}/tables`), tableData);
        if (!erpState.tables) erpState.tables = {};
        erpState.tables[newRef.key] = tableData;
      }
    } else {
      const targetId = editId || ("tbl_" + Date.now());
      if (!erpState.tables) erpState.tables = {};
      erpState.tables[targetId] = tableData;
    }

    closeTableModal();
    renderTablesFloorGrid();
    showLiveToast("🍽️ Table Saved", `Table ${tableData.tableNo} සාර්ථකව සේව් විය.`, "success", "fa-chair");
  } catch (err) {
    showLiveToast("⚠️ දෝෂයකි", "මේසය සේව් කිරීමේදී දෝෂයක්: " + err.message, "warning", "fa-triangle-exclamation");
  }
}

// ==========================================================================
// 3. ARCHITECTURAL FLOOR PLAN GRID (REAL-TIME OCCUPIED RED & EDIT TOGGLE)
// ==========================================================================

export function setFloorPlanMode(mode) {
  currentFloorPlanMode = mode;
  const orderBtn = document.getElementById("fpModeOrderBtn");
  const editBtn = document.getElementById("fpModeEditBtn");
  const banner = document.getElementById("fpModeBanner");

  if (mode === "edit") {
    if (editBtn) editBtn.className = "px-3 py-1.5 rounded-xl font-black bg-amber-500 text-white shadow-xs cursor-pointer";
    if (orderBtn) orderBtn.className = "px-3 py-1.5 rounded-xl font-bold text-slate-600 hover:text-slate-900 cursor-pointer";
    if (banner) banner.classList.remove("hidden");
    showLiveToast("⚙️ Table Edit Mode Active", "වෙනස් කිරීමට අවශ්‍ය මේසය මත Touch කරන්න.", "info", "fa-pen-to-square");
  } else {
    if (orderBtn) orderBtn.className = "px-3 py-1.5 rounded-xl font-black bg-blue-600 text-white shadow-xs cursor-pointer";
    if (editBtn) editBtn.className = "px-3 py-1.5 rounded-xl font-bold text-slate-600 hover:text-slate-900 cursor-pointer";
    if (banner) banner.classList.add("hidden");
  }
}

export function handleTableClick(no) {
  if (currentFloorPlanMode === "edit") {
    editTableByNumber(no);
  } else {
    linkTableToPos(no);
  }
}

export function renderTablesFloorGrid() {
  const container = document.getElementById("tablesGrid");
  if (!container) return;
  container.innerHTML = "";

  const activeBills = erpState.activeBills || {};
  const tablesObj = erpState.tables || {};
  const kitchenOrders = erpState.kitchenOrders || {};

  function getTableData(numStr) {
  const foundEntry = Object.entries(tablesObj).find(([, t]) => isSameTable(t.tableNo, numStr));
  if (foundEntry) {
    return { id: foundEntry[0], ...foundEntry[1], tableNo: numStr };
  }
  return {
    id: null,
    tableNo: numStr,
    status: "Available",
    assignedWaiter: "",
    capacity: 4,
    area: "Main Hall"
  };
}

// 🔗 MERGE STATUS DETECTOR
function getTableMergeInfo(tableData) {
  const targetKey = extractTableNum(tableData.tableNo);
  if (!targetKey) return { isMergedSource: false, isMergedTarget: false, mergedInto: "", mergedWith: [] };
  
  // 1. Check if merged INTO another table (Source)
  if (tableData.status === "Merged" && tableData.mergedInto) {
    return { isMergedSource: true, isMergedTarget: false, mergedInto: tableData.mergedInto, mergedWith: [] };
  }
  for (const b of Object.values(activeBills)) {
    if (b.mergedTables && Array.isArray(b.mergedTables) && b.mergedTables.some(m => isSameTable(m, tableData.tableNo))) {
      return { isMergedSource: true, isMergedTarget: false, mergedInto: b.tableNo, mergedWith: [] };
    }
  }
  for (const t of Object.values(tablesObj)) {
    if (t.mergedWith && Array.isArray(t.mergedWith) && t.mergedWith.some(m => isSameTable(m, tableData.tableNo))) {
      return { isMergedSource: true, isMergedTarget: false, mergedInto: t.tableNo, mergedWith: [] };
    }
  }
  
  // 2. Check if this table HAS other tables merged into it (Host)
  if (tableData.mergedWith && Array.isArray(tableData.mergedWith) && tableData.mergedWith.length > 0) {
    return { isMergedSource: false, isMergedTarget: true, mergedInto: "", mergedWith: tableData.mergedWith };
  }
  for (const b of Object.values(activeBills)) {
    if (isSameTable(b.tableNo, tableData.tableNo) && b.mergedTables && Array.isArray(b.mergedTables) && b.mergedTables.length > 0) {
      return { isMergedSource: false, isMergedTarget: true, mergedInto: "", mergedWith: b.mergedTables };
    }
  }
  
  return { isMergedSource: false, isMergedTarget: false, mergedInto: "", mergedWith: [] };
}

// 🔴 100% REAL-TIME OCCUPANCY CHECK
function isTableOccupied(tableData) {
  if (!extractTableNum(tableData.tableNo)) return false;
  if (tableData.status === "Occupied") return true;
  
  for (const b of Object.values(activeBills)) {
    if (isSameTable(b.tableNo, tableData.tableNo) && ((b.cart && b.cart.length > 0) || b.guestBillPrinted)) {
      return true;
    }
  }
  
  for (const k of Object.values(kitchenOrders)) {
    if (isSameTable(k.tableNo, tableData.tableNo) && k.status === "Cooking") {
      return true;
    }
  }
  
  return false;
}

  // 📐 36 TABLES EXACT BLUEPRINT COORDINATES
  const tableLayoutConfig = [
    // Top-Left Booths (01-03 over 04-06)
    { no: "01", type: "booth", x: 42,  y: 45 },
    { no: "02", type: "booth", x: 92,  y: 45 },
    { no: "03", type: "booth", x: 142, y: 45 },
    { no: "04", type: "booth", x: 42,  y: 145 },
    { no: "05", type: "booth", x: 92,  y: 145 },
    { no: "06", type: "booth", x: 142, y: 145 },

    // Center-Left Top Booths (17, 18 over 19, 20)
    { no: "17", type: "booth", x: 215, y: 45 },
    { no: "18", type: "booth", x: 265, y: 45 },
    { no: "19", type: "booth", x: 215, y: 145 },
    { no: "20", type: "booth", x: 265, y: 145 },

    // Bottom-Left Booths (07-09 over 10-12)
    { no: "07", type: "booth", x: 42,  y: 295 },
    { no: "08", type: "booth", x: 92,  y: 295 },
    { no: "09", type: "booth", x: 142, y: 295 },
    { no: "10", type: "booth", x: 42,  y: 395 },
    { no: "11", type: "booth", x: 92,  y: 395 },
    { no: "12", type: "booth", x: 142, y: 395 },

    // Special Tables (13, 14, 15, 16)
    { no: "13", type: "horiz-2", x: 205, y: 300 },
    { no: "15", type: "horiz-2", x: 265, y: 300 },
    { no: "14", type: "family-4", x: 205, y: 375 },
    { no: "16", type: "round-6", x: 310, y: 410 },

    // Center Dining Hall (4x3 Grid)
    // Row 1: 25, 26, 27, 28
    { no: "25", type: "cross-4", x: 405, y: 65 },
    { no: "26", type: "cross-4", x: 495, y: 65 },
    { no: "27", type: "cross-4", x: 585, y: 65 },
    { no: "28", type: "cross-4", x: 675, y: 65 },

    // Row 2: 21, 22, 23, 24
    { no: "21", type: "cross-4", x: 405, y: 185 },
    { no: "22", type: "cross-4", x: 495, y: 185 },
    { no: "23", type: "cross-4", x: 585, y: 185 },
    { no: "24", type: "cross-4", x: 675, y: 185 },

    // Row 3: 29, 30, 31, 32
    { no: "29", type: "cross-4", x: 405, y: 395 },
    { no: "30", type: "rect-4",  x: 495, y: 395 },
    { no: "31", type: "cross-4", x: 585, y: 395 },
    { no: "32", type: "cross-4", x: 675, y: 395 },

    // Far Right Terrace Column (33, 34, 35, 36)
    { no: "33", type: "cross-4", x: 805, y: 65 },
    { no: "34", type: "cross-4", x: 805, y: 185 },
    { no: "35", type: "cross-4", x: 805, y: 295 },
    { no: "36", type: "cross-4", x: 805, y: 395 }
  ];

  function generateTableSvg(tCfg, tData, occupied, matchesArea, mergeInfo) {
    const { no, type, x, y } = tCfg;
    const { isMergedSource, isMergedTarget, mergedInto, mergedWith } = mergeInfo;

    const tableBg = isMergedSource 
      ? "#8b5cf6" 
      : occupied 
        ? "#ef4444" 
        : "#ffffff";

    const tableStroke = isMergedSource 
      ? "#6d28d9" 
      : isMergedTarget 
        ? "#7c3aed" 
        : occupied 
          ? "#b91c1c" 
          : "#1e3a8a";

    const chairFill = isMergedSource 
      ? "#ddd6fe" 
      : occupied 
        ? "#fca5a5" 
        : "#e2e8f0";

    const chairStroke = isMergedSource 
      ? "#8b5cf6" 
      : occupied 
        ? "#ef4444" 
        : "#3b82f6";

    const textColor = (isMergedSource || occupied) ? "#ffffff" : "#0f172a";
    const opacityAttr = matchesArea ? "1" : "0.2";
    const clickHandler = matchesArea ? `onclick="handleTableClick('${no}')"` : '';
    const contextHandler = matchesArea ? `oncontextmenu="event.preventDefault(); editTableByNumber('${no}')"` : '';
    const pointerEventsStyle = matchesArea ? 'cursor-pointer' : 'cursor-not-allowed pointer-events-none';

    const mergeBadgeText = isMergedSource 
      ? `🔗 T-${mergedInto}` 
      : isMergedTarget 
        ? `🔗 +${mergedWith.join(',')}` 
        : "";

    let shapes = "";

    // 1. BOOTH (VERTICAL 2-SEATER)
    if (type === "booth") {
      shapes = `
        <g class="${pointerEventsStyle} transition-transform duration-100 hover:opacity-85" opacity="${opacityAttr}" ${clickHandler} ${contextHandler}>
          <path d="M ${x + 6} ${y} C ${x + 6} ${y - 12}, ${x + 26} ${y - 12}, ${x + 26} ${y} Z" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <rect x="${x}" y="${y}" width="32" height="38" rx="4" fill="${tableBg}" stroke="${tableStroke}" stroke-width="${isMergedTarget ? '2.8' : '2'}" />
          <path d="M ${x + 6} ${y + 38} C ${x + 6} ${y + 50}, ${x + 26} ${y + 50}, ${x + 26} ${y + 38} Z" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <text x="${x + 16}" y="${y + 24}" font-size="13" font-weight="900" font-family="-apple-system, sans-serif" text-anchor="middle" fill="${textColor}">${no}</text>
          ${occupied || isMergedSource ? `<circle cx="${x + 30}" cy="${y + 2}" r="5" fill="${isMergedSource ? '#8b5cf6' : '#ef4444'}" stroke="#ffffff" stroke-width="1.5"><animate attributeName="opacity" values="1;0.4;1" dur="1s" repeatCount="indefinite"/></circle>` : ''}
          ${mergeBadgeText ? `<text x="${x + 16}" y="${y - 14}" font-size="8.5" font-weight="900" font-family="-apple-system, sans-serif" text-anchor="middle" fill="#7c3aed">${mergeBadgeText}</text>` : ''}
          ${tData.assignedWaiter ? `<text x="${x + 16}" y="${y + 58}" font-size="8.5" font-weight="800" font-family="-apple-system, sans-serif" text-anchor="middle" fill="#475569">${tData.assignedWaiter.split(' ')[0]}</text>` : ''}
        </g>
      `;
    }
    // 2. HORIZONTAL 2-SEATER (TABLE 13, 15)
    else if (type === "horiz-2") {
      shapes = `
        <g class="${pointerEventsStyle} transition-transform duration-100 hover:opacity-85" opacity="${opacityAttr}" ${clickHandler} ${contextHandler}>
          <path d="M ${x} ${y + 5} C ${x - 11} ${y + 5}, ${x - 11} ${y + 23}, ${x} ${y + 23} Z" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <rect x="${x}" y="${y}" width="38" height="28" rx="4" fill="${tableBg}" stroke="${tableStroke}" stroke-width="${isMergedTarget ? '2.8' : '2'}" />
          <path d="M ${x + 38} ${y + 5} C ${x + 49} ${y + 5}, ${x + 49} ${y + 23}, ${x + 38} ${y + 23} Z" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <text x="${x + 19}" y="${y + 19}" font-size="13" font-weight="900" font-family="-apple-system, sans-serif" text-anchor="middle" fill="${textColor}">${no}</text>
          ${occupied || isMergedSource ? `<circle cx="${x + 36}" cy="${y + 2}" r="5" fill="${isMergedSource ? '#8b5cf6' : '#ef4444'}" stroke="#ffffff" stroke-width="1.5"><animate attributeName="opacity" values="1;0.4;1" dur="1s" repeatCount="indefinite"/></circle>` : ''}
          ${mergeBadgeText ? `<text x="${x + 19}" y="${y - 3}" font-size="8.5" font-weight="900" font-family="-apple-system, sans-serif" text-anchor="middle" fill="#7c3aed">${mergeBadgeText}</text>` : ''}
          ${tData.assignedWaiter ? `<text x="${x + 19}" y="${y + 39}" font-size="8.5" font-weight="800" font-family="-apple-system, sans-serif" text-anchor="middle" fill="#475569">${tData.assignedWaiter.split(' ')[0]}</text>` : ''}
        </g>
      `;
    }
    // 3. FAMILY TABLE (TABLE 14)
    else if (type === "family-4") {
      shapes = `
        <g class="${pointerEventsStyle} transition-transform duration-100 hover:opacity-85" opacity="${opacityAttr}" ${clickHandler} ${contextHandler}>
          <path d="M ${x} ${y + 10} C ${x - 12} ${y + 10}, ${x - 12} ${y + 28}, ${x} ${y + 28} Z" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <path d="M ${x} ${y + 44} C ${x - 12} ${y + 44}, ${x - 12} ${y + 62}, ${x} ${y + 62} Z" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <rect x="${x}" y="${y}" width="38" height="72" rx="4" fill="${tableBg}" stroke="${tableStroke}" stroke-width="${isMergedTarget ? '2.8' : '2'}" />
          <path d="M ${x + 38} ${y + 10} C ${x + 50} ${y + 10}, ${x + 50} ${y + 28}, ${x + 38} ${y + 28} Z" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <path d="M ${x + 38} ${y + 44} C ${x + 50} ${y + 44}, ${x + 50} ${y + 62}, ${x + 38} ${y + 62} Z" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <text x="${x + 19}" y="${y + 41}" font-size="15" font-weight="900" font-family="-apple-system, sans-serif" text-anchor="middle" fill="${textColor}">${no}</text>
          ${occupied || isMergedSource ? `<circle cx="${x + 36}" cy="${y + 2}" r="5" fill="${isMergedSource ? '#8b5cf6' : '#ef4444'}" stroke="#ffffff" stroke-width="1.5"><animate attributeName="opacity" values="1;0.4;1" dur="1s" repeatCount="indefinite"/></circle>` : ''}
          ${mergeBadgeText ? `<text x="${x + 19}" y="${y - 3}" font-size="8.5" font-weight="900" font-family="-apple-system, sans-serif" text-anchor="middle" fill="#7c3aed">${mergeBadgeText}</text>` : ''}
          ${tData.assignedWaiter ? `<text x="${x + 19}" y="${y + 83}" font-size="8.5" font-weight="800" font-family="-apple-system, sans-serif" text-anchor="middle" fill="#475569">${tData.assignedWaiter.split(' ')[0]}</text>` : ''}
        </g>
      `;
    }
    // 4. ROUND 6-SEATER TABLE (TABLE 16)
    else if (type === "round-6") {
      const cx = x;
      const cy = y;
      shapes = `
        <g class="${pointerEventsStyle} transition-transform duration-100 hover:opacity-85" opacity="${opacityAttr}" ${clickHandler} ${contextHandler}>
          <circle cx="${cx}" cy="${cy - 28}" r="6.5" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <circle cx="${cx + 25}" cy="${cy - 14}" r="6.5" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <circle cx="${cx + 25}" cy="${cy + 14}" r="6.5" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <circle cx="${cx}" cy="${cy + 28}" r="6.5" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <circle cx="${cx - 25}" cy="${cy + 14}" r="6.5" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <circle cx="${cx - 25}" cy="${cy - 14}" r="6.5" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <circle cx="${cx}" cy="${cy}" r="21" fill="${tableBg}" stroke="${tableStroke}" stroke-width="${isMergedTarget ? '2.8' : '2'}" />
          <text x="${cx}" y="${cy + 5}" font-size="14" font-weight="900" font-family="-apple-system, sans-serif" text-anchor="middle" fill="${textColor}">${no}</text>
          ${occupied || isMergedSource ? `<circle cx="${cx + 17}" cy="${cy - 16}" r="5" fill="${isMergedSource ? '#8b5cf6' : '#ef4444'}" stroke="#ffffff" stroke-width="1.5"><animate attributeName="opacity" values="1;0.4;1" dur="1s" repeatCount="indefinite"/></circle>` : ''}
          ${mergeBadgeText ? `<text x="${cx}" y="${cy - 36}" font-size="8.5" font-weight="900" font-family="-apple-system, sans-serif" text-anchor="middle" fill="#7c3aed">${mergeBadgeText}</text>` : ''}
          ${tData.assignedWaiter ? `<text x="${cx}" y="${cy + 43}" font-size="8.5" font-weight="800" font-family="-apple-system, sans-serif" text-anchor="middle" fill="#475569">${tData.assignedWaiter.split(' ')[0]}</text>` : ''}
        </g>
      `;
    }
    // 5. VERTICAL RECTANGLE CROSS 4-SEATER (TABLE 30)
    else if (type === "rect-4") {
      shapes = `
        <g class="${pointerEventsStyle} transition-transform duration-100 hover:opacity-85" opacity="${opacityAttr}" ${clickHandler} ${contextHandler}>
          <path d="M ${x + 6} ${y} C ${x + 6} ${y - 12}, ${x + 24} ${y - 12}, ${x + 24} ${y} Z" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <path d="M ${x + 6} ${y + 44} C ${x + 6} ${y + 56}, ${x + 24} ${y + 56}, ${x + 24} ${y + 44} Z" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <path d="M ${x} ${y + 13} C ${x - 12} ${y + 13}, ${x - 12} ${y + 31}, ${x} ${y + 31} Z" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <path d="M ${x + 30} ${y + 13} C ${x + 42} ${y + 13}, ${x + 42} ${y + 31}, ${x + 30} ${y + 31} Z" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <rect x="${x}" y="${y}" width="30" height="44" rx="4" fill="${tableBg}" stroke="${tableStroke}" stroke-width="${isMergedTarget ? '2.8' : '2'}" />
          <text x="${x + 15}" y="${y + 27}" font-size="13" font-weight="900" font-family="-apple-system, sans-serif" text-anchor="middle" fill="${textColor}">${no}</text>
          ${occupied || isMergedSource ? `<circle cx="${x + 28}" cy="${y + 2}" r="5" fill="${isMergedSource ? '#8b5cf6' : '#ef4444'}" stroke="#ffffff" stroke-width="1.5"><animate attributeName="opacity" values="1;0.4;1" dur="1s" repeatCount="indefinite"/></circle>` : ''}
          ${mergeBadgeText ? `<text x="${x + 15}" y="${y - 14}" font-size="8.5" font-weight="900" font-family="-apple-system, sans-serif" text-anchor="middle" fill="#7c3aed">${mergeBadgeText}</text>` : ''}
          ${tData.assignedWaiter ? `<text x="${x + 15}" y="${y + 67}" font-size="8.5" font-weight="800" font-family="-apple-system, sans-serif" text-anchor="middle" fill="#475569">${tData.assignedWaiter.split(' ')[0]}</text>` : ''}
        </g>
      `;
    }
    // 6. SQUARE CROSS 4-SEATER
    else {
      shapes = `
        <g class="${pointerEventsStyle} transition-transform duration-100 hover:opacity-85" opacity="${opacityAttr}" ${clickHandler} ${contextHandler}>
          <path d="M ${x + 8} ${y} C ${x + 8} ${y - 12}, ${x + 28} ${y - 12}, ${x + 28} ${y} Z" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <path d="M ${x + 8} ${y + 36} C ${x + 8} ${y + 48}, ${x + 28} ${y + 48}, ${x + 28} ${y + 36} Z" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <path d="M ${x} ${y + 8} C ${x - 12} ${y + 8}, ${x - 12} ${y + 28}, ${x} ${y + 28} Z" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <path d="M ${x + 36} ${y + 8} C ${x + 48} ${y + 8}, ${x + 48} ${y + 28}, ${x + 36} ${y + 28} Z" fill="${chairFill}" stroke="${chairStroke}" stroke-width="1.8" />
          <rect x="${x}" y="${y}" width="36" height="36" rx="4" fill="${tableBg}" stroke="${tableStroke}" stroke-width="${isMergedTarget ? '2.8' : '2'}" />
          <text x="${x + 18}" y="${y + 23}" font-size="13" font-weight="900" font-family="-apple-system, sans-serif" text-anchor="middle" fill="${textColor}">${no}</text>
          ${occupied || isMergedSource ? `<circle cx="${x + 34}" cy="${y + 2}" r="5" fill="${isMergedSource ? '#8b5cf6' : '#ef4444'}" stroke="#ffffff" stroke-width="1.5"><animate attributeName="opacity" values="1;0.4;1" dur="1s" repeatCount="indefinite"/></circle>` : ''}
          ${mergeBadgeText ? `<text x="${x + 18}" y="${y - 14}" font-size="8.5" font-weight="900" font-family="-apple-system, sans-serif" text-anchor="middle" fill="#7c3aed">${mergeBadgeText}</text>` : ''}
          ${tData.assignedWaiter ? `<text x="${x + 18}" y="${y + 57}" font-size="8.5" font-weight="800" font-family="-apple-system, sans-serif" text-anchor="middle" fill="#475569">${tData.assignedWaiter.split(' ')[0]}</text>` : ''}
        </g>
      `;
    }

    return shapes;
  }

  const blueprintKeysSet = new Set(tableLayoutConfig.map(c => extractTableNum(c.no)));
const extraCustomTables = Object.entries(tablesObj).filter(([, t]) => !blueprintKeysSet.has(extractTableNum(t.tableNo)));

const renderCustomTableCardHtml = (id, tObj) => {
  const tData = { id, ...tObj };
  const occupied = isTableOccupied(tData);
  const mergeInfo = getTableMergeInfo(tData);
  const safeNo = escapeHTML(tData.tableNo);
  const safeJsNo = String(tData.tableNo || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const cardStyle = mergeInfo.isMergedSource ?
    "bg-purple-600 text-white border-purple-800" :
    occupied ?
    "bg-red-500 text-white border-red-700" :
    "bg-white text-slate-900 border-blue-900/30 hover:border-blue-600";
  return `
      <div onclick="handleTableClick('${safeJsNo}')" oncontextmenu="event.preventDefault(); editTableByNumber('${safeJsNo}')" class="p-3.5 rounded-2xl border-2 shadow-sm cursor-pointer transition active:scale-95 flex flex-col justify-between min-h-[105px] ${cardStyle}">
        <div class="flex justify-between items-start gap-1">
          <span class="font-black text-base leading-tight">${safeNo}</span>
          <span class="text-[9px] px-1.5 py-0.5 rounded font-black uppercase ${mergeInfo.isMergedSource || occupied ? 'bg-black/25 text-white' : 'bg-slate-100 text-slate-600'}">${escapeHTML(tData.area || 'Main')}</span>
        </div>
        <div class="text-[10px] font-bold opacity-90 mt-1 space-y-0.5">
          <div><i class="fa-solid fa-users mr-1"></i> ${tData.capacity || 4} Seats</div>
          ${tData.assignedWaiter ? `<div><i class="fa-solid fa-user-tie mr-1"></i> ${escapeHTML(tData.assignedWaiter)}</div>` : ''}
          ${mergeInfo.isMergedSource ? `<div class="font-black">🔗 Merged -> ${escapeHTML(mergeInfo.mergedInto)}</div>` : ''}
          ${mergeInfo.isMergedTarget ? `<div class="font-black text-purple-700 bg-purple-100 px-1.5 rounded w-fit">🔗 +${escapeHTML(mergeInfo.mergedWith.join(', '))}</div>` : ''}
        </div>
        ${currentFloorPlanMode === 'edit' && id ? `
          <div class="flex justify-end gap-1 mt-2 pt-1.5 border-t border-black/10">
            <button type="button" onclick="event.stopPropagation(); deleteTable('${id}')" class="px-2 py-0.5 rounded bg-red-600 hover:bg-red-700 text-white text-[10px] font-bold"><i class="fa-solid fa-trash"></i></button>
          </div>
        ` : ''}
      </div>
    `;
};

let mainContentHtml = "";
let totalCountLabel = "Total: 36 Tables";

if (floorPlanViewMode === "custom") {
  const customList = Object.entries(tablesObj).filter(([, t]) =>
    currentAreaFilter === "ALL" || (t.area || "Main Dining") === currentAreaFilter
  );
  totalCountLabel = `Total: ${customList.length} Custom Tables`;
  if (customList.length === 0) {
    mainContentHtml = `
        <div class="py-16 text-center space-y-2 bg-white rounded-2xl border border-dashed border-slate-300">
          <p class="text-slate-500 font-bold text-sm">Custom Tables කිසිවක් තවම සාදා නොමැත.</p>
          <p class="text-slate-400 text-xs">ඉහළ "+ Add / Edit Table" බටනයෙන් ඔබේ Restaurant එකේ මේස එකතු කරන්න (නැතිනම් 36-Blueprint වෙත මාරු වන්න).</p>
        </div>
      `;
  } else {
    mainContentHtml = `<div class="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">${customList.map(([id, t]) => renderCustomTableCardHtml(id, t)).join("")}</div>`;
  }
} else {
  // 📐 EXACT 36-TABLE ARCHITECTURAL BLUEPRINT (100% UNCHANGED)
  let allSvgElements = "";
  tableLayoutConfig.forEach(cfg => {
    const tData = getTableData(cfg.no);
    const occupied = isTableOccupied(tData);
    const mergeInfo = getTableMergeInfo(tData);
    const matchesArea = (currentAreaFilter === "ALL" || (tData.area && tData.area === currentAreaFilter));
    allSvgElements += generateTableSvg(cfg, tData, occupied, matchesArea, mergeInfo);
  });
  
  const filteredExtraCustom = extraCustomTables.filter(([, t]) =>
    currentAreaFilter === "ALL" || (t.area || "Main Dining") === currentAreaFilter
  );
  const extraStripHtml = filteredExtraCustom.length > 0 ? `
      <div class="mt-4 pt-3 border-t border-slate-200">
        <span class="text-[11px] font-black text-slate-600 uppercase tracking-wider block mb-2">
          <i class="fa-solid fa-plus-circle text-blue-600 mr-1"></i> Extra Custom Tables (${filteredExtraCustom.length})
        </span>
        <div class="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
          ${filteredExtraCustom.map(([id, t]) => renderCustomTableCardHtml(id, t)).join("")}
        </div>
      </div>
    ` : "";
  
  totalCountLabel = `Total: ${36 + extraCustomTables.length} Tables`;
  mainContentHtml = `
      <div class="w-full flex items-center justify-center overflow-hidden">
        <svg viewBox="0 0 940 480" class="w-full h-auto max-h-[72vh] select-none">
          ${allSvgElements}
        </svg>
      </div>
      ${extraStripHtml}
    `;
}

const floorPlanWrapper = document.createElement("div");
floorPlanWrapper.className = "w-full bg-slate-50 border-2 border-slate-300 rounded-3xl p-4 sm:p-6 shadow-inner flex flex-col justify-between";

floorPlanWrapper.innerHTML = `
    <!-- EDIT MODE ACTIVE ALERT BANNER -->
    <div id="fpModeBanner" class="${currentFloorPlanMode === 'edit' ? '' : 'hidden'} mb-3 p-2 bg-amber-500 text-white rounded-xl text-center font-bold text-xs shadow-xs flex items-center justify-center gap-2 animate-pulse">
      <i class="fa-solid fa-pen-to-square"></i>
      <span>Edit Mode Active: වෙනස් කිරීමට අවශ්‍ය මේසය මත Touch / Click කරන්න.</span>
      <button type="button" onclick="setFloorPlanMode('order')" class="ml-2 px-2 py-0.5 bg-black/30 hover:bg-black/50 text-white rounded-md text-[10px]">Close Edit</button>
    </div>

    ${mainContentHtml}

    <!-- BOTTOM CONTROLS & MODE TOGGLE -->
    <div class="mt-4 pt-3 border-t border-slate-300 flex flex-wrap items-center justify-between text-xs font-bold text-slate-500 gap-3">
      
      <!-- OCCUPANCY & MERGE LEGEND -->
      <div class="flex items-center gap-4 flex-wrap">
        <div class="flex items-center gap-1.5">
          <span class="w-3.5 h-3.5 bg-white border-2 border-blue-900 rounded-sm"></span>
          <span>Available (හිස් මේස)</span>
        </div>
        <div class="flex items-center gap-1.5">
          <span class="w-3.5 h-3.5 bg-red-500 border-2 border-red-700 rounded-sm animate-pulse"></span>
          <span class="text-red-700 font-black">Occupied (කෑම ඇණවුම් සහිත)</span>
        </div>
        <div class="flex items-center gap-1.5">
          <span class="w-3.5 h-3.5 bg-purple-600 border-2 border-purple-800 rounded-sm animate-pulse"></span>
          <span class="text-purple-700 font-black">Merged (🔗 එකතු කළ මේස)</span>
        </div>
      </div>

      <!-- TOUCH POS MODE & LAYOUT SWITCHER -->
      <div class="flex flex-wrap items-center gap-2">
        <div class="flex bg-slate-200 p-1 rounded-2xl text-[11px] font-bold">
          <button type="button" onclick="setFloorPlanViewMode('blueprint')" class="px-2.5 py-1 rounded-xl transition ${floorPlanViewMode === 'blueprint' ? 'bg-indigo-600 text-white shadow-xs font-black' : 'text-slate-600 hover:text-slate-900'} cursor-pointer">
            📐 36-Blueprint
          </button>
          <button type="button" onclick="setFloorPlanViewMode('custom')" class="px-2.5 py-1 rounded-xl transition ${floorPlanViewMode === 'custom' ? 'bg-indigo-600 text-white shadow-xs font-black' : 'text-slate-600 hover:text-slate-900'} cursor-pointer">
            🪑 Custom Layout
          </button>
        </div>

        <div class="flex bg-slate-200 p-1 rounded-2xl text-[11px] font-bold">
          <button type="button" onclick="setFloorPlanMode('order')" id="fpModeOrderBtn" class="px-3 py-1 rounded-xl transition ${currentFloorPlanMode === 'order' ? 'bg-blue-600 text-white shadow-xs font-black' : 'text-slate-600 hover:text-slate-900'} cursor-pointer">
            🍽️ Order Mode
          </button>
          <button type="button" onclick="setFloorPlanMode('edit')" id="fpModeEditBtn" class="px-3 py-1 rounded-xl transition ${currentFloorPlanMode === 'edit' ? 'bg-amber-500 text-white shadow-xs font-black' : 'text-slate-600 hover:text-slate-900'} cursor-pointer">
            ⚙️ Edit Mode
          </button>
        </div>

        <button type="button" onclick="openMergeTableModal()" class="px-3.5 py-1.5 bg-purple-50 hover:bg-purple-100 border border-purple-300 text-purple-700 rounded-xl transition shadow-xs cursor-pointer font-bold text-xs">
          <i class="fa-solid fa-object-group text-purple-600 mr-1"></i> Merge / Move
        </button>
        <span class="font-bold text-slate-600 hidden sm:inline">${totalCountLabel}</span>
      </div>

    </div>
  `;

container.appendChild(floorPlanWrapper);
}

// 🔄 AUTO-REFRESH FLOOR PLAN ON SIDEBAR NAVIGATION
if (typeof document !== "undefined") {
  document.getElementById("nav-tables")?.addEventListener("click", () => {
    setTimeout(renderTablesFloorGrid, 60);
  });
}

// ==========================================================================
// 4. INSTANT TABLE-TO-POS LINK & ACTIONS ENGINE
// ==========================================================================

export function linkTableToPos(tableNo) {
  if (window.setTableOrderMode) {
    window.setTableOrderMode(true);
  }

  if (!erpState.activeBills) erpState.activeBills = {};
  const targetNum = extractTableNum(tableNo);
  
  let actualTableNo = tableNo;
  const matchedTbl = Object.values(erpState.tables || {}).find(t => extractTableNum(t.tableNo) === targetNum);
  if (matchedTbl && matchedTbl.status === "Merged" && matchedTbl.mergedInto) {
    actualTableNo = matchedTbl.mergedInto;
    showLiveToast("🔗 Merged Table", `Table ${tableNo} එක Table ${actualTableNo} සමඟ Merge කර ඇත.`, "info", "fa-object-group");
  } else {
    const parentBill = Object.values(erpState.activeBills).find(b => 
      b.mergedTables && Array.isArray(b.mergedTables) && b.mergedTables.some(m => extractTableNum(m) === targetNum)
    );
    if (parentBill && parentBill.tableNo) {
      actualTableNo = parentBill.tableNo;
      showLiveToast("🔗 Merged Table", `Table ${tableNo} එක Table ${actualTableNo} සමඟ Merge කර ඇත.`, "info", "fa-object-group");
    }
  }

  const finalTargetNum = extractTableNum(actualTableNo);
  
  const matchingBillKeys = Object.keys(erpState.activeBills).filter(k => {
  const bNo = extractTableNum(erpState.activeBills[k].tableNo);
  return bNo === finalTargetNum;
});
let matchedBillKey = matchingBillKeys[0];
if (matchingBillKeys.length > 1) {
  showLiveToast("✂️ Split Bills Active", `Table ${actualTableNo} සඳහා බිල් ${matchingBillKeys.length} ක් ඇත. ඉහළ Bill Tabs වලින් අවශ්‍ය බිල තෝරන්න.`, "info", "fa-scissors");
}
  
  if (!matchedBillKey) {
    matchedBillKey = "bill_" + Date.now();
    const newBillPayload = {
      name: `Table ${actualTableNo}`,
      orderType: "Dine-in",
      tableNo: actualTableNo,
      waiterName: "",
      cart: [],
      discountType: "fixed",
      discountVal: 0,
      loyaltyPointsRedeemed: 0,
      selectedPayMethod: "cash",
      guestBillPrinted: false,
      pendingInvoiceNumber: "",
      updatedAt: new Date().toISOString()
    };

    const tObj = Object.values(erpState.tables || {}).find(t => {
      const tNo = extractTableNum(t.tableNo);
      return tNo === finalTargetNum;
    });

    if (tObj && tObj.assignedWaiter) {
      newBillPayload.waiterName = tObj.assignedWaiter;
    }

    const isDesktopPC = !!(window.electronAPI && window.electronAPI.printSilent);
    if (!isDesktopPC) {
      newBillPayload._isLocalDraft = true;
    }

    erpState.activeBills[matchedBillKey] = newBillPayload;

    if (isDesktopPC && window.isRealCloudReady && window.isRealCloudReady() && dbRef && setFn && currentTenant) {
      setFn(dbRef(`tenants/${currentTenant}/activeBills/${matchedBillKey}`), newBillPayload).catch(() => {});
    }
  }

  const matchedTableEntry = Object.entries(erpState.tables || {}).find(([id, t]) => {
    const tNo = extractTableNum(t.tableNo);
    return tNo === finalTargetNum;
  });

  const isDesktopPCNow = !!(window.electronAPI && window.electronAPI.printSilent);
  if (isDesktopPCNow && matchedTableEntry && matchedTableEntry[1].status !== "Occupied") {
    matchedTableEntry[1].status = "Occupied";
    if (window.isRealCloudReady && window.isRealCloudReady() && dbRef && updateFn && currentTenant) {
      updateFn(dbRef(`tenants/${currentTenant}/tables/${matchedTableEntry[0]}`), { status: "Occupied" }).catch(() => {});
    }
  }

  if (setActiveBillId) setActiveBillId(matchedBillKey);
  if (switchViewFn) switchViewFn("pos");
  if (renderBillTabsFn) renderBillTabsFn();
  if (syncActiveBillFn) syncActiveBillFn();
}

export async function deleteTable(id) {
  const tObj = erpState.tables?.[id];
  if (tObj) {
    const hasOpenBill = Object.values(erpState.activeBills || {}).some(
      b => isSameTable(b.tableNo, tObj.tableNo) && ((b.cart && b.cart.length > 0) || b.guestBillPrinted)
    );
    if (hasOpenBill) {
      showLiveToast("🚫 මැකිය නොහැක", `Table ${tObj.tableNo} හි දැනටමත් සක්‍රීය බිලක් ඇත. මුලින් එය Settle කරන්න.`, "warning", "fa-lock");
      return;
    }
  }
  if (confirm("මෙම Table එක මකා දැමීමට අවශ්‍යද?")) {
    if (erpState.tables) delete erpState.tables[id];
    renderTablesFloorGrid();

    if (dbRef && removeFn && currentTenant && navigator.onLine) {
      try {
        await removeFn(dbRef(`tenants/${currentTenant}/tables/${id}`));
      } catch (e) {}
    }
    showLiveToast("🗑️ Table Removed", "මේසය සාර්ථකව මකා දමන ලදී.", "warning", "fa-trash");
  }
}

// ==========================================================================
// 5. MERGE, UNMERGE & MOVE TABLES ENGINE (CHAINED MERGE + DISCOUNT SAFE)
// ==========================================================================

function getAllAvailableTableLabelsForSelect() {
  const seenKeys = new Set();
  const list = [];

  if (floorPlanViewMode === "blueprint") {
    for (let i = 1; i <= 36; i++) {
      const num = i < 10 ? `0${i}` : `${i}`;
      seenKeys.add(extractTableNum(num));
      list.push(num);
    }
  }

  Object.values(erpState.tables || {}).forEach(t => {
    if (!t || !t.tableNo) return;
    const k = extractTableNum(t.tableNo);
    if (k && !seenKeys.has(k)) {
      seenKeys.add(k);
      list.push(String(t.tableNo).trim());
    }
  });

  return list;
}

export function renderActiveMergedTablesListUI() {
  const container = document.getElementById("mergedTablesActiveList");
  if (!container) return;

  const mergedEntries = Object.entries(erpState.tables || {}).filter(
    ([, t]) => t && t.status === "Merged" && t.mergedInto
  );

  if (mergedEntries.length === 0) {
    container.classList.add("hidden");
    container.innerHTML = "";
    return;
  }

  container.classList.remove("hidden");
  container.innerHTML = `
    <span class="text-[10px] font-black text-purple-900 uppercase block">Currently Merged Tables (වෙන් කිරීමට Unmerge ඔබන්න):</span>
    <div class="max-h-28 overflow-y-auto space-y-1">
      ${mergedEntries.map(([, t]) => {
        const safeNo = escapeHTML(t.tableNo);
        const safeHost = escapeHTML(t.mergedInto);
        const jsNo = String(t.tableNo || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
        return `
          <div class="flex justify-between items-center p-1.5 px-2.5 bg-purple-50 border border-purple-200 rounded-xl text-[11px]">
            <span><b>Table ${safeNo}</b> &rarr; Merged into <b>Table ${safeHost}</b></span>
            <button type="button" onclick="unmergeSingleTable('${jsNo}')" class="bg-white hover:bg-red-50 text-red-600 border border-red-200 px-2 py-0.5 rounded-lg text-[10px] font-black cursor-pointer">
              Unmerge
            </button>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

export async function unmergeSingleTable(srcTableNo) {
  const srcEntry = Object.entries(erpState.tables || {}).find(([, t]) => isSameTable(t.tableNo, srcTableNo));
  if (!srcEntry) return;
  const hostNo = srcEntry[1].mergedInto;

  // Release source table
  srcEntry[1].status = "Available";
  delete srcEntry[1].mergedInto;

  // Update host table & host bill's mergedTables list
  const hostBillEntry = Object.entries(erpState.activeBills || {}).find(([, b]) => isSameTable(b.tableNo, hostNo));
  if (hostBillEntry) {
    const [, hBill] = hostBillEntry;
    if (Array.isArray(hBill.mergedTables)) {
      hBill.mergedTables = hBill.mergedTables.filter(m => !isSameTable(m, srcTableNo));
      hBill.name = hBill.mergedTables.length > 0
        ? `Table ${hBill.tableNo} (+${hBill.mergedTables.join(', +')})`
        : `Table ${hBill.tableNo}`;
      if (navigator.onLine && dbRef && updateFn && currentTenant) {
        updateFn(dbRef(`tenants/${currentTenant}/activeBills/${hostBillEntry[0]}`), {
          mergedTables: hBill.mergedTables.length > 0 ? hBill.mergedTables : null,
          name: hBill.name
        }).catch(() => {});
      }
    }
  }

  const hostTblEntry = Object.entries(erpState.tables || {}).find(([, t]) => isSameTable(t.tableNo, hostNo));
  if (hostTblEntry && Array.isArray(hostTblEntry[1].mergedWith)) {
    hostTblEntry[1].mergedWith = hostTblEntry[1].mergedWith.filter(m => !isSameTable(m, srcTableNo));
    if (navigator.onLine && dbRef && updateFn && currentTenant) {
      updateFn(dbRef(`tenants/${currentTenant}/tables/${hostTblEntry[0]}`), {
        mergedWith: hostTblEntry[1].mergedWith.length > 0 ? hostTblEntry[1].mergedWith : null
      }).catch(() => {});
    }
  }

  if (navigator.onLine && dbRef && updateFn && currentTenant) {
    updateFn(dbRef(`tenants/${currentTenant}/tables/${srcEntry[0]}`), {
      status: "Available",
      mergedInto: null
    }).catch(() => {});
  }

  renderActiveMergedTablesListUI();
  openMergeTableModal();
  renderTablesFloorGrid();
  if (renderBillTabsFn) renderBillTabsFn();
  showLiveToast("🔓 Table Unmerged", `Table ${srcTableNo} නැවත Available කරන ලදී.`, "info", "fa-link-slash");
}

export function openMergeTableModal() {
  const srcSel = document.getElementById("mergeSourceTableSelect");
  const tgtSel = document.getElementById("mergeTargetTableSelect");
  if (!srcSel || !tgtSel) return;
  
  srcSel.innerHTML = `<option value="">-- Source Table (අස්කරන මේසය) --</option>`;
  tgtSel.innerHTML = `<option value="">-- Target Table (එකතු වන මේසය) --</option>`;
  
  const allTablesList = getAllAvailableTableLabelsForSelect();
  
  allTablesList.forEach(tNo => {
    const tData = Object.values(erpState.tables || {}).find(t => isSameTable(t.tableNo, tNo)) || { tableNo: tNo };
    const bill = Object.values(erpState.activeBills || {}).find(b => isSameTable(b.tableNo, tNo));
    const hasOrder = bill && bill.cart && bill.cart.length > 0;
    const isMerged = tData.status === "Merged" && tData.mergedInto;
    
    let label = `Table ${escapeHTML(tNo)}`;
    if (isMerged) {
      label += ` (🔗 Merged into T-${escapeHTML(tData.mergedInto)})`;
    } else if (tData.mergedWith && Array.isArray(tData.mergedWith) && tData.mergedWith.length > 0) {
      label += ` (🔗 Host: +${escapeHTML(tData.mergedWith.join(', +'))})`;
    } else if (bill?.guestBillPrinted) {
      label += ` (🔒 Guest Bill Printed)`;
    } else if (hasOrder) {
      label += ` (Active Orders)`;
    }
    
    srcSel.innerHTML += `<option value="${escapeHTML(tNo)}">${label}</option>`;
    tgtSel.innerHTML += `<option value="${escapeHTML(tNo)}">${label}</option>`;
  });

  renderActiveMergedTablesListUI();
  document.getElementById("mergeTableModal")?.classList.remove("hidden");
}

export function closeMergeTableModal() {
  document.getElementById("mergeTableModal")?.classList.add("hidden");
}

// 🔄 MOVE ORDER FROM ONE TABLE TO AN EMPTY TABLE (FREES SOURCE TABLE AS AVAILABLE)
export async function handleMoveTableOnly() {
  const srcTableNo = document.getElementById("mergeSourceTableSelect")?.value;
  const tgtTableNo = document.getElementById("mergeTargetTableSelect")?.value;

  if (!srcTableNo || !tgtTableNo) {
    showLiveToast("⚠️ අඩුපාඩුවක්", "කරුණාකර මේස දෙකම තෝරන්න.", "warning", "fa-arrows-left-right");
    return;
  }
  if (isSameTable(srcTableNo, tgtTableNo)) {
    showLiveToast("⚠️ නොගැලපීමක්", "වෙනස් මේස දෙකක් තෝරන්න.", "warning", "fa-triangle-exclamation");
    return;
  }

  const activeBills = erpState.activeBills || {};
  const srcBillKey = Object.keys(activeBills).find(k => isSameTable(activeBills[k].tableNo, srcTableNo));
  const tgtBillKey = Object.keys(activeBills).find(k => isSameTable(activeBills[k].tableNo, tgtTableNo));

  if (!srcBillKey || !activeBills[srcBillKey]?.cart?.length) {
    showLiveToast("⚠️ ඇණවුම් නැත", `Table ${srcTableNo} හි මාරු කිරීමට කෑම ඇණවුම් නොමැත.`, "warning", "fa-circle-exclamation");
    return;
  }
  if (activeBills[srcBillKey]?.guestBillPrinted) {
    showLiveToast("🔒 මාරු කළ නොහැක", `Table ${srcTableNo} හි Guest Bill එක Print කර ඇත.`, "warning", "fa-lock");
    return;
  }
  if (tgtBillKey && ((activeBills[tgtBillKey].cart && activeBills[tgtBillKey].cart.length > 0) || activeBills[tgtBillKey].guestBillPrinted)) {
    showLiveToast("⚠️ Target මේසය හිස් නැත", `Table ${tgtTableNo} හි දැනටමත් ඇණවුම් ඇත. එවැනි විට "Merge Tables Now" භාවිත කරන්න.`, "warning", "fa-object-group");
    return;
  }

  const srcBill = activeBills[srcBillKey];
  srcBill.tableNo = tgtTableNo;
  srcBill.name = Array.isArray(srcBill.mergedTables) && srcBill.mergedTables.length > 0
    ? `Table ${tgtTableNo} (+${srcBill.mergedTables.join(', +')})`
    : `Table ${tgtTableNo}`;
  srcBill.updatedAt = new Date().toISOString();

  // Update source & target tables status
  const srcTblEntry = Object.entries(erpState.tables || {}).find(([, t]) => isSameTable(t.tableNo, srcTableNo));
  let tgtTblEntry = Object.entries(erpState.tables || {}).find(([, t]) => isSameTable(t.tableNo, tgtTableNo));

  if (srcTblEntry) {
    srcTblEntry[1].status = "Available";
    delete srcTblEntry[1].mergedWith;
  }
  if (tgtTblEntry) {
    tgtTblEntry[1].status = "Occupied";
    if (Array.isArray(srcBill.mergedTables) && srcBill.mergedTables.length > 0) {
      tgtTblEntry[1].mergedWith = srcBill.mergedTables;
    }
  } else {
    const newTgtId = "tbl_" + Date.now();
    erpState.tables[newTgtId] = { tableNo: tgtTableNo, status: "Occupied" };
    tgtTblEntry = [newTgtId, erpState.tables[newTgtId]];
  }

  // Update KDS cooking orders to reflect new tableNo
  Object.entries(erpState.kitchenOrders || {}).forEach(([kId, ko]) => {
    if (ko.status === "Cooking" && isSameTable(ko.tableNo, srcTableNo)) {
      ko.tableNo = tgtTableNo;
      if (navigator.onLine && dbRef && updateFn && currentTenant) {
        updateFn(dbRef(`tenants/${currentTenant}/kitchenOrders/${kId}`), { tableNo: tgtTableNo }).catch(() => {});
      }
    }
  });

  if (navigator.onLine && dbRef && updateFn && currentTenant) {
    updateFn(dbRef(`tenants/${currentTenant}/activeBills/${srcBillKey}`), {
      tableNo: tgtTableNo,
      name: srcBill.name,
      updatedAt: srcBill.updatedAt
    }).catch(() => {});
    if (srcTblEntry) {
      updateFn(dbRef(`tenants/${currentTenant}/tables/${srcTblEntry[0]}`), { status: "Available", mergedWith: null }).catch(() => {});
    }
    if (tgtTblEntry) {
      updateFn(dbRef(`tenants/${currentTenant}/tables/${tgtTblEntry[0]}`), {
        status: "Occupied",
        mergedWith: (Array.isArray(srcBill.mergedTables) && srcBill.mergedTables.length > 0) ? srcBill.mergedTables : null
      }).catch(() => {});
    }
  }

  closeMergeTableModal();
  renderTablesFloorGrid();
  if (setActiveBillId) setActiveBillId(srcBillKey);
  if (switchViewFn) switchViewFn("pos");
  if (renderBillTabsFn) renderBillTabsFn();
  if (syncActiveBillFn) syncActiveBillFn();
  showLiveToast("🔄 Table Moved", `Table ${srcTableNo} හි ඇණවුම Table ${tgtTableNo} වෙත මාරු කරන ලදී.`, "success", "fa-arrows-left-right");
}

export async function handleMergeTables(e) {
  if (e) e.preventDefault();
  const srcTableNo = document.getElementById("mergeSourceTableSelect")?.value;
  const tgtTableNo = document.getElementById("mergeTargetTableSelect")?.value;
  
  if (!srcTableNo || !tgtTableNo) {
    showLiveToast("⚠️ අඩුපාඩුවක්", "කරුණාකර මේස දෙකම තෝරන්න.", "warning", "fa-object-group");
    return;
  }
  
  if (isSameTable(srcTableNo, tgtTableNo)) {
    showLiveToast("⚠️ නොගැලපීමක්", "එකම මේසය තෝරාගත නොහැක. වෙනස් මේස දෙකක් තෝරන්න.", "warning", "fa-triangle-exclamation");
    return;
  }
  
  const activeBills = erpState.activeBills || {};
  const srcTblCheck = Object.values(erpState.tables || {}).find(t => isSameTable(t.tableNo, srcTableNo));
  const tgtTblCheck = Object.values(erpState.tables || {}).find(t => isSameTable(t.tableNo, tgtTableNo));

  if (srcTblCheck?.status === "Merged" && srcTblCheck?.mergedInto) {
    showLiveToast("⚠️ දැනටමත් Merge කර ඇත", `Table ${srcTableNo} දැනටමත් Table ${srcTblCheck.mergedInto} ට Merge කර ඇත. කරුණාකර Table ${srcTblCheck.mergedInto} තෝරන්න.`, "warning", "fa-link");
    return;
  }
  if (tgtTblCheck?.status === "Merged" && tgtTblCheck?.mergedInto) {
    showLiveToast("⚠️ Target මේසය Merge වී ඇත", `Table ${tgtTableNo} දැනටමත් Table ${tgtTblCheck.mergedInto} ට Merge කර ඇත. කරුණාකර Host මේසය (${tgtTblCheck.mergedInto}) තෝරන්න.`, "warning", "fa-link");
    return;
  }

  const srcBillKey = Object.keys(activeBills).find(k => isSameTable(activeBills[k].tableNo, srcTableNo));
  let tgtBillKey = Object.keys(activeBills).find(k => isSameTable(activeBills[k].tableNo, tgtTableNo));

  if (srcBillKey && activeBills[srcBillKey]?.guestBillPrinted) {
    showLiveToast("🔒 Merge කළ නොහැක", `Table ${srcTableNo} හි Guest Bill එක දැනටමත් Print කර ඇත. මුලින් එය Settle කරන්න.`, "warning", "fa-lock");
    return;
  }
  if (tgtBillKey && activeBills[tgtBillKey]?.guestBillPrinted) {
    showLiveToast("🔒 Merge කළ නොහැක", `Table ${tgtTableNo} හි Guest Bill එක දැනටමත් Print කර ඇත. මුලින් එය Settle කරන්න.`, "warning", "fa-lock");
    return;
  }
  
  const srcBillObj = srcBillKey ? activeBills[srcBillKey] : null;
  const srcCart = (srcBillObj && srcBillObj.cart) ? [...srcBillObj.cart] : [];
  
  if (srcCart.length === 0) {
    showLiveToast("⚠️ ඇණවුම් නැත", `Table ${srcTableNo} හි එකතු කිරීමට කෑම ඇණවුම් කිසිවක් නොමැත.`, "warning", "fa-circle-exclamation");
    return;
  }
  
  try {
    if (!tgtBillKey) {
      tgtBillKey = "bill_" + Date.now();
      const newTgtPayload = {
        name: `Table ${tgtTableNo}`,
        orderType: "Dine-in",
        tableNo: tgtTableNo,
        waiterName: srcBillObj?.waiterName || "",
        customerId: srcBillObj?.customerId || "",
        customerName: srcBillObj?.customerName || "",
        customerPhone: srcBillObj?.customerPhone || "",
        loyaltyPointsRedeemed: srcBillObj?.loyaltyPointsRedeemed || 0,
        cart: [],
        discountType: srcBillObj?.discountType || "fixed",
        discountVal: 0,
        selectedPayMethod: "cash",
        guestBillPrinted: false,
        pendingInvoiceNumber: "",
        updatedAt: new Date().toISOString()
      };
      erpState.activeBills[tgtBillKey] = newTgtPayload;
      if (navigator.onLine && dbRef && setFn && currentTenant) {
        setFn(dbRef(`tenants/${currentTenant}/activeBills/${tgtBillKey}`), newTgtPayload).catch(() => {});
      }
    }
    
    const tgtBill = activeBills[tgtBillKey] || { cart: [] };
    const mergedCart = tgtBill.cart ? [...tgtBill.cart] : [];
    
    if (!tgtBill.waiterName && srcBillObj?.waiterName) {
      tgtBill.waiterName = srcBillObj.waiterName;
    }
    if (!tgtBill.customerId && srcBillObj?.customerId) {
      tgtBill.customerId = srcBillObj.customerId;
      tgtBill.customerName = srcBillObj.customerName;
      tgtBill.customerPhone = srcBillObj.customerPhone;
      tgtBill.loyaltyPointsRedeemed = srcBillObj.loyaltyPointsRedeemed || 0;
    } else if (tgtBill.customerId && srcBillObj?.customerId === tgtBill.customerId) {
      tgtBill.loyaltyPointsRedeemed = parseFloat(tgtBill.loyaltyPointsRedeemed || 0) + parseFloat(srcBillObj.loyaltyPointsRedeemed || 0);
    }

    // Preserve fixed discount safely across merge
    if (srcBillObj && parseFloat(srcBillObj.discountVal || 0) > 0) {
      if ((tgtBill.discountType || "fixed") === "fixed" && (srcBillObj.discountType || "fixed") === "fixed") {
        tgtBill.discountVal = Math.round((parseFloat(tgtBill.discountVal || 0) + parseFloat(srcBillObj.discountVal || 0)) * 100) / 100;
      } else if (parseFloat(tgtBill.discountVal || 0) === 0) {
        tgtBill.discountType = srcBillObj.discountType;
        tgtBill.discountVal = parseFloat(srcBillObj.discountVal || 0);
      }
    }

    srcCart.forEach(srcItem => {
      const existing = mergedCart.find(i => i.dishId === srcItem.dishId);
      if (existing) {
        existing.qty = (parseInt(existing.qty) || 0) + (parseInt(srcItem.qty) || 0);
        existing.sentQty = (parseInt(existing.sentQty) || 0) + (parseInt(srcItem.sentQty) || 0);

        if (srcItem.note && srcItem.note.trim()) {
          const sNote = srcItem.note.trim();
          if (existing.note && existing.note.trim() && !existing.note.includes(sNote)) {
            existing.note = `${existing.note.trim()}; ${sNote}`;
          } else if (!existing.note || !existing.note.trim()) {
            existing.note = sNote;
          }
        }
      } else {
        mergedCart.push(srcItem);
      }
    });
    
    tgtBill.cart = mergedCart;

    // Flatten Chained Merges (e.g. if srcTable already had tables merged into it, move ALL to tgtTable)
    const srcSubMerged = Array.isArray(srcBillObj?.mergedTables) ? srcBillObj.mergedTables : (Array.isArray(srcTblCheck?.mergedWith) ? srcTblCheck.mergedWith : []);
    const existingMerged = Array.isArray(tgtBill.mergedTables) ? tgtBill.mergedTables : [];
    const updatedMerged = Array.from(new Set([...existingMerged, srcTableNo, ...srcSubMerged])).filter(m => !isSameTable(m, tgtTableNo));
    tgtBill.mergedTables = updatedMerged;
    tgtBill.name = `Table ${tgtTableNo} (+${updatedMerged.join(', +')})`;

    // Update any chained child tables' mergedInto pointer to tgtTableNo
    srcSubMerged.forEach(childNo => {
      const childEntry = Object.entries(erpState.tables || {}).find(([, t]) => isSameTable(t.tableNo, childNo));
      if (childEntry) {
        childEntry[1].status = "Merged";
        childEntry[1].mergedInto = tgtTableNo;
        if (navigator.onLine && dbRef && updateFn && currentTenant) {
          updateFn(dbRef(`tenants/${currentTenant}/tables/${childEntry[0]}`), { status: "Merged", mergedInto: tgtTableNo }).catch(() => {});
        }
      }
    });
    
    if (srcBillKey) {
      delete erpState.activeBills[srcBillKey];
    }
    
    let srcTableEntry = Object.entries(erpState.tables || {}).find(([, t]) => isSameTable(t.tableNo, srcTableNo));
    let tgtTableEntry = Object.entries(erpState.tables || {}).find(([, t]) => isSameTable(t.tableNo, tgtTableNo));
    
    if (srcTableEntry) {
      srcTableEntry[1].status = "Merged";
      srcTableEntry[1].mergedInto = tgtTableNo;
      delete srcTableEntry[1].mergedWith;
    } else {
      const newSrcId = "tbl_" + Date.now();
      erpState.tables[newSrcId] = { tableNo: srcTableNo, status: "Merged", mergedInto: tgtTableNo };
      srcTableEntry = [newSrcId, erpState.tables[newSrcId]];
    }
    
    if (tgtTableEntry) {
      tgtTableEntry[1].status = "Occupied";
      tgtTableEntry[1].mergedWith = updatedMerged;
    } else {
      const newTgtId = "tbl_" + (Date.now() + 1);
      erpState.tables[newTgtId] = { tableNo: tgtTableNo, status: "Occupied", mergedWith: updatedMerged };
      tgtTableEntry = [newTgtId, erpState.tables[newTgtId]];
    }
    
    closeMergeTableModal();
    renderTablesFloorGrid();
    if (setActiveBillId) setActiveBillId(tgtBillKey);
    if (switchViewFn) switchViewFn("pos");
    if (renderBillTabsFn) renderBillTabsFn();
    if (syncActiveBillFn) syncActiveBillFn();
    
    if (navigator.onLine && dbRef && currentTenant) {
      if (updateFn) updateFn(dbRef(`tenants/${currentTenant}/activeBills/${tgtBillKey}`), {
        cart: mergedCart,
        mergedTables: updatedMerged,
        name: tgtBill.name,
        waiterName: tgtBill.waiterName || "",
        customerId: tgtBill.customerId || "",
        customerName: tgtBill.customerName || "",
        customerPhone: tgtBill.customerPhone || "",
        discountType: tgtBill.discountType || "fixed",
        discountVal: tgtBill.discountVal || 0,
        loyaltyPointsRedeemed: tgtBill.loyaltyPointsRedeemed || 0
      }).catch(() => {});
      if (removeFn && srcBillKey) removeFn(dbRef(`tenants/${currentTenant}/activeBills/${srcBillKey}`)).catch(() => {});
      if (updateFn && srcTableEntry) updateFn(dbRef(`tenants/${currentTenant}/tables/${srcTableEntry[0]}`), {
        status: "Merged",
        mergedInto: tgtTableNo,
        mergedWith: null
      }).catch(() => {});
      if (updateFn && tgtTableEntry) updateFn(dbRef(`tenants/${currentTenant}/tables/${tgtTableEntry[0]}`), {
        status: "Occupied",
        mergedWith: updatedMerged
      }).catch(() => {});
    }
    
    showLiveToast("🍽️ Tables Merged", `Table ${srcTableNo} සාර්ථකව Table ${tgtTableNo} සමඟ Merge කරන ලදී.`, "success", "fa-object-group");
    
  } catch (err) {
    showLiveToast("⚠️ දෝෂයකි", "Merge කිරීමේදී දෝෂයක්: " + err.message, "warning", "fa-triangle-exclamation");
  }
}

// Global Window Exports
window.openAreaModal = openAreaModal;
window.closeAreaModal = closeAreaModal;
window.handleAddAreaSubmit = handleAddAreaSubmit;
window.deleteArea = deleteArea;
window.filterTableByArea = filterTableByArea;
window.openTableModal = openTableModal;
window.closeTableModal = closeTableModal;
window.handleTableSubmit = handleTableSubmit;
window.deleteTable = deleteTable;
window.linkTableToPos = linkTableToPos;
window.openMergeTableModal = openMergeTableModal;
window.closeMergeTableModal = closeMergeTableModal;
window.handleMergeTables = handleMergeTables;
window.handleMoveTableOnly = handleMoveTableOnly;
window.unmergeSingleTable = unmergeSingleTable;
window.renderTablesFloorGrid = renderTablesFloorGrid;
window.handleTableClick = handleTableClick;
window.editTableByNumber = editTableByNumber;
window.setFloorPlanMode = setFloorPlanMode;
window.setFloorPlanViewMode = setFloorPlanViewMode;
