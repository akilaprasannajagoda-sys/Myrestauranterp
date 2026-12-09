const { app, BrowserWindow, ipcMain, dialog, screen, shell, Menu, safeStorage } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('path');
const fs = require('fs');
const http = require('http');
const os = require('os');
const { registerOfflineVaultHandlers } = require('./offline-vault');
// 🛡️ CRITICAL FIX 1: Electron Application Menu එක සම්පූර්ණයෙන්ම ඉවත් කිරීම
Menu.setApplicationMenu(null);

let mainWindow = null;
let customerWindow = null;
let printWorkerWindow = null;
let localHttpServer = null;
const LOCAL_SERVER_PORT = 8085;

// 🛡️ 1. GLOBAL CRASH-PROOF EXCEPTION HANDLERS
process.on('uncaughtException', (error) => {
  console.error("CRITICAL: Unhandled System Exception caught:", error);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error("CRITICAL: Unhandled Promise Rejection at:", promise, "reason:", reason);
});

// 🌐 1.1 HELPER: GET REAL WI-FI / ETHERNET IP ADDRESS (SKIPS VIRTUAL ADAPTERS)
function getLocalIpAddress() {
  const interfaces = os.networkInterfaces();
  const virtualKeywords = ['virtual', 'vmware', 'vbox', 'vethernet', 'wsl', 'hyper-v', 'docker', 'tun', 'tap', 'tailscale', 'zerotier', 'loopback'];
  const candidates = [];
  
  for (const ifaceName in interfaces) {
    const lowerName = ifaceName.toLowerCase();
    const isVirtual = virtualKeywords.some(k => lowerName.includes(k));
    for (const iface of interfaces[ifaceName]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        candidates.push({
          ip: iface.address,
          isVirtual,
          isPrivateLan: /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(iface.address)
        });
      }
    }
  }
  
  const realLan = candidates.find(c => !c.isVirtual && c.isPrivateLan);
  if (realLan) return realLan.ip;
  const anyReal = candidates.find(c => !c.isVirtual);
  if (anyReal) return anyReal.ip;
  return candidates[0]?.ip || '127.0.0.1';
}

// 🛡️ 1.2 UNIVERSAL WINDOWS FOCUS RECOVERY HELPER (UNFREEZES TEXTBOXES IN 1MS)
function restoreWindowNativeFocus() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (process.platform === 'win32') {
      mainWindow.blur();
    }
    mainWindow.focus();
    mainWindow.webContents.focus();
  }
}

// 📡 IPC LISTENER TO FIX FROZEN INPUTS
ipcMain.on('fix-focus', () => {
  restoreWindowNativeFocus();
});

// 🔐 SECURE OS-ENCRYPTED TERMINAL CREDENTIALS (NO PLAINTEXT ON DISK)
const getTerminalCredPath = () => path.join(app.getPath('userData'), 'terminal_auth.vault');

