import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Mail, Lock, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import activityLogService from '../services/activityLogService';
import authService from '../services/authService';

export default function CentralLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    
    if (!email || !password) {
      setError('Please enter both email and password.');
      return;
    }

    setLoading(true);

    try {
      const userRecord = await authService.login(email, password);

      let authPayload: any = null;
      if (userRecord.roleId === 'SUPER_ADMIN') {
        authPayload = {
          role: 'SUPER_ADMIN',
          tenantId: null,
          purchasedModules: [],
          user: userRecord
        };
      } else if (userRecord.roleId === 'COMPANY_ADMIN' || userRecord.roleId === 'ADMIN') {
        const storedAdmins = localStorage.getItem('companyAdmins');
        const companyAdmins = storedAdmins ? JSON.parse(storedAdmins) : [];
        const companyAdmin = companyAdmins.find((ca: any) => ca.email.toLowerCase() === email.trim().toLowerCase());

        const defaultModules = [
          'Dashboard', 'Product Management', 'Inventory & Warehouse Management',
          'C&F Management', 'Distributor Portal', 'Retailer Ordering System',
          'Billing', 'Accounting & Finance', 'CRM', 'Medical Representative',
          'NSM (National Sales Manager)', 'RSM (Regional Sales Manager)',
          'ASM (Area Sales Manager)', 'GPS & Attendance', 'Settings'
        ];

        authPayload = {
          role: 'COMPANY_ADMIN',
          tenantId: companyAdmin ? companyAdmin.companyCode : null,
          purchasedModules: companyAdmin?.subscription?.purchasedModules || defaultModules,
          user: userRecord
        };
      } else if (userRecord.roleId === 'RETAILER') {
        authPayload = {
          role: 'RETAILER',
          tenantId: null,
          purchasedModules: ['Retailer Ordering System'],
          user: userRecord
        };
      } else {
        authPayload = {
          role: userRecord.roleId,
          tenantId: null,
          purchasedModules: [],
          user: userRecord
        };
      }

      setTimeout(() => {
        setLoading(false);
        localStorage.setItem('centralAuthSession', JSON.stringify(authPayload));
        if (userRecord.roleId === 'RETAILER') {
          navigate('/workspace/retailers/catalog');
        } else if (userRecord.roleId === 'NATIONAL_SALES_HEAD') {
          navigate('/workspace/national-sales-head');
        } else if (userRecord.roleId === 'REGIONAL_SALES_MANAGER') {
          navigate('/workspace/regional-sales-manager');
        } else if (userRecord.roleId === 'AREA_SALES_MANAGER') {
          navigate('/workspace/area-sales-manager');
        } else if (userRecord.roleId === 'MEDICAL_REPRESENTATIVE') {
          navigate('/workspace/medical-representative');
        } else if (userRecord.roleId === 'WAREHOUSE_MANAGER') {
          navigate('/workspace/inventory/overview');
        } else if (userRecord.roleId === 'ACCOUNTANT') {
          navigate('/workspace/accounting/overview');
        } else if (userRecord.roleId === 'DISTRIBUTOR') {
          navigate('/workspace/distributors/orders');
        } else {
          navigate('/workspace/dashboard');
        }
      }, 500);

    } catch (err: any) {
      setTimeout(() => {
        setLoading(false);
        setError(err.message || 'Invalid email or password.');
        activityLogService.addLog({
          userName: email || 'Unknown',
          module: 'Authentication',
          action: 'Failed Login Attempt',
          status: 'Failed'
        });
      }, 500);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4 font-sans">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-xl border border-slate-100 p-8 sm:p-10">
        
        {/* Header / Branding */}
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-slate-900 mb-2">Sign In</h1>
        </div>

        {/* Login Form */}
        <form className="space-y-6" onSubmit={handleSubmit}>
          
          {/* Email / Username / Code */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">
              Email, Username or Employee Code
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Mail className="h-5 w-5 text-slate-400" />
              </div>
              <input
                type="text"
                className="block w-full pl-10 pr-3 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#163c78]/20 focus:border-[#163c78] sm:text-sm transition-colors"
                placeholder="email@company.com or username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          </div>

          {/* Password */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">
              Password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Lock className="h-5 w-5 text-slate-400" />
              </div>
              <input
                type={showPassword ? "text" : "password"}
                className="block w-full pl-10 pr-10 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#163c78]/20 focus:border-[#163c78] sm:text-sm transition-colors tracking-widest"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 transition-colors"
              >
                {showPassword ? (
                  <EyeOff className="h-5 w-5" />
                ) : (
                  <Eye className="h-5 w-5" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <p className="text-sm text-red-500 font-medium text-center">
              {error}
            </p>
          )}

          {/* Remember Me & Forgot Password */}
          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <input
                id="remember-me"
                name="remember-me"
                type="checkbox"
                className="h-4 w-4 text-[#163c78] focus:ring-[#163c78] border-gray-300 rounded"
              />
              <label htmlFor="remember-me" className="ml-2 block text-sm text-slate-600">
                Remember Me
              </label>
            </div>

            <div className="text-sm">
              <a href="#" className="font-semibold text-[#163c78] hover:text-[#102b5c] transition-colors" onClick={(e) => e.preventDefault()}>
                Forgot Password?
              </a>
            </div>
          </div>

          {/* Submit Button */}
          <div>
            <button
              type="submit"
              disabled={loading}
              className="w-full flex justify-center py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-bold text-white bg-[#1a365d] hover:bg-[#112440] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#1a365d] transition-colors mt-2 disabled:opacity-80"
            >
              {loading ? 'Authenticating...' : (
                <>Sign In <span className="ml-2">→</span></>
              )}
            </button>
          </div>
          
        </form>
      </div>
    </div>
  );
}
