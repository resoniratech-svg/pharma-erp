import * as XLSX from 'xlsx';

export type VisitImportType = 'doctor' | 'chemist_stockist';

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

export interface ParsedChemistStockistVisitRow {
  mrCode?: string;
  mrName?: string;
  partyType: 'CHEMIST' | 'STOCKIST';
  visitCategory: 'Chemist' | 'Stockist';
  partyName: string;
  shopName: string;
  mobile: string;
  location: string;
  visitDate: string;
  visitTime: string;
  stockCheck: string;
  orderValue: number;
  productsDiscussed: string;
  quantity: string;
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
    if (exact !== undefined && row[exact] !== undefined && row[exact] !== null && row[exact] !== '') {
      return row[exact];
    }
  }
  for (const alias of aliases) {
    const partial = keys.find((k) => k.trim().toLowerCase().includes(alias.toLowerCase()));
    if (partial !== undefined && row[partial] !== undefined && row[partial] !== null && row[partial] !== '') {
      return row[partial];
    }
  }
  return '';
};

export function downloadVisitTemplate(type: VisitImportType, includeMrColumn: boolean) {
  const today = new Date().toISOString().split('T')[0];
  let sampleRows: Record<string, any>[];

  if (type === 'doctor') {
    const row: Record<string, any> = {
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
    };
    sampleRows = [row];
  } else {
    sampleRows = [
      {
        ...(includeMrColumn ? { 'MR Code': 'EMP-MR-001', 'MR Name': 'Priya Reddy' } : {}),
        'Visit Category': 'Chemist',
        'Chemist / Stockist Name': 'Apollo Pharmacy',
        'Shop / Firm Name': 'Apollo Pharmacy',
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
      {
        ...(includeMrColumn ? { 'MR Code': 'EMP-MR-001', 'MR Name': 'Priya Reddy' } : {}),
        'Visit Category': 'Stockist',
        'Chemist / Stockist Name': 'Metro Pharma Distributors',
        'Shop / Firm Name': 'Metro Pharma Distributors',
        'Mobile': '9876543212',
        'Location': 'Madhapur, Hyderabad',
        'Visit Date': today,
        'Visit Time': '15:00',
        'RCPA / Stock Check': 'Yes',
        'POB Amount': 25000,
        'Medicine / Product': 'Pantoprazol 40mg',
        'Quantity': '50 boxes',
        'Next Follow-Up': '',
        'Remarks': 'Stockist stock review & primary order follow-up',
        'Status': 'Completed',
      },
    ];
  }

  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, type === 'doctor' ? 'Doctor Visits' : 'Chemist & Stockist Visits');
  XLSX.writeFile(wb, type === 'doctor' ? 'Doctor_Visit_Template.xlsx' : 'Chemist_Stockist_Visit_Template.xlsx');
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

    return {
      ...(includeMrColumn ? { 'MR Code': v.mrCode || '', 'MR Name': v.mrName || '' } : {}),
      'Visit Category': v.visitCategory || (v.partyType === 'STOCKIST' ? 'Stockist' : 'Chemist'),
      'Chemist / Stockist Name': v.chemistName || v.partyName || '',
      'Shop / Firm Name': v.shopName || v.chemistName || '',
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

  const ws = XLSX.utils.json_to_sheet(formatted);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, type === 'doctor' ? 'Doctor Visits' : 'Chemist & Stockist Visits');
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
    } else {
      const rawCat = getColumnValue(raw, ['visit category', 'category', 'party type']).toUpperCase();
      const isStockist = rawCat.includes('STOCKIST') || rawCat.includes('DISTRIBUTOR');
      const partyType = isStockist ? 'STOCKIST' : 'CHEMIST';

      const partyName = getColumnValue(raw, [
        'chemist / stockist name',
        'chemist name',
        'stockist name',
        'distributor name',
        'party name',
      ]);
      if (!partyName) {
        errors.push(`Row ${excelRow}: Chemist / Stockist Name is required.`);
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

      const shopName = getColumnValue(raw, ['shop / firm name', 'shop name', 'firm name']) || partyName;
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
      } satisfies ParsedChemistStockistVisitRow & { chemistName: string; stockistName?: string });
    }
  });

  return { validRows, errors };
}
