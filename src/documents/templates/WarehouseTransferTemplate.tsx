import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { applyDocumentHeader } from '../shared/DocumentHeader';
import { applyDocumentFooter } from '../shared/DocumentFooter';
import { drawSinglePageSignatures, formatDocumentDate } from '../shared/documentHelpers';

export const applyWarehouseTransferTemplate = (doc: jsPDF, transfer: any) => {
  const startY = applyDocumentHeader(doc, 'WAREHOUSE TRANSFER DOCUMENT');

  // 1. Transfer Info Strip (3 columns)
  const infoY = startY;
  doc.setDrawColor(209, 213, 219);
  doc.setLineWidth(0.3);
  doc.rect(15, infoY, 180, 14);
  doc.line(75, infoY, 75, infoY + 14);
  doc.line(135, infoY, 135, infoY + 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(75, 85, 99);
  doc.text('Transfer Number', 45, infoY + 4.5, { align: 'center' });
  doc.text('Transfer Date', 105, infoY + 4.5, { align: 'center' });
  doc.text('Status', 165, infoY + 4.5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(31, 41, 55);
  doc.text(transfer.transferNo || 'N/A', 45, infoY + 10.5, { align: 'center' });
  doc.text(formatDocumentDate(transfer.date), 105, infoY + 10.5, { align: 'center' });

  const statusText = (transfer.status || 'IN TRANSIT').toUpperCase();
  doc.setFillColor(243, 244, 246);
  doc.setDrawColor(209, 213, 219);
  const pillWidth = doc.getTextWidth(statusText) + 8;
  doc.roundedRect(165 - pillWidth / 2, infoY + 6.5, pillWidth, 5.5, 1.5, 1.5, 'FD');
  doc.text(statusText, 165, infoY + 10.3, { align: 'center' });

  // 2. From Location & To Location Panels
  const panelsY = infoY + 17;
  const rowStart = panelsY + 12.5;
  const rowGap = 5;
  const addrLineH = 3.8;

  doc.setFontSize(7.8);
  const fromAddrLines = doc.splitTextToSize(transfer.fromWarehouseAddress || 'N/A', 52);
  const toAddrLines = doc.splitTextToSize(transfer.toWarehouseAddress || 'N/A', 52);
  const maxAddrLines = Math.max(2, fromAddrLines.length, toAddrLines.length);
  const gstOffset = rowGap + maxAddrLines * addrLineH + 1.5;
  const phoneOffset = gstOffset + rowGap;
  const panelH = Math.max(36, 12.5 + phoneOffset + 4);

  // Left Panel: From Warehouse
  doc.setDrawColor(209, 213, 219);
  doc.rect(15, panelsY, 87.5, panelH);
  doc.setFillColor(229, 231, 235);
  doc.rect(15, panelsY, 87.5, 7.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(31, 41, 55);
  doc.text('FROM LOCATION (SOURCE)', 18, panelsY + 5);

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

  doc.text(doc.splitTextToSize(transfer.fromWarehouseLabel || transfer.fromWarehouseName || 'N/A', 52)[0] || 'N/A', 43, rowStart);
  doc.text(fromAddrLines, 43, rowStart + rowGap);
  doc.text(transfer.fromWarehouseGst || 'N/A', 43, rowStart + gstOffset);
  doc.text(transfer.fromWarehousePhone || 'N/A', 43, rowStart + phoneOffset);

  // Right Panel: To Warehouse
  doc.setDrawColor(209, 213, 219);
  doc.rect(107.5, panelsY, 87.5, panelH);
  doc.setFillColor(229, 231, 235);
  doc.rect(107.5, panelsY, 87.5, 7.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(31, 41, 55);
  doc.text('TO LOCATION (DESTINATION)', 110.5, panelsY + 5);

  doc.setFontSize(7.8);
  doc.setFont('helvetica', 'bold');
  doc.text('Warehouse', 110.5, rowStart);
  doc.text('Address', 110.5, rowStart + rowGap);
  doc.text('GSTIN', 110.5, rowStart + gstOffset);
  doc.text('Phone', 110.5, rowStart + phoneOffset);

  doc.setFont('helvetica', 'normal');
  doc.text(':', 132.5, rowStart);
  doc.text(':', 132.5, rowStart + rowGap);
  doc.text(':', 132.5, rowStart + gstOffset);
  doc.text(':', 132.5, rowStart + phoneOffset);

  doc.text(doc.splitTextToSize(transfer.toWarehouseLabel || transfer.toWarehouseName || 'N/A', 52)[0] || 'N/A', 135.5, rowStart);
  doc.text(toAddrLines, 135.5, rowStart + rowGap);
  doc.text(transfer.toWarehouseGst || 'N/A', 135.5, rowStart + gstOffset);
  doc.text(transfer.toWarehousePhone || 'N/A', 135.5, rowStart + phoneOffset);

  // 3. Remarks Strip
  const remarksY = panelsY + panelH + 3.5;
  doc.setFontSize(7.8);
  const remarkLines = doc.splitTextToSize(transfer.remarks || 'N/A', 150);
  const remarksH = Math.max(11, 5 + remarkLines.length * 4);
  doc.setDrawColor(209, 213, 219);
  doc.rect(15, remarksY, 180, remarksH);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(31, 41, 55);
  doc.text('Remarks:', 18, remarksY + 6);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(55, 65, 81);
  doc.text(remarkLines, 38, remarksY + 6);

  // 4. Product Details Table
  const productY = remarksY + remarksH + 3.5;
  doc.setDrawColor(209, 213, 219);
  doc.setFillColor(229, 231, 235);
  doc.rect(15, productY, 180, 7.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(31, 41, 55);
  doc.text('PRODUCT DETAILS', 18, productY + 5);

  const products = Array.isArray(transfer.products) ? transfer.products : [];
  const tableData: any[] = products.map((p: any, i: number) => [
    String(i + 1),
    p.productName || p.product || 'N/A',
    p.batchNo || 'N/A',
    (Number(p.transferQty ?? p.quantity ?? 0)).toLocaleString('en-IN'),
  ]);

  tableData.push([
    { content: 'Total Quantity', colSpan: 3, styles: { halign: 'right', fontStyle: 'bold', fillColor: [249, 250, 251] } },
    { content: (Number(transfer.totalQuantity) || 0).toLocaleString('en-IN'), styles: { halign: 'right', fontStyle: 'bold', fillColor: [249, 250, 251] } },
  ]);

  autoTable(doc, {
    startY: productY + 7.5,
    margin: { left: 15, right: 15 },
    tableWidth: 180,
    head: [['S. No.', 'Product', 'Batch No', 'Transfer Quantity']],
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
      0: { cellWidth: 16, halign: 'center' },
      1: { cellWidth: 86, halign: 'left' },
      2: { cellWidth: 42, halign: 'center' },
      3: { cellWidth: 36, halign: 'right' },
    },
  });

  // 5. Summary & Audit Box
  const summaryY = (doc as any).lastAutoTable.finalY + 4;
  const summaryH = 24;
  doc.setDrawColor(209, 213, 219);
  doc.rect(15, summaryY, 180, summaryH);
  doc.setFillColor(229, 231, 235);
  doc.rect(15, summaryY, 180, 7.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(31, 41, 55);
  doc.text('SUMMARY & AUDIT INFORMATION', 18, summaryY + 5);

  const sStart = summaryY + 12.5;
  doc.setFontSize(7.8);

  doc.setFont('helvetica', 'bold');
  doc.text('Total Items', 18, sStart);
  doc.text('Total Quantity', 18, sStart + 5);
  doc.setFont('helvetica', 'normal');
  doc.text(':', 46, sStart);
  doc.text(':', 46, sStart + 5);
  doc.text(String(transfer.itemsCount ?? products.length), 49, sStart);
  doc.setFont('helvetica', 'bold');
  doc.text((Number(transfer.totalQuantity) || 0).toLocaleString('en-IN'), 49, sStart + 5);

  doc.setFont('helvetica', 'bold');
  doc.text('Created By / On', 105, sStart);
  doc.text('Updated By / On', 105, sStart + 5);
  doc.setFont('helvetica', 'normal');
  doc.text(':', 136, sStart);
  doc.text(':', 136, sStart + 5);
  doc.text(
    `${transfer.createdBy || 'System'} (${formatDocumentDate(transfer.createdDate)})`,
    139,
    sStart
  );
  doc.text(
    `${transfer.lastUpdatedBy || 'System'} (${formatDocumentDate(transfer.lastUpdatedDate)})`,
    139,
    sStart + 5
  );

  drawSinglePageSignatures(doc, summaryY + summaryH);
  applyDocumentFooter(doc);
};

export default function WarehouseTransferTemplate() {
  return null;
}
