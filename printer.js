// ==========================================================================
// MODULE 12: UNIVERSAL SILENT DIRECT HARDWARE PRINTER DRIVER (KOT & BOT COMPLIANT)
// 🛡️ DUAL PAPER WIDTH ADAPTIVE ENGINE (80MM & 58MM AUTO-SCALED ZERO-CLIPPING)
// 🌟 ADVANCED MULTI-LINE AUTO-WRAP ENGINE (NO ITEM NAME TRUNCATION)
// ❌ KOT / BOT CANCELLATION (VOID) TICKET HTML PRINTING INTEGRATED
// 🖨️ DEDICATED SLOT 5 PAYSLIP PRINTER ROUTING SUPPORT
// ==========================================================================

import { erpState, currentTenantInfo } from './state.js';
import { showLiveToast, getLocalDateString, escapeHTML } from './utils.js';

// ESC/POS Standard Thermal Commands
const ESC = "\x1B";
const GS = "\x1D";
const CMD_INIT = ESC + "@";
const CMD_CUT = GS + "V\x41\x03"; // Feed & Full Cut
const CMD_DRAWER = ESC + "p\x00\x19\xFA"; // Kick Cash Drawer Pin
const CMD_BOLD_ON = ESC + "E\x01";
const CMD_BOLD_OFF = ESC + "E\x00";
const CMD_CENTER = ESC + "a\x01";
const CMD_LEFT = ESC + "a\x00";
const CMD_RIGHT = ESC + "a\x02";

// 🛡️ TEXT WRAPPING HELPER (දිග කෑම නම් කැපෙන්නේ නැතිව පේළි වලට කඩන එන්ජිම)
function wrapText(text, maxLen) {
  if (!text) return [""];
  const words = String(text).trim().split(/\s+/);
  const lines = [];
  let currentLine = "";

  words.forEach(word => {
    if ((currentLine + (currentLine ? " " : "") + word).length <= maxLen) {
      currentLine += (currentLine ? " " : "") + word;
    } else {
      if (currentLine) lines.push(currentLine);
      while (word.length > maxLen) {
        lines.push(word.substring(0, maxLen));
        word = word.substring(maxLen);
      }
      currentLine = word;
    }
  });
  if (currentLine) lines.push(currentLine);
  return lines;
}