ipcMain.handle('auth-save-terminal-creds', async (event, { email, password, tenantId }) => {
  try {
    if (!safeStorage || !safeStorage.isEncryptionAvailable()) {
      return { success: false, error: 'OS Encryption unavailable' };
    }
    const payload = JSON.stringify({ email, password, tenantId });
    const encrypted = safeStorage.encryptString(payload);
    fs.writeFileSync(getTerminalCredPath(), encrypted);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('auth-get-terminal-creds', async () => {
  try {
    const filePath = getTerminalCredPath();
    if (!fs.existsSync(filePath)) return null;
    if (!safeStorage || !safeStorage.isEncryptionAvailable()) return null;
    const encrypted = fs.readFileSync(filePath);
    const decrypted = safeStorage.decryptString(encrypted);
    return JSON.parse(decrypted);
  } catch (err) {
    return null;
  }
});

ipcMain.handle('auth-clear-terminal-creds', async () => {
  try {
    const filePath = getTerminalCredPath();
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// 📡 1.3 OFFLINE LOCAL LAN HTTP PRINT SERVER
function startLocalLanPrintServer() {
  if (localHttpServer) return;

  try {
    localHttpServer = http.createServer((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const url = req.url || '';

      if (req.method === 'GET' && (url === '/' || url === '/api/status' || url === '/api/info')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          status: 'online',
          app: 'Restaurant ERP LAN Print Server',
          localIp: getLocalIpAddress(),
          port: LOCAL_SERVER_PORT,
          timestamp: new Date().toISOString()
        }));
        return;
      }

      if (req.method === 'POST' && (url === '/api/order' || url === '/api/kot')) {
  let body = '';
  let aborted = false;
  const MAX_BODY_BYTES = 1024 * 1024; // 1MB DoS Protection
  
  req.on('data', chunk => {
    if (aborted) return;
    body += chunk.toString();
    if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) {
      aborted = true;
      res.writeHead(413, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: 'Payload too large' }));
      req.destroy();
    }
  });
  
  req.on('end', () => {
    if (aborted) return;
  try {
  const orderData = JSON.parse(body);
  if (!orderData || !orderData.tenantId || !Array.isArray(orderData.items) || orderData.items.length === 0) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: false, error: 'Missing tenantId or empty order items payload' }));
    return;
  }
      
      const hasValidItems = orderData.items.every(
        it => it && (it.dishId || it.name) && parseFloat(it.qty || 0) > 0
      );
      if (!hasValidItems) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Each item must have dishId/name and qty > 0' }));
        return;
      }
      
      if (!mainWindow || mainWindow.isDestroyed()) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Main POS window unavailable' }));
        return;
      }
      
      const reqId = `lan_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}`;
      let responded = false;
      
      const ackChannel = `lan-order-ack-${reqId}`;
      const timeoutTimer = setTimeout(() => {
        if (!responded) {
          responded = true;
          ipcMain.removeAllListeners(ackChannel);
          res.writeHead(504, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: false, error: 'Main POS did not confirm order receipt in time' }));
        }
      }, 7000);
      
      ipcMain.once(ackChannel, (evt, ackResult) => {
        if (responded) return;
        responded = true;
        clearTimeout(timeoutTimer);
        if (ackResult && ackResult.success) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            success: true,
            message: 'Order received, saved to POS Bill, and sent to printer',
            tableNo: orderData.tableNo || 'N/A',
            billKey: ackResult.billKey || '',
            timestamp: new Date().toISOString()
          }));
        } else {
          res.writeHead(ackResult?.statusCode || 400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            success: false,
            error: ackResult?.error || 'Failed to process order on Main POS'
          }));
        }
      });
      
      console.log(`📥 [LAN Server] Offline Order Received from Mobile for Table: ${orderData.tableNo || 'N/A'}`);
      mainWindow.webContents.send('lan-order-received', { ...orderData, _lanReqId: reqId });
    } catch (err) {
      console.error("Local Order Parsing Error:", err.message);
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: 'Invalid JSON: ' + err.message }));
    }
  });
  return;
}

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: 'Endpoint not found' }));
    });

    localHttpServer.listen(LOCAL_SERVER_PORT, '0.0.0.0', () => {
      console.log(`📡 Local LAN Offline Print Server Running: http://${getLocalIpAddress()}:${LOCAL_SERVER_PORT}`);
    });

    localHttpServer.on('error', (err) => {
      console.error("Local LAN Server Error:", err.message);
    });
  } catch (err) {
    console.error("Failed to start Local LAN Server:", err.message);
  }
}

// 🔒 2. SINGLE INSTANCE LOCK
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      restoreWindowNativeFocus();
    }
  });
  
  app.whenReady().then(() => {
      registerOfflineVaultHandlers(ipcMain, app);
      createWindow();
      initPrintWorkerWindow();
      startLocalLanPrintServer();
    setTimeout(() => {
      createOrUpdateCustomerDisplay();
    }, 1500);
  });
}

// 🖨️ 3. NON-FOCUSABLE SILENT PRINT WORKER
function initPrintWorkerWindow() {
  if (!printWorkerWindow || printWorkerWindow.isDestroyed()) {
    printWorkerWindow = new BrowserWindow({
      width: 260,
      height: 600,
      show: false,
      frame: false,
      focusable: false,
      skipTaskbar: true,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        backgroundThrottling: false
      }
    });
    printWorkerWindow.setMenu(null);
  }
  return printWorkerWindow;
}

