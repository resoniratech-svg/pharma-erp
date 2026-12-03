import * as XLSX from 'xlsx';

export type VisitImportType = 'doctor' | 'chemist' | 'stockist' | 'chemist_stockist';

export interface ParsedDoctorVisitRow {
  mrCode?: string;
  mrName?: string;
  doctorName: string;
  specialty: string;
  clinic: string;
  mobile: string;
  visitDate: string;
  visitTime: string;
  visitType: string;
  doctorClass: string;
  prescriptionPotential: string;
  productsDiscussed: string;
  samplesGiven: number;
  nextFollowUp: string;
  remarks: string;
  status: string;
}

export interface ParsedStockistVisitRow {
  mrCode?: string;
  mrName?: string;
  partyType: 'STOCKIST';
  visitCategory: 'Stockist';
  stockistName: string;
  stockistType: string;
  location: string;
  mobile: string;
  visitDate: string;
  visitTime: string;
  visitType: string;
  stockistClass: string;
  productsDiscussed: string;
  samplesGiven: number;
  businessPotential: string;
  nextFollowUp: string;
  remarks: string;
  status: string;
}

const formatExcelDate = (raw: unknown): string => {
  if (raw === undefined || raw === null || raw === '') return '';
  if (typeof raw === 'number' && !isNaN(raw)) {
    const dt = new Date(Math.round((raw - 25569) * 86400 * 1000));
    return isNaN(dt.getTime()) ? '' : dt.toISOString().split('T')[0];
  }
  const str = String(raw).trim();
  if (/^\d{2}-\d{2}-\d{4}$/.test(str)) {
    const [d, m, y] = str.split('-');
    return `${y}-${m}-${d}`;
  }
  const dt = new Date(str);
  return isNaN(dt.getTime()) ? str : dt.toISOString().split('T')[0];
};

const getColumnValue = (row: Record<string, any>, aliases: string[]): string => {
  const keys = Object.keys(row);
  for (const alias of aliases) {
    const exact = keys.find((k) => k.trim().toLowerCase() === alias.toLowerCase());
    if (exact !== undefined && row[exact] !== undefined && row[exact] !== null && String(row[exact]).trim() !== '') {
      return String(row[exact]).trim();
    }
  }
  for (const alias of aliases) {
    const partial = keys.find((k) => k.trim().toLowerCase().includes(alias.toLowerCase()));
    if (partial !== undefined && row[partial] !== undefined && row[partial] !== null && String(row[partial]).trim() !== '') {
      return String(row[partial]).trim();
    }
  }
  return '';
};

const getRawColumnValue = (row: Record<string, any>, aliases: string[]): unknown => {
  const keys = Object.keys(row);
  for (const alias of aliases) {
    const exact = keys.find((k) => k.trim().toLowerCase() === alias.toLowerCase());
    if (exact !== undefined && row[exact] !== undefined && row[exact] !== null && String(row[exact]).trim() !== '') {
      return row[exact];
    }
  }
  for (const alias of aliases) {
    const partial = keys.find((k) => k.trim().toLowerCase().includes(alias.toLowerCase()));
    if (partial !== undefined && row[partial] !== undefined && row[partial] !== null && String(row[partial]).trim() !== '') {
      return row[partial];
    }
  }
  return '';
};

