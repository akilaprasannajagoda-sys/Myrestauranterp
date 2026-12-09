const { contextBridge, ipcRenderer } = require('electron');

// Frontend වෙබ් පිටුවට සහ Customer Display තිරයට Electron Direct APIs නිරාවරණය කිරීම
contextBridge.exposeInMainWorld('electronAPI', {
  // 🖨️ Thermal Silent Print Engine
  printSilent: (options) => ipcRenderer.invoke('print-silent', options),
  getPrinters: () => ipcRenderer.invoke('get-printers'),
  
  // 🛡️ Windows Textbox Freeze-Fix Bridge (Issues #31917 & #41602 Permanent Solution)
  fixFocus: () => ipcRenderer.send('fix-focus'),
  
  // 📄 Direct Native Vector PDF Generator & Downloader
  savePdf: (options) => ipcRenderer.invoke('save-pdf', options),
  
  // 💾 Local Automatic Hard-Disk Backup API
  saveLocalAutoBackup: (backupData) => ipcRenderer.invoke('save-local-auto-backup', backupData),
  
  // 📲 Direct WhatsApp Desktop Native Protocol
  openWhatsAppDirect: ({ phone, text }) => ipcRenderer.invoke('open-whatsapp-direct', { phone, text }),
  
  // 🖥️ Dual Screen / Customer-Facing Display (CFD) Bridges
  openCustomerDisplay: () => ipcRenderer.invoke('open-customer-display'),
  closeCustomerDisplay: () => ipcRenderer.invoke('close-customer-display'),
  hasSecondaryDisplay: () => ipcRenderer.invoke('has-secondary-display'),
  
  // POS කවුන්ටරයෙන් දත්ත දෙවන තිරයට යැවීම
  syncCustomerDisplay: (data) => ipcRenderer.send('sync-customer-display', data),
  
  // දෙවන තිරය (customer-display.html) මඟින් සජීවී දත්ත ලබාගැනීම
  onCustomerDisplayUpdate: (callback) => {
    ipcRenderer.on('customer-display-update', (event, data) => callback(data));
  },
  
// 📡 Local LAN Offline Printing Bridges (අන්තර්ජාලය නැතිව Print කිරීමට)
getLocalServerInfo: () => ipcRenderer.invoke('get-local-server-info'),
  onLanOrderReceived: (callback) => ipcRenderer.on('lan-order-received', (event, data) => callback(data)),
  sendLanOrderAck: (reqId, result) => ipcRenderer.send(`lan-order-ack-${reqId}`, result),
  minimizeApp: () => ipcRenderer.invoke('minimize-app'),
  closeApp: () => ipcRenderer.invoke('close-app'),
  
  // 🔒 Permanent Hard-Disk Offline Vault Bridges
vaultAddInvoice: (payload) => ipcRenderer.invoke('vault-add-invoice', payload),
  vaultGetInvoices: (tenantId) => ipcRenderer.invoke('vault-get-invoices', tenantId),
  vaultMarkInvoiceError: (payload) => ipcRenderer.invoke('vault-mark-invoice-error', payload),
  vaultUpdateInvoice: (payload) => ipcRenderer.invoke('vault-update-invoice', payload),
  vaultRemoveInvoice: (payload) => ipcRenderer.invoke('vault-remove-invoice', payload),
  vaultGetSettledBills: (tenantId) => ipcRenderer.invoke('vault-get-settled-bills', tenantId),
  vaultClearSettledBill: (payload) => ipcRenderer.invoke('vault-clear-settled-bill', payload),
  vaultSaveDirtyBill: (payload) => ipcRenderer.invoke('vault-save-dirty-bill', payload),
  vaultGetDirtyBills: (tenantId) => ipcRenderer.invoke('vault-get-dirty-bills', tenantId),
  vaultClearDirtyBill: (payload) => ipcRenderer.invoke('vault-clear-dirty-bill', payload),
  vaultAddPetty: (payload) => ipcRenderer.invoke('vault-add-petty', payload),
  vaultGetPetty: (tenantId) => ipcRenderer.invoke('vault-get-petty', tenantId),
  vaultRemovePetty: (payload) => ipcRenderer.invoke('vault-remove-petty', payload),
  vaultAddAttendance: (payload) => ipcRenderer.invoke('vault-add-attendance', payload),
  vaultGetAttendance: (tenantId) => ipcRenderer.invoke('vault-get-attendance', tenantId),
  vaultRemoveAttendance: (payload) => ipcRenderer.invoke('vault-remove-attendance', payload),
  vaultSaveSnapshot: (payload) => ipcRenderer.invoke('vault-save-snapshot', payload),
  vaultGetSnapshot: (tenantId) => ipcRenderer.invoke('vault-get-snapshot', tenantId),
  
  // 🔐 Secure OS-Encrypted Terminal Credentials Bridge
  saveTerminalCreds: (creds) => ipcRenderer.invoke('auth-save-terminal-creds', creds),
  getTerminalCreds: () => ipcRenderer.invoke('auth-get-terminal-creds'),
  clearTerminalCreds: () => ipcRenderer.invoke('auth-clear-terminal-creds')
});