// 🖥️ 4. DUAL SCREEN / CUSTOMER-FACING DISPLAY (CFD)
function createOrUpdateCustomerDisplay() {
  try {
    const displays = screen.getAllDisplays();
    const secondaryDisplay = displays.find(d => d.bounds.x !== 0 || d.bounds.y !== 0);

    if (secondaryDisplay) {
      if (!customerWindow || customerWindow.isDestroyed()) {
        customerWindow = new BrowserWindow({
          x: secondaryDisplay.bounds.x,
          y: secondaryDisplay.bounds.y,
          width: secondaryDisplay.bounds.width,
          height: secondaryDisplay.bounds.height,
          fullscreen: true,
          frame: false,
          show: false,
          focusable: false,
          autoHideMenuBar: true,
          title: "Customer Facing Display",
          webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false,
            devTools: false
          }
        });

        customerWindow.setMenu(null);
        customerWindow.loadFile('customer-display.html');

        customerWindow.once('ready-to-show', () => {
          if (customerWindow && !customerWindow.isDestroyed()) {
            customerWindow.showInactive();
          }
        });

        customerWindow.on('closed', () => {
          customerWindow = null;
        });
      } else {
        customerWindow.setBounds(secondaryDisplay.bounds);
        customerWindow.setFullScreen(true);
        customerWindow.showInactive();
      }
    }
  } catch (err) {
    console.warn("Dual screen initialization pass:", err.message);
  }
}

app.whenReady().then(() => {
  screen.on('display-added', () => createOrUpdateCustomerDisplay());
  screen.on('display-removed', () => {
    if (customerWindow && !customerWindow.isDestroyed()) {
      customerWindow.close();
      customerWindow = null;
    }
  });
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 768,
    minWidth: 1024,
    minHeight: 700,
    title: "Restaurant ERP - SME Enterprise Edition",
    frame: false,
    fullscreen: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      devTools: false
    }
  });
  
  mainWindow.setMenu(null);
  mainWindow.maximize();
  mainWindow.loadFile('index.html');

  mainWindow.on('restore', () => {
    restoreWindowNativeFocus();
  });
  
  mainWindow.webContents.on('devtools-opened', () => {
    mainWindow.webContents.closeDevTools();
  });
  
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (
      input.key === 'F12' ||
      (input.control && input.shift && input.key.toLowerCase() === 'i') ||
      input.key === 'F5' ||
      (input.control && input.key.toLowerCase() === 'r')
    ) {
      event.preventDefault();
    }
  });

  mainWindow.on('close', (e) => {
    if (!app.isQuitting) {
      const choice = dialog.showMessageBoxSync(mainWindow, {
        type: 'warning',
        buttons: ['ඔව්, ඉවත් වන්න (Exit)', 'නැත, කවුන්ටරයේ රැඳෙන්න (Cancel)'],
        defaultId: 1,
        cancelId: 1,
        title: 'Restaurant ERP තහවුරු කිරීම',
        message: 'ඔබට මෙම කවුන්ටර මෘදුකාංගයෙන් ඉවත් වීමට අවශ්‍යද?',
        detail: 'විවෘත බිල්පත් හෝ සක්‍රීය Shift එකක් ඇත්නම් කරුණාකර පළමුව පරීක්ෂා කරන්න.'
      });

      if (choice === 1) {
        e.preventDefault();
        restoreWindowNativeFocus(); // Fix focus after cancel
      } else {
        app.isQuitting = true;
      }
    }
  });
  
  mainWindow.on('closed', () => {
    mainWindow = null;
    if (customerWindow && !customerWindow.isDestroyed()) {
      customerWindow.close();
      customerWindow = null;
    }
    if (printWorkerWindow && !printWorkerWindow.isDestroyed()) {
      printWorkerWindow.destroy();
      printWorkerWindow = null;
    }
    if (localHttpServer) {
      try { localHttpServer.close(); } catch (e) {}
      localHttpServer = null;
    }
  });
  
  mainWindow.once('ready-to-show', () => {
    if (app.isPackaged) {
      try {
        autoUpdater.autoDownload = true;
        autoUpdater.checkForUpdatesAndNotify().catch((err) => {
          console.log("Update check info:", err.message);
        });
      } catch (e) {}
    }
  });
}

autoUpdater.on('update-downloaded', (info) => {
  if (!mainWindow) return;
  dialog.showMessageBox(mainWindow, {
    type: 'info',
    title: '🎉 Update Ready!',
    message: `පද්ධතියේ නව Version (${info.version}) එක සාර්ථකව Download විය.`,
    detail: 'නව වෙනස්කම් සහිතව App එක දැන්ම Restart කිරීමට කැමතිද?',
    buttons: ['දැන්ම Restart කරන්න', 'පසුව (Later)'],
    defaultId: 0,
    cancelId: 1
  }).then((result) => {
    if (result.response === 0) {
      autoUpdater.quitAndInstall();
    } else {
      restoreWindowNativeFocus();
    }
  });
});

