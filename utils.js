// ==========================================================================
// MODULE 02: UTILITIES (AUDIO, TOASTS, DIRECT WHATSAPP, HASHING, CSV & PDF ENGINE)
// 🛡️ XSS & SPECIAL CHARACTER ESCAPING IMMUNE ARCHITECTURE
// 📄 ENTERPRISE 100% VECTOR HIGH-CONTRAST OFFLINE PDF REPORT GENERATOR
// 🛡️ PERMANENT WINDOWS FOCUS SHIELD WRAPPER (ISSUES #31917 & #41602 FIX)
// ==========================================================================

import { erpState, currentTenantInfo } from './state.js';

export let alertHistory = [];

// 1. DYNAMIC AUDIO CHIME GENERATOR (NO EXTERNAL MP3 NEEDED)
export function triggerAudioAlert(soundType = "info") {
  try {
    const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtxClass) return;
    const ctx = new AudioCtxClass();

    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();
    
    osc.connect(gainNode);
    gainNode.connect(ctx.destination);
    
    if (soundType === "kitchen" || soundType === "newOrder") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(659.25, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
      gainNode.gain.setValueAtTime(0.35, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);
      osc.start();
      osc.stop(ctx.currentTime + 0.55);
    } else if (soundType === "success") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.1);
      osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.2);
      gainNode.gain.setValueAtTime(0.25, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);
      osc.start();
      osc.stop(ctx.currentTime + 0.55);
    } else if (soundType === "warning") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(330, ctx.currentTime);
      osc.frequency.setValueAtTime(220, ctx.currentTime + 0.15);
      gainNode.gain.setValueAtTime(0.3, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);
      osc.start();
      osc.stop(ctx.currentTime + 0.45);
    } else {
      osc.type = "sine";
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      gainNode.gain.setValueAtTime(0.2, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    }
  } catch (e) {
    // Audio pass on unsupported browsers
  }
}

