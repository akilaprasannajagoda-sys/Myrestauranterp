// ==========================================================================
// PERMANENT HARD-DISK OFFLINE VAULT (ELECTRON MAIN PROCESS)
// Never clears on logout, login switch, app update, or PC restart!
// ==========================================================================

const fs = require('fs');
const path = require('path');

let vaultFilePath = null;
let snapshotFilePath = null;

let vaultCache = {
  invoices: [],
  settledBills: [],
  dirtyActiveBills: [],
  pettyCash: [],
  attendance: []
};

let snapshotCache = {};

function initVaultPath(app) {
  const userDataDir = app.getPath('userData');
  if (!vaultFilePath) {
    vaultFilePath = path.join(userDataDir, 'erp_offline_vault.json');
  }
  if (!snapshotFilePath) {
    snapshotFilePath = path.join(userDataDir, 'erp_offline_snapshot.json');
  }
  loadVaultFromDisk();
  loadSnapshotFromDisk();
}

function loadVaultFromDisk() {
  if (!vaultFilePath) return;
  try {
    if (fs.existsSync(vaultFilePath)) {
      const raw = fs.readFileSync(vaultFilePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        vaultCache = {
          invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
          settledBills: Array.isArray(parsed.settledBills) ? parsed.settledBills : [],
          dirtyActiveBills: Array.isArray(parsed.dirtyActiveBills) ? parsed.dirtyActiveBills : [],
          pettyCash: Array.isArray(parsed.pettyCash) ? parsed.pettyCash : [],
          attendance: Array.isArray(parsed.attendance) ? parsed.attendance : []
        };
      }
    }
  } catch (err) {
    console.error('Vault Load Error:', err.message);
  }
}

function loadSnapshotFromDisk() {
  if (!snapshotFilePath) return;
  try {
    if (fs.existsSync(snapshotFilePath)) {
      const raw = fs.readFileSync(snapshotFilePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        snapshotCache = parsed;
      }
    }
  } catch (err) {
    console.error('Snapshot Load Error:', err.message);
  }
}

function writeVaultToDisk() {
  if (!vaultFilePath) throw new Error('Vault path not initialized');
  const tmpPath = vaultFilePath + '.tmp';
  fs.writeFileSync(tmpPath, JSON.stringify(vaultCache, null, 2), 'utf8');
  fs.renameSync(tmpPath, vaultFilePath);
}

function writeSnapshotToDisk() {
  if (!snapshotFilePath) throw new Error('Snapshot path not initialized');
  const tmpPath = snapshotFilePath + '.tmp';
  fs.writeFileSync(tmpPath, JSON.stringify(snapshotCache), 'utf8');
  fs.renameSync(tmpPath, snapshotFilePath);
}

