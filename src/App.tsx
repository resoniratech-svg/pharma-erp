import { motion } from 'framer-motion';
import {
  TrendingUp,
  TrendingDown,
  Package,
  ShoppingCart,
  AlertTriangle,
  MoreVertical,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
  Eye,
  PlusCircle,
  FileText,
  IndianRupee,
  Building,
  FileClock,
  AlertCircle,
MapPin,
Stethoscope,
Pill,
Target,
Calendar,
Bell,
Search,
ShoppingBag,
Download,
Truck,

} from 'lucide-react';
import {
  ROLE_SUPER_ADMIN,
  ROLE_WAREHOUSE_MANAGER,
  ROLE_ACCOUNTANT,
  ROLE_DISTRIBUTOR,
  ROLE_RETAILER,
  ROLE_MEDICAL_REPRESENTATIVE,
  ROLE_TRANSPORT_STAFF,
} from './constants/roles';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { GlowCard } from './components/ui/GlowCard';
import { useMemo, useState, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { inventoryService, type InventoryItem } from './services/inventoryService';
import { financeService } from './services/financeService';
import { billingService } from './services/billingService';
import { batchService } from './services/batchService';
import { productService } from './services/productService';
import { getExpiryStatus } from './utils/expiryUtils';
import { inwardStockService } from './services/inwardStockService';
import { outwardStockService } from './services/outwardStockService';
import { warehouseTransferService } from './services/warehouseTransferService';
import { dashboardService } from './services/dashboardService';
import { orderService } from './services/orderService';
import { transportChallanService } from './services/transportChallanService';
import { paymentService } from './services/paymentService';
import { mrService } from './services/mrService';
import { attendanceService } from './services/attendanceService';
import { doctorVisitService } from './services/doctorVisitService';
import { chemistVisitService } from './services/chemistVisitService';
import { retailerOrderService } from './services/retailerOrderService';

/* ── Role KPI Templates (values populated from database) ─────────── */

const primaryKpiData = [
  {
    title: 'Total Revenue',
    value: '₹0.0M',
    trend: 'Billed total',
    isPositive: true,
    icon: TrendingUp,
    iconColor: 'text-emerald-600',
    iconBg: 'bg-emerald-50',
    glowColor: 'rgba(26, 188, 156, 0.55)',
    glowColorIdle: 'rgba(26, 188, 156, 0.25)',
    borderGradient: 'linear-gradient(135deg, #1abc9c 0%, #00d9a3 50%, #a7f3d0 100%)',
  },
  {
    title: 'Outstanding Receivables',
    value: '₹0.0M',
    trend: 'Pending collection',
    isPositive: false,
    icon: TrendingDown,
    iconColor: 'text-brand-primary',
    iconBg: 'bg-brand-light',
    glowColor: 'rgba(99, 102, 241, 0.55)',
    glowColorIdle: 'rgba(99, 102, 241, 0.22)',
    borderGradient: 'linear-gradient(135deg, #6366f1 0%, #818cf8 50%, #c7d2fe 100%)',
  },
  {
    title: 'Active Orders',
    value: '0',
    trend: 'Live orders',
    isPositive: true,
    icon: ShoppingCart,
    iconColor: 'text-cyan-600',
    iconBg: 'bg-cyan-50',
    glowColor: 'rgba(6, 182, 212, 0.55)',
    glowColorIdle: 'rgba(6, 182, 212, 0.22)',
    borderGradient: 'linear-gradient(135deg, #06b6d4 0%, #22d3ee 50%, #a5f3fc 100%)',
  },
  {
    title: 'Critical Alerts',
    value: '0',
    trend: 'Action needed',
    isPositive: false,
    icon: AlertTriangle,
    iconColor: 'text-rose-600',
    iconBg: 'bg-rose-50',
    glowColor: 'rgba(244, 63, 94, 0.50)',
    glowColorIdle: 'rgba(244, 63, 94, 0.20)',
    borderGradient: 'linear-gradient(135deg, #f43f5e 0%, #fb7185 50%, #fecdd3 100%)',
  },
];

const secondaryKpiData = [
  {
    title: 'Inventory Value',
    value: '₹0.0M',
    trend: 'Current stock',
    isPositive: true,
    icon: Package,
    iconColor: 'text-blue-600',
    iconBg: 'bg-blue-50',
    glowColor: 'rgba(59, 130, 246, 0.55)',
    glowColorIdle: 'rgba(59, 130, 246, 0.22)',
    borderGradient: 'linear-gradient(135deg, #3b82f6 0%, #60a5fa 50%, #bfdbfe 100%)',
  },
  {
    title: 'Expiring Products',
    value: '0',
    trend: '<= 90 days',
    isPositive: true,
    icon: Clock,
    iconColor: 'text-amber-600',
    iconBg: 'bg-amber-50',
    glowColor: 'rgba(245, 158, 11, 0.55)',
    glowColorIdle: 'rgba(245, 158, 11, 0.22)',
    borderGradient: 'linear-gradient(135deg, #f59e0b 0%, #fbbf24 50%, #fde68a 100%)',
  },
  {
    title: 'Pending Dispatches',
    value: '0',
    trend: 'Awaiting dispatch',
    isPositive: false,
    icon: ArrowRight,
    iconColor: 'text-brand-primary',
    iconBg: 'bg-brand-light',
    glowColor: 'rgba(79, 70, 229, 0.55)',
    glowColorIdle: 'rgba(79, 70, 229, 0.22)',
    borderGradient: 'linear-gradient(135deg, #4f46e5 0%, #818cf8 50%, #c7d2fe 100%)',
  },
  {
    title: 'GST Payable',
    value: '₹0.0M',
    trend: 'Tax liability',
    isPositive: false,
    icon: FileText,
    iconColor: 'text-pink-600',
    iconBg: 'bg-pink-50',
    glowColor: 'rgba(236, 72, 153, 0.55)',
    glowColorIdle: 'rgba(236, 72, 153, 0.22)',
    borderGradient: 'linear-gradient(135deg, #ec4899 0%, #f472b6 50%, #fbcfe8 100%)',
  },
];

/* ── Animation Helpers ───────────────────────────────────────────── */
const containerVariants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.1 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4 } },
};