// 🛡️ 2. SANITIZATION / HTML ESCAPING HELPER
export function escapeHTML(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// 3. HIGH-VISIBILITY FLOATING TOAST NOTIFICATION
export function showLiveToast(titleText, msgText, alertType = "info", iconClass = "fa-bell") {
  triggerAudioAlert(alertType);
  
  const newAlert = {
    id: Date.now(),
    title: titleText,
    message: msgText,
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    type: alertType,
    icon: iconClass
  };
  alertHistory.unshift(newAlert);
  if (alertHistory.length > 25) alertHistory.pop();
  updateNotificationCenterUI();
  
  const toastContainer = document.getElementById("liveToastContainer");
  if (!toastContainer) return;
  
  const toastElem = document.createElement("div");
  
  const colorMap = {
    kitchen: "bg-yellow-500 text-black border-yellow-600 shadow-xl",
    newOrder: "bg-purple-600 text-white border-purple-700 shadow-xl",
    success: "bg-green-600 text-white border-green-700 shadow-xl",
    warning: "bg-red-600 text-white border-red-700 shadow-xl",
    info: "bg-blue-600 text-white border-blue-700 shadow-xl"
  };
  const colorClass = colorMap[alertType] || "bg-gray-900 text-white border-gray-700 shadow-xl";
  
  toastElem.className = `p-4 rounded-2xl border-2 shadow-2xl flex items-center justify-between pointer-events-auto toast-animate ${colorClass}`;
  toastElem.innerHTML = `
    <div class="flex items-center gap-3">
      <div class="w-9 h-9 rounded-xl bg-black bg-opacity-20 flex items-center justify-center text-base font-bold flex-shrink-0">
        <i class="fa-solid ${escapeHTML(iconClass)}"></i>
      </div>
      <div>
        <h5 class="font-black text-sm leading-tight">${escapeHTML(titleText)}</h5>
        <p class="text-xs mt-0.5 font-medium leading-snug opacity-95">${escapeHTML(msgText)}</p>
      </div>
    </div>
    <button onclick="this.parentElement.remove()" class="text-white opacity-70 hover:opacity-100 p-1 text-sm ml-3 cursor-pointer">
      <i class="fa-solid fa-xmark"></i>
    </button>
  `;
  
  toastContainer.appendChild(toastElem);
  
  setTimeout(() => {
    if (toastElem.parentElement) {
      toastElem.style.opacity = "0";
      toastElem.style.transition = "opacity 0.4s ease";
      setTimeout(() => toastElem.remove(), 400);
    }
  }, 4500);
}

// 4. NOTIFICATION DRAWER
export function toggleNotificationPanel() {
  const panel = document.getElementById("notifPanel");
  if (!panel) return;
  panel.classList.toggle("hidden");
  const badge = document.getElementById("notifBadge");
  if (badge) badge.classList.add("hidden");
}

export function updateNotificationCenterUI() {
  const listElem = document.getElementById("notifListContainer");
  const badgeElem = document.getElementById("notifBadge");
  if (!listElem) return;
  
  if (alertHistory.length === 0) {
    listElem.innerHTML = `<p class="text-center text-gray-400 py-8 text-xs">දැනුම්දීම් කිසිවක් නැත...</p>`;
    if (badgeElem) badgeElem.classList.add("hidden");
    return;
  }
  
  if (badgeElem) {
    badgeElem.innerText = alertHistory.length;
    badgeElem.classList.remove("hidden");
  }
  
  listElem.innerHTML = "";
  alertHistory.forEach(item => {
    const row = document.createElement("div");
    row.className = "p-3 hover:bg-gray-50 flex items-start gap-2.5 transition";
    row.innerHTML = `
      <div class="w-7 h-7 rounded-lg bg-gray-100 flex items-center justify-center text-xs flex-shrink-0 mt-0.5">
        <i class="fa-solid ${escapeHTML(item.icon || 'fa-bell')}"></i>
      </div>
      <div class="flex-1">
        <div class="flex justify-between items-center">
          <h6 class="font-bold text-gray-800 text-xs">${escapeHTML(item.title)}</h6>
          <span class="text-[9px] text-gray-400">${escapeHTML(item.time)}</span>
        </div>
        <p class="text-[11px] text-gray-500 mt-0.5">${escapeHTML(item.message)}</p>
      </div>
    `;
    listElem.appendChild(row);
  });
}

export function clearAllNotifications() {
  alertHistory = [];
  updateNotificationCenterUI();
}

export function manualPurgeSystemMemory() {
  alertHistory = [];
  updateNotificationCenterUI();
  showLiveToast("🧹 RAM & Cache Cleaned", "පද්ධතියේ තාවකාලික මතකය (Cache) සාර්ථකව පිරිසිදු කරන ලදී.", "success", "fa-broom");
}

// 🛡️ SINHALA UTF-8 SAFE BASE64 ENCODER (FOR MOBILE APK DOWNLOADS)
function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

// 📱 MOBILE & APK ENVIRONMENT DETECTOR
function isMobileOrApkClient() {
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || !!(window.Capacitor || window.cordova);
}

// 🔌 DYNAMIC CAPACITOR PLUGIN LOCATOR
function findCapPlugin(keywords) {
  const plugins = window.Capacitor?.Plugins;
  if (!plugins) return null;
  for (const k of keywords) {
    if (plugins[k]) return plugins[k];
  }
  for (const key of Object.keys(plugins)) {
    const lower = key.toLowerCase();
    if (keywords.some(kw => lower.includes(kw.toLowerCase()))) {
      return plugins[key];
    }
  }
  return null;
}

// 5. ACCURATE SINHALA UTF-8 BOM CSV EXPORT HELPER (DESKTOP + NATIVE ANDROID APK)
export async function downloadCSVFile(csvContent, filename) {
  const BOM = "\uFEFF";
  const fullCsv = BOM + csvContent;

  // 1. Desktop PC / Browser Standard Download
  if (!isMobileOrApkClient() || (window.electronAPI && window.electronAPI.savePdf)) {
    const blob = new Blob([fullCsv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showLiveToast("📊 Report Exported", `${filename} සාර්ථකව Excel (CSV) ලෙස බාගත විය.`, "success", "fa-file-excel");
    return;
  }

  const CapFS = findCapPlugin(["Filesystem"]);
  const CapShare = findCapPlugin(["Share"]);
  const b64Csv = utf8ToBase64(fullCsv);

  // 2. Try Direct Save to Device Documents in Mobile APK
  let savedToDevice = false;
  if (CapFS) {
    try {
      await CapFS.writeFile({
        path: filename,
        data: b64Csv,
        directory: "DOCUMENTS",
        recursive: true
      });
      savedToDevice = true;
      showLiveToast("📊 Saved to Documents!", `${filename} ඔබේ Phone එකේ Documents ෆෝල්ඩරයට Save විය.`, "success", "fa-file-excel");
    } catch (docErr) {
      console.warn("Direct Documents write pass:", docErr);
    }
  }

  // 3. Mobile APK / WebView Export Hub Modal (Save / Share Real CSV / Copy)
  const existing = document.getElementById("mobileCsvExportModal");
  if (existing) existing.remove();

  const dataUri = `data:text/csv;charset=utf-8;base64,${b64Csv}`;
  const previewRows = csvContent.trim().split("\n").slice(0, 15);

  const modal = document.createElement("div");
  modal.id = "mobileCsvExportModal";
  modal.style.cssText = "position: fixed; top: 0; left: 0; right: 0; bottom: 0; z-index: 9999; background: rgba(0,0,0,0.8); display: flex; align-items: center; justify-content: center; padding: 12px; box-sizing: border-box;";
  modal.innerHTML = `
    <div style="background: #ffffff; border-radius: 20px; width: 100%; max-width: 520px; max-height: 86vh; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,0.4);">
      <div style="padding: 12px 16px; border-bottom: 1px solid #e5e7eb; display: flex; justify-content: space-between; align-items: center; background: #f9fafb; flex-shrink: 0;">
        <div style="min-width: 0; padding-right: 8px;">
          <h4 style="margin: 0; font-weight: 900; font-size: 14px; color: #1f2937; display: flex; align-items: center; gap: 6px;">
            <i class="fa-solid fa-file-excel" style="color: #16a34a;"></i> Excel / CSV Report Ready
          </h4>
          <p style="margin: 2px 0 0 0; font-size: 10px; color: ${savedToDevice ? '#16a34a' : '#6b7280'}; font-weight: 700; font-family: monospace; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
            ${savedToDevice ? '✅ Saved in Documents/' : ''}${escapeHTML(filename)}
          </p>
        </div>
        <button type="button" id="closeMobileCsvBtn" style="width: 34px; height: 34px; border-radius: 10px; background: #ef4444; color: #ffffff; border: none; display: flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; font-size: 15px;">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <div style="padding: 12px; flex: 1 1 auto; min-height: 0; overflow: auto; -webkit-overflow-scrolling: touch; background: #f8fafc; font-size: 10px; font-family: monospace; color: #334155; white-space: pre;">
${escapeHTML(previewRows.join("\n"))}${csvContent.trim().split("\n").length > 15 ? "\n... (තවත් පේළි ඇත)" : ""}
      </div>

      <div style="padding: 10px 12px; border-top: 1px solid #e5e7eb; background: #ffffff; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; font-size: 11px; font-weight: 700; flex-shrink: 0;">
        <a href="${dataUri}" download="${escapeHTML(filename)}" id="mobCsvDownloadBtn" style="padding: 10px 6px; background: #2563eb; color: #ffffff; border-radius: 10px; text-align: center; text-decoration: none; display: flex; align-items: center; justify-content: center; gap: 4px;">
          <i class="fa-solid fa-download"></i> Save CSV
        </a>
        <button type="button" id="mobCsvShareBtn" style="padding: 10px 6px; background: #16a34a; color: #ffffff; border: none; border-radius: 10px; display: flex; align-items: center; justify-content: center; gap: 4px; cursor: pointer;">
          <i class="fa-solid fa-share-nodes"></i> Share File
        </button>
        <button type="button" id="mobCsvCopyBtn" style="padding: 10px 6px; background: #1e293b; color: #ffffff; border: none; border-radius: 10px; display: flex; align-items: center; justify-content: center; gap: 4px; cursor: pointer;">
          <i class="fa-solid fa-copy"></i> Copy
        </button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
  modal.querySelector("#closeMobileCsvBtn").onclick = () => modal.remove();

  modal.querySelector("#mobCsvDownloadBtn").onclick = async (e) => {
    if (CapFS) {
      e.preventDefault();
      try {
        await CapFS.writeFile({ path: filename, data: b64Csv, directory: "DOCUMENTS", recursive: true });
        showLiveToast("📊 Saved!", `${filename} Documents ෆෝල්ඩරයට Save විය.`, "success", "fa-file-excel");
        return;
      } catch (err) {
        if (CapShare) {
          await CapFS.writeFile({ path: filename, data: b64Csv, directory: "CACHE" });
          const uriRes = await CapFS.getUri({ directory: "CACHE", path: filename });
          await CapShare.share({ title: filename, files: [uriRes.uri] });
          return;
        }
      }
    }
  };

  modal.querySelector("#mobCsvCopyBtn").onclick = async () => {
    try {
      await navigator.clipboard.writeText(csvContent);
      showLiveToast("📋 Copied!", "සම්පූර්ණ Excel දත්ත Clipboard එකට Copy විය.", "success", "fa-copy");
    } catch (e) {
      showLiveToast("⚠️ Copy Failed", "Copy කිරීමට අවසර නැත.", "warning", "fa-triangle-exclamation");
    }
  };

  modal.querySelector("#mobCsvShareBtn").onclick = async () => {
    if (CapFS && CapShare) {
      try {
        await CapFS.writeFile({ path: filename, data: b64Csv, directory: "CACHE" });
        const uriRes = await CapFS.getUri({ directory: "CACHE", path: filename });
        await CapShare.share({ title: filename, files: [uriRes.uri] });
        return;
      } catch (capShareErr) {
        console.warn("Cap CSV share pass:", capShareErr);
      }
    }
    try {
      const file = new File([fullCsv], filename, { type: "text/csv" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: filename, files: [file] });
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: filename, text: csvContent });
        return;
      }
    } catch (err) {
      if (err.name === "AbortError") return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`*${filename}*\n\n` + previewRows.join("\n"))}`, "_blank");
  };
}

// 📄 5.1 100% DIRECT DOWNLOAD VECTOR PDF REPORT GENERATOR (DESKTOP + NATIVE ANDROID APK)
export async function generateReportPDF({
  reportTitle = "Official Report",
  subtitle = "",
  columns = [],
  rows = [],
  summaryCards = [],
  orientation = "portrait"
}) {
  const hotelName = (currentTenantInfo?.hotelName || "RESTAURANT ERP").toUpperCase();
  const address = currentTenantInfo?.address || "";
  const phone = currentTenantInfo?.phone ? `Tel: ${currentTenantInfo.phone}` : "";
  const taxNo = currentTenantInfo?.taxNo ? `TIN/VAT: ${currentTenantInfo.taxNo}` : "";
  const printDate = new Date().toLocaleString();

  const isLandscape = orientation === "landscape";
  const pageSize = isLandscape ? "A4 landscape" : "A4 portrait";

  let summaryHtml = "";
  if (summaryCards && summaryCards.length > 0) {
    summaryHtml = `
      <div style="display: flex; gap: 12px; margin-bottom: 16px; flex-wrap: wrap;">
        ${summaryCards.map(c => `
          <div style="flex: 1; min-width: 140px; background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 10px 14px;">
            <div style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px;">${escapeHTML(c.label)}</div>
            <div style="font-size: 15px; font-weight: 900; color: ${c.color || '#0f172a'}; margin-top: 2px;">${escapeHTML(c.value)}</div>
          </div>
        `).join("")}
      </div>
    `;
  }

  let tableHeaderHtml = `<tr>${columns.map(col => `
    <th style="padding: 8px 10px; background: #1e293b; color: #ffffff; font-size: 10.5px; font-weight: 800; text-align: ${col.align || 'left'}; border: 1px solid #1e293b; text-transform: uppercase;">
      ${escapeHTML(col.label)}
    </th>
  `).join("")}</tr>`;

  let tableRowsHtml = rows.map((r, rIdx) => {
    const bg = rIdx % 2 === 0 ? "#ffffff" : "#f8fafc";
    return `<tr style="background: ${bg};">
      ${r.map((cell, cIdx) => {
        const align = columns[cIdx]?.align || 'left';
        const isBold = columns[cIdx]?.bold || false;
        return `
          <td style="padding: 7px 10px; font-size: 10px; color: #1e293b; text-align: ${align}; font-weight: ${isBold ? '800' : '500'}; border: 1px solid #e2e8f0; line-height: 1.35;">
            ${escapeHTML(String(cell !== null && cell !== undefined ? cell : '-'))}
          </td>
        `;
      }).join("")}
    </tr>`;
  }).join("");

  const bodyInnerHtml = `
    <!-- REPORT HEADER -->
    <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2.5px solid #0f172a; padding-bottom: 10px; margin-bottom: 12px; flex-wrap: wrap; gap: 8px;">
      <div>
        <h1 style="margin: 0; font-size: 18px; font-weight: 900; color: #0f172a; letter-spacing: 0.5px;">${escapeHTML(hotelName)}</h1>
        ${address ? `<div style="font-size: 10px; color: #475569; margin-top: 2px;">${escapeHTML(address)}</div>` : ''}
        <div style="font-size: 10px; color: #475569; margin-top: 1px;">
          ${phone ? `<span>${escapeHTML(phone)}</span> ` : ''}
          ${taxNo ? `| <span>${escapeHTML(taxNo)}</span>` : ''}
        </div>
      </div>
      <div style="text-align: right;">
        <h2 style="margin: 0; font-size: 14px; font-weight: 900; color: #2563eb; text-transform: uppercase;">${escapeHTML(reportTitle)}</h2>
        ${subtitle ? `<div style="font-size: 10px; font-weight: 700; color: #475569; margin-top: 2px;">${escapeHTML(subtitle)}</div>` : ''}
        <div style="font-size: 9px; color: #94a3b8; margin-top: 3px; font-mono;">Generated: ${escapeHTML(printDate)}</div>
      </div>
    </div>

    <!-- SUMMARY CARDS -->
    ${summaryHtml}

    <!-- MAIN DATA TABLE -->
    <div style="overflow-x: auto;">
      <table style="width: 100%; border-collapse: collapse; margin-top: 8px;">
        <thead>${tableHeaderHtml}</thead>
        <tbody>${tableRowsHtml}</tbody>
      </table>
    </div>

    <!-- REPORT FOOTER -->
    <div style="margin-top: 20px; padding-top: 8px; border-top: 1px dashed #cbd5e1; display: flex; justify-content: space-between; align-items: center; font-size: 9px; color: #64748b; flex-wrap: wrap; gap: 6px;">
      <div>*** Official System Generated Document - Restaurant ERP ***</div>
      <div style="font-weight: 800;">Powered by systems.lk | Hotline: 0760672029</div>
    </div>
  `;

  const fullHtml = `
    <!DOCTYPE html>
    <html lang="si">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${escapeHTML(reportTitle)}</title>
      <style>
        @page { size: ${pageSize}; margin: 12mm 10mm; }
        *, *::before, *::after { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Sinhala", Arial, sans-serif; color: #0f172a; background: #ffffff; margin: 0; padding: 12px; }
        table { width: 100%; border-collapse: collapse; margin-top: 8px; }
        tr { page-break-inside: avoid; }
      </style>
    </head>
    <body>${bodyInnerHtml}</body>
    </html>
  `;

  const cleanTitle = (reportTitle || "Report").replace(/[^\w\s\u0D80-\u0DFF-]/g, "").replace(/\s+/g, "_");
  const defaultFilename = `${cleanTitle}_${getLocalDateString()}.pdf`;
  const htmlFilename = `${cleanTitle}_${getLocalDateString()}.html`;

  // 1. ELECTRON DESKTOP APP (.exe) NATIVE DIRECT PDF SAVE
  if (window.electronAPI && window.electronAPI.savePdf) {
    try {
      showLiveToast("⏳ Generating PDF", "PDF ගොනුව සකස් කරමින් පවතී...", "info", "fa-spinner fa-spin");
      const res = await window.electronAPI.savePdf({
        htmlContent: fullHtml,
        filename: defaultFilename,
        orientation: orientation
      });

      if (res && res.success) {
        showLiveToast("📄 PDF Downloaded", `PDF ගොනුව සාර්ථකව බාගත විය.`, "success", "fa-file-pdf");
      } else if (res && !res.canceled) {
        showLiveToast("⚠️ PDF Error", res.error || "PDF සේව් කිරීම අසාර්ථකයි.", "warning", "fa-triangle-exclamation");
      }
      return;
    } catch (err) {
      console.warn("Electron native PDF error, using fallback:", err);
    }
  }

  // 2. MOBILE APK & WEB BROWSER INTERACTIVE VIEWER + NATIVE PDF EXPORT HUB
  if (isMobileOrApkClient()) {
    const existing = document.getElementById("mobileReportViewerModal");
    if (existing) existing.remove();

    const CapFS = findCapPlugin(["Filesystem"]);
    const CapShare = findCapPlugin(["Share"]);
    const CapPdf = findCapPlugin(["PdfGenerator"]);
    const CapPrinter = findCapPlugin(["Printer"]);

    const b64Html = utf8ToBase64(fullHtml);
    const dataHtmlUri = `data:text/html;charset=utf-8;base64,${b64Html}`;

    const modal = document.createElement("div");
    modal.id = "mobileReportViewerModal";
    modal.style.cssText = "position: fixed; top: 0; left: 0; right: 0; bottom: 0; z-index: 9999; background: rgba(0,0,0,0.82); display: flex; align-items: center; justify-content: center; padding: 10px; box-sizing: border-box;";
    modal.innerHTML = `
      <div style="background: #ffffff; border-radius: 20px; width: 100%; max-width: 850px; height: 86vh; max-height: 86vh; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.5);">
        <!-- Fixed Top Bar -->
        <div style="padding: 12px 14px; border-bottom: 1px solid #374151; display: flex; justify-content: space-between; align-items: center; background: #111827; color: #ffffff; flex-shrink: 0;">
          <div style="min-width: 0; padding-right: 10px;">
            <h4 style="margin: 0; font-weight: 900; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: flex; align-items: center; gap: 6px;">
              <i class="fa-solid fa-file-pdf" style="color: #f87171;"></i> ${escapeHTML(reportTitle)}
            </h4>
            <p style="margin: 2px 0 0 0; font-size: 10px; color: #9ca3af; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHTML(subtitle || printDate)}</p>
          </div>
          <button type="button" id="closeMobReportBtn" style="width: 34px; height: 34px; border-radius: 10px; background: #ef4444; color: #ffffff; border: none; display: flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; font-size: 15px;">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>

        <!-- Smooth Scrollable Full Report Body -->
        <div style="padding: 14px; flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: auto; -webkit-overflow-scrolling: touch; background: #ffffff; color: #111827;">
          ${bodyInnerHtml}
        </div>

        <!-- Fixed Bottom Action Buttons Bar -->
        <div style="padding: 10px 12px; border-top: 1px solid #e5e7eb; background: #f8fafc; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; font-size: 11px; font-weight: 700; flex-shrink: 0;">
          <button type="button" id="mobRepShareBtn" style="padding: 10px 8px; background: #16a34a; color: #ffffff; border: none; border-radius: 10px; display: flex; align-items: center; justify-content: center; gap: 6px; cursor: pointer;">
            <i class="fa-solid fa-share-nodes"></i> Share PDF / WhatsApp
          </button>
          <a href="${dataHtmlUri}" download="${escapeHTML(htmlFilename)}" id="mobRepDownloadBtn" style="padding: 10px 8px; background: #2563eb; color: #ffffff; border-radius: 10px; text-decoration: none; display: flex; align-items: center; justify-content: center; gap: 6px;">
            <i class="fa-solid fa-download"></i> Save PDF
          </a>
          <button type="button" id="mobRepPrintBtn" style="padding: 10px 8px; background: #dc2626; color: #ffffff; border: none; border-radius: 10px; display: flex; align-items: center; justify-content: center; gap: 6px; cursor: pointer;">
            <i class="fa-solid fa-print"></i> Print / PDF
          </button>
          <button type="button" id="mobRepCopyBtn" style="padding: 10px 8px; background: #1f2937; color: #ffffff; border: none; border-radius: 10px; display: flex; align-items: center; justify-content: center; gap: 6px; cursor: pointer;">
            <i class="fa-solid fa-copy"></i> Copy Text
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
    modal.querySelector("#closeMobReportBtn").onclick = () => modal.remove();

    // Helper: Generate Native Real PDF Base64 using Capgo PDF Generator
    const generateRealPdfBase64 = async () => {
      if (!CapPdf) return null;
      const res = await CapPdf.fromData({
        data: fullHtml,
        documentSize: "A4",
        orientation: isLandscape ? "landscape" : "portrait",
        type: "base64",
        fileName: defaultFilename
      });
      return res?.base64 || null;
    };

    // Build clean plain text summary for WhatsApp / Copy
    const buildSummaryText = () => {
      let txt = `📊 *${hotelName}*\n*${reportTitle}*\n${subtitle}\n-------------------\n`;
      if (summaryCards && summaryCards.length > 0) {
        summaryCards.forEach(c => { txt += `▪️ ${c.label}: *${c.value}*\n`; });
        txt += `-------------------\n`;
      }
      txt += columns.map(c => c.label).join(" | ") + "\n";
      rows.slice(0, 40).forEach(r => { txt += r.join(" | ") + "\n"; });
      if (rows.length > 40) txt += `... (+${rows.length - 40} more rows)\n`;
      return txt;
    };

    // 📥 SAVE REAL PDF TO DEVICE DOCUMENTS
    modal.querySelector("#mobRepDownloadBtn").onclick = async (e) => {
      if (CapFS) {
        e.preventDefault();
        try {
          showLiveToast("⏳ Saving PDF...", "PDF ගොනුව සකස් කරමින් පවතී...", "info", "fa-spinner fa-spin");
          const pdfB64 = await generateRealPdfBase64();
          const targetName = pdfB64 ? defaultFilename : htmlFilename;
          const targetData = pdfB64 || b64Html;

          try {
            await CapFS.writeFile({
              path: targetName,
              data: targetData,
              directory: "DOCUMENTS",
              recursive: true
            });
            showLiveToast("📄 Saved to Documents!", `${targetName} ඔබගේ Phone එකේ Documents ෆෝල්ඩරයට Save විය!`, "success", "fa-file-pdf");
            return;
          } catch (docErr) {
            if (CapShare) {
              await CapFS.writeFile({ path: targetName, data: targetData, directory: "CACHE" });
              const uriRes = await CapFS.getUri({ directory: "CACHE", path: targetName });
              await CapShare.share({ title: reportTitle, files: [uriRes.uri] });
              return;
            }
          }
        } catch (err) {
          console.warn("Native PDF save fallback:", err);
        }
      }
      showLiveToast("ℹ️ Save Notice", "ගොනුව Save කිරීමට 'Share PDF / WhatsApp' හෝ 'Print / PDF' භාවිත කරන්න.", "info", "fa-circle-info");
    };

    // 📲 SHARE REAL PDF FILE (OR FALLBACK TO WHATSAPP TEXT)
    modal.querySelector("#mobRepShareBtn").onclick = async () => {
      if (CapFS && CapShare) {
        try {
          showLiveToast("⏳ Preparing PDF...", "PDF ගොනුව Share කිරීමට සූදානම් වේ...", "info", "fa-spinner fa-spin");
          const pdfB64 = await generateRealPdfBase64();
          const targetName = pdfB64 ? defaultFilename : htmlFilename;
          const targetData = pdfB64 || b64Html;

          await CapFS.writeFile({ path: targetName, data: targetData, directory: "CACHE" });
          const uriRes = await CapFS.getUri({ directory: "CACHE", path: targetName });
          await CapShare.share({ title: reportTitle, files: [uriRes.uri] });
          return;
        } catch (capErr) {
          console.warn("Capacitor PDF share fallback:", capErr);
        }
      }
      try {
        const file = new File([fullHtml], htmlFilename, { type: "text/html" });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ title: reportTitle, files: [file] });
          return;
        }
        if (navigator.share) {
          await navigator.share({ title: reportTitle, text: buildSummaryText() });
          return;
        }
      } catch (err) {
        if (err.name === "AbortError") return;
      }
      window.open(`https://wa.me/?text=${encodeURIComponent(buildSummaryText())}`, "_blank");
    };

    // 📋 COPY TEXT
    modal.querySelector("#mobRepCopyBtn").onclick = async () => {
      try {
        await navigator.clipboard.writeText(buildSummaryText());
        showLiveToast("📋 Copied!", "වාර්තාවේ දත්ත Copy විය.", "success", "fa-copy");
      } catch (e) {
        showLiveToast("⚠️ Copy Failed", "Copy කිරීමට අවසර නැත.", "warning", "fa-triangle-exclamation");
      }
    };

    // 🖨️ NATIVE ANDROID PRINT MANAGER (SAVE AS PDF / WIFI PRINTER)
    modal.querySelector("#mobRepPrintBtn").onclick = async () => {
      if (CapPrinter) {
        try {
          await CapPrinter.printHtml({ name: reportTitle, html: fullHtml });
          return;
        } catch (printErr) {
          console.warn("CapPrinter fallback:", printErr);
        }
      }
      const iframe = document.createElement("iframe");
      iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
      document.body.appendChild(iframe);
      const doc = iframe.contentWindow.document;
      doc.open();
      doc.write(fullHtml);
      doc.close();
      iframe.contentWindow.focus();
      setTimeout(() => {
        try {
          iframe.contentWindow.print();
        } catch (e) {
          window.print();
        } finally {
          setTimeout(() => iframe.remove(), 2000);
        }
      }, 300);
    };
    return;
  }

  // 3. DESKTOP BROWSER FALLBACK
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow.document;
  doc.open();
  doc.write(fullHtml);
  doc.close();

  iframe.contentWindow.focus();
  setTimeout(() => {
    try {
      iframe.contentWindow.print();
    } catch (e) {
      console.warn("PDF print window pass:", e);
    } finally {
      setTimeout(() => iframe.remove(), 2000);
    }
  }, 350);
}
// 6. DEBOUNCE HELPER
export function debounce(func, wait = 250) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

