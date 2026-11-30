import { createFileRoute, Outlet } from "@tanstack/react-router";
import { FinanceTabs } from "@/components/finance/FinanceTabs";

export const Route = createFileRoute("/_authenticated/_shell/finance")({
  component: FinanceLayout,
});

function FinanceLayout() {
  return (
    <div className="space-y-4">
      <FinanceTabs />
      <Outlet />
    </div>
  );
}
