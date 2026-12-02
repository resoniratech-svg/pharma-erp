import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ROLE_SUPER_ADMIN, ROLE_DISTRIBUTOR, ROLE_RETAILER } from '../../constants/roles';

export const applyInvoiceTemplate = (doc: jsPDF, invoice: any, role: string) => {
  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  
  // Formatters
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount || 0);
  };

  const numberToWords = (num: number): string => {
    return "Rupees " + formatCurrency(num) + " Only"; // Fallback if no specific words provided
  };

  const amountInWords = invoice.amountInWords || numberToWords(invoice.grandTotal || invoice.amount || invoice.netAmount || 0);

  // Colors
  const primaryBlue: [number, number, number] = [22, 60, 120]; // #163C78
  const darkGray: [number, number, number] = [51, 65, 85]; // slate-700
  const black: [number, number, number] = [15, 23, 42]; // slate-900
  const lightGray: [number, number, number] = [241, 245, 249]; // slate-100

  // --- HEADER SECTION ---
  let currentY = 15;
  
  doc.setFontSize(20);
  doc.setTextColor(...primaryBlue);
  doc.setFont('helvetica', 'bold');
  doc.text('MJ Healthcare', 15, currentY);
  
  doc.setFontSize(10);
  doc.setTextColor(...darkGray);
  doc.setFont('helvetica', 'italic');
  doc.text('Care. Innovate. Cure.', 15, currentY + 5);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text('Registered Office: 123 Healthcare Avenue, Mumbai, 400001', 15, currentY + 11);
  doc.text('GSTIN: 27AADCM1234N1Z1 | PAN: AADCM1234N | DL No: 20B/MH-MZ/123456', 15, currentY + 15);
  doc.text('Ph: +91 9876543210 | Email: info@mjhealthcare.in | Web: www.mjhealthcare.in', 15, currentY + 19);

  // TAX INVOICE Title (Center/Right aligned)
  doc.setFontSize(16);
  doc.setTextColor(...primaryBlue);
  doc.setFont('helvetica', 'bold');
  doc.text('TAX INVOICE', pageWidth - 15, currentY + 3, { align: 'right' });
  
  // Invoice Details Box (Top Right)
  doc.setFontSize(9);
  doc.setTextColor(...black);
  doc.setFont('helvetica', 'bold');
  doc.text('Invoice No:', pageWidth - 70, currentY + 10);
  doc.setFont('helvetica', 'normal');
  doc.text(invoice.invoiceNo || '-', pageWidth - 15, currentY + 10, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.text('Date:', pageWidth - 70, currentY + 15);
  doc.setFont('helvetica', 'normal');
  doc.text(invoice.date || '-', pageWidth - 15, currentY + 15, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.text('Due Date:', pageWidth - 70, currentY + 20);
  doc.setFont('helvetica', 'normal');
  doc.text(invoice.dueDate || '-', pageWidth - 15, currentY + 20, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.text('Order No:', pageWidth - 70, currentY + 25);
  doc.setFont('helvetica', 'normal');
  doc.text(invoice.orderNo || '-', pageWidth - 15, currentY + 25, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.text('Dispatch No:', pageWidth - 70, currentY + 30);
  doc.setFont('helvetica', 'normal');
  doc.text(invoice.dispatchNo || '-', pageWidth - 15, currentY + 30, { align: 'right' });
  
  doc.setFont('helvetica', 'bold');
  doc.text('Terms:', pageWidth - 70, currentY + 35);
  doc.setFont('helvetica', 'normal');
  doc.text(invoice.paymentTerms || '15 to 30 Days Credit', pageWidth - 15, currentY + 35, { align: 'right' });

  // Divider
  currentY += 40;
  doc.setDrawColor(200, 200, 200);
  doc.setLineWidth(0.5);
  doc.line(15, currentY, pageWidth - 15, currentY);
  
  currentY += 6;

  // --- ROLE BASED RESOLUTION ---
  let billToName = invoice.customerName || '';
  let billToCode = '';
  let billToAddress = invoice.customerAddress || invoice.address || '';
  let billToGst = invoice.gstin || invoice.buyerGst || invoice.gstNumber || '';
  let billToDl = '';
  const customerMobile = invoice.mobileNumber || invoice.customerMobile || invoice.mobile || '';

  const rName = invoice.retailer?.name || invoice.retailerName || invoice.retailer || '';
  const rCode = invoice.retailer?.code || invoice.retailerCode || '';
  const rAdd = invoice.retailer?.billingAddress || invoice.billingAddress || '';
  
  const dName = invoice.distributor?.name || invoice.distributorName || invoice.distributor || '';
  const dCode = invoice.distributor?.code || invoice.distributorCode || '';
  const dAdd = 'Distributor Address On Record';
  const dGst = '27DISTGST1234Z';

  if (!billToName) {
    if (role === ROLE_SUPER_ADMIN) {
      // Admin bills the distributor
      billToName = dName || 'Unknown Distributor';
      billToCode = dCode;
      billToAddress = dAdd;
      billToGst = billToGst || dGst;
      billToDl = invoice.buyerDl || '20B/DIST/999';
    } else {
      // Distributor bills the retailer OR Retailer views their own bill
      billToName = rName || 'Unknown Retailer';
      billToCode = rCode;
      billToAddress = rAdd;
      billToGst = billToGst || '27RETGST1234Z';
      billToDl = invoice.buyerDl || '20B/RET/888';
    }
  }

  // --- BILL TO & TRANSPORT GRID ---
  doc.setFontSize(10);
  doc.setTextColor(...primaryBlue);
  doc.setFont('helvetica', 'bold');
  doc.text('BILL TO:', 15, currentY);
  doc.text('TRANSPORT DETAILS:', pageWidth / 2, currentY);

  currentY += 6;
  doc.setFontSize(9);
  doc.setTextColor(...black);
  
  // Left Column: Bill To
  doc.setFont('helvetica', 'bold');
  doc.text(billToName, 15, currentY);
  
  let leftY = currentY + 5;
  if (customerMobile) {
    doc.setFont('helvetica', 'bold');
    doc.text(`Mobile: ${customerMobile}`, 15, leftY);
    leftY += 5;
  }
  if (billToCode) {
    doc.setFont('helvetica', 'normal');
    doc.text(`Account Code: ${billToCode}`, 15, leftY);
    leftY += 5;
  }
  
  const splitAddress = doc.splitTextToSize(billToAddress || 'Address on record', (pageWidth / 2) - 25);
  doc.setFont('helvetica', 'normal');
  doc.text(splitAddress, 15, leftY);
  
  const addressHeight = splitAddress.length * 4;
  if (billToGst) {
    doc.setFont('helvetica', 'bold');
    doc.text(`GSTIN: ${billToGst}`, 15, leftY + addressHeight);
    leftY += 5;
  }
  if (billToDl) {
    doc.setFont('helvetica', 'bold');
    doc.text(`DL No: ${billToDl}`, 15, leftY + addressHeight);
  }

  // Right Column: Transport
  const tX = pageWidth / 2;
  doc.setFont('helvetica', 'bold');
  doc.text('Mode:', tX, currentY);
  doc.setFont('helvetica', 'normal');
  doc.text(invoice.transportMode || 'Road', tX + 25, currentY);

  doc.setFont('helvetica', 'bold');
  doc.text('Company:', tX, currentY + 5);
  doc.setFont('helvetica', 'normal');
  doc.text(invoice.transportCompany || invoice.transporterName || invoice.transporter || 'Express Logistics', tX + 25, currentY + 5);

  doc.setFont('helvetica', 'bold');
  doc.text('Vehicle No:', tX, currentY + 10);
  doc.setFont('helvetica', 'normal');
  doc.text(invoice.vehicleNo || invoice.vehicleNumber || '-', tX + 25, currentY + 10);

  doc.setFont('helvetica', 'bold');
  doc.text('LR Number:', tX, currentY + 15);
  doc.setFont('helvetica', 'normal');
  doc.text(invoice.lrNumber || invoice.lrNo || '-', tX + 25, currentY + 15);

  doc.setFont('helvetica', 'bold');
  doc.text('Packages:', tX, currentY + 20);
  doc.setFont('helvetica', 'normal');
  doc.text(String(invoice.packagesCount || invoice.packages || invoice.numberOfPackages || '1'), tX + 25, currentY + 20);

  currentY += 25 + addressHeight;

  // --- PRODUCT TABLE ---
  const tableData = invoice.items?.map((item: any, index: number) => {
    const qty = Number(item.qty || item.quantity || 0);
    const ptr = Number(item.ptr || item.unitPrice || item.rate || 0);
    const discPct = Number(item.discountPercent || item.discountPct || item.discount || 0);
    const gstPct = Number(item.gstPercent || item.gstPct || item.gst || 0);
    const extraMargin = Number(item.extraMargin || 0);

    const baseAmt = qty * ptr * (1 - discPct / 100);
    const marginAmt = qty * extraMargin;
    const taxableAmt = item.taxableAmount !== undefined ? item.taxableAmount : (baseAmt + marginAmt);
    const gstAmt = item.gstAmount !== undefined ? item.gstAmount : (taxableAmt * gstPct / 100);
    const netAmt = item.total !== undefined ? item.total : (item.netAmount || (taxableAmt + gstAmt));

    return [
      (index + 1).toString(),
      item.productName ? `${item.productName}${extraMargin > 0 ? ` (+₹${extraMargin.toFixed(2)} Margin)` : ''}` : (item.description || '-'),
      item.batchNo || item.batchNumber || item.batch || '-',
      item.expiryDate || item.expiry || '-',
      item.hsnCode || item.hsn || '3004',
      `${gstPct}%`,
      qty.toString(),
      (item.freeQty !== undefined ? item.freeQty : item.freeQuantity || 0).toString(),
      formatCurrency(ptr + (extraMargin > 0 ? extraMargin : 0)),
      `${discPct}%`,
      formatCurrency(taxableAmt),
      formatCurrency(gstAmt),
      formatCurrency(netAmt)
    ];
  }) || [];

  autoTable(doc, {
    startY: currentY,
    head: [['S.No', 'Product Name', 'Batch', 'Expiry', 'HSN', 'GST%', 'Qty', 'Free', 'PTR', 'Dis%', 'Taxable', 'GST Amt', 'Net Amt']],
    body: tableData.length ? tableData : [['-', 'No items found', '-', '-', '-', '-', '-', '-', '-', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: { fillColor: primaryBlue, textColor: 255, fontStyle: 'bold', fontSize: 8 },
    styles: { fontSize: 8, cellPadding: 2, textColor: darkGray, lineColor: [226, 232, 240] },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' }, // SNo
      1: { cellWidth: 'auto' }, // Name
      2: { cellWidth: 15 }, // Batch
      3: { cellWidth: 12 }, // Expiry
      4: { cellWidth: 12 }, // HSN
      5: { cellWidth: 10, halign: 'right' }, // GST%
      6: { cellWidth: 10, halign: 'right' }, // Qty
      7: { cellWidth: 10, halign: 'right' }, // Free
      8: { cellWidth: 15, halign: 'right' }, // PTR
      9: { cellWidth: 10, halign: 'right' }, // Dis%
      10: { cellWidth: 18, halign: 'right' }, // Taxable
      11: { cellWidth: 15, halign: 'right' }, // GST Amt
      12: { cellWidth: 20, halign: 'right' }  // Net
    },
    alternateRowStyles: { fillColor: lightGray }
  });

  const finalY = (doc as any).lastAutoTable.finalY + 5;

  // --- SUMMARY SECTION ---
  const summaryX = pageWidth - 85;
  const valueX = pageWidth - 15;
  
  doc.setFontSize(8.5);
  
  const totQty = invoice.totalQuantity || invoice.items?.reduce((acc: number, item: any) => acc + (Number(item.qty || item.quantity) || 0), 0) || 0;
  
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...darkGray);
  doc.text('Total Quantity:', summaryX, finalY);
  doc.text(String(totQty), valueX, finalY, { align: 'right' });

  doc.text('Total Taxable Amount:', summaryX, finalY + 5.5);
  doc.text(formatCurrency(invoice.subTotal || invoice.totalTaxable || invoice.taxableAmount || invoice.subtotal || 0), valueX, finalY + 5.5, { align: 'right' });

  const cgst = invoice.cgstTotal || invoice.cgstAmount || (invoice.gstAmount ? invoice.gstAmount / 2 : 0);
  const sgst = invoice.sgstTotal || invoice.sgstAmount || (invoice.gstAmount ? invoice.gstAmount / 2 : 0);
  const igst = invoice.igstTotal || invoice.igstAmount || 0;

  doc.setFont('helvetica', 'normal');
  doc.text('CGST:', summaryX, finalY + 11);
  doc.text(formatCurrency(cgst), valueX, finalY + 11, { align: 'right' });
  
  doc.text('SGST:', summaryX, finalY + 16.5);
  doc.text(formatCurrency(sgst), valueX, finalY + 16.5, { align: 'right' });
  
  doc.text('IGST:', summaryX, finalY + 22);
  doc.text(formatCurrency(igst), valueX, finalY + 22, { align: 'right' });

  doc.text('Round Off:', summaryX, finalY + 27.5);
  doc.text(formatCurrency(invoice.roundOff || 0), valueX, finalY + 27.5, { align: 'right' });

  // Grand Total Highlight Box
  doc.setFillColor(...lightGray);
  doc.rect(summaryX - 3, finalY + 31.5, 73, 9, 'F');
  
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...primaryBlue);
  doc.text('GRAND TOTAL (INR):', summaryX, finalY + 37.5);
  doc.text(formatCurrency(invoice.grandTotal || invoice.netAmount || invoice.amount || 0), valueX, finalY + 37.5, { align: 'right' });

  // --- AMOUNT IN WORDS ---
  doc.setFontSize(8.5);
  doc.setTextColor(...black);
  doc.setFont('helvetica', 'bold');
  doc.text('AMOUNT IN WORDS:', 15, finalY + 6);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(...darkGray);
  
  const wordsSplit = doc.splitTextToSize(amountInWords, (pageWidth / 2) - 15);
  doc.text(wordsSplit, 15, finalY + 11);

  // --- BANK DETAILS, DISCLAIMER, DECLARATION & SIGNATURE ---
  const summaryHeight = 42;
  const summaryEndY = finalY + summaryHeight;
  const wordsEndY = finalY + 11 + (wordsSplit.length * 4);
  let bottomSectionY = Math.max(summaryEndY, wordsEndY) + 6;

  const totalRequiredHeight = 65;
  if (bottomSectionY + totalRequiredHeight > pageHeight - 15) {
    doc.addPage();
    bottomSectionY = 20;
  }

  // Subtle separator line above footer section
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.4);
  doc.line(15, bottomSectionY - 2, pageWidth - 15, bottomSectionY - 2);

  let curY = bottomSectionY + 4;

  // 1. BANK DETAILS
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...primaryBlue);
  doc.text('BANK DETAILS:', 15, curY);
  
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...black);
  doc.text('Bank Name: HDFC Bank', 15, curY + 4.5);
  doc.text('Account No: 50200012345678', 15, curY + 8.5);
  doc.text('IFSC Code: HDFC0001234', 15, curY + 12.5);
  doc.text('Branch: Nariman Point, Mumbai', 15, curY + 16.5);
  doc.text('UPI: mjhealth@hdfcbank', 15, curY + 20.5);

  // 2. DISCLAIMER (Under Bank Details)
  curY += 26;
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...primaryBlue);
  doc.text('DISCLAIMER / TERMS & CONDITIONS:', 15, curY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...darkGray);
  doc.text('1. Goods once sold will not be taken back or exchanged.', 15, curY + 4.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...black);
  doc.text('2. The amount should be paid in 15 days only.', 15, curY + 8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...darkGray);
  doc.text('3. All disputes are subject to Mumbai Jurisdiction.', 15, curY + 12.5);

  // 3. DECLARATION (Under Disclaimer)
  curY += 18;
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...primaryBlue);
  doc.text('DECLARATION:', 15, curY);
  
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...darkGray);
  doc.setFontSize(8);
  const declaration = "We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.";
  const decSplit = doc.splitTextToSize(declaration, pageWidth - 30);
  doc.text(decSplit, 15, curY + 4.5);

  // 4. SIGNATURE (After Declaration)
  curY += 12;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...black);
  doc.setFontSize(9);
  doc.text(`For ${invoice.companyName || 'MJ Healthcare'}`, pageWidth - 15, curY, { align: 'right' });
  
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...darkGray);
  doc.setFontSize(8);
  doc.text('Authorized Signatory', pageWidth - 15, curY + 12, { align: 'right' });

  // --- FOOTER ---
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7);
  doc.setTextColor(150, 150, 150);
  
  const genDate = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  const footerText = `Generated by MJ Healthcare ERP | ${genDate} | Computer Generated Invoice | Page 1 of 1`;
  doc.text(footerText, pageWidth / 2, pageHeight - 10, { align: 'center' });
};