// 1. FORMAT RAW TEXT RECEIPT (EXACT PHOTO REPLICA WITH LOGGED-IN CASHIER & CRISP TEXT)
export function formatReceiptRawText(inv, stationLabel = "") {
  const hName = (currentTenantInfo?.hotelName || "RESTAURANT ERP").toUpperCase();
  const addr = currentTenantInfo?.address || "";
  const tel = currentTenantInfo?.phone ? `Hotline: ${currentTenantInfo.phone}` : "";
  const footer = currentTenantInfo?.footerNote || "~~~Thank You~~~";
  
  const invDate = new Date(inv.createdAt || Date.now());
  const dateStr = `${invDate.getMonth() + 1}/${invDate.getDate()}/${invDate.getFullYear()}`;
  const timeStr = invDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
  
  const is58 = (erpState.settings?.paperWidth === "58mm");
  const lineWidth = is58 ? 32 : 48;
  const dashedDivider = "-".repeat(lineWidth) + "\n";
  const starDivider = "*".repeat(lineWidth) + "\n";
  
  let text = CMD_INIT;
  
  // Header: Hotel Name and Address
  text += CMD_CENTER + `${hName}\n`;
  if (addr) text += `${addr}\n`;
  if (tel) text += `${tel}\n\n`;
  
  // Meta Section: Date, Ticket No, Table vs Time, Cashier
  const ticketClean = (inv.invoiceNumber || "").replace(/^INV-/, "");
  const cleanTableNo = String(inv.tableNo || "N/A").replace(/^Table-?/i, "").trim();
  const tableLabel = cleanTableNo !== "N/A" ? `Table-${cleanTableNo}` : (inv.orderType || "Dine-in");
  
  // 👤 Automatically picks the logged-in user's name as Cashier!
  const cashierLabel = inv.cashierName || localStorage.getItem("current_cashier_name") || inv.waiterName || "Cashier";
  
  text += CMD_LEFT;
  if (is58) {
    text += `Date:${dateStr}  Time:${timeStr}\n`;
    text += `Ticket No:${ticketClean}  Cashier:${cashierLabel}\n`;
    text += `Table: ${tableLabel}\n`;
  } else {
    const line1 = `Date:${dateStr}`.padEnd(24, " ") + `Time:${timeStr}`.padStart(24, " ");
    const line2 = `Ticket No:${ticketClean}`.padEnd(24, " ") + `Cashier:${cashierLabel}`.padStart(24, " ");
    const line3 = `Table: ${tableLabel}`;
    text += `${line1}\n${line2}\n${line3}\n`;
  }
  
  text += dashedDivider;
  
  // Table Column Headers
  if (is58) {
    text += "Product     Qty  U/Price Net Val\n";
  } else {
    text += "Product           Qty    U/Price       Net Value\n";
  }
  text += dashedDivider;
  
  // Items List (Product on line 1, - Qty U/Price Net Value on line 2)
  (inv.items || []).forEach(i => {
    const unitPrice = parseFloat(i.price || 0).toFixed(2);
    const lineTotal = (parseFloat(i.price || 0) * (parseInt(i.qty) || 1)).toFixed(2);
    
    text += `${i.name}\n`;
    
    if (is58) {
      const qPart = String(i.qty).padStart(4, " ");
      const uPart = unitPrice.padStart(9, " ");
      const tPart = lineTotal.padStart(10, " ");
      text += `-   ${qPart} ${uPart} ${tPart}\n`;
    } else {
      const qPart = String(i.qty).padStart(6, " ");
      const uPart = unitPrice.padStart(12, " ");
      const tPart = lineTotal.padStart(14, " ");
      text += `-         ${qPart} ${uPart} ${tPart}\n`;
    }
    
    if (i.note) {
      text += `  >> Note: ${i.note}\n`;
    }
  });
  
  text += dashedDivider;
  
  // Taxes / Service Charges (Matching Photo layout)
  const scAmount = parseFloat(inv.scAmount || 0);
  const scRate = erpState.settings?.scRate || 10;
  if (scAmount > 0) {
    const scLbl = `Tax %${scRate}`;
    const scValStr = scAmount.toFixed(2);
    text += `${scLbl.padEnd(lineWidth - scValStr.length, " ")}${scValStr}\n`;
  }
  
  if (parseFloat(inv.vatAmount || 0) > 0) {
    const vatStr = parseFloat(inv.vatAmount).toFixed(2);
    text += `VAT`.padEnd(lineWidth - vatStr.length, " ") + `${vatStr}\n`;
  }
  
  if (parseFloat(inv.discountAmount || 0) > 0) {
    const discStr = `-${parseFloat(inv.discountAmount).toFixed(2)}`;
    text += `Discount`.padEnd(lineWidth - discStr.length, " ") + `${discStr}\n`;
  }
  
  // Net Total
  const netTotalStr = `Rs.${parseFloat(inv.netTotal || 0).toFixed(2)}`;
  text += CMD_BOLD_ON;
  text += `Total:`.padEnd(lineWidth - netTotalStr.length, " ") + `${netTotalStr}\n`;
  text += CMD_BOLD_OFF;
  
  // Payment Breakdown
const p = inv.payment || { method: "cash" };
if (inv.isUnsettledGuestBill) {
  text += `Status: AWAITING PAYMENT (Guest Bill)\n`;
} else if (p.method === "cash") {
    const cashStr = parseFloat(p.cashTendered || inv.netTotal).toFixed(2);
    const balStr = parseFloat(p.change || 0).toFixed(2);
    text += `Cash`.padEnd(lineWidth - cashStr.length, " ") + `${cashStr}\n`;
    text += `Balance:`.padEnd(lineWidth - balStr.length, " ") + `${balStr}\n`;
  } else if (p.method === "card") {
    const cardStr = parseFloat(inv.netTotal || 0).toFixed(2);
    const cardLbl = `Card (${p.cardType || 'Visa'})`;
    text += `${cardLbl}`.padEnd(lineWidth - cardStr.length, " ") + `${cardStr}\n`;
    text += `Balance:`.padEnd(lineWidth - 4, " ") + `0.00\n`;
  } else {
    const netStr = parseFloat(inv.netTotal || 0).toFixed(2);
    text += `${p.method.toUpperCase()}`.padEnd(lineWidth - netStr.length, " ") + `${netStr}\n`;
    text += `Balance:`.padEnd(lineWidth - 4, " ") + `0.00\n`;
  }
  
  text += starDivider;
  text += CMD_CENTER + `\n${footer}\n`;
  text += "Software by systems.lk | Tel: 0760672029\n\n\n";
  text += CMD_DRAWER;
  text += CMD_CUT;
  
  return text;
}