function registerOfflineVaultHandlers(ipcMain, app) {
  initVaultPath(app);
  
  // 1. Save Offline Invoice Atomically (Must succeed before printing!)
  ipcMain.handle('vault-add-invoice', async (event, payload) => {
    try {
      const { tenantId, invoiceNumber } = payload || {};
      if (!tenantId || !invoiceNumber) {
        return { success: false, error: 'Missing tenantId or invoiceNumber' };
      }
      
      const idx = vaultCache.invoices.findIndex(
        x => x.tenantId === tenantId && x.invoiceNumber === invoiceNumber
      );
      if (idx >= 0) {
        vaultCache.invoices[idx] = payload;
      } else {
        vaultCache.invoices.push(payload);
      }
      
      if (payload.settledBillKey) {
        const hasSettled = vaultCache.settledBills.some(
          b => b.tenantId === tenantId && b.billKey === payload.settledBillKey
        );
        if (!hasSettled) {
          vaultCache.settledBills.push({
            tenantId,
            billKey: payload.settledBillKey,
            releasedTableNos: payload.releasedTableNos || [],
            settledAt: new Date().toISOString()
          });
        }
        vaultCache.dirtyActiveBills = vaultCache.dirtyActiveBills.filter(
          d => !(d.tenantId === tenantId && d.billKey === payload.settledBillKey)
        );
      }
      
      writeVaultToDisk();
      return { success: true };
    } catch (err) {
      loadVaultFromDisk();
      return { success: false, error: err.message };
    }
  });
  
  // 2. Get Pending Offline Invoices (Instant RAM Read)
  ipcMain.handle('vault-get-invoices', async (event, tenantId) => {
    if (!tenantId) return [];
    return vaultCache.invoices.filter(x => x.tenantId === tenantId);
  });
  
  // 3. Record Sync Error Message on Failed Invoice
ipcMain.handle('vault-mark-invoice-error', async (event, { tenantId, invoiceNumber, errorMsg }) => {
  try {
    const target = vaultCache.invoices.find(
      x => x.tenantId === tenantId && x.invoiceNumber === invoiceNumber
    );
    if (target) {
      target.syncError = errorMsg || 'Sync failed';
      target.lastAttemptAt = new Date().toISOString();
      writeVaultToDisk();
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// 3.1 Update Sync Flags or Void Status Atomically inside Vault
ipcMain.handle('vault-update-invoice', async (event, { tenantId, invoiceNumber, patch }) => {
  try {
    const target = vaultCache.invoices.find(
      x => x.tenantId === tenantId && x.invoiceNumber === invoiceNumber
    );
    if (target && patch && typeof patch === 'object') {
      Object.assign(target, patch);
      writeVaultToDisk();
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});
  
  // 4. Remove Invoice ONLY after Firebase confirms upload
  ipcMain.handle('vault-remove-invoice', async (event, { tenantId, invoiceNumber }) => {
    try {
      vaultCache.invoices = vaultCache.invoices.filter(
        x => !(x.tenantId === tenantId && x.invoiceNumber === invoiceNumber)
      );
      writeVaultToDisk();
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });
  
  // 5. Settled Bills Lock
  ipcMain.handle('vault-get-settled-bills', async (event, tenantId) => {
    if (!tenantId) return [];
    return vaultCache.settledBills.filter(b => b.tenantId === tenantId);
  });
  
  ipcMain.handle('vault-clear-settled-bill', async (event, { tenantId, billKey }) => {
    try {
      vaultCache.settledBills = vaultCache.settledBills.filter(
        b => !(b.tenantId === tenantId && b.billKey === billKey)
      );
      writeVaultToDisk();
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });
  
  // 6. Dirty Active Bills (Main PC Offline Open Tables Protection)
  ipcMain.handle('vault-save-dirty-bill', async (event, payload) => {
    try {
      const { tenantId, billKey } = payload || {};
      if (!tenantId || !billKey) return { success: false };
      const idx = vaultCache.dirtyActiveBills.findIndex(
        d => d.tenantId === tenantId && d.billKey === billKey
      );
      if (idx >= 0) vaultCache.dirtyActiveBills[idx] = payload;
      else vaultCache.dirtyActiveBills.push(payload);
      writeVaultToDisk();
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });
  
  ipcMain.handle('vault-get-dirty-bills', async (event, tenantId) => {
    if (!tenantId) return [];
    return vaultCache.dirtyActiveBills.filter(d => d.tenantId === tenantId);
  });
  
  ipcMain.handle('vault-clear-dirty-bill', async (event, { tenantId, billKey }) => {
    try {
      vaultCache.dirtyActiveBills = vaultCache.dirtyActiveBills.filter(
        d => !(d.tenantId === tenantId && d.billKey === billKey)
      );
      writeVaultToDisk();
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });
  
  // 7. Petty Cash Vault
  ipcMain.handle('vault-add-petty', async (event, payload) => {
    try {
      vaultCache.pettyCash.push(payload);
      writeVaultToDisk();
      return { success: true };
    } catch (err) {
      loadVaultFromDisk();
      return { success: false, error: err.message };
    }
  });
  
  ipcMain.handle('vault-get-petty', async (event, tenantId) => {
    if (!tenantId) return [];
    return vaultCache.pettyCash.filter(p => p.tenantId === tenantId);
  });
  
  ipcMain.handle('vault-remove-petty', async (event, { tenantId, id }) => {
    try {
      vaultCache.pettyCash = vaultCache.pettyCash.filter(
        p => !(p.tenantId === tenantId && p.id === id)
      );
      writeVaultToDisk();
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });
  
  // 8. Attendance Vault
  ipcMain.handle('vault-add-attendance', async (event, payload) => {
    try {
      const idx = vaultCache.attendance.findIndex(
        a => a.tenantId === payload.tenantId && a.id === payload.id
      );
      if (idx >= 0) vaultCache.attendance[idx] = payload;
      else vaultCache.attendance.push(payload);
      writeVaultToDisk();
      return { success: true };
    } catch (err) {
      loadVaultFromDisk();
      return { success: false, error: err.message };
    }
  });
  
  ipcMain.handle('vault-get-attendance', async (event, tenantId) => {
    if (!tenantId) return [];
    return vaultCache.attendance.filter(a => a.tenantId === tenantId);
  });
  
  ipcMain.handle('vault-remove-attendance', async (event, { tenantId, id }) => {
    try {
      vaultCache.attendance = vaultCache.attendance.filter(
        a => !(a.tenantId === tenantId && a.id === id)
      );
      writeVaultToDisk();
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });
  
  // 9. Tenant Offline Snapshot Cache (Logo, Profile, Tables, Raw Items, ActiveBills)
  ipcMain.handle('vault-save-snapshot', async (event, { tenantId, nodeKey, data }) => {
    try {
      if (!tenantId || !nodeKey) return { success: false };
      if (!snapshotCache[tenantId]) snapshotCache[tenantId] = {};
      snapshotCache[tenantId][nodeKey] = data;
      snapshotCache[tenantId].updatedAt = new Date().toISOString();
      writeSnapshotToDisk();
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });
  
  ipcMain.handle('vault-get-snapshot', async (event, tenantId) => {
    if (!tenantId) return null;
    return snapshotCache[tenantId] || null;
  });
}

module.exports = { registerOfflineVaultHandlers };
