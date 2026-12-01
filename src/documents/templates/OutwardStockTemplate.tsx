import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { applyDocumentHeader } from '../shared/DocumentHeader';
import { applyDocumentFooter } from '../shared/DocumentFooter';
import {
  drawSinglePageSignatures,
  formatCurrencyRs,
  formatDocumentDate,
} from '../shared/documentHelpers';

export const applyOutwardStockTemplate = (doc: jsPDF, outward: any) => {
  const startY = applyDocumentHeader(doc, 'OUTWARD STOCK DOCUMENT');

  // 1. Dispatch Info Box (4 columns)
  const infoY = startY;
  doc.setDrawColor(209, 213, 219);
  doc.setLineWidth(0.3);
  doc.rect(15, infoY, 180, 14);
  doc.line(60, infoY, 60, infoY + 14);
  doc.line(105, infoY, 105, infoY + 14);
  doc.line(150, infoY, 150, infoY + 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(75, 85, 99);
  doc.text('Dispatch Number', 37.5, infoY + 4.5, { align: 'center' });
  doc.text('Outward Date', 82.5, infoY + 4.5, { align: 'center' });
  doc.text('Reference Number', 127.5, infoY + 4.5, { align: 'center' });
  doc.text('Status', 172.5, infoY + 4.5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(31, 41, 55);
  doc.text(outward.dispatchNo || 'N/A', 37.5, infoY + 10.5, { align: 'center' });
  doc.text(formatDocumentDate(outward.date), 82.5, infoY + 10.5, { align: 'center' });
  doc.text(outward.referenceNumber || 'N/A', 127.5, infoY + 10.5, { align: 'center' });

  const statusText = (outward.status || 'PROCESSING').toUpperCase();
  doc.setFillColor(243, 244, 246);
  doc.setDrawColor(209, 213, 219);
  const pillWidth = doc.getTextWidth(statusText) + 8;
  doc.roundedRect(172.5 - pillWidth / 2, infoY + 6.5, pillWidth, 5.5, 1.5, 1.5, 'FD');
  doc.text(statusText, 172.5, infoY + 10.3, { align: 'center' });

  // 2. Source Warehouse & Distributor/Buyer Panels
  const panelsY = infoY + 17;
  const rowStart = panelsY + 12.5;
  const rowGap = 5;
  const addrLineH = 3.8;

  doc.setFontSize(7.8);
  const whLabelText = outward.warehouseLabel || [outward.warehouseCode, outward.warehouseName].filter(Boolean).join(' - ') || 'N/A';
  const whAddrLines = doc.splitTextToSize(outward.warehouseAddress || 'N/A', 52);
  const custAddrLines = doc.splitTextToSize(outward.customerAddress || 'N/A', 52);
  const maxAddrLines = Math.max(2, whAddrLines.length, custAddrLines.length);
  const gstOffset = rowGap + maxAddrLines * addrLineH + 1.5;
  const phoneOffset = gstOffset + rowGap;
  const panelH = Math.max(36, 12.5 + phoneOffset + 4);

  // Left Panel: Warehouse
  doc.setDrawColor(209, 213, 219);
  doc.rect(15, panelsY, 87.5, panelH);
  doc.setFillColor(229, 231, 235);
  doc.rect(15, panelsY, 87.5, 7.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(31, 41, 55);
  doc.text('DISPATCH FROM (WAREHOUSE)', 18, panelsY + 5);

  doc.setFontSize(7.8);
  doc.setFont('helvetica', 'bold');
  doc.text('Warehouse', 18, rowStart);
  doc.text('Address', 18, rowStart + rowGap);
  doc.text('GSTIN', 18, rowStart + gstOffset);
  doc.text('Phone', 18, rowStart + phoneOffset);

  doc.setFont('helvetica', 'normal');
  doc.text(':', 40, rowStart);
  doc.text(':', 40, rowStart + rowGap);
  doc.text(':', 40, rowStart + gstOffset);
  doc.text(':', 40, rowStart + phoneOffset);

  doc.text(doc.splitTextToSize(whLabelText, 52)[0] || 'N/A', 43, rowStart);
  doc.text(whAddrLines, 43, rowStart + rowGap);
  doc.text(outward.warehouseGst || 'N/A', 43, rowStart + gstOffset);
  doc.text(outward.warehousePhone || 'N/A', 43, rowStart + phoneOffset);

  // Right Panel: Distributor / Buyer
  doc.setDrawColor(209, 213, 219);
  doc.rect(107.5, panelsY, 87.5, panelH);
  doc.setFillColor(229, 231, 235);
  doc.rect(107.5, panelsY, 87.5, 7.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(31, 41, 55);
  doc.text('DISTRIBUTOR / BUYER', 110.5, panelsY + 5);

  doc.setFontSize(7.8);
  doc.setFont('helvetica', 'bold');
  doc.text('Buyer Name', 110.5, rowStart);
  doc.text('Address', 110.5, rowStart + rowGap);
  doc.text('GSTIN', 110.5, rowStart + gstOffset);
  doc.text('Phone', 110.5, rowStart + phoneOffset);

  doc.setFont('helvetica', 'normal');
  doc.text(':', 133, rowStart);
  doc.text(':', 133, rowStart + rowGap);
  doc.text(':', 133, rowStart + gstOffset);
  doc.text(':', 133, rowStart + phoneOffset);

  doc.text(doc.splitTextToSize(outward.client || 'N/A', 52)[0] || 'N/A', 136, rowStart);
  doc.text(custAddrLines, 136, rowStart + rowGap);
  doc.text(outward.customerGst || 'N/A', 136, rowStart + gstOffset);
  doc.text(outward.customerPhone || 'N/A', 136, rowStart + phoneOffset);

  // 3. Logistics & Transport Details
  const transportY = panelsY + panelH + 3.5;
  const transportH = 25;
  doc.setDrawColor(209, 213, 219);
  doc.rect(15, transportY, 180, transportH);
  doc.setFillColor(229, 231, 235);
  doc.rect(15, transportY, 180, 7.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(31, 41, 55);
  doc.text('LOGISTICS & TRANSPORT DETAILS', 18, transportY + 5);

  const tRowStart = transportY + 12.5;
  const tGap = 5;
  doc.setFontSize(7.8);

  doc.setFont('helvetica', 'bold');
  doc.text('Transporter', 18, tRowStart);
  doc.text('LR / Challan No', 18, tRowStart + tGap);
  doc.text('Vehicle Number', 18, tRowStart + tGap * 2);

  doc.setFont('helvetica', 'normal');
  doc.text(':', 44, tRowStart);
  doc.text(':', 44, tRowStart + tGap);
  doc.text(':', 44, tRowStart + tGap * 2);
  doc.text(outward.transporter || 'N/A', 47, tRowStart);
  doc.text(outward.lrNumber || 'N/A', 47, tRowStart + tGap);
  doc.text(outward.vehicleNumber || 'N/A', 47, tRowStart + tGap * 2);

  doc.setFont('helvetica', 'bold');
  doc.text('Driver Name', 105, tRowStart);
  doc.text('Driver Mobile', 105, tRowStart + tGap);
  doc.text('Expected Delivery', 105, tRowStart + tGap * 2);

  doc.setFont('helvetica', 'normal');
  doc.text(':', 134, tRowStart);
  doc.text(':', 134, tRowStart + tGap);
  doc.text(':', 134, tRowStart + tGap * 2);
  doc.text(outward.driverName || 'N/A', 137, tRowStart);
  doc.text(outward.driverMobile || 'N/A', 137, tRowStart + tGap);
  doc.text(formatDocumentDate(outward.expectedDeliveryDate), 137, tRowStart + tGap * 2);

  // 4. Product Details Table
  const productY = transportY + transportH + 3.5;
  doc.setDrawColor(209, 213, 219);
  doc.setFillColor(229, 231, 235);
  doc.rect(15, productY, 180, 7.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(31, 41, 55);
  doc.text('PRODUCT DETAILS', 18, productY + 5);

  const products = Array.isArray(outward.products) ? outward.products : [];
  const transportCharges = Number(outward.transportCharges) || 0;
  const totalValue = Number(outward.totalValue) || 0;
  const itemsSubtotal = Math.max(0, totalValue - transportCharges);

  const tableData: any[] = products.map((p: any, i: number) => {
    const qty = Number(p.dispatchQty ?? p.quantity ?? 0);
    const rate = Number(p.rate ?? 0);
    return [
      String(i + 1),
      p.product || p.productName || 'N/A',
      p.batchNo || 'N/A',
      qty.toLocaleString('en-IN'),
      formatCurrencyRs(rate),
      formatCurrencyRs(qty * rate),
    ];
  });

  tableData.push([
    { content: 'Total', colSpan: 3, styles: { halign: 'right', fontStyle: 'bold', fillColor: [249, 250, 251] } },
    { content: (Number(outward.totalQuantity) || 0).toLocaleString('en-IN'), styles: { halign: 'right', fontStyle: 'bold', fillColor: [249, 250, 251] } },
    { content: '', styles: { fillColor: [249, 250, 251] } },
    { content: formatCurrencyRs(itemsSubtotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [249, 250, 251] } },
  ]);

  autoTable(doc, {
    startY: productY + 7.5,
    margin: { left: 15, right: 15 },
    tableWidth: 180,
    head: [['S. No.', 'Product', 'Batch No', 'Quantity', 'Rate', 'Value']],
    body: tableData,
    theme: 'grid',
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [31, 41, 55],
      fontStyle: 'bold',
      fontSize: 8,
      lineColor: [209, 213, 219],
      lineWidth: 0.3,
    },
    bodyStyles: {
      lineColor: [209, 213, 219],
      lineWidth: 0.3,
      textColor: [55, 65, 81],
      fontSize: 7.8,
      cellPadding: 3,
    },
    columnStyles: {
      0: { cellWidth: 14, halign: 'center' },
      1: { cellWidth: 58, halign: 'left' },
      2: { cellWidth: 34, halign: 'center' },
      3: { cellWidth: 22, halign: 'right' },
      4: { cellWidth: 24, halign: 'right' },
      5: { cellWidth: 28, halign: 'right' },
    },
  });

  // 5. Summary & Audit Box
  const summaryY = (doc as any).lastAutoTable.finalY + 4;
  const summaryH = 28;
  doc.setDrawColor(209, 213, 219);
  doc.rect(15, summaryY, 180, summaryH);
  doc.setFillColor(229, 231, 235);
  doc.rect(15, summaryY, 180, 7.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(31, 41, 55);
  doc.text('DISPATCH SUMMARY & AUDIT', 18, summaryY + 5);

  const sStart = summaryY + 12.5;
  doc.setFontSize(7.8);

  // Left: Counts & Audit Dates
  doc.setFont('helvetica', 'bold');
  doc.text('Total Items', 18, sStart);
  doc.text('Total Quantity', 18, sStart + 5);
  doc.text('Created / Updated', 18, sStart + 10);

  doc.setFont('helvetica', 'normal');
  doc.text(':', 48, sStart);
  doc.text(':', 48, sStart + 5);
  doc.text(':', 48, sStart + 10);
  doc.text(String(outward.itemsCount ?? products.length), 51, sStart);
  doc.text((Number(outward.totalQuantity) || 0).toLocaleString('en-IN'), 51, sStart + 5);
  doc.text(
    `${formatDocumentDate(outward.createdDate)} / ${formatDocumentDate(outward.lastUpdatedDate)}`,
    51,
    sStart + 10
  );

  // Right: Financial Breakdown
  doc.setFont('helvetica', 'bold');
  doc.text('Items Subtotal', 110, sStart);
  doc.text('Transport Charges', 110, sStart + 5);
  doc.text('Total Value', 110, sStart + 10);

  doc.setFont('helvetica', 'normal');
  doc.text(':', 142, sStart);
  doc.text(':', 142, sStart + 5);
  doc.text(':', 142, sStart + 10);
  doc.text(formatCurrencyRs(itemsSubtotal), 192, sStart, { align: 'right' });
  doc.text(formatCurrencyRs(transportCharges), 192, sStart + 5, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.text(formatCurrencyRs(totalValue), 192, sStart + 10, { align: 'right' });

  drawSinglePageSignatures(doc, summaryY + summaryH);
  applyDocumentFooter(doc);
};

export default function OutwardStockTemplate() {
  return null;
}