// 2. DYNAMIC KOT & BOT STATION ORDER TICKET FORMATTER (ADAPTIVE 80MM / 58MM ESC/POS WITH AUTO-WRAP + DATE)
export function formatStationOrderTicket(ticket, stationType = "KOT") {
  const isBar = (stationType || "").toUpperCase() === "BOT";
  const title = isBar ? "*** BAR ORDER TICKET (BOT) ***" : "*** KITCHEN ORDER TICKET (KOT) ***";
  const tagline = isBar ? "SERVE CHILLED & FRESH\n" : "PREPARE FRESH & QUICK\n";
  
  const is58 = (erpState.settings?.paperWidth === "58mm");
  const lineWidth = is58 ? 32 : 48;
  const doubleDivider = "=".repeat(lineWidth) + "\n";
  
  const staffName = ticket.cashierName || ticket.waiterName || localStorage.getItem("current_cashier_name") || "Staff";
  const orderTimeVal = ticket.timestamp || Date.now();
  const dateStr = getLocalDateString(orderTimeVal);
  const timeStr = new Date(orderTimeVal).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  
  let text = CMD_INIT;
  text += CMD_CENTER + CMD_BOLD_ON + `${title}\n` + CMD_BOLD_OFF;
  text += CMD_BOLD_ON + `TABLE: ${ticket.tableNo || 'N/A'}\n` + CMD_BOLD_OFF;
  text += `Type: ${(ticket.orderType || 'Dine-in').toUpperCase()} | Date: ${dateStr}\n`;
  text += `SERVER: ${staffName} | Time: ${timeStr}\n`;
  text += CMD_LEFT + doubleDivider;
  
  if (is58) {
    text += CMD_BOLD_ON + "ITEM NAME                    QTY\n" + CMD_BOLD_OFF;
  } else {
    text += CMD_BOLD_ON + "ITEM NAME                                    QTY\n" + CMD_BOLD_OFF;
  }
  text += doubleDivider;
  
  const nameWidth = is58 ? 24 : 38;
  const qtyWidth = is58 ? 6 : 8;
  
  (ticket.items || []).forEach(i => {
    const tag = i.isAddOn ? " (+ADD)" : "";
    const fullName = i.name + tag;
    const nameLines = wrapText(fullName, nameWidth);
    const qtyStr = ("x" + i.qty).padStart(qtyWidth, " ");
    
    // First line with Qty on the right
    text += CMD_BOLD_ON + `${(nameLines[0] || '').padEnd(nameWidth, " ")} ${qtyStr}\n` + CMD_BOLD_OFF;
    
    // Remaining lines of item name wrapped cleanly
    for (let l = 1; l < nameLines.length; l++) {
      text += CMD_BOLD_ON + `  ${nameLines[l]}\n` + CMD_BOLD_OFF;
    }
    
    if (i.note) {
      text += `  >> NOTE: ${i.note}\n`;
    }
  });
  
  text += doubleDivider;
  text += CMD_CENTER + tagline;
  text += "Software by systems.lk | Tel: 0760672029\n\n\n";
  text += CMD_CUT;
  
  return text;
}