export function downloadVisitTemplate(type: VisitImportType, includeMrColumn: boolean) {
  const today = new Date().toISOString().split('T')[0];
  let sampleRows: Record<string, any>[];
  let sheetTitle = 'Visits';
  let fileName = 'Visit_Template.xlsx';

  if (type === 'doctor') {
    sheetTitle = 'Doctor Visits';
    fileName = 'Doctor_Visit_Template.xlsx';
    sampleRows = [
      {
        ...(includeMrColumn ? { 'MR Code': 'EMP-MR-001', 'MR Name': 'Priya Reddy' } : {}),
        'Doctor Name': 'Dr. Suresh Patel',
        'Specialty': 'Cardiology',
        'Clinic / Hospital': 'City Care Hospital',
        'Mobile': '9876543210',
        'Visit Date': today,
        'Visit Time': '10:30',
        'Visit Type': 'Routine Visit',
        'Doctor Class': 'B',
        'Products Discussed': 'Pantoprazol, Azithromycin',
        'Samples Given': 2,
        'Rx Potential': 'High',
        'Next Follow-Up': '',
        'Remarks': 'Positive discussion on new range',
        'Status': 'Completed',
      },
    ];
  } else if (type === 'stockist') {
    sheetTitle = 'Stockist Visits';
    fileName = 'Stockist_Visit_Template.xlsx';
    sampleRows = [
      {
        ...(includeMrColumn ? { 'MR Code': 'EMP-MR-001', 'MR Name': 'Priya Reddy' } : {}),
        'Stockist Name': 'Metro Pharma Distributors',
        'Stockist Type': 'Wholesale Distributor',
        'Firm / Location': 'Madhapur, Hyderabad',
        'Mobile': '9876543212',
        'Visit Date': today,
        'Visit Time': '15:00',
        'Visit Type': 'Routine Visit',
        'Stockist Grade': 'A',
        'Products Discussed': 'Pantoprazol 40mg, Azithromycin',
        'Samples / Kits Given': 5,
        'Business Potential': 'High',
        'Next Follow-Up': '',
        'Remarks': 'Stock review and primary order discussion',
        'Status': 'Completed',
      },
    ];
  } else {
    sheetTitle = 'Chemist Visits';
    fileName = 'Chemist_Visit_Template.xlsx';
    sampleRows = [
      {
        ...(includeMrColumn ? { 'MR Code': 'EMP-MR-001', 'MR Name': 'Priya Reddy' } : {}),
        'Chemist Name': 'Apollo Pharmacy',
        'Shop Name': 'Apollo Pharmacy',
        'Mobile': '9876543211',
        'Location': 'Banjara Hills, Hyderabad',
        'Visit Date': today,
        'Visit Time': '11:30',
        'RCPA / Stock Check': 'Yes',
        'POB Amount': 4500,
        'Medicine / Product': 'Calpol 650, Augmentin',
        'Quantity': '10 strips',
        'Next Follow-Up': '',
        'Remarks': 'Stock audit completed',
        'Status': 'Completed',
      },
    ];
  }

  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetTitle);
  XLSX.writeFile(wb, fileName);
}

export function exportVisitsToExcel(
  type: VisitImportType,
  rows: any[],
  filename: string,
  includeMrColumn: boolean
) {
  const formatted = rows.map((v) => {
    if (type === 'doctor') {
      return {
        ...(includeMrColumn ? { 'MR Code': v.mrCode || '', 'MR Name': v.mrName || '' } : {}),
        'Doctor Name': v.doctorName || '',
        'Specialty': v.specialty || 'General',
        'Clinic / Hospital': v.clinic || '',
        'Mobile': v.mobile || '',
        'Visit Date': v.visitDate || '',
        'Visit Time': v.visitTime || '',
        'Visit Type': v.visitType || 'Routine Visit',
        'Doctor Class': v.doctorClass ? `Class ${String(v.doctorClass).replace(/^Class\s+/i, '')}` : 'Class B',
        'Products Discussed': v.productsDiscussed || '',
        'Samples Given': Number(v.samplesGiven || 0),
        'Rx Potential': v.prescriptionPotential || 'Medium',
        'Next Follow-Up': v.nextFollowUp || '',
        'Remarks': v.remarks || '',
        'Status': v.status || 'Completed',
      };
    }

    if (type === 'stockist') {
      return {
        ...(includeMrColumn ? { 'MR Code': v.mrCode || '', 'MR Name': v.mrName || '' } : {}),
        'Stockist Name': v.stockistName || v.chemistName || '',
        'Stockist Type': v.stockistType || 'Wholesale Distributor',
        'Firm / Location': v.location || v.address || '',
        'Mobile': v.mobile || '',
        'Visit Date': v.visitDate || '',
        'Visit Time': v.visitTime || '',
        'Visit Type': v.visitType || 'Routine Visit',
        'Stockist Grade': v.stockistClass ? `Class ${String(v.stockistClass).replace(/^Class\s+/i, '')}` : 'Class B',
        'Products Discussed': v.productsDiscussed || '',
        'Samples / Kits Given': Number(v.samplesGiven || 0),
        'Business Potential': v.businessPotential || 'Medium',
        'Next Follow-Up': v.nextFollowUp || '',
        'Remarks': v.remarks || '',
        'Status': v.status || 'Completed',
      };
    }

    return {
      ...(includeMrColumn ? { 'MR Code': v.mrCode || '', 'MR Name': v.mrName || '' } : {}),
      'Chemist Name': v.chemistName || v.partyName || '',
      'Shop Name': v.shopName || v.chemistName || '',
      'Mobile': v.mobile || '',
      'Location': v.location || v.address || '',
      'Visit Date': v.visitDate || '',
      'Visit Time': v.visitTime || '',
      'RCPA / Stock Check': v.stockCheck || 'Pending',
      'POB Amount': Number(v.pobAmount ?? v.orderValue ?? 0),
      'Medicine / Product': v.medicine || v.productsDiscussed || '',
      'Quantity': v.quantity || '',
      'Next Follow-Up': v.nextFollowUp || '',
      'Remarks': v.remarks || '',
      'Status': v.status || 'Completed',
    };
  });

  const sheetTitle =
    type === 'doctor' ? 'Doctor Visits' : type === 'stockist' ? 'Stockist Visits' : 'Chemist Visits';
  const ws = XLSX.utils.json_to_sheet(formatted);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetTitle);
  XLSX.writeFile(wb, filename);
}