// 6.1 SAFE TABLE IDENTIFIER MATCHER ("01"/"Table 01"/"T-01" match, "VIP-1" never collides with "01")
export function normalizeTableKey(val) {
  if (val === null || val === undefined) return "";
  const s = String(val).trim();
  if (!s) return "";
  const m = s.match(/^(?:table|tbl|t)?[\s\-_#]*0*(\d+)$/i);
  if (m) return `num_${parseInt(m[1], 10)}`;
  return `str_${s.toLowerCase()}`;
}

export function isSameTable(a, b) {
  const ka = normalizeTableKey(a);
  const kb = normalizeTableKey(b);
  return ka !== "" && ka === kb;
}
window.normalizeTableKey = normalizeTableKey;
window.isSameTable = isSameTable;

// 7. DATE FORMATTING UTILITIES (SRI LANKA LOCAL TIME SAFE)
export function getLocalDateString(d = new Date()) {
  const dateObj = typeof d === "string" ? new Date(d) : d;
  if (isNaN(dateObj.getTime())) return new Date().toISOString().split("T")[0];
  const pad = (n) => String(n).padStart(2, '0');
  return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}`;
}

export function formatDateTimeLocal(d = new Date()) {
  const dateObj = typeof d === "string" ? new Date(d) : d;
  if (isNaN(dateObj.getTime())) return "";
  const pad = (n) => String(n).padStart(2, '0');
  return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}T${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
}

export function formatCurrency(amount = 0) {
  const num = parseFloat(amount || 0);
  return `Rs. ${num.toFixed(2)}`;
}

// 🛡️ 8. ELECTRON-SAFE TOUCH-FRIENDLY CUSTOM INPUT PROMPT
export function showCustomInputModal(titleText, placeholderText = "", defaultValue = "", subtitleText = "විස්තරය ඇතුළත් කරන්න", iconClass = "fa-pen") {
  return new Promise((resolve) => {
    const existing = document.getElementById("globalCustomPromptModal");
    if (existing) existing.remove();

    const isWA = iconClass.includes("whatsapp");

    const overlay = document.createElement("div");
    overlay.id = "globalCustomPromptModal";
    overlay.className = "fixed inset-0 bg-black bg-opacity-70 z-50 flex items-center justify-center p-4";
    overlay.innerHTML = `
      <div class="bg-white rounded-3xl w-full max-w-sm p-6 shadow-2xl space-y-4 border border-gray-100 text-center">
        <div class="w-12 h-12 rounded-2xl ${isWA ? 'bg-green-100 text-green-600' : 'bg-blue-100 text-blue-600'} flex items-center justify-center mx-auto text-xl">
          <i class="${isWA ? 'fa-brands' : 'fa-solid'} ${escapeHTML(iconClass)}"></i>
        </div>
        <div>
          <h4 class="font-black text-base text-gray-800">${escapeHTML(titleText)}</h4>
          <p class="text-[11px] text-gray-400 mt-0.5">${escapeHTML(subtitleText)}</p>
        </div>
        <div class="flex gap-1.5 items-center">
          <input type="text" id="customPromptInputField" value="${escapeHTML(defaultValue)}" placeholder="${escapeHTML(placeholderText)}" class="flex-1 p-3 border-2 ${isWA ? 'border-green-400 bg-green-50/40 focus:border-green-600' : 'border-blue-400 bg-blue-50/40 focus:border-blue-600'} rounded-2xl text-center text-base font-bold outline-none text-gray-800 focus:bg-white transition">
          <button type="button" id="customPromptKbBtn" title="Touch Keyboard" class="p-3.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border-2 border-blue-200 rounded-2xl text-base cursor-pointer active:scale-95">
            <i class="fa-solid fa-keyboard"></i>
          </button>
        </div>
        <div class="flex justify-end gap-2 pt-2 text-xs font-bold border-t border-gray-100">
          <button type="button" id="customPromptCancelBtn" class="flex-1 py-2.5 rounded-xl border border-gray-300 text-gray-600 hover:bg-gray-100 transition cursor-pointer">Cancel</button>
          <button type="button" id="customPromptOkBtn" class="flex-1 py-2.5 rounded-xl ${isWA ? 'bg-green-600 hover:bg-green-700' : 'bg-blue-600 hover:bg-blue-700'} text-white shadow-md transition cursor-pointer">OK (Confirm)</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const input = overlay.querySelector("#customPromptInputField");
    if (input) {
      input.focus();
      input.select();
    }

    const cleanup = (resultVal) => {
      overlay.remove();
      if (window.electronAPI && window.electronAPI.fixFocus) {
        window.electronAPI.fixFocus();
      }
      resolve(resultVal);
    };

    overlay.querySelector("#customPromptOkBtn").onclick = () => cleanup(input.value.trim());
    overlay.querySelector("#customPromptCancelBtn").onclick = () => cleanup(null);
     overlay.querySelector("#customPromptKbBtn").onclick = () => {
  if (window.openTouchKeyboard) window.openTouchKeyboard("customPromptInputField", titleText, "text");
};
    input.onkeydown = (e) => {
      if (e.key === "Enter") cleanup(input.value.trim());
      if (e.key === "Escape") cleanup(null);
    };
  });
}