function MRDashboard() {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    let active = true;
    const loadMrDashboard = async () => {
      const [kpisRes, attRes, docRes, chemRes, ordRes] = await Promise.allSettled([
        mrService.getDashboardKPIs(),
        attendanceService.getTodayStatus(),
        doctorVisitService.loadAllDoctorVisits(),
        chemistVisitService.loadAllChemistVisits(),
        orderService.loadOrders(),
      ]);

      const mrKpis = kpisRes.status === 'fulfilled' ? kpisRes.value : null;
      const myMrId = mrKpis?.mr?.mrId;
      const rawDocVisits = docRes.status === 'fulfilled' && Array.isArray(docRes.value) ? docRes.value : [];
      const rawChemVisits = chemRes.status === 'fulfilled' && Array.isArray(chemRes.value) ? chemRes.value : [];
      const rawOrders = ordRes.status === 'fulfilled' && Array.isArray(ordRes.value) ? ordRes.value : [];

      const docVisitsList = myMrId
        ? rawDocVisits.filter((v: any) => !v.mrId || Number(v.mrId) === Number(myMrId))
        : rawDocVisits;
      const chemVisitsList = myMrId
        ? rawChemVisits.filter((v: any) => !v.mrId || Number(v.mrId) === Number(myMrId))
        : rawChemVisits;
      const ordersList = myMrId
        ? rawOrders.filter((o: any) => !o.mrId || Number(o.mrId) === Number(myMrId))
        : rawOrders;

      let attendance = { status: 'Absent', checkInTime: '', checkOutTime: '', locationVerified: false };
      if (attRes.status === 'fulfilled' && attRes.value?.todayRecord) {
        const rec = attRes.value.todayRecord;
        attendance = {
          status: attRes.value.isCheckedOut ? 'Completed' : (attRes.value.isCheckedIn ? 'Present' : 'Absent'),
          checkInTime: rec.checkInTime || '',
          checkOutTime: rec.checkOutTime || '',
          locationVerified: true,
        };
      } else if (mrKpis?.todayAttendance) {
        const ta = mrKpis.todayAttendance;
        attendance = {
          status: ta.checkOutTime ? 'Completed' : (ta.checkInTime ? 'Present' : 'Absent'),
          checkInTime: ta.checkInTime ? new Date(ta.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '',
          checkOutTime: ta.checkOutTime ? new Date(ta.checkOutTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '',
          locationVerified: Boolean(ta.checkInLatitude),
        };
      }

      const docVisits = dashboardService.getTodayDoctorVisits(docVisitsList);
      const chemVisits = dashboardService.getTodayChemistVisits(chemVisitsList);
      const orders = dashboardService.getTodayOrders(ordersList);
      const targets = dashboardService.getMonthlyTargetProgress(
        docVisitsList,
        chemVisitsList,
        ordersList,
        Number(mrKpis?.assignedTarget || 0)
      );
      const followUps = dashboardService.getPendingFollowUps(docVisitsList);
      const schedule = dashboardService.getTodaySchedule(docVisitsList);
      const recentOrders = dashboardService.getRecentOrders(ordersList);
      const recentVisits = dashboardService.getRecentVisits(docVisitsList, chemVisitsList);
      const notifications = dashboardService.getTodayNotifications(docVisitsList);
      const routeSummary = dashboardService.getTodayRouteSummary();

      if (active) {
        setData({
          attendance,
          docVisits,
          chemVisits,
          orders,
          targets,
          followUps,
          schedule,
          recentOrders,
          recentVisits,
          notifications,
          routeSummary,
        });
      }
    };

    loadMrDashboard();
    return () => { active = false; };
  }, []);

  if (!data) return <div className="p-8 text-center text-slate-500">Loading Dashboard...</div>;

  const isEligibleForIncentive = data.targets.sales.percent >= 100 && 
                                 data.targets.docs.percent >= 100 && 
                                 data.targets.chemists.percent >= 100;
  const estimatedIncentive = isEligibleForIncentive ? Math.round(data.targets.sales.achieved * 0.05) : 0;

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-8">
      {/* Top Row: Today's Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        
        {/* Attendance */}
        <div className="bg-white p-6 rounded-[24px] border border-slate-100 shadow-sm flex items-center gap-4">
          <div className={`p-4 rounded-full ${data.attendance.status === 'Absent' ? 'bg-rose-50 text-rose-600' : data.attendance.status === 'Completed' ? 'bg-brand-light text-brand-primary' : 'bg-emerald-50 text-emerald-600'}`}>
            <MapPin className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-slate-500 text-sm font-medium">Attendance</h3>
            <p className="text-xl font-bold text-slate-900">{data.attendance.status}</p>
            <p className="text-xs text-slate-400">
              {data.attendance.status === 'Absent' 
                ? 'Not Checked In' 
                : data.attendance.status === 'Completed' 
                  ? `Out: ${data.attendance.checkOutTime}` 
                  : `In: ${data.attendance.checkInTime}`}
            </p>
          </div>
        </div>

        {/* Doctor Visits */}
        <div className="bg-white p-6 rounded-[24px] border border-slate-100 shadow-sm flex items-center gap-4">
          <div className="p-4 rounded-full bg-brand-light text-brand-primary">
            <Stethoscope className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-slate-500 text-sm font-medium">Doctor Visits</h3>
            <p className="text-xl font-bold text-slate-900">{data.docVisits.completed} / {data.docVisits.target}</p>
            <p className="text-xs text-slate-400">Today's Calls</p>
          </div>
        </div>

        {/* Chemist Visits */}
        <div className="bg-white p-6 rounded-[24px] border border-slate-100 shadow-sm flex items-center gap-4">
          <div className="p-4 rounded-full bg-amber-50 text-amber-600">
            <Pill className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-slate-500 text-sm font-medium">Chemist Visits</h3>
            <p className="text-xl font-bold text-slate-900">{data.chemVisits.completed} / {data.chemVisits.target}</p>
            <p className="text-xs text-slate-400">Today's Calls</p>
          </div>
        </div>

        {/* Orders Booked */}
        <div className="bg-white p-6 rounded-[24px] border border-slate-100 shadow-sm flex items-center gap-4">
          <div className="p-4 rounded-full bg-blue-50 text-blue-600">
            <ShoppingCart className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-slate-500 text-sm font-medium">Orders Booked</h3>
            <p className="text-xl font-bold text-slate-900">{data.orders.count} Orders</p>
            <p className="text-xs text-slate-400">₹{data.orders.amount.toLocaleString()} Today</p>
          </div>
        </div>
      </div>

      {/* Second Row: Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white p-6 rounded-[24px] border border-slate-100 shadow-sm">
          <h2 className="text-lg font-bold text-slate-800 mb-6 flex items-center gap-2">
            <Target className="w-5 h-5 text-brand-primary" /> Monthly Target Progress
          </h2>
          <div className="space-y-6">
            {/* Sales Target */}
            <div>
              <div className="flex justify-between items-center mb-2">
                <span className="text-sm font-medium text-slate-700">Monthly Sales Target</span>
                <span className="text-sm font-bold text-blue-600">{data.targets.sales.percent}%</span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-2.5">
                <div className="bg-blue-600 h-2.5 rounded-full" style={{ width: `${data.targets.sales.percent}%` }}></div>
              </div>
              <p className="text-xs text-slate-500 mt-1">₹{data.targets.sales.achieved.toLocaleString()} / ₹{data.targets.sales.target.toLocaleString()}</p>
            </div>
            
            <div className="grid grid-cols-2 gap-6">
              {/* Doctor Target */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-medium text-slate-700">Doctor Target</span>
                  <span className="text-sm font-bold text-emerald-600">{data.targets.docs.percent}%</span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-2.5">
                  <div className="bg-emerald-500 h-2.5 rounded-full" style={{ width: `${data.targets.docs.percent}%` }}></div>
                </div>
                <p className="text-xs text-slate-500 mt-1">{data.targets.docs.achieved} / {data.targets.docs.target}</p>
              </div>

              {/* Chemist Target */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-medium text-slate-700">Chemist Target</span>
                  <span className="text-sm font-bold text-amber-600">{data.targets.chemists.percent}%</span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-2.5">
                  <div className="bg-amber-500 h-2.5 rounded-full" style={{ width: `${data.targets.chemists.percent}%` }}></div>
                </div>
                <p className="text-xs text-slate-500 mt-1">{data.targets.chemists.achieved} / {data.targets.chemists.target}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Incentive Estimator */}
        <div className="bg-brand-light p-6 rounded-[24px] border border-brand-primary shadow-sm flex flex-col justify-center text-center">
          <h2 className="text-lg font-bold text-brand-primary mb-2">Incentive Estimator</h2>
          <div className="my-4">
            <span className={`inline-block px-3 py-1 rounded-full text-sm font-semibold ${isEligibleForIncentive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-700'}`}>
              Eligible: {isEligibleForIncentive ? 'Yes' : 'No'}
            </span>
          </div>
          <p className="text-slate-600 text-sm mb-2">Estimated Incentive</p>
          <p className="text-3xl font-extrabold text-brand-primary">₹{estimatedIncentive.toLocaleString()}</p>
          {!isEligibleForIncentive && (
            <p className="text-xs text-brand-primary mt-4">Complete 100% of all active targets to unlock incentives.</p>
          )}
        </div>
      </div>

      {/* Third Row: Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Today's Schedule */}
        <div className="bg-white p-6 rounded-[24px] border border-slate-100 shadow-sm">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <Calendar className="w-5 h-5 text-sky-500" /> Today's Schedule
            </h2>
          </div>
          {data.schedule ? (
            <div className="space-y-4">
              {data.schedule.map((item: any, idx: number) => (
                <div key={idx} className="flex gap-4 items-center p-3 rounded-xl hover:bg-slate-50 transition-colors">
                  <div className="text-sm font-bold text-slate-600 w-16">{item.time}</div>
                  <div className="h-8 w-1 bg-sky-200 rounded-full"></div>
                  <div className="text-sm font-medium text-slate-800">{item.title}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-slate-500 text-sm bg-slate-50 rounded-xl border border-dashed border-slate-200">
              No schedule planned today.
            </div>
          )}
        </div>

        {/* Pending Follow-Ups */}
        <div className="bg-white p-6 rounded-[24px] border border-slate-100 shadow-sm">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <Clock className="w-5 h-5 text-rose-500" /> Pending Follow-Ups
            </h2>
            <div className="text-xs font-semibold text-rose-600 bg-rose-50 px-2 py-1 rounded-full">
              {data.followUps.dueTodayCount} Due Today
            </div>
          </div>
          
          {data.followUps.list.length > 0 ? (
            <div className="space-y-4">
              {data.followUps.list.map((item: any, idx: number) => (
                <div key={idx} className="flex justify-between items-center p-3 rounded-xl border border-slate-100 hover:border-rose-100 hover:bg-rose-50/30 transition-all">
                  <div>
                    <p className="text-sm font-bold text-slate-800">{item.name}</p>
                    <p className="text-xs text-slate-500">{item.date}</p>
                  </div>
                  <span className={`text-xs font-bold px-2 py-1 rounded flex items-center gap-1 ${item.status === 'Due Today' ? 'text-amber-600 bg-amber-50' : item.status === 'Overdue' ? 'text-rose-600 bg-rose-50' : 'text-slate-500 bg-slate-100'}`}>
                    {item.status === 'Overdue' && <AlertCircle className="w-3 h-3" />}
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-slate-500 text-sm bg-slate-50 rounded-xl border border-dashed border-slate-200">
              No pending follow-ups.
            </div>
          )}
        </div>
      </div>

      {/* Fourth Row: Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Orders */}
        <div className="bg-white p-6 rounded-[24px] border border-slate-100 shadow-sm">
          <h2 className="text-lg font-bold text-slate-800 mb-6">Recent Orders</h2>
          {data.recentOrders.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {data.recentOrders.map((order: any, idx: number) => (
                <div key={idx} className="flex justify-between items-center p-4 hover:bg-slate-50 transition-colors">
                  <div>
                    <p className="text-sm font-bold text-slate-800">{order.chemistName}</p>
                    <p className="text-xs text-slate-500">{order.date}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-slate-800">₹{order.amount.toLocaleString()}</p>
                    <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${order.status === 'Approved' ? 'bg-emerald-50 text-emerald-700' : order.status === 'Pending' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-700'}`}>
                      {order.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-slate-500 text-sm bg-slate-50 rounded-xl border border-dashed border-slate-200">
              No orders placed recently.
            </div>
          )}
        </div>

        {/* Recent Visits */}
        <div className="bg-white p-6 rounded-[24px] border border-slate-100 shadow-sm">
          <h2 className="text-lg font-bold text-slate-800 mb-6">Recent Visits</h2>
          {data.recentVisits.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {data.recentVisits.map((visit: any, idx: number) => (
                <div key={idx} className="flex justify-between items-center p-4 hover:bg-slate-50 transition-colors">
                  <div>
                    <p className="text-sm font-bold text-slate-800">{visit.name}</p>
                    <p className="text-xs text-slate-500">{visit.type} • {visit.time}</p>
                  </div>
                  <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${visit.status === 'Completed' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-700'}`}>
                    {visit.status}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-slate-500 text-sm bg-slate-50 rounded-xl border border-dashed border-slate-200">
              No visits recorded recently.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Dashboard() {




  const navigate = useNavigate();
  const activeRole = localStorage.getItem('activeRole') || ROLE_SUPER_ADMIN;
  const isSuperAdmin = [ROLE_SUPER_ADMIN, 'Super Admin', 'System Administrator'].includes(activeRole);
  const isWarehouseManager = activeRole === ROLE_WAREHOUSE_MANAGER;

  // Fetch raw data — async services loaded into state
  const [allInventory, setAllInventory] = useState<any[]>(() => inventoryService.getAll());
  const [allProducts, setAllProducts] = useState<any[]>(() => productService.getProducts());
  const [allBatches, setAllBatches] = useState<any[]>(() => batchService.getAll());
  const [allInward, setAllInward] = useState<any[]>([]);
  const [allOutward, setAllOutward] = useState<any[]>([]);
  const [allTransfer, setAllTransfer] = useState<any[]>([]);
  const [globalRecentOrders, setGlobalRecentOrders] = useState<Array<{ id: string; client: string; status: string; amount: string; date: string }>>([]);
  const [globalCriticalAlerts, setGlobalCriticalAlerts] = useState<Array<{ id: string; type: string; reference: string; priority: string; date: string; status: string }>>([]);

  useEffect(() => {
    if (!isSuperAdmin && !isWarehouseManager) return;
    inventoryService.loadInventory().then((res) => { if (Array.isArray(res)) setAllInventory(res); }).catch(() => {});
    productService.loadProducts().then((res) => { if (Array.isArray(res)) setAllProducts(res); }).catch(() => {});
    batchService.loadBatches().then((res) => { if (Array.isArray(res)) setAllBatches(res); }).catch(() => {});
  }, [isSuperAdmin, isWarehouseManager]);
  // Super Admin KPIs State
  const [superAdminData, setSuperAdminData] = useState({
    totalSales: 0,
    topState: 'N/A',
    topStateSales: 0,
    expiryAlertsCount: 0,
    topProduct: 'N/A',
    topProductSales: 0,
    outstandingAmount: 0,
    pendingDispatchCount: 0,
    lowStockCount: 0,
    topDistributor: 'N/A',
    topDistributorSales: 0,
    leadFunnelCount: 0,
    mrActivityCount: 0,
    chartSalesData: [] as {name: string, sales: number}[]
  });

  const [showExpiryModal, setShowExpiryModal] = useState(false);
  const [expiringProductsList, setExpiringProductsList] = useState<any[]>([]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    dashboardService.getSuperAdminMetrics().then((metrics) => {
      if (metrics) {
        setSuperAdminData({
          totalSales: metrics.totalSales || 0,
          topState: metrics.topState || 'N/A',
          topStateSales: metrics.topStateSales || 0,
          expiryAlertsCount: metrics.expiryAlertsCount || 0,
          topProduct: metrics.topProduct || 'N/A',
          topProductSales: metrics.topProductSales || 0,
          outstandingAmount: metrics.outstandingAmount || 0,
          pendingDispatchCount: metrics.pendingDispatchCount || 0,
          lowStockCount: metrics.lowStockCount || 0,
          topDistributor: metrics.topRetailer || 'N/A',
          topDistributorSales: metrics.topRetailerSales || 0,
          leadFunnelCount: metrics.leadFunnelCount || 0,
          mrActivityCount: metrics.mrActivityCount || 0,
          chartSalesData: metrics.chartSalesData || []
        });
      }
    });

    const expiringItems: any[] = [];
    const now = new Date();
    allBatches.forEach(b => {
       if (!b.expDate) return;
       const exp = new Date(b.expDate);
       const diffTime = exp.getTime() - now.getTime();
       const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
       if (diffDays > 0 && diffDays <= 90) {
          const prod = allProducts.find(p => p.code === b.productCode);
          expiringItems.push({
            batchNo: b.batchNo,
            productName: prod?.name || b.productCode,
            daysLeft: diffDays,
            expDate: b.expDate
          });
       }
    });


    const lastAlertStr = localStorage.getItem('lastExpiryAlertShown');
    let shouldShowAlert = false;
    if (expiringItems.length > 0) {
       if (!lastAlertStr) {
          shouldShowAlert = true;
       } else {
          const lastAlertDate = new Date(parseInt(lastAlertStr));
          const diffMs = now.getTime() - lastAlertDate.getTime();
          const diffDaysAlert = diffMs / (1000 * 60 * 60 * 24);
          if (diffDaysAlert >= 7) shouldShowAlert = true;
       }
    }
    
    if (shouldShowAlert) {
       setExpiringProductsList(expiringItems);
       setShowExpiryModal(true);
       localStorage.setItem('lastExpiryAlertShown', now.getTime().toString());
    }

  }, [isSuperAdmin, allInventory, allProducts, allBatches]);

  const row1Kpis = useMemo(() => [
    { title: 'Total Sales', value: `₹${(superAdminData.totalSales / 1000).toFixed(1)}k`, trend: 'This Month', isPositive: true, icon: TrendingUp, iconColor: 'text-emerald-600', iconBg: 'bg-emerald-50', glowColor: 'rgba(26, 188, 156, 0.55)', glowColorIdle: 'rgba(26, 188, 156, 0.25)', borderGradient: 'linear-gradient(135deg, #1abc9c 0%, #00d9a3 50%, #a7f3d0 100%)', path: '/workspace/billing' },
    { title: 'State-wise Sales', value: superAdminData.topState, trend: `Top: ₹${(superAdminData.topStateSales / 1000).toFixed(1)}k`, isPositive: true, icon: MapPin, iconColor: 'text-brand-primary', iconBg: 'bg-brand-light', glowColor: 'rgba(99, 102, 241, 0.55)', glowColorIdle: 'rgba(99, 102, 241, 0.22)', borderGradient: 'linear-gradient(135deg, #6366f1 0%, #818cf8 50%, #c7d2fe 100%)', path: '/workspace/national-sales-head/state-performance' },
    { title: 'Expiry Alerts', value: superAdminData.expiryAlertsCount.toString(), trend: '<= 90 Days', isPositive: superAdminData.expiryAlertsCount === 0, icon: Clock, iconColor: 'text-rose-600', iconBg: 'bg-rose-50', glowColor: 'rgba(244, 63, 94, 0.50)', glowColorIdle: 'rgba(244, 63, 94, 0.20)', borderGradient: 'linear-gradient(135deg, #f43f5e 0%, #fb7185 50%, #fecdd3 100%)', path: '/workspace/products/expiry-tracking?filter=Near Expiry' },
    { title: 'Top Products', value: superAdminData.topProduct, trend: `Rev: ₹${(superAdminData.topProductSales / 1000).toFixed(1)}k`, isPositive: true, icon: Package, iconColor: 'text-cyan-600', iconBg: 'bg-cyan-50', glowColor: 'rgba(6, 182, 212, 0.55)', glowColorIdle: 'rgba(6, 182, 212, 0.22)', borderGradient: 'linear-gradient(135deg, #06b6d4 0%, #22d3ee 50%, #a5f3fc 100%)', path: '/workspace/inventory/overview' }
  ], [superAdminData]);
  const row2Kpis = useMemo(() => [
    { title: 'Outstanding Amount', value: `₹${(superAdminData.outstandingAmount / 1000).toFixed(1)}k`, trend: 'Pending col.', isPositive: false, icon: IndianRupee, iconColor: 'text-rose-600', iconBg: 'bg-rose-50', glowColor: 'rgba(244, 63, 94, 0.50)', glowColorIdle: 'rgba(244, 63, 94, 0.20)', borderGradient: 'linear-gradient(135deg, #f43f5e 0%, #fb7185 50%, #fecdd3 100%)', path: '/workspace/super-admin/pending-payment-tracking' },
    { title: 'Pending Dispatch', value: superAdminData.pendingDispatchCount.toString(), trend: 'Orders wait', isPositive: superAdminData.pendingDispatchCount === 0, icon: Truck, iconColor: 'text-amber-600', iconBg: 'bg-amber-50', glowColor: 'rgba(245, 158, 11, 0.55)', glowColorIdle: 'rgba(245, 158, 11, 0.22)', borderGradient: 'linear-gradient(135deg, #f59e0b 0%, #fbbf24 50%, #fde68a 100%)', path: '/workspace/warehouse/dispatch' },
    { title: 'Low Stock Alerts', value: superAdminData.lowStockCount.toString(), trend: 'Needs order', isPositive: superAdminData.lowStockCount === 0, icon: AlertTriangle, iconColor: 'text-orange-600', iconBg: 'bg-orange-50', glowColor: 'rgba(234, 88, 12, 0.55)', glowColorIdle: 'rgba(234, 88, 12, 0.22)', borderGradient: 'linear-gradient(135deg, #ea580c 0%, #f97316 50%, #fed7aa 100%)', path: '/workspace/inventory/alerts' }
  ], [superAdminData]);
  const row3Kpis = useMemo(() => [
    { title: 'Distributor Perf.', value: superAdminData.topDistributor, trend: `Top: ₹${(superAdminData.topDistributorSales / 1000).toFixed(1)}k`, isPositive: true, icon: Building, iconColor: 'text-blue-600', iconBg: 'bg-blue-50', glowColor: 'rgba(59, 130, 246, 0.55)', glowColorIdle: 'rgba(59, 130, 246, 0.22)', borderGradient: 'linear-gradient(135deg, #3b82f6 0%, #60a5fa 50%, #bfdbfe 100%)', path: '/workspace/regional-sales-manager/distributor-management' },
    { title: 'Lead Funnel', value: superAdminData.leadFunnelCount.toString(), trend: 'Active Leads', isPositive: true, icon: Target, iconColor: 'text-emerald-600', iconBg: 'bg-emerald-50', glowColor: 'rgba(16, 185, 129, 0.55)', glowColorIdle: 'rgba(16, 185, 129, 0.22)', borderGradient: 'linear-gradient(135deg, #10b981 0%, #34d399 50%, #d1fae5 100%)', path: '/workspace/crm/pipeline' },
    { title: 'MR Activity', value: superAdminData.mrActivityCount.toString(), trend: 'Active visits', isPositive: true, icon: Stethoscope, iconColor: 'text-indigo-600', iconBg: 'bg-indigo-50', glowColor: 'rgba(79, 70, 229, 0.55)', glowColorIdle: 'rgba(79, 70, 229, 0.22)', borderGradient: 'linear-gradient(135deg, #4f46e5 0%, #818cf8 50%, #c7d2fe 100%)', path: '/workspace/area-sales-manager/mr-management' }
  ], [superAdminData]);

  useEffect(() => {
    if (!isWarehouseManager) return;
    inwardStockService.getAll().then(setAllInward).catch(() => {});
    outwardStockService.getAll().then(setAllOutward).catch(() => {});
    warehouseTransferService.getAll().then(setAllTransfer).catch(() => {});
  }, [isWarehouseManager]);

  // Calculate KPIs
  const wmKpis = useMemo(() => {
    if (!isWarehouseManager) return [];
    let totalInventory = 0;
    let lowStockAlerts = 0;
    let nearExpiryBatches = new Set();
    let expiredBatches = new Set();
    
    allInventory.forEach(inv => {
      totalInventory += inv.availableQty;
      const prod = allProducts.find(p => p.code === inv.productCode);
      if (prod && prod.minimumStock) {
         if (inv.availableQty < parseInt(prod.minimumStock)) {
             lowStockAlerts++;
         }
      }
      const batch = allBatches.find(b => b.batchNo === inv.batchNo);
      if (batch) {
        const status = getExpiryStatus(batch.expDate);
        if (status === "Near Expiry") nearExpiryBatches.add(batch.batchNo);
        if (status === "Expired") expiredBatches.add(batch.batchNo);
      }
    });

    return [
      {
        title: 'Total Inventory',
        value: totalInventory.toLocaleString(),
        trend: 'Current Stock',
        isPositive: true,
        icon: Package,
        iconColor: 'text-blue-600',
        iconBg: 'bg-blue-50',
        glowColor: 'rgba(59, 130, 246, 0.55)',
        glowColorIdle: 'rgba(59, 130, 246, 0.22)',
        borderGradient: 'linear-gradient(135deg, #3b82f6 0%, #60a5fa 50%, #bfdbfe 100%)',
      },
      {
        title: 'Low Stock Alerts',
        value: lowStockAlerts.toString(),
        trend: 'Needs action',
        isPositive: lowStockAlerts === 0,
        icon: AlertTriangle,
        iconColor: 'text-amber-600',
        iconBg: 'bg-amber-50',
        glowColor: 'rgba(245, 158, 11, 0.55)',
        glowColorIdle: 'rgba(245, 158, 11, 0.22)',
        borderGradient: 'linear-gradient(135deg, #f59e0b 0%, #fbbf24 50%, #fde68a 100%)',
      },
      {
        title: 'Near Expiry Batches',
        value: nearExpiryBatches.size.toString(),
        trend: 'Review soon',
        isPositive: nearExpiryBatches.size === 0,
        icon: Clock,
        iconColor: 'text-orange-600',
        iconBg: 'bg-orange-50',
        glowColor: 'rgba(249, 115, 22, 0.55)',
        glowColorIdle: 'rgba(249, 115, 22, 0.22)',
        borderGradient: 'linear-gradient(135deg, #f97316 0%, #fb923c 50%, #fed7aa 100%)',
      },
      {
        title: 'Expired Batches',
        value: expiredBatches.size.toString(),
        trend: 'Remove immediately',
        isPositive: expiredBatches.size === 0,
        icon: XCircle,
        iconColor: 'text-rose-600',
        iconBg: 'bg-rose-50',
        glowColor: 'rgba(244, 63, 94, 0.50)',
        glowColorIdle: 'rgba(244, 63, 94, 0.20)',
        borderGradient: 'linear-gradient(135deg, #f43f5e 0%, #fb7185 50%, #fecdd3 100%)',
      }
    ];
  }, [isWarehouseManager, allInventory, allProducts, allBatches]);

  // Calculate Chart data (Inventory Health across Super Admin & Warehouse Manager)
  const wmChartData = useMemo(() => {
    if (!isWarehouseManager && !isSuperAdmin) return [];
    let healthy = 0;
    let low = 0;
    let nearExpiry = 0;
    let expired = 0;

    allInventory.forEach(inv => {
      let qty = inv.availableQty;
      const prod = allProducts.find(p => p.code === inv.productCode);
      const batch = allBatches.find(b => b.batchNo === inv.batchNo);
      
      let isLow = false;
      if (prod && prod.minimumStock && inv.availableQty < parseInt(prod.minimumStock)) {
          isLow = true;
      }

      let expiryStat = "Healthy";
      if (batch) {
         expiryStat = getExpiryStatus(batch.expDate);
      }

      if (expiryStat === "Expired") {
          expired += qty;
      } else if (expiryStat === "Near Expiry") {
          nearExpiry += qty;
      } else if (isLow) {
          low += qty;
      } else {
          healthy += qty;
      }
    });

    return [
      { name: 'Healthy', value: healthy, color: '#10b981' },
      { name: 'Low Stock', value: low, color: '#f59e0b' },
      { name: 'Near Expiry', value: nearExpiry, color: '#f97316' },
      { name: 'Expired', value: expired, color: '#ef4444' },
    ].filter(d => d.value > 0);
  }, [isWarehouseManager, isSuperAdmin, allInventory, allProducts, allBatches]);

  const healthyInventoryPct = useMemo(() => {
    const total = wmChartData.reduce((s, d) => s + d.value, 0);
    if (total === 0) return 0;
    const healthyVal = wmChartData.find((d) => d.name === 'Healthy')?.value || 0;
    return Math.round((healthyVal / total) * 100);
  }, [wmChartData]);

  // Activities
  const wmActivities = useMemo(() => {
    if (!isWarehouseManager) return [];
    const list: any[] = [];
    allInward.forEach(i => list.push({ date: i.date, id: i.id, activity: 'Inward Stock', product: i.products?.[0]?.product || 'Multiple', batch: i.products?.[0]?.batchNo || '-', warehouse: i.warehouseName }));
    allOutward.forEach(o => list.push({ date: o.date, id: o.id, activity: 'Outward Stock', product: o.products?.[0]?.product || 'Multiple', batch: o.products?.[0]?.batchNo || '-', warehouse: o.warehouseName }));
    allTransfer.forEach(t => list.push({ date: t.date, id: t.id, activity: 'Warehouse Transfer', product: t.products?.[0]?.product || 'Multiple', batch: t.products?.[0]?.batchNo || '-', warehouse: t.fromWarehouseName + ' -> ' + t.toWarehouseName }));
    
    return list.sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 10);
  }, [isWarehouseManager, allInward, allOutward, allTransfer]);

  // Critical alerts count
  const wmAlertCounts = useMemo(() => {
    if (!isWarehouseManager || wmKpis.length === 0) return null;
    const lowCount = wmKpis[1].value;
    const nearCount = wmKpis[2].value;
    const expCount = wmKpis[3].value;
    return { lowCount, nearCount, expCount };
  }, [isWarehouseManager, wmKpis]);

  // ── Global Dashboard KPIs State ──
  const [globalMetrics, setGlobalMetrics] = useState({
    totalRevenue: 0,
    outstandingReceivables: 0,
    chartSalesData: [] as { name: string; sales: number }[],
  });

  useEffect(() => {
    if (![ROLE_SUPER_ADMIN, 'Super Admin', 'System Administrator', ROLE_ACCOUNTANT].includes(activeRole)) return;
    
    const fetchGlobalMetrics = async () => {
      try {
        const [invRes, payRes, ordRes] = await Promise.allSettled([
          billingService.loadInvoices(),
          paymentService.getAll(),
          orderService.loadOrders(),
        ]);

        const invoices = invRes.status === 'fulfilled' && Array.isArray(invRes.value) ? invRes.value : [];
        const allPayments = payRes.status === 'fulfilled' && Array.isArray(payRes.value) ? payRes.value : [];
        const orders = ordRes.status === 'fulfilled' && Array.isArray(ordRes.value) ? ordRes.value : [];

        const salesTotal = invoices.reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0);
        const totalPaymentsReceived = allPayments.reduce((sum: number, pay: any) => sum + (Number(pay.amount) || 0), 0);
        const totalOut = Math.max(0, salesTotal - totalPaymentsReceived);

        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const now = new Date();
        const chartSalesData: { name: string; sales: number }[] = [];
        for (let i = 5; i >= 0; i -= 1) {
          const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
          const m = d.getMonth();
          const y = d.getFullYear();
          const mSales = invoices
            .filter((inv) => {
              const dt = inv.invoiceDate ? new Date(inv.invoiceDate) : null;
              return dt && dt.getMonth() === m && dt.getFullYear() === y;
            })
            .reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0);
          chartSalesData.push({ name: monthNames[m], sales: mSales });
        }

        setGlobalMetrics({
          totalRevenue: salesTotal ?? 0,
          outstandingReceivables: totalOut ?? 0,
          chartSalesData,
        });

        const sortedOrders = [...orders]
          .sort((a: any, b: any) => new Date(b.date || b.orderDate || 0).getTime() - new Date(a.date || a.orderDate || 0).getTime())
          .slice(0, 5)
          .map((o: any) => ({
            id: o.orderNo || o.orderNumber || `ORD-${o.id}`,
            client: o.distributorName || o.distributor || o.customerName || 'Customer',
            status: o.status || 'Pending',
            amount: `₹${Number(o.totalAmount || o.amount || 0).toLocaleString('en-IN')}`,
            date: (o.date || o.orderDate || new Date().toISOString()).split('T')[0],
          }));
        setGlobalRecentOrders(sortedOrders);

        const alerts: Array<{ id: string; type: string; reference: string; priority: string; date: string; status: string }> = [];
        invoices
          .filter((inv) => ['OVERDUE', 'Overdue', 'UNPAID', 'PENDING', 'Unpaid'].includes(inv.status))
          .slice(0, 3)
          .forEach((inv) => {
            alerts.push({
              id: `INV-ALT-${inv.id}`,
              type: 'Payment Pending',
              reference: inv.invoiceNo || `INV-${inv.id}`,
              priority: inv.status === 'OVERDUE' || inv.status === 'Overdue' ? 'Critical' : 'High',
              date: (inv.invoiceDate || new Date().toISOString()).split('T')[0],
              status: inv.status,
            });
          });
        allBatches
          .filter((b) => {
            const st = getExpiryStatus(b.expDate);
            return st === 'Expired' || st === 'Near Expiry';
          })
          .slice(0, 3)
          .forEach((b) => {
            const st = getExpiryStatus(b.expDate);
            alerts.push({
              id: `EXP-ALT-${b.id}`,
              type: st === 'Expired' ? 'Expired Batch' : 'Near Expiry Batch',
              reference: b.batchNo,
              priority: st === 'Expired' ? 'Critical' : 'High',
              date: (b.expDate || '').split('T')[0],
              status: 'Pending',
            });
          });
        setGlobalCriticalAlerts(alerts.slice(0, 6));
      } catch (err) {
        console.error("Failed to fetch global metrics for dashboard", err);
      }
    };
    fetchGlobalMetrics();
  }, [activeRole, allBatches]);

  let displayPrimaryKpis = primaryKpiData;
  let displaySecondaryKpis = secondaryKpiData;

  // Dynamically compute global KPIs if needed
  const globalKpis = useMemo(() => {
    if (![ROLE_SUPER_ADMIN, 'Super Admin', 'System Administrator', ROLE_ACCOUNTANT].includes(activeRole)) return primaryKpiData;
    
    return primaryKpiData.map(kpi => {
      if (kpi.title === 'Total Revenue') {
        return { ...kpi, value: `₹${(globalMetrics.totalRevenue / 1000000).toFixed(1)}M` };
      }
      if (kpi.title === 'Outstanding Receivables') {
        return { ...kpi, value: `₹${(globalMetrics.outstandingReceivables / 1000000).toFixed(1)}M` };
      }
      return kpi;
    });
  }, [activeRole, globalMetrics]);

  displayPrimaryKpis = globalKpis;

  const [distributorData, setDistributorData] = useState({
    activeOrdersCount: 0,
    pendingOrdersCount: 0,
    outstandingAmount: 0,
    pendingInvoicesCount: 0,
    recentOrders: [] as any[],
    notifications: [] as any[],
  });

  useEffect(() => {
    if (activeRole !== ROLE_DISTRIBUTOR) return;
    let active = true;

    const loadDistributorDashboard = async () => {
      const authUserRaw = localStorage.getItem('authUser');
      const authUser = authUserRaw ? JSON.parse(authUserRaw) : null;
      const distCode = String(authUser?.linkedDistributorCode || authUser?.employeeCode || '').toLowerCase();
      const distName = String(authUser?.fullName || authUser?.name || '').toLowerCase();

      const matchesDist = (rec: any) => {
        const rCode = String(rec?.distributorCode || rec?.code || rec?.customerCode || '').toLowerCase();
        const rName = String(rec?.distributorName || rec?.distributor || rec?.customerName || '').toLowerCase();
        if (distCode && rCode) return rCode === distCode;
        if (distName && rName) return rName === distName;
        return false;
      };

      const [ordRes, invRes, payRes, dispRes] = await Promise.allSettled([
        orderService.loadOrders(),
        billingService.loadInvoices(),
        paymentService.getAll(),
        transportChallanService.loadDispatches(),
      ]);

      const rawOrders = ordRes.status === 'fulfilled' && Array.isArray(ordRes.value) ? ordRes.value : [];
      const rawInvoices = invRes.status === 'fulfilled' && Array.isArray(invRes.value) ? invRes.value : [];
      const rawPayments = payRes.status === 'fulfilled' && Array.isArray(payRes.value) ? payRes.value : [];
      const rawDispatches = dispRes.status === 'fulfilled' && Array.isArray(dispRes.value) ? dispRes.value : [];

      const distFilter = (list: any[]) => {
        if (!distCode && !distName) return [];
        const matched = list.filter(matchesDist);
        return matched;
      };

      const allOrders = distFilter(rawOrders);
      const allInvoices = distFilter(rawInvoices);
      const allPayments = distFilter(rawPayments);
      const allDispatches = distFilter(rawDispatches);

      const activeStatuses = ['Approved', 'Processing', 'Shipped', 'In Transit'];
      const pendingStatuses = ['Draft', 'Pending', 'Submitted', 'Awaiting Approval'];

      let activeOrdersCount = 0;
      let pendingOrdersCount = 0;

      allOrders.forEach((o: any) => {
        if (activeStatuses.includes(o.status)) activeOrdersCount++;
        if (pendingStatuses.includes(o.status)) pendingOrdersCount++;
      });

      let totalInvoiceAmount = 0;
      let totalPaymentsReceived = 0;
      let pendingInvoicesCount = 0;

      allInvoices.forEach((inv: any) => {
        totalInvoiceAmount += (Number(inv.grandTotal) || 0);
        if (inv.paymentStatus !== 'Paid' && inv.status !== 'Completed' && inv.status !== 'PAID') {
          pendingInvoicesCount++;
        }
      });

      allPayments.forEach((pay: any) => {
        if (pay.status === 'Completed' || pay.status === 'Approved') {
          totalPaymentsReceived += (Number(pay.amount) || 0);
        }
      });

      const outstandingAmount = Math.max(0, totalInvoiceAmount - totalPaymentsReceived);

      const sortedOrders = [...allOrders].sort((a: any, b: any) => {
        const dateA = new Date(a.date || a.orderDate || 0).getTime();
        const dateB = new Date(b.date || b.orderDate || 0).getTime();
        return dateB - dateA;
      }).slice(0, 5).map(o => ({
        id: o.orderNo || o.orderNumber || o.id,
        client: o.customerName || o.distributorName || o.client || 'Distributor',
        status: o.status || 'Pending',
        amount: `₹${(Number(o.totalAmount || o.amount || 0)).toLocaleString()}`,
        date: (o.date || o.orderDate || new Date().toISOString()).split('T')[0]
      }));

      const events: any[] = [];
      allOrders.slice(-5).forEach((o: any) => {
        events.push({
          id: `ord-${o.id}`,
          timestamp: new Date(o.date || o.orderDate || Date.now()).getTime(),
          icon: o.status === 'Approved' ? CheckCircle2 : ShoppingCart,
          iconColor: o.status === 'Approved' ? 'text-emerald-600' : 'text-blue-600',
          iconBg: o.status === 'Approved' ? 'bg-emerald-50' : 'bg-blue-50',
          message: `Order ${o.orderNo || o.orderNumber || o.id} is now ${o.status || 'Pending'}.`,
          time: (o.date || o.orderDate || new Date().toISOString()).split('T')[0]
        });
      });
      allDispatches.slice(-3).forEach((d: any) => {
        events.push({
          id: `disp-${d.id}`,
          timestamp: new Date(d.createdDate || Date.now()).getTime(),
          icon: Truck,
          iconColor: 'text-emerald-600',
          iconBg: 'bg-emerald-50',
          message: `Dispatch ${d.dispatchNo} created for order ${d.orderId}.`,
          time: (d.createdDate || new Date().toISOString()).split('T')[0]
        });
      });
      allInvoices.slice(-3).forEach((i: any) => {
        events.push({
          id: `inv-${i.id}`,
          timestamp: new Date(i.date || i.invoiceDate || Date.now()).getTime(),
          icon: FileText,
          iconColor: 'text-brand-primary',
          iconBg: 'bg-brand-light',
          message: `Invoice ${i.invoiceNo} generated for ₹${(Number(i.grandTotal) || 0).toLocaleString()}.`,
          time: (i.date || i.invoiceDate || new Date().toISOString()).split('T')[0]
        });
      });
      allPayments.slice(-3).forEach((p: any) => {
        events.push({
          id: `pay-${p.id}`,
          timestamp: new Date(p.paymentDate || p.date || Date.now()).getTime(),
          icon: IndianRupee,
          iconColor: 'text-emerald-600',
          iconBg: 'bg-emerald-50',
          message: `Payment of ₹${(Number(p.amount) || 0).toLocaleString()} received.`,
          time: (p.paymentDate || p.date || new Date().toISOString()).split('T')[0]
        });
      });

      const sortedNotifications = events.sort((a, b) => b.timestamp - a.timestamp).slice(0, 5);
      if (sortedNotifications.length === 0) {
        sortedNotifications.push({
          id: 'empty-notif',
          timestamp: Date.now(),
          icon: Bell,
          iconColor: 'text-slate-400',
          iconBg: 'bg-slate-50',
          message: 'No recent notifications.',
          time: 'Just now'
        });
      }

      if (active) {
        setDistributorData({
          activeOrdersCount,
          pendingOrdersCount,
          outstandingAmount,
          pendingInvoicesCount,
          recentOrders: sortedOrders,
          notifications: sortedNotifications
        });
      }
    };

    loadDistributorDashboard();
    return () => { active = false; };
  }, [activeRole]);

  // Distributor KPIs — scoped to logged-in distributor
  const distributorKpis = useMemo(() => {
    if (activeRole !== ROLE_DISTRIBUTOR) return [];
    
    return [
      {
        title: 'Active Orders',
        value: distributorData.activeOrdersCount.toString(),
        trend: 'In progress',
        isPositive: true,
        icon: ShoppingCart,
        iconColor: 'text-cyan-600',
        iconBg: 'bg-cyan-50',
        glowColor: 'rgba(6, 182, 212, 0.55)',
        glowColorIdle: 'rgba(6, 182, 212, 0.22)',
        borderGradient: 'linear-gradient(135deg, #06b6d4 0%, #22d3ee 50%, #a5f3fc 100%)',
      },
      {
        title: 'Pending Orders',
        value: distributorData.pendingOrdersCount.toString(),
        trend: 'Awaiting submission',
        isPositive: distributorData.pendingOrdersCount === 0,
        icon: Clock,
        iconColor: 'text-amber-600',
        iconBg: 'bg-amber-50',
        glowColor: 'rgba(245, 158, 11, 0.55)',
        glowColorIdle: 'rgba(245, 158, 11, 0.22)',
        borderGradient: 'linear-gradient(135deg, #f59e0b 0%, #fbbf24 50%, #fde68a 100%)',
      },
      {
        title: 'Outstanding Amount',
        value: `₹${distributorData.outstandingAmount.toLocaleString()}`,
        trend: 'Due this month',
        isPositive: false,
        icon: IndianRupee,
        iconColor: 'text-rose-600',
        iconBg: 'bg-rose-50',
        glowColor: 'rgba(244, 63, 94, 0.50)',
        glowColorIdle: 'rgba(244, 63, 94, 0.20)',
        borderGradient: 'linear-gradient(135deg, #f43f5e 0%, #fb7185 50%, #fecdd3 100%)',
      },
      {
        title: 'Pending Invoices',
        value: distributorData.pendingInvoicesCount.toString(),
        trend: 'Needs review',
        isPositive: false,
        icon: FileText,
        iconColor: 'text-brand-primary',
        iconBg: 'bg-brand-light',
        glowColor: 'rgba(99, 102, 241, 0.55)',
        glowColorIdle: 'rgba(99, 102, 241, 0.22)',
        borderGradient: 'linear-gradient(135deg, #6366f1 0%, #818cf8 50%, #c7d2fe 100%)',
      },
    ];
  }, [activeRole, distributorData]);

  const [retailerData, setRetailerData] = useState({
    activeOrdersCount: 0,
    pendingDeliveriesCount: 0,
    outstandingBalance: 0,
    pendingInvoicesCount: 0,
    recentOrders: [] as any[],
    notifications: [] as any[],
  });

  useEffect(() => {
    if (activeRole !== ROLE_RETAILER) return;
    let active = true;

    const loadRetailerDashboard = async () => {
      const authUserRaw = localStorage.getItem('authUser');
      const authUser = authUserRaw ? JSON.parse(authUserRaw) : null;
      const retCode = String(localStorage.getItem('retailerCode') || authUser?.employeeCode || '').toLowerCase();
      const retName = String(authUser?.fullName || authUser?.name || '').toLowerCase();

      const matchesRet = (rec: any) => {
        const rCode = String(rec?.retailer?.code || rec?.retailerCode || rec?.customerId || '').toLowerCase();
        const rName = String(rec?.retailer?.name || rec?.retailerName || rec?.retailer || rec?.customerName || '').toLowerCase();
        if (retCode && rCode) return rCode === retCode;
        if (retName && rName) return rName === retName;
        return false;
      };

      const [ordRes, invRes, payRes, dispRes] = await Promise.allSettled([
        retailerOrderService.getRetailerOrders(),
        billingService.loadInvoices(),
        paymentService.getAll(),
        transportChallanService.loadDispatches(),
      ]);

      const rawOrders = ordRes.status === 'fulfilled' && Array.isArray(ordRes.value) ? ordRes.value : [];
      const rawInvoices = invRes.status === 'fulfilled' && Array.isArray(invRes.value) ? invRes.value : [];
      const rawPayments = payRes.status === 'fulfilled' && Array.isArray(payRes.value) ? payRes.value : [];
      const rawDispatches = dispRes.status === 'fulfilled' && Array.isArray(dispRes.value) ? dispRes.value : [];

      const retFilter = (list: any[]) => (retCode || retName ? list.filter(matchesRet) : []);
      const allOrders = retFilter(rawOrders);
      const allInvoices = retFilter(rawInvoices);
      const allPayments = retFilter(rawPayments);
      const allDispatches = retFilter(rawDispatches);

      const activeStatuses = ['Approved', 'Processing', 'Shipped', 'In Transit', 'Delivered', 'APPROVED', 'PROCESSING', 'SHIPPED', 'DELIVERED'];
      const pendingDeliveriesStatuses = ['Pending', 'Submitted', 'Processing', 'Approved', 'PENDING', 'PROCESSING', 'APPROVED'];

      let activeOrdersCount = 0;
      let pendingDeliveriesCount = 0;

      allOrders.forEach((o: any) => {
        const status = o.status || 'Pending';
        if (activeStatuses.includes(status)) activeOrdersCount++;
        if (pendingDeliveriesStatuses.includes(status)) pendingDeliveriesCount++;
      });

      let totalInvoiceAmount = 0;
      let totalPaymentsMade = 0;
      let pendingInvoicesCount = 0;

      allInvoices.forEach((inv: any) => {
        totalInvoiceAmount += (Number(inv.grandTotal) || 0);
        if (inv.paymentStatus !== 'Paid' && inv.status !== 'Completed' && inv.status !== 'PAID') {
          pendingInvoicesCount++;
        }
      });

      allPayments.forEach((pay: any) => {
        if (pay.status === 'Completed' || pay.status === 'Approved') {
          totalPaymentsMade += (Number(pay.amount) || 0);
        }
      });

      const outstandingBalance = Math.max(0, totalInvoiceAmount - totalPaymentsMade);

      const sortedOrders = [...allOrders].sort((a: any, b: any) => {
        const dateA = new Date(a.date || a.orderDate || 0).getTime();
        const dateB = new Date(b.date || b.orderDate || 0).getTime();
        return dateB - dateA;
      }).slice(0, 5).map(o => ({
        id: o.orderNumber || o.id,
        client: o.stockist?.name || o.distributorName || o.distributor || 'Super Stockist',
        status: o.status || 'Pending',
        amount: `₹${(Number(o.totalAmount || o.amount || 0)).toLocaleString()}`,
        date: (o.date || o.orderDate || new Date().toISOString()).split('T')[0]
      }));

      const events: any[] = [];
      allOrders.slice(-5).forEach((o: any) => {
        events.push({
          id: `r-ord-${o.id}`,
          timestamp: new Date(o.date || o.orderDate || Date.now()).getTime(),
          icon: String(o.status).toLowerCase() === 'approved' ? CheckCircle2 : ShoppingBag,
          iconColor: String(o.status).toLowerCase() === 'approved' ? 'text-emerald-600' : 'text-blue-600',
          iconBg: String(o.status).toLowerCase() === 'approved' ? 'bg-emerald-50' : 'bg-blue-50',
          message: `Your Order ${o.orderNumber || o.id} is now ${o.status || 'Pending'}.`,
          time: (o.date || o.orderDate || new Date().toISOString()).split('T')[0]
        });
      });
      allDispatches.slice(-3).forEach((d: any) => {
        events.push({
          id: `r-disp-${d.id}`,
          timestamp: new Date(d.createdDate || Date.now()).getTime(),
          icon: Truck,
          iconColor: 'text-amber-600',
          iconBg: 'bg-amber-50',
          message: `Your order ${d.orderId} has been dispatched.`,
          time: (d.createdDate || new Date().toISOString()).split('T')[0]
        });
      });
      allInvoices.slice(-3).forEach((i: any) => {
        events.push({
          id: `r-inv-${i.id}`,
          timestamp: new Date(i.date || i.invoiceDate || Date.now()).getTime(),
          icon: FileText,
          iconColor: 'text-brand-primary',
          iconBg: 'bg-brand-light',
          message: `New Invoice ${i.invoiceNo} generated for ₹${(Number(i.grandTotal) || 0).toLocaleString()}.`,
          time: (i.date || i.invoiceDate || new Date().toISOString()).split('T')[0]
        });
      });
      allPayments.slice(-3).forEach((p: any) => {
        events.push({
          id: `r-pay-${p.id}`,
          timestamp: new Date(p.paymentDate || p.date || Date.now()).getTime(),
          icon: IndianRupee,
          iconColor: 'text-emerald-600',
          iconBg: 'bg-emerald-50',
          message: `Your payment of ₹${(Number(p.amount) || 0).toLocaleString()} was received.`,
          time: (p.paymentDate || p.date || new Date().toISOString()).split('T')[0]
        });
      });

      const sortedNotifications = events.sort((a, b) => b.timestamp - a.timestamp).slice(0, 5);
      if (sortedNotifications.length === 0) {
        sortedNotifications.push({
          id: 'r-empty-notif',
          timestamp: Date.now(),
          icon: Bell,
          iconColor: 'text-slate-400',
          iconBg: 'bg-slate-50',
          message: 'No recent notifications.',
          time: 'Just now'
        });
      }

      if (active) {
        setRetailerData({
          activeOrdersCount,
          pendingDeliveriesCount,
          outstandingBalance,
          pendingInvoicesCount,
          recentOrders: sortedOrders,
          notifications: sortedNotifications
        });
      }
    };

    loadRetailerDashboard();
    return () => { active = false; };
  }, [activeRole]);

  // Retailer KPIs — scoped to logged-in retailer
  const retailerKpis = useMemo(() => {
    if (activeRole !== ROLE_RETAILER) return [];
    
    return [
      {
        title: 'Active Orders',
        value: retailerData.activeOrdersCount.toString(),
        trend: 'In transit',
        isPositive: true,
        icon: ShoppingBag,
        iconColor: 'text-cyan-600',
        iconBg: 'bg-cyan-50',
        glowColor: 'rgba(6, 182, 212, 0.55)',
        glowColorIdle: 'rgba(6, 182, 212, 0.22)',
        borderGradient: 'linear-gradient(135deg, #06b6d4 0%, #22d3ee 50%, #a5f3fc 100%)',
      },
      {
        title: 'Pending Deliveries',
        value: retailerData.pendingDeliveriesCount.toString(),
        trend: 'Awaiting dispatch',
        isPositive: retailerData.pendingDeliveriesCount === 0,
        icon: Truck,
        iconColor: 'text-amber-600',
        iconBg: 'bg-amber-50',
        glowColor: 'rgba(245, 158, 11, 0.55)',
        glowColorIdle: 'rgba(245, 158, 11, 0.22)',
        borderGradient: 'linear-gradient(135deg, #f59e0b 0%, #fbbf24 50%, #fde68a 100%)',
      },
      {
        title: 'Outstanding Balance',
        value: `₹${retailerData.outstandingBalance.toLocaleString()}`,
        trend: 'Due this month',
        isPositive: false,
        icon: IndianRupee,
        iconColor: 'text-rose-600',
        iconBg: 'bg-rose-50',
        glowColor: 'rgba(244, 63, 94, 0.50)',
        glowColorIdle: 'rgba(244, 63, 94, 0.20)',
        borderGradient: 'linear-gradient(135deg, #f43f5e 0%, #fb7185 50%, #fecdd3 100%)',
      },
      {
        title: 'Pending Invoices',
        value: retailerData.pendingInvoicesCount.toString(),
        trend: 'Needs review',
        isPositive: false,
        icon: FileText,
        iconColor: 'text-brand-primary',
        iconBg: 'bg-brand-light',
        glowColor: 'rgba(99, 102, 241, 0.55)',
        glowColorIdle: 'rgba(99, 102, 241, 0.22)',
        borderGradient: 'linear-gradient(135deg, #6366f1 0%, #818cf8 50%, #c7d2fe 100%)',
      },
    ];
  }, [activeRole, retailerData]);

  if (activeRole === ROLE_WAREHOUSE_MANAGER) {
    displayPrimaryKpis = wmKpis;
  } else if (activeRole === ROLE_ACCOUNTANT) {
    displayPrimaryKpis = globalKpis.filter(k => ['Total Revenue', 'Outstanding Receivables'].includes(k.title));
  } else if (activeRole === ROLE_DISTRIBUTOR) {
    displayPrimaryKpis = distributorKpis;
  } else if (activeRole === ROLE_RETAILER) {
    displayPrimaryKpis = retailerKpis;
  } else if (activeRole === ROLE_MEDICAL_REPRESENTATIVE) {
    displayPrimaryKpis = globalKpis.filter(k => ['Active Orders'].includes(k.title));
  } else if (activeRole === ROLE_TRANSPORT_STAFF) {
    displayPrimaryKpis = globalKpis.filter(k => ['Active Orders', 'Critical Alerts'].includes(k.title));
  }

  const showSalesChart = [ROLE_SUPER_ADMIN, ROLE_ACCOUNTANT].includes(activeRole);
  const showInventoryHealth = [ROLE_SUPER_ADMIN, ROLE_WAREHOUSE_MANAGER].includes(activeRole);
  const showRecentOrders = [ROLE_SUPER_ADMIN, ROLE_DISTRIBUTOR, ROLE_RETAILER, ROLE_MEDICAL_REPRESENTATIVE, ROLE_ACCOUNTANT, ROLE_WAREHOUSE_MANAGER].includes(activeRole);

  if (activeRole === ROLE_MEDICAL_REPRESENTATIVE) {
    return <MRDashboard />;
  }

  return (
    <div className="pb-8">
      {/* Header Section */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="mb-8"
      >
        <h1 className="text-3xl font-bold text-slate-900 tracking-tight mb-2">
          Dashboard Overview
        </h1>
        <p className="text-slate-500 text-base">
          Welcome back! Here is what's happening today.
        </p>
      </motion.div>

      
      <motion.div variants={containerVariants} initial="hidden" animate="show" className="space-y-6">
        {isSuperAdmin ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {row1Kpis.map((kpi, idx) => (
                <div key={`r1-${idx}`} onClick={() => navigate(kpi.path)} className="cursor-pointer hover:scale-[1.02] transition-transform">
                  <GlowCard borderGradient={kpi.borderGradient} glowColor={kpi.glowColor} glowColorIdle={kpi.glowColorIdle} animationVariants={itemVariants} animationDelay={idx * 1.5}>
                    <div className="flex items-center justify-between mb-4">
                      <div className={`w-12 h-12 rounded-full flex items-center justify-center ${kpi.iconBg}`}>
                        <kpi.icon className={`w-6 h-6 ${kpi.iconColor}`} />
                      </div>
                      <div className={`flex items-center gap-1 text-sm font-semibold ${kpi.isPositive ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {kpi.isPositive ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                        {kpi.trend}
                      </div>
                    </div>
                    <div>
                      <h3 className="text-slate-500 text-sm font-medium mb-1">{kpi.title}</h3>
                      <p className="text-3xl font-bold text-slate-900 truncate">{kpi.value}</p>
                    </div>
                  </GlowCard>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {row2Kpis.map((kpi, idx) => (
                <div key={`r2-${idx}`} onClick={() => navigate(kpi.path)} className="cursor-pointer hover:scale-[1.02] transition-transform">
                  <GlowCard borderGradient={kpi.borderGradient} glowColor={kpi.glowColor} glowColorIdle={kpi.glowColorIdle} animationVariants={itemVariants} animationDelay={idx * 1.5}>
                    <div className="flex items-center justify-between mb-4">
                      <div className={`w-12 h-12 rounded-full flex items-center justify-center ${kpi.iconBg}`}>
                        <kpi.icon className={`w-6 h-6 ${kpi.iconColor}`} />
                      </div>
                      <div className={`flex items-center gap-1 text-sm font-semibold ${kpi.isPositive ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {kpi.isPositive ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                        {kpi.trend}
                      </div>
                    </div>
                    <div>
                      <h3 className="text-slate-500 text-sm font-medium mb-1">{kpi.title}</h3>
                      <p className="text-3xl font-bold text-slate-900 truncate">{kpi.value}</p>
                    </div>
                  </GlowCard>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {row3Kpis.map((kpi, idx) => (
                <div key={`r3-${idx}`} onClick={() => navigate(kpi.path)} className="cursor-pointer hover:scale-[1.02] transition-transform">
                  <GlowCard borderGradient={kpi.borderGradient} glowColor={kpi.glowColor} glowColorIdle={kpi.glowColorIdle} animationVariants={itemVariants} animationDelay={idx * 1.5}>
                    <div className="flex items-center justify-between mb-4">
                      <div className={`w-12 h-12 rounded-full flex items-center justify-center ${kpi.iconBg}`}>
                        <kpi.icon className={`w-6 h-6 ${kpi.iconColor}`} />
                      </div>
                      <div className={`flex items-center gap-1 text-sm font-semibold ${kpi.isPositive ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {kpi.isPositive ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                        {kpi.trend}
                      </div>
                    </div>
                    <div>
                      <h3 className="text-slate-500 text-sm font-medium mb-1">{kpi.title}</h3>
                      <p className="text-3xl font-bold text-slate-900 truncate">{kpi.value}</p>
                    </div>
                  </GlowCard>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* ── Primary KPI Cards ── */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {displayPrimaryKpis.map((kpi, idx) => (
                <GlowCard key={idx} borderGradient={kpi.borderGradient} glowColor={kpi.glowColor} glowColorIdle={kpi.glowColorIdle} animationVariants={itemVariants} animationDelay={idx * 1.5}>
                  <div className="flex items-center justify-between mb-4">
                    <div className={`w-12 h-12 rounded-full flex items-center justify-center ${kpi.iconBg}`}>
                      <kpi.icon className={`w-6 h-6 ${kpi.iconColor}`} />
                    </div>
                    <div className={`flex items-center gap-1 text-sm font-semibold ${kpi.isPositive ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {kpi.isPositive ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                      {kpi.trend}
                    </div>
                  </div>
                  <div>
                    <h3 className="text-slate-500 text-sm font-medium mb-1">{kpi.title}</h3>
                    <p className="text-3xl font-bold text-slate-900">{kpi.value}</p>
                  </div>
                </GlowCard>
              ))}
            </div>
            {/* ── Secondary KPI Cards (Super Admin Only) ── */}
            {isSuperAdmin && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {displaySecondaryKpis.map((kpi, idx) => (
                  <GlowCard key={`sec-${idx}`} borderGradient={kpi.borderGradient} glowColor={kpi.glowColor} glowColorIdle={kpi.glowColorIdle} animationVariants={itemVariants} animationDelay={idx * 1.5}>
                    <div className="flex items-center justify-between mb-4">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center ${kpi.iconBg}`}>
                        <kpi.icon className={`w-5 h-5 ${kpi.iconColor}`} />
                      </div>
                      <div className={`flex items-center gap-1 text-sm font-semibold ${kpi.isPositive ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {kpi.isPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                        {kpi.trend}
                      </div>
                    </div>
                    <div>
                      <h3 className="text-slate-500 text-sm font-medium mb-1">{kpi.title}</h3>
                      <p className="text-2xl font-bold text-slate-900">{kpi.value}</p>
                    </div>
                  </GlowCard>
                ))}
              </div>
            )}
          </div>
        )}
      </motion.div>

      {/* Expiry Alert Modal */}
      {showExpiryModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden border border-rose-100">
             <div className="bg-rose-50 p-4 border-b border-rose-100 flex items-center gap-3">
                <AlertTriangle className="w-6 h-6 text-rose-600" />
                <h3 className="text-lg font-bold text-rose-900">Weekly Expiry Alert</h3>
             </div>
             <div className="p-4 max-h-[60vh] overflow-y-auto">
                <p className="text-sm text-slate-600 mb-4">The following products are expiring within the next 90 days. Please take necessary actions.</p>
                <div className="space-y-3">
                  {expiringProductsList.map((item, idx) => (
                     <div key={idx} className="flex justify-between items-center p-3 bg-slate-50 rounded-lg border border-slate-100">
                        <div>
                           <p className="font-bold text-slate-800 text-sm">{item.productName}</p>
                           <p className="text-xs text-slate-500">Batch: {item.batchNo} • Exp: {item.expDate}</p>
                        </div>
                        <span className="text-rose-600 font-bold text-sm bg-rose-50 px-2 py-1 rounded">
                           {item.daysLeft} days left
                        </span>
                     </div>
                  ))}
                </div>
             </div>
             <div className="p-4 border-t border-slate-100 bg-slate-50 flex justify-end">
                <button onClick={() => setShowExpiryModal(false)} className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold transition-colors">
                   Acknowledge
                </button>
             </div>
          </div>
        </div>
      )}

{/* ── Charts & Stock Panel ── */}
        {(showSalesChart || showInventoryHealth) && (
          <div className={`grid grid-cols-1 ${showSalesChart && showInventoryHealth ? 'lg:grid-cols-3' : 'lg:grid-cols-1'} gap-6`}>
            {showSalesChart && (
              <motion.div
                variants={itemVariants}
                className={`${showInventoryHealth ? 'lg:col-span-2' : ''} bg-white p-6 rounded-[24px] border border-slate-100 shadow-sm hover:shadow-md transition-shadow duration-300`}
              >
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-lg font-bold text-slate-800">Sales Performance Trend</h2>
                </div>
                <div className="h-[280px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={superAdminData.chartSalesData.length > 0 ? superAdminData.chartSalesData : globalMetrics.chartSalesData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="colorSales" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#7c3aed" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#7c3aed" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#64748b' }} dy={10} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                      <RechartsTooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }} />
                      <Area type="monotone" dataKey="sales" stroke="#7c3aed" strokeWidth={3} fillOpacity={1} fill="url(#colorSales)" activeDot={{ r: 6, strokeWidth: 0, fill: '#7c3aed' }} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </motion.div>
            )}

            {showInventoryHealth && (
              <motion.div
                variants={itemVariants}
                className="bg-white p-6 rounded-[24px] border border-slate-100 shadow-sm hover:shadow-md transition-shadow duration-300 flex flex-col"
              >
                <h2 className="text-lg font-bold text-slate-800 mb-2">Inventory Health</h2>
                <div className="h-[180px] w-full relative">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={wmChartData} cx="50%" cy="50%" innerRadius={55} outerRadius={75} paddingAngle={3} dataKey="value" stroke="none">
                        {wmChartData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.color} />)}
                      </Pie>
                      <RechartsTooltip contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 2px 4px rgb(0 0 0 / 0.1)' }} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-2xl font-bold text-slate-800">
                      {isWarehouseManager ? (wmChartData.find(d => d.name === 'Healthy')?.value || 0).toLocaleString() : `${healthyInventoryPct}%`}
                    </span>
                    <span className="text-xs text-slate-500 font-medium">Healthy</span>
                  </div>
                </div>
                <div className="mt-auto pt-4 space-y-3">
                  {wmChartData.length > 0 ? wmChartData.map((item) => (
                    <div key={item.name} className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                        <span className="text-sm font-medium text-slate-600">{item.name} Stock</span>
                      </div>
                      <span className="text-sm font-bold text-slate-800">
                        {item.value.toLocaleString()}
                      </span>
                    </div>
                  )) : (
                    <div className="text-xs text-slate-400 text-center py-2">No inventory records yet.</div>
                  )}
                </div>
                {/* ── Action Center for Warehouse Manager ── */}
                {isWarehouseManager && wmAlertCounts && (
                  <div className="mt-4 pt-4 border-t border-slate-100">
                    <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-1">
                      <AlertTriangle className="w-4 h-4 text-rose-500" /> Critical Alerts
                    </h3>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="bg-amber-50 rounded-lg p-2 text-center">
                        <div className="text-lg font-bold text-amber-700">{wmAlertCounts.lowCount}</div>
                        <div className="text-[10px] font-medium text-amber-600 uppercase tracking-wider">Low Stock</div>
                      </div>
                      <div className="bg-orange-50 rounded-lg p-2 text-center">
                        <div className="text-lg font-bold text-orange-700">{wmAlertCounts.nearCount}</div>
                        <div className="text-[10px] font-medium text-orange-600 uppercase tracking-wider">Near Expiry</div>
                      </div>
                      <div className="bg-rose-50 rounded-lg p-2 text-center">
                        <div className="text-lg font-bold text-rose-700">{wmAlertCounts.expCount}</div>
                        <div className="text-[10px] font-medium text-rose-600 uppercase tracking-wider">Expired</div>
                      </div>
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </div>
        )}



        {/* ── Quick Actions (Super Admin Only - Fully Hidden from Distributors) ── */}
       {/* {isSuperAdmin && (
          <motion.div variants={itemVariants} className="bg-white rounded-[24px] border border-slate-100 shadow-sm p-6">
            <h2 className="text-lg font-bold text-slate-800 mb-6">Quick Actions</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4">
              {quickActions.map((action, idx) => (
                <button
                  key={idx}
                  className="flex flex-col items-center justify-center gap-3 p-4 rounded-xl border border-slate-100 hover:border-violet-200 hover:shadow-sm transition-all group bg-slate-50/50 hover:bg-white"
                >
                  <div className={`w-12 h-12 rounded-full flex items-center justify-center ${action.bg} group-hover:scale-110 transition-transform`}>
                    <action.icon className={`w-6 h-6 ${action.color}`} />
                  </div>
                  <span className="text-xs font-semibold text-slate-600 text-center">{action.label}</span>
                </button>
              ))}
            </div>
          </motion.div>
        )} */}

        {/* ── Recent Orders Table ── */}
        {showRecentOrders && (
          <motion.div variants={itemVariants} className="bg-white rounded-[24px] border border-slate-100 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
<h2 className="text-lg font-bold text-slate-800">
  {isWarehouseManager ? 'Recent Inventory Activities' : 'Recent Orders'}
</h2>

<button
  onClick={() => {
    if (isWarehouseManager) {
      navigate('/workspace/inventory/multi-location');
    } else if (activeRole === ROLE_DISTRIBUTOR) {
      navigate('/workspace/distributors/orders');
    } else if (activeRole === ROLE_RETAILER) {
      navigate('/workspace/retailers/orders');
    } else {
      navigate('/workspace/distributors/orders');
    }
  }}
  className="flex items-center gap-1 text-sm font-medium text-brand-primary hover:text-brand-primary transition-colors"
>
  View All <ArrowRight className="w-4 h-4" />
</button>
              </div>
<div className="overflow-x-auto">
  <table className="w-full text-left border-collapse">
    <thead>
      {isWarehouseManager ? (
                    <tr className="bg-slate-50/50">
                      <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">Date</th>
                      <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">Activity</th>
                      <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">Product</th>
                      <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">Batch</th>
                      <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">Warehouse</th>
</tr>
) : activeRole === ROLE_DISTRIBUTOR ? (
  <tr className="bg-slate-50/50">
    <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">
      Order ID
    </th>
    <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">
      Customer / Retailer
    </th>
    <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">
      Status
    </th>
    <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">
      Amount
    </th>
    <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">
      Order Date
    </th>
  </tr>
) : activeRole === ROLE_RETAILER ? (
  <tr className="bg-slate-50/50">
    <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">
      Order ID
    </th>
    <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">
      Order Date
    </th>
    <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">
      Status
    </th>
    <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">
      Amount
    </th>
  </tr>
) : (
                    <tr className="bg-slate-50/50">
                      <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">Order ID</th>
                      <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">Client</th>
                      <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                      <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">Amount</th>
                      <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">Date</th>
                      <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Actions</th>
                    </tr>
                  )}
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {isWarehouseManager ? (
                    wmActivities.length > 0 ? wmActivities.map((act) => {
                      let StatusIcon = act.activity === 'Inward Stock' ? ArrowRight : (act.activity === 'Outward Stock' ? TrendingUp : Package);
                      let statusColor = act.activity === 'Inward Stock' ? 'text-emerald-600' : (act.activity === 'Outward Stock' ? 'text-brand-primary' : 'text-blue-600');
                      let statusBg = act.activity === 'Inward Stock' ? 'bg-emerald-50' : (act.activity === 'Outward Stock' ? 'bg-brand-light' : 'bg-blue-50');
                      return (
                        <tr key={act.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-4 px-6 text-sm font-medium text-slate-500">{new Date(act.date).toLocaleDateString()}</td>
                          <td className="py-4 px-6">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${statusBg} ${statusColor}`}>
                              <StatusIcon className="w-3.5 h-3.5" />
                              {act.activity}
                            </span>
                          </td>
                          <td className="py-4 px-6">
                            <div className="flex flex-col">
                              <span className="text-sm font-bold text-slate-800">
                                {allProducts.find(p => p.code === act.product || p.name === act.product)?.name || act.product}
                              </span>
                              {allProducts.find(p => p.code === act.product || p.name === act.product)?.code && (
                                <span className="text-xs font-medium text-slate-500 mt-0.5">
                                  {allProducts.find(p => p.code === act.product || p.name === act.product)?.code}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-4 px-6 text-sm font-medium text-slate-600">{act.batch}</td>
                          <td className="py-4 px-6 text-sm font-medium text-slate-600">{act.warehouse}</td>
                        </tr>
                      );
                    }) : (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-500 font-medium">No recent activities found</td>
                      </tr>
                    )
                  ) : activeRole === ROLE_DISTRIBUTOR ? (
                    /* ── Distributor read-only order rows (no Actions column) ── */
                    distributorData.recentOrders.length > 0 ? distributorData.recentOrders.map((order) => {
                      let StatusIcon = Clock;
                      let statusColor = 'text-amber-600';
                      let statusBg = 'bg-amber-50';
                      if (order.status === 'Approved' || order.status === 'Processing' || order.status === 'Shipped') {
                        StatusIcon = CheckCircle2;
                        statusColor = 'text-emerald-600';
                        statusBg = 'bg-emerald-50';
                      } else if (order.status === 'Cancelled' || order.status === 'Rejected') {
                        StatusIcon = XCircle;
                        statusColor = 'text-rose-600';
                        statusBg = 'bg-rose-50';
                      }
                      return (
                        <tr key={order.id} className="hover:bg-slate-50/80 transition-colors cursor-default">
                          <td className="py-4 px-6 text-sm font-bold text-slate-800">{order.id}</td>
                          <td className="py-4 px-6 text-sm font-medium text-slate-600">{order.client}</td>
                          <td className="py-4 px-6">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${statusBg} ${statusColor}`}>
                              <StatusIcon className="w-3.5 h-3.5" />
                              {order.status}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-sm font-bold text-slate-700">{order.amount}</td>
                          <td className="py-4 px-6 text-sm font-medium text-slate-500">{order.date}</td>
                        </tr>
                      );
                    }) : (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-500 text-sm bg-slate-50/50">
                          No recent orders found.
                        </td>
                      </tr>
                    )
                  ) : activeRole === ROLE_RETAILER ? (
                    /* ── Retailer read-only order rows (no Actions column) ── */
                    retailerData.recentOrders.length > 0 ? retailerData.recentOrders.map((order) => {
                      let StatusIcon = Clock;
                      let statusColor = 'text-amber-600';
                      let statusBg = 'bg-amber-50';
                      if (order.status === 'Approved' || order.status === 'Processing' || order.status === 'Shipped' || order.status === 'Delivered') {
                        StatusIcon = CheckCircle2;
                        statusColor = 'text-emerald-600';
                        statusBg = 'bg-emerald-50';
                      } else if (order.status === 'Cancelled' || order.status === 'Rejected') {
                        StatusIcon = XCircle;
                        statusColor = 'text-rose-600';
                        statusBg = 'bg-rose-50';
                      }
                      return (
                        <tr key={order.id} className="hover:bg-slate-50/80 transition-colors cursor-default">
                          <td className="py-4 px-6 text-sm font-bold text-slate-800">{order.id}</td>
                          <td className="py-4 px-6 text-sm font-medium text-slate-500">{order.date}</td>
                          <td className="py-4 px-6">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${statusBg} ${statusColor}`}>
                              <StatusIcon className="w-3.5 h-3.5" />
                              {order.status}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-sm font-bold text-slate-700">{order.amount}</td>
                        </tr>
                      );
                    }) : (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-500 text-sm bg-slate-50/50">
                          No recent orders found.
                        </td>
                      </tr>
                    )
                  ) : (
                    globalRecentOrders.length > 0 ? globalRecentOrders.map((order) => {
                      let StatusIcon = Clock;
                      let statusColor = 'text-amber-600';
                      let statusBg = 'bg-amber-50';
                      if (['Shipped', 'Approved', 'Fulfilled', 'Delivered'].includes(order.status)) {
                        StatusIcon = CheckCircle2;
                        statusColor = 'text-emerald-600';
                        statusBg = 'bg-emerald-50';
                      } else if (['Failed', 'Cancelled', 'Rejected'].includes(order.status)) {
                        StatusIcon = XCircle;
                        statusColor = 'text-rose-600';
                        statusBg = 'bg-rose-50';
                      }
                      return (
                        <tr key={order.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-4 px-6 text-sm font-bold text-slate-800">{order.id}</td>
                          <td className="py-4 px-6 text-sm font-medium text-slate-600">{order.client}</td>
                          <td className="py-4 px-6">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${statusBg} ${statusColor}`}>
                              <StatusIcon className="w-3.5 h-3.5" />
                              {order.status}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-sm font-bold text-slate-700">{order.amount}</td>
                          <td className="py-4 px-6 text-sm font-medium text-slate-500">{order.date}</td>
                          <td className="py-4 px-6 text-right">
                            <button className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors outline-none">
                              <MoreVertical className="w-5 h-5" />
                            </button>
                          </td>
                        </tr>
                      );
                    }) : (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500 text-sm bg-slate-50/50">
                          No recent orders found.
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>
          </motion.div>
        )}

        {/* ── Distributor & Retailer: Recent Notifications ── */}
        {(activeRole === ROLE_DISTRIBUTOR || activeRole === ROLE_RETAILER) && (
          <motion.div variants={itemVariants} className="bg-white rounded-[24px] border border-slate-100 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <Bell className="w-5 h-5 text-brand-primary" />
                Recent Notifications
              </h2>
            </div>
            <ul className="divide-y divide-slate-100">
              {(activeRole === ROLE_DISTRIBUTOR ? distributorData.notifications : retailerData.notifications).map((n) => (
                <li key={n.id} className="flex items-start gap-4 px-6 py-4 hover:bg-slate-50/60 transition-colors">
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${n.iconBg}`}>
                    <n.icon className={`w-4 h-4 ${n.iconColor}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-700 leading-snug">{n.message}</p>
                    <p className="text-xs text-slate-400 mt-1">{n.time}</p>
                  </div>
                </li>
              ))}
            </ul>
          </motion.div>
        )}

        {/* ── Critical Alerts Table (Super Admin Only) ── */}
        {isSuperAdmin && (
          <motion.div variants={itemVariants} className="bg-white rounded-[24px] border border-slate-100 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-rose-500" /> Critical Alerts
              </h2>
              <button className="flex items-center gap-1 text-sm font-medium text-brand-primary hover:text-brand-primary transition-colors">
                View Action Center <ArrowRight className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/50">
                    <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">Alert Type</th>
                    <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">Reference</th>
                    <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">Priority</th>
                    <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">Created Date</th>
                    <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                    <th className="py-4 px-6 text-xs font-semibold text-slate-500 uppercase tracking-wider text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {globalCriticalAlerts.length > 0 ? globalCriticalAlerts.map((alert) => {
                    let priorityColor = 'bg-amber-100 text-amber-700';
                    if (alert.priority === 'Critical') priorityColor = 'bg-rose-100 text-rose-700';
                    if (alert.priority === 'High') priorityColor = 'bg-orange-100 text-orange-700';

                    return (
                      <tr key={alert.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-4 px-6 text-sm font-bold text-slate-800">{alert.type}</td>
                        <td className="py-4 px-6 text-sm font-medium text-slate-600">{alert.reference}</td>
                        <td className="py-4 px-6">
                          <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-bold ${priorityColor}`}>
                            {alert.priority}
                          </span>
                        </td>
                        <td className="py-4 px-6 text-sm font-medium text-slate-500">{alert.date}</td>
                        <td className="py-4 px-6 text-sm font-medium text-slate-600">{alert.status}</td>
                        <td className="py-4 px-6 text-right">
                          <button className="p-2 text-slate-400 hover:text-brand-primary hover:bg-brand-light rounded-full transition-colors outline-none">
                            <Eye className="w-5 h-5" />
                          </button>
                        </td>
                      </tr>
                    );
                  }) : (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500 text-sm bg-slate-50/50">
                        No critical alerts found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </motion.div>
        )}
    </div>
  );
}