// 📄 DIRECT PDF GENERATION & SAVE IPC ENGINE (WITH AUTO FOCUS RESTORE)
ipcMain.handle('save-pdf', async (event, { htmlContent, filename = "Report.pdf", orientation = "portrait" }) => {
  let pdfWin = null;
  try {
    const isLandscape = orientation === "landscape";
    pdfWin = new BrowserWindow({
      show: false,
      frame: false,
      focusable: false,
      skipTaskbar: true,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true
      }
    });

    await pdfWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`);

    const pdfBuffer = await pdfWin.webContents.printToPDF({
      landscape: isLandscape,
      pageSize: 'A4',
      printBackground: true,
      margins: {
        marginType: 'custom',
        top: 0.3,
        bottom: 0.3,
        left: 0.3,
        right: 0.3
      }
    });

    const defaultPath = path.join(app.getPath('downloads'), filename);
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'Save PDF Report (PDF වාර්තාව සුරකින්න)',
      defaultPath: defaultPath,
      filters: [{ name: 'PDF Document (*.pdf)', extensions: ['pdf'] }]
    });

    if (!canceled && filePath) {
      fs.writeFileSync(filePath, pdfBuffer);
      return { success: true, filePath };
    }
    return { success: false, canceled: true };
  } catch (err) {
    console.error("PDF generation failed:", err);
    return { success: false, error: err.message };
  } finally {
    if (pdfWin && !pdfWin.isDestroyed()) {
      pdfWin.destroy();
    }
    // 🛡️ CRITICAL UNFREEZE: Restore focus after Windows Save Dialog closes
    restoreWindowNativeFocus();
  }
});

// 💾 5. LOCAL AUTOMATIC HARD-DISK BACKUP ENGINE
ipcMain.handle('save-local-auto-backup', async (event, backupData) => {
  try {
    const backupDir = path.join(app.getPath('documents'), 'RestaurantERP_Backups');
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }
    const dateStr = new Date().toISOString().split('T')[0];
    const timeStr = new Date().toTimeString().split(' ')[0].replace(/:/g, '-');
    const filePath = path.join(backupDir, `Backup_${dateStr}_${timeStr}.json`);
    
    fs.writeFileSync(filePath, JSON.stringify(backupData, null, 2), 'utf8');
    return { success: true, path: filePath };
  } catch (err) {
    console.error("Local backup write failed:", err);
    return { success: false, error: err.message };
  } finally {
    restoreWindowNativeFocus();
  }
});

// 🖨️ 6. ROCK-SOLID DIRECT PRINT ENGINE
let lastPrintTimestamp = 0;
let lastPrintedSignature = "";

function computeStringHash(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return String(hash);
}

let printExecutionLock = Promise.resolve();

ipcMain.handle('print-silent', async (event, printArgs) => {
  return new Promise((resolve) => {
    printExecutionLock = printExecutionLock.then(async () => {
      try {
        const result = await executeSinglePrintTask(printArgs);
        resolve(result);
      } catch (err) {
        resolve({ success: false, error: err.message || "Print execution failed" });
      } finally {
        restoreWindowNativeFocus();
      }
    });
  });
});

async function executeSinglePrintTask({ printerName, htmlContent, paperWidth = "80mm" }) {
  return new Promise(async (resolve) => {
    let isFinished = false;

    const timeoutTimer = setTimeout(() => {
      if (!isFinished) {
        isFinished = true;
        resolve({ success: false, error: "Printer Connection Timed Out" });
      }
    }, 6000);

    try {
      if (!mainWindow) {
        clearTimeout(timeoutTimer);
        return resolve({ success: false, error: "Main window not found" });
      }
      if (!htmlContent || !htmlContent.trim()) {
        clearTimeout(timeoutTimer);
        return resolve({ success: false, error: "Print content is empty" });
      }

      const printers = await mainWindow.webContents.getPrintersAsync();
      let targetDevice = "";
      
      if (printerName && printerName.trim()) {
        const cleanReq = printerName.trim().toLowerCase();
        const matched = printers.find(p => {
          const pName = p.name.toLowerCase();
          return pName === cleanReq || pName.includes(cleanReq) || cleanReq.includes(pName);
        });
        if (matched) {
          targetDevice = matched.name;
        }
      }
      
      if (!targetDevice) {
        const def = printers.find(p => p.isDefault);
        targetDevice = def ? def.name : (printers.length > 0 ? printers[0].name : "");
      }
      
      if (!targetDevice) {
        clearTimeout(timeoutTimer);
        return resolve({ success: false, error: "පරිගණකයට කිසිදු Printer එකක් සම්බන්ධ කර නොමැත." });
      }

      const nowMs = Date.now();
      const contentHash = computeStringHash(htmlContent);
      const printSignature = `${targetDevice}_${contentHash}`;

      if (printSignature === lastPrintedSignature && (nowMs - lastPrintTimestamp) < 300) {
        clearTimeout(timeoutTimer);
        return resolve({ success: true, duplicateIgnored: true });
      }
      lastPrintTimestamp = nowMs;
      lastPrintedSignature = printSignature;
      
      const pWin = initPrintWorkerWindow();
      
      const is58mm = (paperWidth === "58mm");
      const pageSize = is58mm ? "58mm auto" : "80mm auto";
      const bodyWidth = is58mm ? "48mm" : "68mm";
      const baseFontSize = is58mm ? "9.5px" : "11px";
      const lineHeight = is58mm ? "1.25" : "1.35";
      const truncateMax = is58mm ? "24mm" : "40mm";

      const fullPrintHtml = `
        <!DOCTYPE html>
        <html lang="si">
        <head>
          <meta charset="UTF-8">
          <style>
            @page { 
              margin: 0 !important; 
              size: ${pageSize} !important; 
            }
            *, *::before, *::after {
              box-sizing: border-box !important;
              -webkit-print-color-adjust: exact !important;
              margin: 0;
              padding: 0;
            }
            html, body {
              width: ${bodyWidth} !important;
              max-width: ${bodyWidth} !important;
              margin: 0 !important;
              padding: 0.5mm 1mm 2mm 1mm !important;
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Courier New", Courier, monospace, sans-serif !important;
              font-size: ${baseFontSize} !important;
              line-height: ${lineHeight} !important;
              color: #000000 !important;
              background: #ffffff !important;
              text-align: left !important;
              visibility: visible !important;
              overflow: visible !important;
              page-break-inside: avoid !important;
              page-break-after: avoid !important;
            }
            div, p, span, h2, h3, h4, table, tr, td {
              visibility: visible !important;
              color: #000000 !important;
            }
            .hidden { display: none !important; }
            .text-center { text-align: center !important; }
            .text-right { text-align: right !important; }
            .text-left { text-align: left !important; }
            .font-bold { font-weight: 700 !important; }
            .font-black { font-weight: 900 !important; }
            .font-mono { font-family: 'Courier New', Courier, monospace !important; }
            .uppercase { text-transform: uppercase !important; }
            .underline { text-decoration: underline !important; }
            .italic { font-style: italic !important; }
            .tracking-wide { letter-spacing: 0.025em !important; }
            .tracking-widest { letter-spacing: 0.08em !important; }
            .flex { 
              display: flex !important; 
              justify-content: space-between !important; 
              align-items: flex-start !important; 
              width: 100% !important; 
            }
            .grid { display: grid !important; width: 100% !important; }
            .grid-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
            .grid-cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; }
            .gap-1 { gap: 4px !important; }
            .gap-4 { gap: 10px !important; }
            .space-y-0\\.5 > * + * { margin-top: 2px !important; }
            .space-y-1 > * + * { margin-top: 3px !important; }
            .space-y-1\\.5 > * + * { margin-top: 4px !important; }
            .pt-1 { padding-top: 3px !important; }
            .pt-3 { padding-top: 10px !important; }
            .pt-4 { padding-top: 14px !important; }
            .py-0\\.5 { padding-top: 2px !important; padding-bottom: 2px !important; }
            .mb-2 { margin-bottom: 6px !important; }
            .my-0\\.5 { margin-top: 2px !important; margin-bottom: 2px !important; }
            .my-1 { margin-top: 4px !important; margin-bottom: 4px !important; }
            .my-2 { margin-top: 8px !important; margin-bottom: 8px !important; }
            .text-\\[8px\\], .text-\\[8\\.5px\\] { font-size: ${is58mm ? '7.5px' : '8.5px'} !important; }
            .text-\\[9px\\], .text-\\[9\\.5px\\] { font-size: ${is58mm ? '8.5px' : '9.5px'} !important; }
            .text-\\[10px\\] { font-size: ${is58mm ? '9px' : '10px'} !important; }
            .text-\\[11px\\], .text-\\[11\\.5px\\] { font-size: ${is58mm ? '10px' : '11.5px'} !important; }
            .text-xs { font-size: ${is58mm ? '10px' : '11.5px'} !important; }
            .text-sm { font-size: ${is58mm ? '11.5px' : '13px'} !important; }
            .border-b { border-bottom: 1px dashed #000000 !important; padding-bottom: 2px !important; margin-bottom: 2px !important; }
            .border-b-2 { border-bottom: 2px solid #000000 !important; padding-bottom: 3px !important; margin-bottom: 3px !important; }
            .border-t { border-top: 1px solid #000000 !important; padding-top: 2px !important; margin-top: 2px !important; }
            .border-t-2 { border-top: 2px solid #000000 !important; padding-top: 3px !important; margin-top: 3px !important; }
            .border-dotted { border-style: dotted !important; }
            .border-dashed { border-style: dashed !important; }
            .border-black { border-color: #000000 !important; }
            .truncate { 
              overflow: hidden !important; 
              text-overflow: ellipsis !important; 
              white-space: nowrap !important; 
              max-width: ${truncateMax} !important; 
            }
            .w-12 { width: ${is58mm ? '8mm' : '12mm'} !important; }
            .w-32 { width: ${is58mm ? '20mm' : '30mm'} !important; }
            .w-36 { width: ${is58mm ? '24mm' : '34mm'} !important; }
            .w-44 { width: ${is58mm ? '28mm' : '40mm'} !important; }
            .w-1\\/2, .w-1-2 { width: 48% !important; display: inline-block !important; }
            .w-1\\/4, .w-1-4 { width: 26% !important; display: inline-block !important; text-align: right !important; }
            .w-3\\/4, .w-3-4 { width: 72% !important; display: inline-block !important; }
          </style>
        </head>
        <body>
          <div style="width: ${bodyWidth}; max-width: ${bodyWidth}; margin: 0; text-align: left;">
            ${htmlContent}
          </div>
        </body>
        </html>
      `;
      
      await pWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(fullPrintHtml)}`);
      
      pWin.webContents.print({
        silent: true,
        printBackground: true,
        deviceName: targetDevice,
        margins: { marginType: 'none' }
      }, (success, failureReason) => {
        if (!isFinished) {
          isFinished = true;
          clearTimeout(timeoutTimer);
          if (success) {
            resolve({ success: true, usedPrinter: targetDevice });
          } else {
            resolve({ success: false, error: failureReason || "Printer spooler rejected job" });
          }
        }
      });

    } catch (err) {
      if (!isFinished) {
        isFinished = true;
        clearTimeout(timeoutTimer);
        resolve({ success: false, error: err.message });
      }
    }
  });
}

ipcMain.handle('get-printers', async () => {
  if (!mainWindow) return [];
  return await mainWindow.webContents.getPrintersAsync();
});

// 🌐 7. LOCAL SERVER INFO IPC FOR FRONTEND SETTINGS
ipcMain.handle('get-local-server-info', async () => {
  return {
    localIp: getLocalIpAddress(),
    port: LOCAL_SERVER_PORT,
    serverUrl: `http://${getLocalIpAddress()}:${LOCAL_SERVER_PORT}`
  };
});

ipcMain.handle('open-whatsapp-direct', async (event, { phone, text }) => {
  try {
    let cleanPhone = String(phone || '').replace(/\D/g, '');
    if (cleanPhone.startsWith('0')) {
      cleanPhone = '94' + cleanPhone.substring(1);
    } else if (!cleanPhone.startsWith('94') && cleanPhone.length === 9) {
      cleanPhone = '94' + cleanPhone;
    }

    const desktopUri = `whatsapp://send?phone=${cleanPhone}&text=${encodeURIComponent(text)}`;
    try {
      await shell.openExternal(desktopUri);
      return { success: true, method: 'desktop' };
    } catch (desktopErr) {
      const webUrl = `https://web.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(text)}`;
      await shell.openExternal(webUrl);
      return { success: true, method: 'web' };
    }
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('open-customer-display', async () => {
  createOrUpdateCustomerDisplay();
  return { success: !!customerWindow };
});

ipcMain.handle('close-customer-display', async () => {
  if (customerWindow && !customerWindow.isDestroyed()) {
    customerWindow.close();
    customerWindow = null;
  }
  return { success: true };
});

ipcMain.handle('has-secondary-display', async () => {
  const displays = screen.getAllDisplays();
  return displays.length > 1;
});

ipcMain.on('sync-customer-display', (event, displayData) => {
  if (customerWindow && !customerWindow.isDestroyed()) {
    customerWindow.webContents.send('customer-display-update', displayData);
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

ipcMain.handle('minimize-app', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.minimize();
  }
});

ipcMain.handle('close-app', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.close();
  }
});