export async function parseVisitExcelFile(
  file: File,
  type: VisitImportType,
  requireMrColumn: boolean
): Promise<{ validRows: any[]; errors: string[] }> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return { validRows: [], errors: ['Excel workbook has no sheets.'] };
  }

  const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(workbook.Sheets[sheetName], {
    defval: '',
  });

  if (!rawRows || rawRows.length === 0) {
    return { validRows: [], errors: ['Excel sheet is empty.'] };
  }

  const validRows: any[] = [];
  const errors: string[] = [];
  const today = new Date().toISOString().split('T')[0];

  rawRows.forEach((raw, idx) => {
    const excelRow = idx + 2;
    const mrCode = getColumnValue(raw, ['mr code', 'emp code', 'employee code']);
    const mrName = getColumnValue(raw, ['mr name', 'rep name', 'employee name']);

    if (requireMrColumn && !mrCode && !mrName) {
      errors.push(`Row ${excelRow}: Missing MR Code or MR Name.`);
      return;
    }

    if (type === 'doctor') {
      const doctorName = getColumnValue(raw, ['doctor name', 'doctor']);
      if (!doctorName) {
        errors.push(`Row ${excelRow}: Doctor Name is required.`);
        return;
      }

      const rawDate = getRawColumnValue(raw, ['visit date', 'date']);
      const visitDate = formatExcelDate(rawDate) || today;
      const nextFollowUp = formatExcelDate(getRawColumnValue(raw, ['next follow-up', 'next follow up', 'follow up']));
      const rawClass = getColumnValue(raw, ['doctor class', 'class']).replace(/^Class\s+/i, '').toUpperCase();
      const doctorClass = ['A', 'B', 'C'].includes(rawClass) ? rawClass : 'B';

      validRows.push({
        mrCode,
        mrName,
        doctorName,
        specialty: getColumnValue(raw, ['specialty', 'specialization']) || 'General',
        clinic: getColumnValue(raw, ['clinic / hospital', 'clinic', 'hospital']) || 'Clinic',
        mobile: getColumnValue(raw, ['mobile', 'phone']).replace(/\D/g, '').slice(0, 10),
        visitDate,
        visitTime: getColumnValue(raw, ['visit time', 'time']) || '10:00',
        visitType: getColumnValue(raw, ['visit type']) || 'Routine Visit',
        doctorClass,
        productsDiscussed: getColumnValue(raw, ['products discussed', 'products']),
        samplesGiven: Number(getColumnValue(raw, ['samples given', 'samples']) || 0) || 0,
        prescriptionPotential: getColumnValue(raw, ['rx potential', 'prescription potential']) || 'Medium',
        nextFollowUp,
        remarks: getColumnValue(raw, ['remarks', 'notes']),
        status: getColumnValue(raw, ['status']) || 'Completed',
      } satisfies ParsedDoctorVisitRow);
    } else if (type === 'stockist') {
      const stockistName = getColumnValue(raw, ['stockist name', 'distributor name', 'chemist / stockist name', 'party name']);
      if (!stockistName) {
        errors.push(`Row ${excelRow}: Stockist Name is required.`);
        return;
      }

      const rawDate = getRawColumnValue(raw, ['visit date', 'date']);
      const visitDate = formatExcelDate(rawDate) || today;
      const nextFollowUp = formatExcelDate(getRawColumnValue(raw, ['next follow-up', 'next follow up', 'follow up']));
      const rawClass = getColumnValue(raw, ['stockist grade', 'stockist class', 'grade', 'class'])
        .replace(/^Class\s+/i, '')
        .toUpperCase();
      const stockistClass = ['A', 'B', 'C'].includes(rawClass) ? rawClass : 'B';
      const location = getColumnValue(raw, ['firm / location', 'location', 'hub', 'address']) || 'Stockist Address';

      validRows.push({
        mrCode,
        mrName,
        partyType: 'STOCKIST',
        visitCategory: 'Stockist',
        stockistName,
        stockistType: getColumnValue(raw, ['stockist type', 'category']) || 'Wholesale Distributor',
        location,
        mobile: getColumnValue(raw, ['mobile', 'phone']).replace(/\D/g, '').slice(0, 10),
        visitDate,
        visitTime: getColumnValue(raw, ['visit time', 'time']) || '10:00',
        visitType: getColumnValue(raw, ['visit type']) || 'Routine Visit',
        stockistClass,
        productsDiscussed: getColumnValue(raw, ['products discussed', 'products', 'medicine / product']),
        samplesGiven: Number(getColumnValue(raw, ['samples / kits given', 'samples given', 'samples']) || 0) || 0,
        businessPotential: getColumnValue(raw, ['business potential', 'rx potential', 'potential']) || 'Medium',
        nextFollowUp,
        remarks: getColumnValue(raw, ['remarks', 'notes']),
        status: getColumnValue(raw, ['status']) || 'Completed',
      } satisfies ParsedStockistVisitRow);
    } else {
      const rawCat = getColumnValue(raw, ['visit category', 'category', 'party type']).toUpperCase();
      const isStockist = rawCat.includes('STOCKIST') || rawCat.includes('DISTRIBUTOR');
      const partyType = isStockist ? 'STOCKIST' : 'CHEMIST';

      const partyName = getColumnValue(raw, [
        'chemist name',
        'chemist / stockist name',
        'stockist name',
        'distributor name',
        'party name',
      ]);
      if (!partyName) {
        errors.push(`Row ${excelRow}: Chemist Name is required.`);
        return;
      }

      const rawDate = getRawColumnValue(raw, ['visit date', 'date']);
      const visitDate = formatExcelDate(rawDate) || today;
      const nextFollowUp = formatExcelDate(getRawColumnValue(raw, ['next follow-up', 'next follow up', 'follow up']));
      const pobRaw = Number(getColumnValue(raw, ['pob amount', 'order value', 'amount']) || 0);

      if (isNaN(pobRaw) || pobRaw < 0) {
        errors.push(`Row ${excelRow}: POB Amount must be a non-negative number.`);
        return;
      }

      const shopName = getColumnValue(raw, ['shop name', 'shop / firm name', 'firm name']) || partyName;
      const location = getColumnValue(raw, ['location', 'area', 'address']) || 'Market Area';

      validRows.push({
        mrCode,
        mrName,
        partyType,
        visitCategory: isStockist ? 'Stockist' : 'Chemist',
        partyName,
        chemistName: partyName,
        stockistName: isStockist ? partyName : undefined,
        shopName,
        mobile: getColumnValue(raw, ['mobile', 'phone']).replace(/\D/g, '').slice(0, 10),
        location,
        visitDate,
        visitTime: getColumnValue(raw, ['visit time', 'time']) || '10:00',
        stockCheck: getColumnValue(raw, ['rcpa / stock check', 'stock check', 'rcpa']) || 'Pending',
        orderValue: pobRaw,
        productsDiscussed: getColumnValue(raw, ['medicine / product', 'medicine', 'products discussed', 'product']),
        quantity: getColumnValue(raw, ['quantity', 'qty']),
        nextFollowUp,
        remarks: getColumnValue(raw, ['remarks', 'notes']),
        status: getColumnValue(raw, ['status']) || 'Completed',
      });
    }
  });

  return { validRows, errors };
}