// 9. DIRECT WHATSAPP DESKTOP RECEIPT ENGINE
export async function sendInvoiceViaWhatsApp(invoiceData, hotelName = "Restaurant ERP", inputPhone = null) {
  let rawPhone = inputPhone;
  
  if (!rawPhone && invoiceData.customerPhone) {
    rawPhone = invoiceData.customerPhone;
  } else if (!rawPhone && invoiceData.payment && invoiceData.payment.customerPhone) {
    rawPhone = invoiceData.payment.customerPhone;
  }
  
  if (!rawPhone) {
    rawPhone = await showCustomInputModal("WhatsApp Bill Dispatch", "0771234567", "", "පාරිභෝගිකයාගේ WhatsApp අංකය ඇතුළත් කරන්න", "fa-whatsapp");
  }
  
  if (!rawPhone) {
    showLiveToast("ℹ️ WhatsApp Cancelled", "දුරකථන අංකයක් ඇතුළත් නොකළ නිසා WhatsApp නොයැවුණි.", "info", "fa-circle-info");
    return;
  }
  
  let cleanPhone = String(rawPhone).replace(/\D/g, "");
  if (cleanPhone.startsWith("0")) {
    cleanPhone = "94" + cleanPhone.substring(1);
  } else if (!cleanPhone.startsWith("94") && cleanPhone.length === 9) {
    cleanPhone = "94" + cleanPhone;
  }
  
  const dateStr = new Date(invoiceData.createdAt || Date.now()).toLocaleString();
  let itemsListText = "";
  
  (invoiceData.items || []).forEach(i => {
    const noteTag = i.note ? ` (${i.note})` : "";
    itemsListText += `▪️ ${i.name}${noteTag} x${i.qty} = Rs. ${(i.price * i.qty).toFixed(2)}\n`;
  });
  
  let message = `🍽️ *${hotelName.toUpperCase()}*\n`;
  message += `📜 *DIGITAL INVOICE: #${invoiceData.invoiceNumber}*\n`;
  message += `📅 Date: ${dateStr}\n`;
  message += `🏷️ Type: ${invoiceData.orderType} (Table: ${invoiceData.tableNo || 'N/A'})\n`;
  if (invoiceData.customerName) {
    message += `👤 Customer: ${invoiceData.customerName}\n`;
  }
  message += `------------------------------------\n`;
  message += `${itemsListText}`;
  message += `------------------------------------\n`;
  message += `Subtotal: Rs. ${parseFloat(invoiceData.subtotal || 0).toFixed(2)}\n`;
  
  if (parseFloat(invoiceData.discountAmount || 0) > 0) {
    message += `Bill Discount: -Rs. ${parseFloat(invoiceData.discountAmount).toFixed(2)}\n`;
  }
  if (parseFloat(invoiceData.loyaltyDiscount || 0) > 0) {
    message += `Loyalty Redeemed (${invoiceData.loyaltyPointsRedeemed || 0} Pts): -Rs. ${parseFloat(invoiceData.loyaltyDiscount).toFixed(2)}\n`;
  }

  if (parseFloat(invoiceData.scAmount || 0) > 0) {
  const scRate = erpState.settings?.scRate || 10;
  message += `Tax(${scRate}%): Rs. ${parseFloat(invoiceData.scAmount).toFixed(2)}\n`;
}
  if (parseFloat(invoiceData.vatAmount || 0) > 0) {
    message += `VAT: Rs. ${parseFloat(invoiceData.vatAmount).toFixed(2)}\n`;
  }
  if (parseFloat(invoiceData.cslAmount || 0) > 0) {
    message += `SSCL: Rs. ${parseFloat(invoiceData.cslAmount).toFixed(2)}\n`;
  }
  
  message += `*NET TOTAL: Rs. ${parseFloat(invoiceData.netTotal || 0).toFixed(2)}*\n`;
  
  const p = invoiceData.payment || { method: "cash" };
  if (p.method === "split") {
    message += `💳 Payment: SPLIT (Cash: Rs. ${parseFloat(p.splitCash || 0).toFixed(2)} + Card: Rs. ${parseFloat(p.splitCard || 0).toFixed(2)})\n`;
  } else {
    message += `💳 Payment: ${p.method.toUpperCase()}\n`;
  }

  if (invoiceData.loyaltyPointsRedeemed > 0 || invoiceData.loyaltyPointsEarned > 0 || invoiceData.customerId) {
    message += `------------------------------------\n`;
    message += `⭐ *LOYALTY REWARDS SUMMARY*\n`;
    if (invoiceData.loyaltyPointsRedeemed > 0) {
      message += `▪️ Points Redeemed: -${invoiceData.loyaltyPointsRedeemed} Pts (-Rs. ${parseFloat(invoiceData.loyaltyDiscount || 0).toFixed(2)})\n`;
    }
    if (invoiceData.loyaltyPointsEarned > 0) {
      message += `▪️ Points Earned Today: +${invoiceData.loyaltyPointsEarned} Pts\n`;
    }
    
    if (invoiceData.customerId && erpState.customers?.[invoiceData.customerId]) {
      const remainingBalance = erpState.customers[invoiceData.customerId].loyaltyPoints || 0;
      message += `▪️ *Your Available Balance:* ${remainingBalance} Points\n`;
    }
  }
  
  message += `------------------------------------\n`;
  message += `🙏 *Thank you for dining with us! Come again.*\n\n`;
  message += `_Software by systems.lk | Tel: 0760672029_`;
  
  if (window.electronAPI && window.electronAPI.openWhatsAppDirect) {
    try {
      const res = await window.electronAPI.openWhatsAppDirect({ phone: cleanPhone, text: message });
      if (res && res.success) {
        showLiveToast("📱 WhatsApp App Opened", `Invoice #${invoiceData.invoiceNumber} WhatsApp Desktop වෙත යවන ලදී.`, "success", "fa-brands fa-whatsapp");
        return;
      }
    } catch (err) {
      console.warn("Direct WhatsApp protocol pass:", err);
    }
  }

  const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
  window.open(waUrl, "_blank");
  showLiveToast("📱 WhatsApp Bill Ready", `Invoice #${invoiceData.invoiceNumber} WhatsApp වෙත යවන ලදී.`, "success", "fa-brands fa-whatsapp");
}

