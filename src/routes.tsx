import { Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { useAuth } from "@/context/AuthContext";
import { FinanceProvider } from "@/context/FinanceContext";
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from "@/pages/AuthPages";
import { AdminPage } from "@/pages/AdminPage";
import { BillsPage } from "@/pages/BillsPage";
import { CalculatorPage } from "@/pages/CalculatorPage";
import { HomePage } from "@/pages/HomePage";
import { HouseholdPage } from "@/pages/HouseholdPage";
import { PeriodChartPage } from "@/pages/PeriodChartPage";
import { PontoPage } from "@/pages/PontoPage";
import { TrashPage } from "@/pages/TrashPage";
import type { ReactNode } from "react";

function Opening() {
  return <div role="status" className="grid min-h-[100dvh] place-items-center"><div className="text-center"><p className="shimmer text-2xl font-semibold text-accent">Contas</p><p className="mt-2 text-sm text-muted">Carregando sua sessão...</p></div></div>;
}

function Private({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  if (loading) return <Opening />;
  if (!session) return <Navigate to="/entrar" replace />;
  return children;
}

function Guest({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  if (loading) return <Opening />;
  if (session) return <Navigate to="/" replace />;
  return children;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/entrar" element={<Guest><LoginPage /></Guest>} />
      <Route path="/cadastrar" element={<Guest><RegisterPage /></Guest>} />
      <Route path="/recuperar-senha" element={<ForgotPasswordPage />} />
      <Route path="/redefinir-senha" element={<ResetPasswordPage />} />
      <Route element={<Private><FinanceProvider><AppLayout /></FinanceProvider></Private>}>
        <Route index element={<HomePage />} />
        <Route path="ponto" element={<PontoPage />} />
        <Route path="conjunto" element={<HouseholdPage />} />
        <Route path="compromissos" element={<BillsPage />} />
        <Route path="grafico" element={<PeriodChartPage />} />
        <Route path="calculadora" element={<CalculatorPage />} />
        <Route path="lixeira" element={<TrashPage />} />
        <Route path="admin" element={<AdminPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
