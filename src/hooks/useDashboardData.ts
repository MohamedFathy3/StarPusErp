/* eslint-disable @typescript-eslint/no-explicit-any */
// hooks/useDashboardData.ts
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useApp } from '@/contexts/AppContext';
import api from '@/lib/api';

// ==================== Types ====================
export interface RevenueReport {
  today_revenue: number;
  month_revenue: number;
  three_months_revenue: number;
  top_categories: Array<{
    category_id: number;
    category_name: string;
    total_quantity: number;
  }>;
  branch_revenues: Array<{
    branch_name: string;
    revenue: number;
  }>;
}

export interface SalesInvoice {
  id: number;
  invoice_number: string;
  customer: {
    id: number;
    name: string;
  };
  branch: string;
  total_amount: string;
  created_at: string;
  payment_method: string;
}

export interface SalesInvoiceResponse {
  data: SalesInvoice[];
}

export interface PurchaseInvoice {
  id: number;
  invoice_number: string;
  supplier: {
    id: number | null;
    name: string | null;
  };
  branch: string;
  total_amount: string;
  invoice_date: string;
  payment_method?: string;
}

export interface PurchaseInvoiceResponse {
  data: PurchaseInvoice[];
}

export interface Product {
  id: number;
  name: string;
  name_ar?: string;
  stock: number;
  reorder_level: number;
}

export interface ProductResponse {
  data: Product[];
}

export interface DashboardMetrics {
  todaySales: number;
  salesChange: number;
  totalRevenue: number;
  threeMonthsRevenue: number;
  totalExpenses: number;
  netProfit: number;
  totalOrders: number;
  lowStockCount: number;
  avgOrderValue: number;
}

// الواجهة الجديدة المتوافقة مع RecentTransactions
export interface ApiTransaction {
  id: number;
  invoice_number: string;
  supplier_name: string;
  branch_name: string;
  payment_method: string;
  total_amount: number;
  created_at: string;
  type?: 'purchase';
}