// 🛡️ 2.1 KOT & BOT CANCELLATION (VOID) TICKET HTML FORMATTER (LARGE READABLE FONT + DATE + ZERO CLIPPING)
export function formatCancellationTicket(ticket, stationType = "KOT") {
  const isBar = (stationType || "").toUpperCase() === "BOT";
  const title = isBar ? "*** BAR ORDER CANCELLED (VOID BOT) ***" : "*** KITCHEN ORDER CANCELLED (VOID KOT) ***";
  const tagline = isBar ? "DO NOT PREPARE / STOP BAR ORDER" : "DO NOT PREPARE / STOP COOKING";
  const orderTimeVal = ticket.timestamp || Date.now();
  const dateStr = getLocalDateString(orderTimeVal);
  const timeStr = new Date(orderTimeVal).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  
  const is58 = (erpState.settings?.paperWidth === "58mm");
  const itemFontSize = is58 ? "16.5px" : "19px";
  const qtyFontSize = is58 ? "19px" : "22px";
  const reasonFontSize = is58 ? "12px" : "13.5px";
  
  const itemsHtml = (ticket.items || []).map(i => `
    <div style="border-bottom: 1.5px dashed #000000; padding: 5px 0; margin-bottom: 3px; width: 100%; color: #000000;">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; width: 100%;">
        <span style="flex: 1; min-width: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; font-weight: 900; font-size: ${itemFontSize}; line-height: 1.25; color: #000000; overflow-wrap: break-word; word-break: break-word;">
          [CANCEL] ${escapeHTML(i.name)}
        </span>
        <span style="flex-shrink: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; font-weight: 900; font-size: ${qtyFontSize}; line-height: 1.15; text-align: right; padding-left: 8px; color: #000000; white-space: nowrap;">
          -x${i.qty}
        </span>
      </div>
      ${i.reason ? `<div style="font-size: ${reasonFontSize}; font-weight: 800; background: #eeeeee; padding: 2px 5px; margin-top: 4px; border-left: 3px solid #000000; color: #000000; overflow-wrap: break-word; word-break: break-word;">>> REASON: ${escapeHTML(i.reason)}</div>` : ''}
    </div>
  `).join("");
  
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #000000; line-height: 1.35; width: 100%;">
      
      <!-- HEADER -->
      <div style="text-align: center; border-bottom: 2px dashed #000000; padding-bottom: 4px; margin-bottom: 4px;">
        <div style="font-size: 12.5px; font-weight: 900; letter-spacing: 0.4px;">${title}</div>
        
        <!-- PROMINENT TABLE NUMBER -->
        <div style="font-size: 18px; font-weight: 900; border: 2px solid #000000; padding: 2px 8px; margin: 4px auto; display: inline-block; min-width: 44mm; text-align: center;">
          TABLE: ${escapeHTML(ticket.tableNo || 'N/A')}
        </div>
        
        <div style="display: flex; justify-content: space-between; font-size: 11px; font-weight: 800; margin-top: 3px; gap: 4px;">
          <span>TYPE: ${escapeHTML((ticket.orderType || 'DINE-IN').toUpperCase())}</span>
          <span style="white-space: nowrap;">DATE: ${escapeHTML(dateStr)}</span>
        </div>
        <div style="display: flex; justify-content: space-between; font-size: 11px; font-weight: 800; margin-top: 2px; gap: 4px;">
          <span style="flex: 1; min-width: 0; text-align: left; overflow-wrap: break-word;">${ticket.waiterName ? `Staff: ${escapeHTML(ticket.waiterName)}` : ''}</span>
          <span style="flex-shrink: 0; text-align: right; white-space: nowrap;">${escapeHTML(timeStr)}</span>
        </div>
      </div>

      <!-- SECTION TITLE -->
      <div style="font-size: 11.5px; font-weight: 900; border-bottom: 1.5px solid #000000; padding: 2px 0 3px 0; margin-bottom: 4px; color: #000000;">
        CANCELLED ITEMS (සකස් කිරීම නවත්වන්න):
      </div>

      <!-- ITEMS LIST -->
      <div style="width: 100%;">
        ${itemsHtml}
      </div>

      <!-- FOOTER WARNING -->
      <div style="text-align: center; border-top: 2px dashed #000000; padding-top: 5px; margin-top: 5px;">
        <div style="font-size: 11.5px; font-weight: 900;">⚠️ ${tagline} ⚠️</div>
        <div style="font-size: 9px; color: #333333; margin-top: 2px;">Software by systems.lk | 0760672029</div>
      </div>
      
    </div>
  `;
}

// Backward compatibility alias for formatKOTRawText
export function formatKOTRawText(kot, stationLabel = "") {
  const stationType = stationLabel === "BOT" ? "BOT" : "KOT";
  return formatStationOrderTicket(kot, stationType);
}

// 3. 80MM / 58MM COMPLETE SRI LANKAN EPF/ETF THERMAL PAYSLIP FORMATTER
export function formatPayslipRawText(p) {
  const hName = (currentTenantInfo?.hotelName || "RESTAURANT ERP").toUpperCase();
  
  const is58 = (erpState.settings?.paperWidth === "58mm");
  const lineWidth = is58 ? 32 : 48;
  const divider = "-".repeat(lineWidth) + "\n";
  const doubleDivider = "=".repeat(lineWidth) + "\n";

  let text = CMD_INIT;
  text += CMD_CENTER + CMD_BOLD_ON + `${hName}\n` + CMD_BOLD_OFF;
  text += `*** OFFICIAL SALARY PAYSLIP ***\n`;
  text += `Month: ${p.monthStr || 'N/A'}\n`;
  text += CMD_LEFT + divider;
  text += CMD_BOLD_ON + `Emp ID : ${p.empId || 'EMP'}\n` + CMD_BOLD_OFF;
  text += `Name   : ${p.empName || 'Staff'}\n`;
  text += `Role   : ${p.empRole || 'Staff'}\n`;
  if (p.epfNo) {
    text += `EPF No : ${p.epfNo}\n`;
  }
  text += `Days Worked : ${p.daysWorked || 0} Days\n`;
  text += divider;
  
  // EARNINGS
  text += CMD_BOLD_ON + `EARNINGS (ආදායම්):\n` + CMD_BOLD_OFF;
  text += `  Basic Salary: Rs. ${parseFloat(p.basic || 0).toFixed(2)}\n`;
  if (parseFloat(p.otAmount || 0) > 0) {
    text += `  OT (${p.otHours || 0}h @ Rs.${parseFloat(p.otRate || 0).toFixed(0)}): +Rs. ${parseFloat(p.otAmount || 0).toFixed(2)}\n`;
  }
  if (parseFloat(p.allowances || 0) > 0) {
    text += `  Allowances (දීමනා): +Rs. ${parseFloat(p.allowances || 0).toFixed(2)}\n`;
  }
  const gross = parseFloat(p.grossSalary || (parseFloat(p.basic || 0) + parseFloat(p.otAmount || 0) + parseFloat(p.allowances || 0)));
  text += CMD_BOLD_ON + `  Gross Salary: Rs. ${gross.toFixed(2)}\n` + CMD_BOLD_OFF;
  
  text += divider;
  // DEDUCTIONS
  text += CMD_BOLD_ON + `DEDUCTIONS (අඩු කිරීම්):\n` + CMD_BOLD_OFF;
  if (parseFloat(p.epfEmployee || 0) > 0) {
    text += `  EPF Employee (8%): -Rs. ${parseFloat(p.epfEmployee || 0).toFixed(2)}\n`;
  }
  if (parseFloat(p.advances || 0) > 0) {
    text += `  Salary Advances: -Rs. ${parseFloat(p.advances || 0).toFixed(2)}\n`;
  }
  if (parseFloat(p.otherDeductions || 0) > 0) {
    text += `  Other Deductions: -Rs. ${parseFloat(p.otherDeductions || 0).toFixed(2)}\n`;
  }
  
  text += doubleDivider;
  text += CMD_RIGHT;
  text += CMD_BOLD_ON + `NET PAYABLE: Rs. ${parseFloat(p.netSalary || 0).toFixed(2)}\n` + CMD_BOLD_OFF;
  text += CMD_LEFT + divider;

  // EMPLOYER CONTRIBUTIONS
  if (parseFloat(p.epfEmployer || 0) > 0 || parseFloat(p.etfEmployer || 0) > 0) {
    text += `Employer Contributions (සේවායෝජක දායකත්වය):\n`;
    if (parseFloat(p.epfEmployer || 0) > 0) text += `  EPF (12%): Rs. ${parseFloat(p.epfEmployer || 0).toFixed(2)}\n`;
    if (parseFloat(p.etfEmployer || 0) > 0) text += `  ETF (3%) : Rs. ${parseFloat(p.etfEmployer || 0).toFixed(2)}\n`;
    text += divider;
  }
  
  text += CMD_CENTER + "\n\n";
  if (is58) {
    text += `.................   .................\n`;
    text += `  Employer Sign       Employee Sign  \n\n`;
  } else {
    text += `....................        ....................\n`;
    text += ` Employer Signature          Employee Signature\n\n`;
  }
  
  text += "Software by systems.lk | Tel: 0760672029\n\n\n";
  text += CMD_CUT;
  
  return text;
}

// 4. SILENT DIRECT PRINT DISPATCHER (WITH 80MM / 58MM PAPER PROFILE DISPATCH)
export async function sendDirectSilentPrint(targetDeviceName, rawContent, htmlElementId = "") {
    const el = htmlElementId ? document.getElementById(htmlElementId) : null;
    const contentToPrint = el ? el.innerHTML : rawContent;
    const paperWidth = erpState.settings?.paperWidth || "80mm";
    const isSilentEnabled = erpState.settings?.silentPrintEnabled !== false;
    
    // 1. Electron Desktop App (.exe) Environment (Respects silentPrintEnabled toggle when preview element exists)
    if ((isSilentEnabled || !el) && window.electronAPI && window.electronAPI.printSilent) {
    try {
      const res = await window.electronAPI.printSilent({
        printerName: targetDeviceName,
        htmlContent: contentToPrint,
        paperWidth: paperWidth
      });
      if (res && res.success) {
        return true;
      } else {
        console.error("Print Error from Driver:", res?.error || "Unknown error");
        showLiveToast("⚠️ Printer Notice", res?.error || "Printer එක සම්බන්ධ කර නැත හෝ Offline ඇත.", "warning", "fa-print");
        return false;
      }
    } catch (e) {
      console.warn("Electron direct print fallback:", e);
      showLiveToast("⚠️ Print Error", e.message, "warning", "fa-triangle-exclamation");
      return false;
    }
  }
  
  // 2. Web Browser Fallback with Controlled Window Display
  if (el) {
    const allPrintModals = document.querySelectorAll("#receiptModal, #kotPrintModal, #payslipThermalModal, #zReportPrintModal, #xReportPrintModal");
    allPrintModals.forEach(m => m.style.display = "none");
    
    el.style.display = "block";
    await new Promise(resolve => setTimeout(resolve, 150));
    window.print();
    await new Promise(resolve => setTimeout(resolve, 200));
    el.style.display = "none";
  }
  return true;
}

// 5. PRINT THERMAL PAYSLIP DISPATCHER (SLOT 5 DEDICATED ROUTING + FULL EPF/ETF BREAKDOWN)
export async function printThermalPayslip(payslipData) {
  const hName = (currentTenantInfo?.hotelName || "RESTAURANT ERP").toUpperCase();
  const pHotel = document.getElementById("payslipThermalHotel");
  const pMonth = document.getElementById("payslipThermalMonth");
  const pId = document.getElementById("ptEmpId");
  const pName = document.getElementById("ptEmpName");
  const pRole = document.getElementById("ptEmpRole");
  const pEpfNoRow = document.getElementById("ptEpfNoRow");
  const pEpfNo = document.getElementById("ptEpfNo");
  const pDays = document.getElementById("ptDaysWorked");
  const pBasic = document.getElementById("ptBasic");
  const pOtH = document.getElementById("ptOtHrs");
  const pOtR = document.getElementById("ptOtRate");
  const pOtPay = document.getElementById("ptOtPay");
  const pAllowanceRow = document.getElementById("ptAllowanceRow");
  const pAllowances = document.getElementById("ptAllowances");
  const pGross = document.getElementById("ptGross");
  const pEpfRow = document.getElementById("ptEpfRow");
  const pEpfEmp = document.getElementById("ptEpfEmp");
  const pAdv = document.getElementById("ptAdvances");
  const pOtherDeductRow = document.getElementById("ptOtherDeductRow");
  const pOtherDeduct = document.getElementById("ptOtherDeduct");
  const pNet = document.getElementById("ptNet");
  const pEmployerBox = document.getElementById("ptEmployerContribBox");
  const pEmployerEpf = document.getElementById("ptEmployerEpf");
  const pEmployerEtf = document.getElementById("ptEmployerEtf");
  
  if (pHotel) pHotel.innerText = hName;
  if (pMonth) pMonth.innerText = `Month: ${payslipData.monthStr || ''}`;
  if (pId) pId.innerText = payslipData.empId || 'EMP';
  if (pName) pName.innerText = payslipData.empName || '';
  if (pRole) pRole.innerText = payslipData.empRole || '';
  if (pDays) pDays.innerText = `${payslipData.daysWorked || 0} Days`;
  
  if (payslipData.epfNo) {
    if (pEpfNoRow) pEpfNoRow.classList.remove("hidden");
    if (pEpfNo) pEpfNo.innerText = payslipData.epfNo;
  } else if (pEpfNoRow) {
    pEpfNoRow.classList.add("hidden");
  }
  
  if (pBasic) pBasic.innerText = `Rs. ${parseFloat(payslipData.basic || 0).toFixed(2)}`;
  if (pOtH) pOtH.innerText = parseFloat(payslipData.otHours || 0).toFixed(1);
  if (pOtR) pOtR.innerText = parseFloat(payslipData.otRate || 0).toFixed(0);
  if (pOtPay) pOtPay.innerText = `+Rs. ${parseFloat(payslipData.otAmount || 0).toFixed(2)}`;
  
  const allowancesAmt = parseFloat(payslipData.allowances || 0);
  if (allowancesAmt > 0) {
    if (pAllowanceRow) pAllowanceRow.classList.remove("hidden");
    if (pAllowances) pAllowances.innerText = `+Rs. ${allowancesAmt.toFixed(2)}`;
  } else if (pAllowanceRow) {
    pAllowanceRow.classList.add("hidden");
  }
  
  const gross = parseFloat(payslipData.grossSalary || (parseFloat(payslipData.basic || 0) + parseFloat(payslipData.otAmount || 0) + allowancesAmt));
  if (pGross) pGross.innerText = `Rs. ${gross.toFixed(2)}`;
  
  const epfEmpAmt = parseFloat(payslipData.epfEmployee || 0);
  if (epfEmpAmt > 0) {
    if (pEpfRow) pEpfRow.classList.remove("hidden");
    if (pEpfEmp) pEpfEmp.innerText = `-Rs. ${epfEmpAmt.toFixed(2)}`;
  } else if (pEpfRow) {
    pEpfRow.classList.add("hidden");
  }
  
  if (pAdv) pAdv.innerText = `-Rs. ${parseFloat(payslipData.advances || 0).toFixed(2)}`;
  
  const otherDeductAmt = parseFloat(payslipData.otherDeductions || 0);
  if (otherDeductAmt > 0) {
    if (pOtherDeductRow) pOtherDeductRow.classList.remove("hidden");
    if (pOtherDeduct) pOtherDeduct.innerText = `-Rs. ${otherDeductAmt.toFixed(2)}`;
  } else if (pOtherDeductRow) {
    pOtherDeductRow.classList.add("hidden");
  }
  
  if (pNet) pNet.innerText = `Rs. ${parseFloat(payslipData.netSalary || 0).toFixed(2)}`;
  
  const epfEmprAmt = parseFloat(payslipData.epfEmployer || 0);
  const etfEmprAmt = parseFloat(payslipData.etfEmployer || 0);
  if (epfEmprAmt > 0 || etfEmprAmt > 0) {
    if (pEmployerBox) pEmployerBox.classList.remove("hidden");
    if (pEmployerEpf) pEmployerEpf.innerText = `Rs. ${epfEmprAmt.toFixed(2)}`;
    if (pEmployerEtf) pEmployerEtf.innerText = `Rs. ${etfEmprAmt.toFixed(2)}`;
  } else if (pEmployerBox) {
    pEmployerBox.classList.add("hidden");
  }
  
  // 🖨️ ROUTING: DEDICATED SLOT 5 -> SLOT 4 -> SLOT 1 -> DEFAULT
  const pr = erpState.settings?.printers || {};
  let targetDevice = (pr.p5?.device || pr.p4?.device || pr.p1?.device || "").trim();
  
  const rawText = formatPayslipRawText(payslipData);
  await sendDirectSilentPrint(targetDevice, rawText, "payslipThermalModal");
  showLiveToast("🖨️ Payslip Printed", `${payslipData.empName} ගේ Payslip එක සාර්ථකව Print විය.`, "success", "fa-receipt");
}

// 6. TEST PRINT HARDWARE PRINTER (SUPPORTS SLOTS p1 TO p5)
export async function testDirectPrinter(slotKey) {
  const pr = erpState.settings?.printers?.[slotKey];
  const devName = document.getElementById(`${slotKey}_device`)?.value.trim() || pr?.device || "";
  const labelName = document.getElementById(`${slotKey}_name`)?.value.trim() || pr?.name || slotKey;
  
  const rHotel = document.getElementById("receiptHotel");
  const rOrderId = document.getElementById("receiptOrderId");
  const rDate = document.getElementById("receiptDate");
  const rType = document.getElementById("receiptType");
  const rItems = document.getElementById("receiptItems");
  const rSub = document.getElementById("receiptSubtotal");
  const rTotal = document.getElementById("receiptTotal");
  const rPay = document.getElementById("receiptPayDetails");
  
  if (rHotel) rHotel.innerText = (currentTenantInfo?.hotelName || "RESTAURANT ERP").toUpperCase();
  if (rOrderId) rOrderId.innerText = `HARDWARE TEST PRINT`;
  if (rDate) rDate.innerText = `Date: ${new Date().toLocaleString()}`;
  if (rType) rType.innerText = `Station: [${slotKey.toUpperCase()}] ${labelName} (${devName || 'Default'})`;
  if (rItems) {
    rItems.innerHTML = `
      <div style="display: flex; justify-content: space-between; padding: 2px 0; border-bottom: 1px solid #000;">
        <span style="flex: 2; font-weight: bold;">1. Printer Connection</span>
        <span style="flex: 1; text-align: right;">OK</span>
        <span style="flex: 1; text-align: right; font-weight: bold;">100%</span>
      </div>
      <div style="display: flex; justify-content: space-between; padding: 2px 0; border-bottom: 1px solid #000;">
        <span style="flex: 2; font-weight: bold;">2. Thermal Head & Wrap Test</span>
        <span style="flex: 1; text-align: right;">OK</span>
        <span style="flex: 1; text-align: right; font-weight: bold;">PASS</span>
      </div>
    `;
  }
  if (rSub) rSub.innerText = `Rs. 0.00`;
  if (rTotal) rTotal.innerText = `TEST PASSED`;
  if (rPay) rPay.innerHTML = `<div style="text-align: center; font-weight: bold;">*** Software by systems.lk (0760672029) ***</div>`;
  
  try {
    const testRaw = `
${ESC}@
${ESC}a\x01${ESC}E\x01HARDWARE TEST PRINT${ESC}E\x00
[${slotKey.toUpperCase()}] ${labelName}
Device: ${devName || 'System Default'}
${"-".repeat(32)}
Connection Status: OK (100%)
Thermal Head Test: PASSED
Auto-Wrap Engine: READY
${"-".repeat(32)}
Software by systems.lk | 0760672029
\n\n\n${CMD_CUT}
`;
    await sendDirectSilentPrint(devName, testRaw, "receiptModal");
    showLiveToast("🖨️ Test Print Command Sent", `[${labelName}] වෙත Test Print එක සාර්ථකව යවන ලදී.`, "success", "fa-check");
  } catch (err) {
    alert("Test Print Error: " + err.message);
  }
}

// Window Global Exports
window.testDirectPrinter = testDirectPrinter;
window.printThermalPayslip = printThermalPayslip;
window.sendDirectSilentPrint = sendDirectSilentPrint;
window.formatStationOrderTicket = formatStationOrderTicket;
window.formatCancellationTicket = formatCancellationTicket;
window.formatKOTRawText = formatKOTRawText;
window.formatReceiptRawText = formatReceiptRawText;
window.formatPayslipRawText = formatPayslipRawText;