// 🔒 10. CRYPTOGRAPHIC PIN HASHING & VERIFICATION ENGINE (SHA-256)
export async function hashPin(pin) {
  if (!pin) return "";
  const str = String(pin).trim();
  const msgUint8 = new TextEncoder().encode(str);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyPin(enteredPin, storedHashOrPlain) {
  if (!enteredPin || !storedHashOrPlain) return false;
  const enteredClean = String(enteredPin).trim();
  const storedClean = String(storedHashOrPlain).trim();
  
  if (/^[a-f0-9]{64}$/i.test(storedClean)) {
    const enteredHashed = await hashPin(enteredClean);
    return enteredHashed === storedClean;
  }
  
  return enteredClean === storedClean;
}

// 🛡️ 11. ELECTRON WINDOWS DIALOG FOCUS-FREEZE PERMANENT SHIELD
if (typeof window !== 'undefined') {
  const _origConfirm = window.confirm;
  window.confirm = function(msg) {
    const res = _origConfirm.call(window, msg);
    // As soon as user clicks OK/Cancel, immediately auto-restore OS window focus!
    if (window.electronAPI && window.electronAPI.fixFocus) {
      window.electronAPI.fixFocus();
    }
    return res;
  };

  // Convert native blocking window.alert into live toast and restore focus
  window.alert = function(msg) {
    showLiveToast("⚠️ දැනුම්දීමයි", String(msg), "warning", "fa-circle-exclamation");
    if (window.electronAPI && window.electronAPI.fixFocus) {
      window.electronAPI.fixFocus();
    }
  };
}

// 🛡️ Global Window Assignments
window.escapeHTML = escapeHTML;
window.triggerAudioAlert = triggerAudioAlert;
window.showLiveToast = showLiveToast;
window.toggleNotificationPanel = toggleNotificationPanel;
window.clearAllNotifications = clearAllNotifications;
window.manualPurgeSystemMemory = manualPurgeSystemMemory;
window.downloadCSVFile = downloadCSVFile;
window.generateReportPDF = generateReportPDF;
window.sendInvoiceViaWhatsApp = sendInvoiceViaWhatsApp;
window.formatCurrency = formatCurrency;
window.getLocalDateString = getLocalDateString;
window.showCustomInputModal = showCustomInputModal;
window.hashPin = hashPin;
window.verifyPin = verifyPin;