// ==================== Custom Hook ====================
export const useDashboardData = () => {
  const { currentBranch } = useApp();

  // Fetch Revenue Report
  const { 
    data: revenueReport, 
    isLoading: loadingRevenue,
    error: revenueError 
  } = useQuery<RevenueReport>({
    queryKey: ['revenue-report', currentBranch?.id],
    queryFn: async () => {
      try {
        const params: any = {};
        if (currentBranch?.id) {
          params.branch_id = currentBranch.id;
        }
        
        const response = await api.get('/reports/revenue', { params });
        
        return {
          today_revenue: response.data?.today_revenue || 0,
          month_revenue: response.data?.month_revenue || 0,
          three_months_revenue: response.data?.three_months_revenue || 0,
          top_categories: response.data?.top_categories?.filter(cat => cat && cat.category_name) || [],
          branch_revenues: response.data?.branch_revenues?.filter(branch => branch && branch.branch_name) || []
        };
      } catch (error) {
        console.error('Error fetching revenue report:', error);
        return {
          today_revenue: 0,
          month_revenue: 0,
          three_months_revenue: 0,
          top_categories: [],
          branch_revenues: []
        };
      }
    },
    refetchInterval: 60000,
  });

  // Fetch Recent Sales from /invoices/index
  const { data: recentSales = [] } = useQuery({
    queryKey: ['recent-sales'],
    queryFn: async () => {
      try {
        const response = await api.post('/invoices/index', {
          orderBy: 'id',
          orderByDirection: 'desc',
          perPage: 5,
          paginate: false
        });
        // response.data.data من الـ API اللي بعته قبل كده
        return response.data?.data || [];
      } catch (error) {
        console.error('Error fetching sales invoices:', error);
        return [];
      }
    },
  });

  // Fetch Recent Purchases from /api/invoices/index?type=purchase (أو ال endpoint بتاع المشتريات)
  const { data: recentPurchases = [] } = useQuery<PurchaseInvoice[]>({
    queryKey: ['recent-purchases'],
    queryFn: async () => {
      try {
        // استخدم نفس الـ endpoint لكن مع filter للمشتريات
        const response = await api.post('/invoices/index', {
          orderBy: 'id',
          orderByDirection: 'desc',
          perPage: 5,
          paginate: false,
          type: 'purchase' // لو الـ API بيدعم filtering
        });
        return response.data?.data || [];
      } catch (error) {
        console.error('Error fetching purchase invoices:', error);
        return [];
      }
    },
  });

  // Fetch Products for Low Stock
  const { data: products = [] } = useQuery<Product[]>({
    queryKey: ['products'],
    queryFn: async () => {
      try {
        const response = await api.post<ProductResponse>('/product/index', {
          paginate: false
        });
        return response.data?.data || [];
      } catch (error) {
        console.error('Error fetching products:', error);
        return [];
      }
    },
  });

  // Calculate Dashboard Metrics
  const dashboardMetrics = useMemo<DashboardMetrics>(() => {
    const todayRevenue = revenueReport?.today_revenue || 0;
    const monthRevenue = revenueReport?.month_revenue || 0;
    const threeMonthsRevenue = revenueReport?.three_months_revenue || 0;
    
    const lowStockProducts = products.filter(p => 
      p && p.stock > 0 && p.stock <= (p.reorder_level || 5)
    );
    const lowStockCount = lowStockProducts.length;

    const totalOrders = recentSales.length;

    return {
      todaySales: todayRevenue,
      salesChange: 0,
      totalRevenue: monthRevenue,
      threeMonthsRevenue,
      totalExpenses: 0,
      netProfit: monthRevenue,
      totalOrders,
      lowStockCount,
      avgOrderValue: totalOrders > 0 ? todayRevenue / totalOrders : 0,
    };
  }, [revenueReport, products, recentSales]);

  // تحويل بيانات المشتريات إلى الشكل المطلوب لـ RecentTransactions
  const recentTransactions = useMemo<ApiTransaction[]>(() => {
    // تحويل المشتريات للشكل المطلوب
    const purchases = (recentPurchases || []).map((inv: any) => ({
      id: inv.id,
      invoice_number: inv.invoice_number,
      supplier_name: inv.supplier?.name || inv.supplier_name || 'Unknown',
      branch_name: inv.branch || inv.branch_name || 'Main',
      payment_method: inv.payment_method || 'cash',
      total_amount: Number(inv.total_amount || inv.amounts?.total || 0),
      created_at: inv.created_at || inv.invoice_date || new Date().toISOString(),
      type: 'purchase' as const,
    }));

    // لو عايز تظهر مبيعات كمان في الـ recent transactions
    // const sales = (recentSales || []).map((inv: any) => ({
    //   id: inv.id,
    //   invoice_number: inv.invoice_number,
    //   supplier_name: inv.customer?.name || 'Customer',
    //   branch_name: inv.branch || 'Main',
    //   payment_method: inv.payments?.[0]?.method || 'cash',
    //   total_amount: Number(inv.amounts?.total || 0),
    //   created_at: inv.created_at,
    //   type: 'sale' as const,
    // }));

    // للأسف الـ component متوقع فقط مشتريات حالياً (بيستخدم supplier_name)
    // هتظهر المشتريات بس
    return purchases.sort((a, b) => 
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    ).slice(0, 8);
  }, [recentPurchases]);

  // Get low stock products for alerts
  const lowStockProducts = useMemo(() => {
    return products.filter(p => 
      p && p.stock > 0 && p.stock <= (p.reorder_level || 5)
    );
  }, [products]);

  return {
    // Data
    revenueReport,
    recentSales,
    recentPurchases,
    products,
    
    // Computed
    dashboardMetrics,
    recentTransactions, // دلوقتي بنفس الشكل اللي الكومبوننت متوقعه
    lowStockProducts,
    
    // Loading states
    isLoading: loadingRevenue,
    isSalesLoading: false,
    isPurchasesLoading: false,
    isProductsLoading: false,
    
    // Errors
    errors: {
      revenue: revenueError,
    }
  };
};