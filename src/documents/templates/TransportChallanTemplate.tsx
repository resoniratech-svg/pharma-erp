import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { applyDocumentHeader } from '../shared/DocumentHeader';
import { applyDocumentFooter } from '../shared/DocumentFooter';

export const applyTransportChallanTemplate = (doc: jsPDF, challan: any) => {
  
  

const startY = applyDocumentHeader(doc, 'TRANSPORT CHALLAN');

  // 4. Document Info Box
  const docInfoY = startY;
  doc.setDrawColor(209, 213, 219);
  doc.setLineWidth(0.3);
  doc.rect(15, docInfoY, 180, 15);
  
  // Vertical dividers
  doc.line(60, docInfoY, 60, docInfoY + 15);
  doc.line(105, docInfoY, 105, docInfoY + 15);
  doc.line(150, docInfoY, 150, docInfoY + 15);
  
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(75, 85, 99);
  doc.text('Challan No.', 37.5, docInfoY + 5, { align: 'center' });
  doc.text('Dispatch No.', 82.5, docInfoY + 5, { align: 'center' });
  doc.text('Challan Date', 127.5, docInfoY + 5, { align: 'center' });
  doc.text('Status', 172.5, docInfoY + 5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(31, 41, 55);
  doc.text(challan.challanNo || 'N/A', 37.5, docInfoY + 11, { align: 'center' });
  doc.text(challan.dispatchNo || 'N/A', 82.5, docInfoY + 11, { align: 'center' });
  doc.text(challan.challanDate || 'N/A', 127.5, docInfoY + 11, { align: 'center' });
  
  // Status Badge
  const statusText = (challan.status || 'GENERATED').toUpperCase();
  doc.setFillColor(243, 244, 246);
  doc.setDrawColor(209, 213, 219);
  const textWidth = doc.getTextWidth(statusText);
  const pillWidth = textWidth + 8;
  doc.roundedRect(172.5 - pillWidth / 2, docInfoY + 7, pillWidth, 6, 1.5, 1.5, 'FD');
  doc.text(statusText, 172.5, docInfoY + 11.2, { align: 'center' });

  // 5. Consignor & Consignee Panels
  const panelsY = docInfoY + 18;
  const rowStart = panelsY + 13;
  const rowGap = 5.5;
  const addrLineH = 4;

  doc.setFontSize(8);
  const whAddressText = challan.sourceWarehouseAddress || 'Industrial Area, MIDC,\nHyderabad, Telangana - 500501';
  const custAddressText = challan.deliveryAddress || 'N/A';
  const whAddrLines = doc.splitTextToSize(whAddressText, 48);
  const custAddrLines = doc.splitTextToSize(custAddressText, 52);
  const maxAddrLines = Math.max(2, whAddrLines.length, custAddrLines.length);
  const gstOffset = rowGap + maxAddrLines * addrLineH + 1.5;
  const phoneOffset = gstOffset + rowGap;
  const panelH = Math.max(38, 13 + phoneOffset + 4.5);
  
  // Consignor (Left)
  doc.setDrawColor(209, 213, 219);
  doc.rect(15, panelsY, 87.5, panelH);
  doc.setFillColor(229, 231, 235);
  doc.rect(15, panelsY, 87.5, 8, 'F');
  doc.rect(15, panelsY, 87.5, 8);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(31, 41, 55);
  doc.text('CONSIGNOR (WAREHOUSE)', 18, panelsY + 5.5);

  doc.setFontSize(8);
  const leftLabelX = 18;
  const leftColonX = 48;
  const leftValueX = 51;

  doc.setFont('helvetica', 'bold');
  doc.text('Warehouse Name', leftLabelX, rowStart);
  doc.text('Warehouse Address', leftLabelX, rowStart + rowGap);
  doc.text('GSTIN', leftLabelX, rowStart + gstOffset);
  doc.text('Phone', leftLabelX, rowStart + phoneOffset);

  doc.setFont('helvetica', 'normal');
  doc.text(':', leftColonX, rowStart);
  doc.text(':', leftColonX, rowStart + rowGap);
  doc.text(':', leftColonX, rowStart + gstOffset);
  doc.text(':', leftColonX, rowStart + phoneOffset);

  doc.text(doc.splitTextToSize(challan.sourceWarehouse || 'Main Warehouse', 48)[0] || 'Main Warehouse', leftValueX, rowStart);
  doc.text(whAddrLines, leftValueX, rowStart + rowGap);
  doc.text(challan.sourceWarehouseGst || '27AADCMJ1234H1Z5', leftValueX, rowStart + gstOffset);
  doc.text(challan.sourceWarehousePhone || '022-12345678', leftValueX, rowStart + phoneOffset);

  // Consignee (Right)
  doc.setDrawColor(209, 213, 219);
  doc.rect(107.5, panelsY, 87.5, panelH);
  doc.setFillColor(229, 231, 235);
  doc.rect(107.5, panelsY, 87.5, 8, 'F');
  doc.rect(107.5, panelsY, 87.5, 8);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(31, 41, 55);
  doc.text('CONSIGNEE (CUSTOMER)', 110.5, panelsY + 5.5);

  doc.setFontSize(8);
  const rightLabelX = 110.5;
  const rightColonX = 135;
  const rightValueX = 138;

  doc.setFont('helvetica', 'bold');
  doc.text('Customer Name', rightLabelX, rowStart);
  doc.text('Address', rightLabelX, rowStart + rowGap);
  doc.text('GSTIN', rightLabelX, rowStart + gstOffset);
  doc.text('Phone', rightLabelX, rowStart + phoneOffset);

  doc.setFont('helvetica', 'normal');
  doc.text(':', rightColonX, rowStart);
  doc.text(':', rightColonX, rowStart + rowGap);
  doc.text(':', rightColonX, rowStart + gstOffset);
  doc.text(':', rightColonX, rowStart + phoneOffset);

  doc.text(doc.splitTextToSize(challan.customer || 'N/A', 52)[0] || 'N/A', rightValueX, rowStart);
  doc.text(custAddrLines, rightValueX, rowStart + rowGap);
  doc.text(challan.gstNumber || 'N/A', rightValueX, rowStart + gstOffset);
  doc.text(challan.customerMobile || 'N/A', rightValueX, rowStart + phoneOffset);

  // 6. Transport Information
  const transportY = panelsY + panelH + 4;
  doc.setDrawColor(209, 213, 219);
  doc.rect(15, transportY, 180, 24);
  doc.setFillColor(229, 231, 235);
  doc.rect(15, transportY, 180, 7.5, 'F');
  doc.rect(15, transportY, 180, 7.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(31, 41, 55);
  doc.text('TRANSPORT INFORMATION', 18, transportY + 5.2);

  const tRowStart = transportY + 12.5;
  const tRowGap = 5;
  doc.setFontSize(8);

  // Transport Col 1
  const tLeftLabel = 18;
  const tLeftColon = 40;
  const tLeftValue = 43;
  
  doc.setFont('helvetica', 'bold');
  doc.text('Transporter', tLeftLabel, tRowStart);
  doc.text('Vehicle No.', tLeftLabel, tRowStart + tRowGap);
  doc.text('LR Number', tLeftLabel, tRowStart + tRowGap * 2);

  doc.setFont('helvetica', 'normal');
  doc.text(':', tLeftColon, tRowStart);
  doc.text(':', tLeftColon, tRowStart + tRowGap);
  doc.text(':', tLeftColon, tRowStart + tRowGap * 2);

  doc.text(challan.transporter || 'N/A', tLeftValue, tRowStart);
  doc.text(challan.vehicleNo || 'N/A', tLeftValue, tRowStart + tRowGap);
  doc.text(challan.lrNumber || 'N/A', tLeftValue, tRowStart + tRowGap * 2);

  // Transport Col 2
  const tRightLabel = 100;
  const tRightColon = 125;
  const tRightValue = 128;

  doc.setFont('helvetica', 'bold');
  doc.text('Driver Name', tRightLabel, tRowStart);
  doc.text('Driver Mobile', tRightLabel, tRowStart + tRowGap);

  doc.setFont('helvetica', 'normal');
  doc.text(':', tRightColon, tRowStart);
  doc.text(':', tRightColon, tRowStart + tRowGap);

  doc.text(challan.driverName || 'N/A', tRightValue, tRowStart);
  doc.text(challan.driverMobile || 'N/A', tRightValue, tRowStart + tRowGap);

  // 7. Product Details Table
  const productY = transportY + 28;
  doc.setDrawColor(209, 213, 219);
  doc.setFillColor(229, 231, 235);
  doc.rect(15, productY, 180, 8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(31, 41, 55);
  doc.text('PRODUCT DETAILS', 18, productY + 5.5);

  const tableData: any[] = challan.products ? challan.products.map((p: any, i: number) => [
    (i + 1).toString(),
    p.productName,
    p.batchNo,
    p.dispatchQty?.toString() || '0'
  ]) : [];

  // Add Total Quantity row spanning columns
  tableData.push([
    { content: 'Total Quantity', colSpan: 3, styles: { halign: 'right', fontStyle: 'bold', fillColor: [255, 255, 255] } },
    { content: challan.totalQty?.toString() || '0', styles: { halign: 'center', fontStyle: 'bold', fillColor: [255, 255, 255] } }
  ]);

  autoTable(doc, {
    startY: productY + 8,
    margin: { left: 15, right: 15 },
    tableWidth: 180,
    head: [['S. No.', 'Product Name', 'Batch Number', 'Quantity']],
    body: tableData,
    theme: 'grid',
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [31, 41, 55],
      fontStyle: 'bold',
      lineColor: [209, 213, 219],
      lineWidth: 0.3,
      halign: 'center'
    },
    bodyStyles: {
      lineColor: [209, 213, 219],
      lineWidth: 0.3,
      textColor: [55, 65, 81],
      fontSize: 8,
      cellPadding: 4
    },
    columnStyles: {
      0: { cellWidth: 18, halign: 'center' },
      1: { cellWidth: 87, halign: 'left' },
      2: { cellWidth: 42, halign: 'center' },
      3: { cellWidth: 33, halign: 'center' }
    }
  });

  // 8. Terms & Conditions
  const finalY = (doc as any).lastAutoTable.finalY + 4;
  const termsY = finalY;
  const termsH = 28;
  
  doc.setDrawColor(209, 213, 219);
  doc.rect(15, termsY, 180, termsH);
  doc.setFillColor(229, 231, 235);
  doc.rect(15, termsY, 180, 7.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(31, 41, 55);
  doc.text('TERMS & CONDITIONS', 18, termsY + 5.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(55, 65, 81);
  const tcLines = [
    '1. Goods once dispatched cannot be returned or exchanged without prior authorization.',
    '2. The transport company is responsible for the safe delivery of goods.',
    '3. Any discrepancies should be reported within 24 hours of receipt.',
    '4. Subject to local jurisdiction only.'
  ];
  tcLines.forEach((line, index) => {
    doc.text(line, 18, termsY + 12.5 + (index * 4.5));
  });

  // 9. Signature Block (keep on single page whenever space permits)
  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const termsBottom = termsY + termsH;
  const footerTop = pageHeight - 18;
  let sigY = termsBottom + 24;

  if (sigY > footerTop - 4) {
    doc.addPage();
    sigY = 42;
  } else {
    sigY = Math.min(Math.max(termsBottom + 24, footerTop - 16), footerTop - 6);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.3);

  const labels = ['Prepared By', 'Checked By', 'Receiver Signature', 'Authorized Signatory'];
  const totalWidth = pageWidth - 30;
  const colGap = 8;
  const sigColWidth = (totalWidth - colGap * (labels.length - 1)) / labels.length;

  labels.forEach((label, idx) => {
    const x1 = 15 + idx * (sigColWidth + colGap);
    const x2 = x1 + sigColWidth;
    doc.line(x1, sigY - 5, x2, sigY - 5);
    doc.text(label, x1 + sigColWidth / 2, sigY, { align: 'center' });
  });

  applyDocumentFooter(doc);
};

export default function TransportChallanTemplate() {
  return null;
}
